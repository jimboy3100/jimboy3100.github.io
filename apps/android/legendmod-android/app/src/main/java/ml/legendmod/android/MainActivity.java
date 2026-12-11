package ml.legendmod.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.text.TextUtils;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {

    private static final String URL_AGARIO = "https://agar.io/";
    private static final String PREFS_EXT = "lmx_ext_storage";
    private static final int REQUEST_FILE_CHOOSER = 1001;
    private static final int REQUEST_SAVE_FILE = 1002;
    private static final int MAX_EXPORT_BYTES = 16 * 1024 * 1024;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService netExecutor = Executors.newCachedThreadPool();

    private SharedPreferences extPrefs;

    private FrameLayout rootLayout;
    private WebView webView;
    private AlertDialog popupDialog;
    private WebView popupWebView;

    private ValueCallback<Uri[]> fileUploadCallback;
    private byte[] pendingSaveBytes;
    private String pendingSaveMime;
    private volatile String activeBlobNonce = "";
    private ByteArrayOutputStream activeBlobStream;
    private OnBackInvokedCallback backInvokedCallback;

    private String mobileUserAgent;
    private String desktopUserAgent;

    private String scriptShim;
    private String scriptWriter;
    private String scriptTexts;
    private String scriptContent;
    private String scriptVanillaControls;

    private BroadcastReceiver powerReceiver;
    private long lastBackPressMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        configureDisplayCutout();

        extPrefs = getSharedPreferences(PREFS_EXT, MODE_PRIVATE);
        extPrefs.edit().putString("enabled", "true").apply();

        loadBundledScripts();
        buildUi();
        configureCookiesAndStorage();
        configureWebViewSettings();
        configurePredictiveBackGuard();
        registerPowerMonitor();
        applyImmersiveFullscreen();

        webView.loadUrl(resolveInitialUrl(getIntent()));
    }

    private void configureDisplayCutout() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
    }

    private void configurePredictiveBackGuard() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback = this::handleBackNavigation;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backInvokedCallback);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && (Intent.ACTION_VIEW.equals(intent.getAction()) || Intent.ACTION_SEND.equals(intent.getAction()))) {
            webView.loadUrl(resolveInitialUrl(intent));
        }
    }

    private String resolveInitialUrl(Intent intent) {
        if (intent == null) return URL_AGARIO;
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
            Uri data = intent.getData();
            if ("https".equalsIgnoreCase(data.getScheme()) && isAllowedAppEntryHost(data.getHost())) {
                return data.toString();
            }
        }
        if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
            String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
            String resolved = extractSharedUrl(shared);
            if (resolved != null) return resolved;
        }
        return URL_AGARIO;
    }

    private static String extractSharedUrl(String shared) {
        if (TextUtils.isEmpty(shared)) return null;
        Matcher urlMatcher = Pattern.compile("https://[^\\s<>\"']+").matcher(shared);
        while (urlMatcher.find()) {
            try {
                Uri u = Uri.parse(urlMatcher.group());
                if ("https".equalsIgnoreCase(u.getScheme()) && isAllowedAppEntryHost(u.getHost())) {
                    return u.toString();
                }
            } catch (Exception ignored) { }
        }
        Matcher partyMatcher = Pattern.compile("#([A-Za-z0-9]{4,12})\\b").matcher(shared.trim());
        if (partyMatcher.find()) {
            return URL_AGARIO + "#" + partyMatcher.group(1);
        }
        return null;
    }

    private void loadBundledScripts() {
        scriptShim = readAsset("extension/chrome_shim.js");
        scriptWriter = readAsset("extension/writer.js");
        scriptTexts = readAsset("extension/texts.js");
        scriptContent = readAsset("extension/content.js");
        scriptVanillaControls = readAsset("extension/vanilla_controls.js");
    }

    private String readAsset(String path) {
        try (InputStream is = getAssets().open(path);
             BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private void buildUi() {
        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#001424"));

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.parseColor("#001424"));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.requestFocus();
        rootLayout.addView(webView);

        setContentView(rootLayout);
    }

    private void configureCookiesAndStorage() {
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebViewSettings() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);

        mobileUserAgent = WebSettings.getDefaultUserAgent(this);
        desktopUserAgent = buildDesktopUserAgent(mobileUserAgent);
        s.setUserAgentString(desktopUserAgent);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        // Origin-verified bridge: extension methods reject non-agar.io hosts.
        webView.addJavascriptInterface(new LmxBridge(), "__lmxAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigationUri(request.getUrl(), request.isForMainFrame());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (isTrustedExportUrl(url) && !isAuthOrChallengePath(url)) {
                    injectNativeTelemetryHelper(view);
                }
                if (isAgarioHost(url) && !isAuthOrChallengePath(url)) {
                    injectExtensionBootstrap(view);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null) {
                    if (isTrustedExportUrl(url) && !isAuthOrChallengePath(url)) {
                        injectNativeTelemetryHelper(view);
                    }
                    hideGoogleLoginInPage(view);
                    if (isAgarioHost(url) && !isAuthOrChallengePath(url)) {
                        if (url.toLowerCase(Locale.US).contains("/normal")) {
                            injectDesktopViewportForVanilla(view);
                        }
                        injectExtensionBootstrap(view);
                        view.evaluateJavascript(scriptVanillaControls, null);
                    }
                }
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                return handlePopupWindow(resultMsg);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                return openFileChooser(callback, params);
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) ->
                handleWebDownload(url, contentDisposition, mimetype));
    }

    private boolean openFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (fileUploadCallback != null) {
            fileUploadCallback.onReceiveValue(null);
            fileUploadCallback = null;
        }
        fileUploadCallback = callback;
        try {
            Intent intent = params != null ? params.createIntent() : new Intent(Intent.ACTION_GET_CONTENT);
            if (params == null) {
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
            }
            if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            startActivityForResult(intent, REQUEST_FILE_CHOOSER);
            return true;
        } catch (Exception e) {
            fileUploadCallback = null;
            Toast.makeText(this, "No file chooser available", Toast.LENGTH_SHORT).show();
            return false;
        }
    }

    private void handleWebDownload(String url, String contentDisposition, String mimetype) {
        if (TextUtils.isEmpty(url)) return;
        String mime = !TextUtils.isEmpty(mimetype) ? mimetype : "application/octet-stream";
        String filename = URLUtil.guessFileName(url, contentDisposition, mime);
        if (url.startsWith("data:")) {
            byte[] decoded = decodeDataUri(url);
            if (decoded != null) {
                promptSaveBytes(filename, mime, decoded);
            }
            return;
        }
        if (url.startsWith("blob:")) {
            String nonce = UUID.randomUUID().toString();
            activeBlobNonce = nonce;
            activeBlobStream = null;
            String js = "(function(){if(!window.__lmxAndroid)return;"
                    + "fetch(" + JSONObject.quote(url) + ").then(function(r){return r.blob();}).then(function(b){"
                    + "if(b.size>" + MAX_EXPORT_BYTES + ")return;"
                    + "var fr=new FileReader();fr.onloadend=function(){"
                    + "var s=String(fr.result||'');var n=" + JSONObject.quote(nonce) + ";"
                    + "var c=262144;for(var i=0;i<s.length;i+=c){window.__lmxAndroid.appendExportChunk(n,s.slice(i,i+c));}"
                    + "window.__lmxAndroid.finishExport(n," + JSONObject.quote(filename) + "," + JSONObject.quote(mime) + ");};"
                    + "fr.readAsDataURL(b);}).catch(function(){});})();";
            webView.evaluateJavascript(js, null);
            return;
        }
        if (url.startsWith("https://")) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                        String cookies = CookieManager.getInstance().getCookie(url);
                        if (!TextUtils.isEmpty(cookies)) req.addRequestHeader("Cookie", cookies);
                        req.addRequestHeader("User-Agent", desktopUserAgent);
                        req.setMimeType(mime);
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                        dm.enqueue(req);
                        Toast.makeText(this, "Downloading " + filename, Toast.LENGTH_SHORT).show();
                        return;
                    }
                } catch (Exception ignored) { }
            }
            openExternal(Uri.parse(url));
        }
    }

    private void promptSaveBytes(String filename, String mime, byte[] data) {
        if (data == null || data.length == 0 || data.length > MAX_EXPORT_BYTES) {
            Toast.makeText(this, "Export file empty or too large", Toast.LENGTH_SHORT).show();
            return;
        }
        pendingSaveBytes = data;
        pendingSaveMime = !TextUtils.isEmpty(mime) ? mime : "application/octet-stream";
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(pendingSaveMime);
            intent.putExtra(Intent.EXTRA_TITLE, TextUtils.isEmpty(filename) ? "export.dat" : filename);
            startActivityForResult(intent, REQUEST_SAVE_FILE);
        } catch (Exception e) {
            pendingSaveBytes = null;
            Toast.makeText(this, "Cannot save file on this device", Toast.LENGTH_SHORT).show();
        }
    }

    private static byte[] decodeDataUri(String dataUri) {
        try {
            int comma = dataUri.indexOf(',');
            if (comma < 0) return null;
            String header = dataUri.substring(0, comma).toLowerCase(Locale.US);
            String payload = dataUri.substring(comma + 1);
            if (header.contains(";base64")) {
                return Base64.decode(payload, Base64.DEFAULT);
            }
            return Uri.decode(payload).getBytes(StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_FILE_CHOOSER) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    List<Uri> list = new ArrayList<>();
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        Uri u = clip.getItemAt(i).getUri();
                        if (u != null) list.add(u);
                    }
                    if (!list.isEmpty()) results = list.toArray(new Uri[0]);
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            if (fileUploadCallback != null) {
                fileUploadCallback.onReceiveValue(results);
                fileUploadCallback = null;
            }
            return;
        }
        if (requestCode == REQUEST_SAVE_FILE) {
            byte[] bytes = pendingSaveBytes;
            pendingSaveBytes = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null && bytes != null) {
                try (OutputStream os = getContentResolver().openOutputStream(data.getData())) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                        Toast.makeText(this, "Saved successfully", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(this, "Save failed: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            }
        }
    }

    private void hideGoogleLoginInPage(WebView view) {
        String js = "(function(){if(!window.__lmxAndroid)return;"
                + "var apply=function(){try{if(!document||!document.documentElement)return;"
                + "if(!document.getElementById('lm-android-hide-gplus')){"
                + "var s=document.createElement('style');s.id='lm-android-hide-gplus';"
                + "s.textContent='#gplusLogin,#lm-gis-btn,.btn-gplus{display:none!important;}';"
                + "(document.head||document.documentElement).appendChild(s);}"
                + "var g=document.getElementById('gplusLogin');"
                + "if(g){g.style.setProperty('display','none','important');"
                + "if(g.parentElement&&g.parentElement.classList&&g.parentElement.classList.contains('row')){"
                + "g.parentElement.style.setProperty('display','none','important');}}"
                + "var gis=document.getElementById('lm-gis-btn');"
                + "if(gis)gis.style.setProperty('display','none','important');"
                + "}catch(e){}};apply();"
                + "try{if(typeof MutationObserver==='function'&&document.documentElement&&window.__lmxGplusObservedRoot!==document.documentElement){"
                + "if(window.__lmxGplusObserver&&typeof window.__lmxGplusObserver.disconnect==='function'){window.__lmxGplusObserver.disconnect();}"
                + "var mo=new MutationObserver(apply);mo.observe(document.documentElement,{childList:true,subtree:true});"
                + "window.__lmxGplusObserver=mo;window.__lmxGplusObservedRoot=document.documentElement;}}catch(e){}})();";
        view.evaluateJavascript(js, null);
    }

    private void injectDesktopViewportForVanilla(WebView view) {
        String js = "(function(){if(window.LM_IS_MOBILE||window.application)return;"
                + "var m=document.querySelector('meta[name=viewport]');"
                + "if(!m){m=document.createElement('meta');m.name='viewport';document.head&&document.head.appendChild(m);}"
                + "if(m)m.content='width=1280, user-scalable=yes';})();";
        view.evaluateJavascript(js, null);
    }

    /**
     * Derives the desktop Linux Chromium User-Agent dynamically from the live system WebView UA.
     */
    static String buildDesktopUserAgent(String baseUa) {
        if (baseUa == null || baseUa.isEmpty()) {
            return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        }
        String chromeVer = "131.0.0.0";
        Matcher m = Pattern.compile("Chrome/([0-9.]+)").matcher(baseUa);
        if (m.find() && m.group(1) != null) {
            chromeVer = m.group(1);
        }
        return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"
                + chromeVer + " Safari/537.36";
    }

    private void injectExtensionBootstrap(WebView view) {
        if (TextUtils.isEmpty(scriptShim) || TextUtils.isEmpty(scriptContent)) return;
        // Preserve active Cloudflare challenge interstitials untouched.
        String guardHead = "(function(){if(window.__lmxPageBootstrapped)return;"
                + "if(location.hostname!=='agar.io'&&location.hostname!=='www.agar.io')return;"
                + "if(document.getElementById('challenge-form')||document.getElementById('cf-please-wait')||document.getElementById('challenge-running')||/Just a moment/i.test(document.title||''))return;"
                + "window.__lmxPageBootstrapped=true;"
                + "try{localStorage.setItem('lmExpressEnabled','1');}catch(e){}\n";
        String combined = guardHead + scriptShim + "\n" + scriptWriter + "\n" + scriptTexts + "\n" + scriptContent + "\n})();";
        view.evaluateJavascript(combined, null);
    }

    private boolean handleNavigationUri(Uri uri, boolean isMainFrame) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme)) {
            if ("http".equalsIgnoreCase(scheme) || "intent".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme)) {
                openExternal(uri);
                return true;
            }
            return false;
        }
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
        if (isAllowedInAppHost(host)) {
            return false;
        }
        if (isMainFrame) {
            openExternal(uri);
            return true;
        }
        return false;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private boolean handlePopupWindow(Message resultMsg) {
        if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
            return false;
        }
        closePopupWindow();
        popupWebView = new WebView(this);
        WebSettings ps = popupWebView.getSettings();
        ps.setJavaScriptEnabled(true);
        ps.setDomStorageEnabled(true);
        ps.setDatabaseEnabled(true);
        ps.setUserAgentString(desktopUserAgent);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(popupWebView, true);

        popupWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req != null ? req.getUrl() : null;
                if (u != null && "accounts.google.com".equalsIgnoreCase(u.getHost())) {
                    openExternal(u);
                    closePopupWindow();
                    return true;
                }
                return handleNavigationUri(u, req == null || req.isForMainFrame());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                CookieManager.getInstance().flush();
            }
        });
        popupWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView window) {
                closePopupWindow();
            }
        });

        popupDialog = new AlertDialog.Builder(this)
                .setView(popupWebView)
                .setNegativeButton("Close", (d, w) -> closePopupWindow())
                .setOnDismissListener(d -> closePopupWindow())
                .create();
        popupDialog.show();

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
        return true;
    }

    private void closePopupWindow() {
        AlertDialog dialog = popupDialog;
        popupDialog = null;
        if (dialog != null) {
            try {
                if (dialog.isShowing()) dialog.dismiss();
            } catch (Exception ignored) { }
        }
        WebView pop = popupWebView;
        popupWebView = null;
        if (pop != null) {
            try {
                ViewParent parent = pop.getParent();
                if (parent instanceof ViewGroup) {
                    ((ViewGroup) parent).removeView(pop);
                }
            } catch (Exception ignored) { }
            try {
                pop.destroy();
            } catch (Exception ignored) { }
        }
        CookieManager.getInstance().flush();
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) { }
    }

    private static boolean isAllowedAppEntryHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        return h.equals("agar.io") || h.equals("www.agar.io")
                || h.equals("expanding.land") || h.endsWith(".expanding.land")
                || h.equals("www.legendmod.ml") || h.equals("legendmod.ml")
                || h.equals("jimboy3100.github.io");
    }

    private static boolean isAgarioHost(String url) {
        if (url == null) return false;
        try {
            Uri u = Uri.parse(url);
            if (!"https".equalsIgnoreCase(u.getScheme())) return false;
            String h = u.getHost();
            return h != null && ("agar.io".equalsIgnoreCase(h) || "www.agar.io".equalsIgnoreCase(h));
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isTrustedExportUrl(String url) {
        if (url == null) return false;
        try {
            Uri u = Uri.parse(url);
            if (!"https".equalsIgnoreCase(u.getScheme())) return false;
            String h = u.getHost();
            if (h == null) return false;
            String lower = h.toLowerCase(Locale.US);
            return isAllowedAppEntryHost(lower);
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isAuthOrChallengePath(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase(Locale.US);
        return lower.contains("/auth") || lower.contains("cdn-cgi/challenge");
    }

    private static boolean isAllowedInAppHost(String host) {
        return host.equals("agar.io") || host.endsWith(".agar.io")
                || host.equals("expanding.land") || host.endsWith(".expanding.land")
                || host.equals("legendmod.ml") || host.endsWith(".legendmod.ml")
                || host.equals("jimboy3100.github.io")
                || host.equals("hslo.io") || host.endsWith(".hslo.io")
                || host.equals("agartool.io") || host.endsWith(".agartool.io")
                || host.equals("facebook.com") || host.endsWith(".facebook.com")
                || host.equals("discord.com") || host.endsWith(".discord.com")
                || host.equals("cloudflare.com") || host.endsWith(".cloudflare.com")
                || host.equals("google.com") || host.endsWith(".google.com")
                || host.equals("gstatic.com") || host.endsWith(".gstatic.com")
                || host.equals("googleapis.com") || host.endsWith(".googleapis.com");
    }

    private static boolean isAllowedExtensionFetchUrl(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            Uri u = Uri.parse(rawUrl);
            if (!"https".equalsIgnoreCase(u.getScheme())) return false;
            if (u.getUserInfo() != null || !TextUtils.isEmpty(u.getFragment())) return false;
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            if (!"www.legendmod.ml".equals(host) && !"jimboy3100.github.io".equals(host)) {
                return false;
            }
            String path = u.getPath() != null ? u.getPath() : "";
            String query = u.getQuery();
            if ("/play.html".equals(path)) {
                return query == null || query.matches("\\d+");
            }
            if ("/LMexpress/engine/captcha.html".equals(path)) {
                return TextUtils.isEmpty(query);
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isTrustedBridgeOrigin() {
        return checkUrlOnUiThread(MainActivity::isAgarioHost);
    }

    private interface UrlPredicate {
        boolean test(String url);
    }

    private boolean checkUrlOnUiThread(UrlPredicate predicate) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return webView != null && predicate.test(webView.getUrl());
        }
        final AtomicBoolean allowed = new AtomicBoolean(false);
        final CountDownLatch latch = new CountDownLatch(1);
        mainHandler.post(() -> {
            try {
                allowed.set(webView != null && predicate.test(webView.getUrl()));
            } finally {
                latch.countDown();
            }
        });
        try {
            latch.await(1500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) { }
        return allowed.get();
    }

    private void applyImmersiveFullscreen() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                getWindow().setDecorFitsSystemWindows(false);
                WindowInsetsController c = getWindow().getInsetsController();
                if (c != null) {
                    c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                }
            } else {
                getWindow().getDecorView().setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_FULLSCREEN);
            }
        } catch (Exception ignored) { }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.requestFocus();
        }
        applyImmersiveFullscreen();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null) {
            webView.evaluateJavascript(
                    "try{window.dispatchEvent(new Event('blur'));"
                            + "if(window._lmMobileFeedStop)window._lmMobileFeedStop();"
                            + "if(window.__lmVanillaReleaseHeld)window.__lmVanillaReleaseHeld();"
                            + "if(window.application&&window.application.macroFeed)window.application.macroFeed(false);}catch(e){}",
                    null);
            webView.onPause();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        CookieManager.getInstance().flush();
    }

    private void handleBackNavigation() {
        if (popupDialog != null && popupDialog.isShowing()) {
            closePopupWindow();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 1800L) {
            finish();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void registerPowerMonitor() {
        if (powerReceiver != null) return;
        powerReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                pushDeviceStateToWeb();
            }
        };
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_BATTERY_CHANGED);
            filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(powerReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(powerReceiver, filter);
            }
        } catch (Exception ignored) { }
    }

    private JSONObject buildDeviceStateJson() {
        JSONObject st = new JSONObject();
        try {
            st.put("platform", "android");
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            boolean lowPower = pm != null && pm.isPowerSaveMode();
            String thermal = "nominal";
            if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int ts = pm.getCurrentThermalStatus();
                if (ts >= PowerManager.THERMAL_STATUS_CRITICAL) thermal = "critical";
                else if (ts == PowerManager.THERMAL_STATUS_SEVERE) thermal = "serious";
                else if (ts == PowerManager.THERMAL_STATUS_MODERATE) thermal = "fair";
            }
            int batteryPct = -1;
            boolean charging = false;
            try {
                Intent bat = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (bat != null) {
                    int lvl = bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                    int scale = bat.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                    if (lvl >= 0 && scale > 0) batteryPct = Math.round((lvl * 100f) / scale);
                    int status = bat.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                    charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                            || status == BatteryManager.BATTERY_STATUS_FULL;
                }
            } catch (Exception ignored) { }
            st.put("lowPowerMode", lowPower);
            st.put("thermalState", thermal);
            st.put("batteryPct", batteryPct);
            st.put("charging", charging);
        } catch (Exception ignored) { }
        return st;
    }

    private void pushDeviceStateToWeb() {
        mainHandler.post(() -> {
            if (webView == null || !isTrustedExportUrl(webView.getUrl())) return;
            String stateJson = buildDeviceStateJson().toString();
            String js = "try{var s=" + stateJson + ";window.__lmxDeviceState=s;"
                    + "if(typeof window.__lmxOnDeviceState==='function')window.__lmxOnDeviceState(s);}catch(e){}";
            webView.evaluateJavascript(js, null);
        });
    }

    private void injectNativeTelemetryHelper(WebView view) {
        if (view == null) return;
        String stateJson = buildDeviceStateJson().toString();
        String js = "(function(){"
                + "if(location.protocol!=='https:')return;"
                + "var h=(location.hostname||'').toLowerCase();"
                + "if(h!=='agar.io'&&h!=='www.agar.io'&&h!=='expanding.land'&&!h.endsWith('.expanding.land')&&h!=='www.legendmod.ml'&&h!=='legendmod.ml'&&h!=='jimboy3100.github.io')return;"
                + "window.__lmxDeviceState=" + stateJson + ";"
                + "if(window.lmxNative)return;"
                + "window.lmxNative={"
                + "platform:'android',"
                + "haptic:function(kind){try{if(window.__lmxAndroid&&window.__lmxAndroid.nativeHaptic)window.__lmxAndroid.nativeHaptic(String(kind||'light'));}catch(e){}},"
                + "getDeviceState:function(){try{if(window.__lmxAndroid&&window.__lmxAndroid.getDeviceState){var s=JSON.parse(window.__lmxAndroid.getDeviceState());window.__lmxDeviceState=s;return s;}}catch(e){}return window.__lmxDeviceState||{platform:'android',lowPowerMode:false,thermalState:'nominal',batteryPct:-1,charging:false};}"
                + "};"
                + "})();";
        view.evaluateJavascript(js, null);
    }

    @SuppressWarnings("deprecation")
    private void performNativeHaptic(String kind) {
        try {
            Vibrator v = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) v = vm.getDefaultVibrator();
            } else {
                v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (v == null || !v.hasVibrator()) return;
            String k = kind == null ? "light" : kind.toLowerCase(Locale.US);
            long ms = 12L;
            int amp = 110;
            if ("medium".equals(k)) {
                ms = 22L;
                amp = 165;
            } else if ("heavy".equals(k)) {
                ms = 38L;
                amp = 235;
            } else if ("selection".equals(k)) {
                ms = 8L;
                amp = 80;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(ms, amp));
            } else {
                v.vibrate(ms);
            }
        } catch (Exception ignored) { }
    }

    @Override
    protected void onDestroy() {
        if (powerReceiver != null) {
            try {
                unregisterReceiver(powerReceiver);
            } catch (Exception ignored) { }
            powerReceiver = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backInvokedCallback != null) {
            try {
                getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            } catch (Exception ignored) { }
            backInvokedCallback = null;
        }
        if (fileUploadCallback != null) {
            fileUploadCallback.onReceiveValue(null);
            fileUploadCallback = null;
        }
        pendingSaveBytes = null;
        activeBlobStream = null;
        closePopupWindow();
        if (webView != null) {
            rootLayout.removeView(webView);
            webView.destroy();
            webView = null;
        }
        netExecutor.shutdownNow();
        super.onDestroy();
    }

    private final class LmxBridge {

        @JavascriptInterface
        public boolean isExtensionEnabled() {
            return isTrustedBridgeOrigin();
        }

        @JavascriptInterface
        public void nativeHaptic(String kind) {
            if (!checkUrlOnUiThread(MainActivity::isTrustedExportUrl)) return;
            mainHandler.post(() -> performNativeHaptic(kind));
        }

        @JavascriptInterface
        public String getDeviceState() {
            if (!checkUrlOnUiThread(MainActivity::isTrustedExportUrl)) return "{}";
            return buildDeviceStateJson().toString();
        }

        @JavascriptInterface
        public String storageGet(String keysJson) {
            if (!isTrustedBridgeOrigin()) return "{}";
            JSONObject out = new JSONObject();
            try {
                if (keysJson == null || keysJson.trim().isEmpty()) return "{}";
                String trimmed = keysJson.trim();
                if (trimmed.startsWith("[")) {
                    JSONArray arr = new JSONArray(trimmed);
                    for (int i = 0; i < arr.length(); i++) {
                        String k = arr.optString(i, null);
                        if (k != null && extPrefs.contains(k)) {
                            putStoredJsonValue(out, k, extPrefs.getString(k, null));
                        }
                    }
                } else if (trimmed.startsWith("{")) {
                    JSONObject req = new JSONObject(trimmed);
                    if (req.length() == 0) {
                        for (Map.Entry<String, ?> entry : extPrefs.getAll().entrySet()) {
                            Object raw = entry.getValue();
                            if (raw instanceof String) {
                                putStoredJsonValue(out, entry.getKey(), (String) raw);
                            }
                        }
                    } else {
                        Iterator<String> keys = req.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            if (extPrefs.contains(k)) {
                                putStoredJsonValue(out, k, extPrefs.getString(k, null));
                            } else if (!req.isNull(k)) {
                                out.put(k, req.get(k));
                            } else {
                                out.put(k, JSONObject.NULL);
                            }
                        }
                    }
                }
            } catch (Exception ignored) { }
            return out.toString();
        }

        @JavascriptInterface
        public void storageSet(String itemsJson) {
            if (!isTrustedBridgeOrigin() || itemsJson == null) return;
            try {
                JSONObject obj = new JSONObject(itemsJson);
                SharedPreferences.Editor ed = extPrefs.edit();
                Iterator<String> keys = obj.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    Object val = obj.get(k);
                    if (val == JSONObject.NULL) {
                        ed.remove(k);
                    } else if (val instanceof JSONObject || val instanceof JSONArray || val instanceof Boolean || val instanceof Number) {
                        ed.putString(k, val.toString());
                    } else {
                        ed.putString(k, JSONObject.quote(String.valueOf(val)));
                    }
                }
                ed.apply();
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void storageRemove(String keysJson) {
            if (!isTrustedBridgeOrigin() || keysJson == null) return;
            try {
                JSONArray arr = new JSONArray(keysJson);
                SharedPreferences.Editor ed = extPrefs.edit();
                for (int i = 0; i < arr.length(); i++) {
                    String k = arr.optString(i, null);
                    if (k != null) ed.remove(k);
                }
                ed.apply();
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public synchronized void appendExportChunk(final String nonce, final String chunk) {
            if (TextUtils.isEmpty(nonce) || !nonce.equals(activeBlobNonce) || chunk == null) return;
            if (!checkUrlOnUiThread(MainActivity::isTrustedExportUrl)) return;
            if (activeBlobStream == null) {
                activeBlobStream = new ByteArrayOutputStream();
            }
            if (activeBlobStream.size() + chunk.length() > (MAX_EXPORT_BYTES * 2L)) {
                activeBlobNonce = "";
                activeBlobStream = null;
                return;
            }
            byte[] b = chunk.getBytes(StandardCharsets.UTF_8);
            activeBlobStream.write(b, 0, b.length);
        }

        @JavascriptInterface
        public synchronized void finishExport(final String nonce, final String filename, final String mimeType) {
            if (TextUtils.isEmpty(nonce) || !nonce.equals(activeBlobNonce)) return;
            activeBlobNonce = "";
            ByteArrayOutputStream stream = activeBlobStream;
            activeBlobStream = null;
            if (stream == null || !checkUrlOnUiThread(MainActivity::isTrustedExportUrl)) return;
            String dataUrl = new String(stream.toByteArray(), StandardCharsets.UTF_8);
            byte[] decoded = decodeDataUri(dataUrl);
            if (decoded == null) return;
            mainHandler.post(() -> promptSaveBytes(filename, mimeType, decoded));
        }

        @JavascriptInterface
        public void fetchApprovedPage(final String url, final String reqId) {
            if (!isTrustedBridgeOrigin()) {
                deliverFetch(reqId, false, 403, "", "Origin rejected");
                return;
            }
            if (!isAllowedExtensionFetchUrl(url)) {
                deliverFetch(reqId, false, 403, "", "URL not on approved list");
                return;
            }
            netExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(25000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("GET");
                    conn.setRequestProperty("User-Agent", desktopUserAgent);
                    int status = conn.getResponseCode();
                    InputStream is = status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
                    StringBuilder sb = new StringBuilder();
                    if (is != null) {
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) {
                                sb.append(line).append('\n');
                            }
                        }
                    }
                    if (status >= 200 && status < 300) {
                        deliverFetch(reqId, true, status, sb.toString(), "");
                    } else {
                        deliverFetch(reqId, false, status, "", "HTTP " + status);
                    }
                } catch (Exception e) {
                    deliverFetch(reqId, false, 0, "", e.getMessage() != null ? e.getMessage() : "Fetch error");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        private void putStoredJsonValue(JSONObject out, String key, String rawJson) {
            if (rawJson == null) return;
            try {
                if (rawJson.startsWith("{")) {
                    out.put(key, new JSONObject(rawJson));
                } else if (rawJson.startsWith("[")) {
                    out.put(key, new JSONArray(rawJson));
                } else if ("true".equals(rawJson)) {
                    out.put(key, true);
                } else if ("false".equals(rawJson)) {
                    out.put(key, false);
                } else if (rawJson.startsWith("\"") && rawJson.endsWith("\"")) {
                    out.put(key, new JSONArray("[" + rawJson + "]").getString(0));
                } else {
                    try {
                        out.put(key, Long.parseLong(rawJson));
                    } catch (NumberFormatException n1) {
                        try {
                            out.put(key, Double.parseDouble(rawJson));
                        } catch (NumberFormatException n2) {
                            out.put(key, rawJson);
                        }
                    }
                }
            } catch (Exception ignored) { }
        }

        private void deliverFetch(final String reqId, final boolean ok, final int status, final String text, final String errMsg) {
            mainHandler.post(() -> {
                if (webView == null || !isAgarioHost(webView.getUrl())) return;
                String call = "window.__lmxResolveFetch&&window.__lmxResolveFetch("
                        + JSONObject.quote(reqId) + ","
                        + (ok ? "true" : "false") + ","
                        + status + ","
                        + JSONObject.quote(text != null ? text : "") + ","
                        + JSONObject.quote(errMsg != null ? errMsg : "") + ");";
                webView.evaluateJavascript(call, null);
            });
        }
    }
}
