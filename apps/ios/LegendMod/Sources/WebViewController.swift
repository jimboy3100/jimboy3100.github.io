import UIKit
import WebKit
import UniformTypeIdentifiers

final class WebViewController: UIViewController,
    WKNavigationDelegate,
    WKUIDelegate,
    WKScriptMessageHandler,
    WKDownloadDelegate,
    UIDocumentPickerDelegate,
    UIAdaptivePresentationControllerDelegate {

    private static let agarioURL = URL(string: "https://agar.io/")!
    private static let storagePrefix = "lmx_ext_"
    private static let bridgeHandlerName = "lmxBridge"
    private static let nativeHandlerName = "lmxNativeBridge"

    private let lightHaptic = UIImpactFeedbackGenerator(style: .light)
    private let mediumHaptic = UIImpactFeedbackGenerator(style: .medium)
    private let heavyHaptic = UIImpactFeedbackGenerator(style: .heavy)
    private let selectionHaptic = UISelectionFeedbackGenerator()

    private var webView: WKWebView!
    private var popupController: UIViewController?
    private weak var popupWebView: WKWebView?

    private var scriptShim = ""
    private var scriptWriter = ""
    private var scriptTexts = ""
    private var scriptContent = ""
    private var scriptVanilla = ""

    private var pendingEntryURL: URL?
    private var activeDownloads: [ObjectIdentifier: URL] = [:]
    private var activeExportDirs: [URL] = []

    private lazy var urlSession: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 15
        cfg.timeoutIntervalForResource = 25
        return URLSession(configuration: cfg, delegate: NoRedirectSessionDelegate(), delegateQueue: nil)
    }()

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0, green: 20/255, blue: 36/255, alpha: 1)

        loadBundledScripts()
        setupWebView()
        registerDeviceMonitors()
        loadInitialPage()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    private func loadBundledScripts() {
        scriptShim = readBundledExtensionJS("chrome_shim_ios")
        scriptWriter = readBundledExtensionJS("writer")
        scriptTexts = readBundledExtensionJS("texts")
        scriptContent = readBundledExtensionJS("content")
        scriptVanilla = readBundledExtensionJS("vanilla_controls")
    }

    private func readBundledExtensionJS(_ name: String) -> String {
        guard let url = Bundle.main.url(forResource: name, withExtension: "js", subdirectory: "extension")
                ?? Bundle.main.url(forResource: name, withExtension: "js"),
              let str = try? String(contentsOf: url, encoding: .utf8) else {
            return ""
        }
        return str
    }

    private func setupWebView() {
        let ucc = WKUserContentController()
        let weakHandler = WeakScriptMessageHandler(self)
        ucc.add(weakHandler, name: Self.bridgeHandlerName)
        ucc.add(weakHandler, name: Self.nativeHandlerName)

        let nativeSource = buildNativeHelperScript()
        let nativeScript = WKUserScript(source: nativeSource, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        ucc.addUserScript(nativeScript)

        if !scriptShim.isEmpty && !scriptContent.isEmpty {
            let guardSource = """
            (function(){
                if(window.__lmxPageBootstrapped)return;
                if(location.protocol!=='https:'||(location.hostname!=='agar.io'&&location.hostname!=='www.agar.io'))return;
                var p=(location.pathname||'').toLowerCase();
                if(p.indexOf('/auth')>=0||p.indexOf('cdn-cgi/challenge')>=0)return;
                if(document.getElementById('challenge-form')||document.getElementById('cf-please-wait')||document.getElementById('challenge-running')||/Just a moment/i.test(document.title||''))return;
                window.__lmxPageBootstrapped=true;
                try{localStorage.setItem('lmExpressEnabled','1');}catch(e){}
                \(scriptShim)
                \(scriptWriter)
                \(scriptTexts)
                \(scriptContent)
            })();
            """
            let extUserScript = WKUserScript(source: guardSource, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
            ucc.addUserScript(extUserScript)
        }

        let cfg = WKWebViewConfiguration()
        cfg.userContentController = ucc
        cfg.websiteDataStore = .default()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = true
        cfg.defaultWebpagePreferences.preferredContentMode = .desktop

        let wv = WKWebView(frame: view.bounds, configuration: cfg)
        wv.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        wv.backgroundColor = view.backgroundColor
        wv.isOpaque = false
        wv.scrollView.bounces = false
        wv.scrollView.contentInsetAdjustmentBehavior = .never
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.customUserAgent = buildDesktopSafariUserAgent()
        view.addSubview(wv)
        webView = wv
    }

    private func buildDesktopSafariUserAgent() -> String {
        let ver = ProcessInfo.processInfo.operatingSystemVersion
        let safariVer = "\(max(15, ver.majorVersion)).\(ver.minorVersion)"
        return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(safariVer) Safari/605.1.15"
    }

    private func loadInitialPage() {
        let target = pendingEntryURL ?? Self.agarioURL
        pendingEntryURL = nil
        webView.load(URLRequest(url: target))
    }

    func openExternalEntry(url: URL) {
        guard url.scheme?.lowercased() == "https",
              Self.isAllowedEntryHost(url.host) else { return }
        if isViewLoaded, webView != nil {
            webView.load(URLRequest(url: url))
        } else {
            pendingEntryURL = url
        }
    }

    @discardableResult
    func openShortcut(type: String) -> Bool {
        let target: URL?
        switch type {
        case "ml.legendmod.ios.agario":
            target = URL(string: "https://agar.io/")
        case "ml.legendmod.ios.expandingland":
            target = URL(string: "https://expanding.land/")
        case "ml.legendmod.ios.lmmobile":
            target = URL(string: "https://www.legendmod.ml/play.html")
        default:
            target = nil
        }
        guard let url = target else { return false }
        openExternalEntry(url: url)
        return true
    }

    func handleAppBackgrounded() {
        webView?.evaluateJavaScript(
            "try{window.dispatchEvent(new Event('blur'));if(window._lmMobileFeedStop)window._lmMobileFeedStop();if(window.__lmVanillaReleaseHeld)window.__lmVanillaReleaseHeld();if(window.application&&window.application.macroFeed)window.application.macroFeed(false);}catch(e){}",
            completionHandler: nil
        )
    }

    func handleAppForegrounded() {
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsStatusBarAppearanceUpdate()
        pushDeviceStateToWeb()
    }

    // MARK: - Native Haptics & Device Power/Thermal Telemetry

    private func registerDeviceMonitors() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        lightHaptic.prepare()
        mediumHaptic.prepare()
        heavyHaptic.prepare()
        selectionHaptic.prepare()

        let nc = NotificationCenter.default
        let names: [Notification.Name] = [
            Notification.Name.NSProcessInfoPowerStateDidChange,
            ProcessInfo.thermalStateDidChangeNotification,
            UIDevice.batteryLevelDidChangeNotification,
            UIDevice.batteryStateDidChangeNotification
        ]
        for n in names {
            nc.addObserver(self, selector: #selector(handleDeviceTelemetryChanged), name: n, object: nil)
        }
    }

    @objc private func handleDeviceTelemetryChanged() {
        pushDeviceStateToWeb()
    }

    private func buildDeviceStateDict() -> [String: Any] {
        let thermalStr: String
        switch ProcessInfo.processInfo.thermalState {
        case .critical: thermalStr = "critical"
        case .serious: thermalStr = "serious"
        case .fair: thermalStr = "fair"
        default: thermalStr = "nominal"
        }
        let rawLvl = UIDevice.current.batteryLevel
        let batteryPct = rawLvl >= 0 ? Int((rawLvl * 100).rounded()) : -1
        let st = UIDevice.current.batteryState
        let charging = (st == .charging || st == .full)
        return [
            "platform": "ios",
            "lowPowerMode": ProcessInfo.processInfo.isLowPowerModeEnabled,
            "thermalState": thermalStr,
            "batteryPct": batteryPct,
            "charging": charging
        ]
    }

    private func buildDeviceStateJsonString() -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: buildDeviceStateDict()),
              let str = String(data: data, encoding: .utf8) else {
            return "{\"platform\":\"ios\",\"lowPowerMode\":false,\"thermalState\":\"nominal\",\"batteryPct\":-1,\"charging\":false}"
        }
        return str
    }

    private func buildNativeHelperScript() -> String {
        let stateJson = buildDeviceStateJsonString()
        return """
        (function(){
            if(location.protocol!=='https:')return;
            var h=(location.hostname||'').toLowerCase();
            if(h!=='agar.io'&&h!=='www.agar.io'&&h!=='expanding.land'&&!h.endsWith('.expanding.land')&&h!=='www.legendmod.ml'&&h!=='legendmod.ml'&&h!=='jimboy3100.github.io')return;
            window.__lmxDeviceState=\(stateJson);
            if(window.lmxNative)return;
            window.lmxNative={
                platform:'ios',
                haptic:function(kind){
                    try{
                        var h=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.\(Self.nativeHandlerName);
                        if(h&&h.postMessage)h.postMessage({op:'haptic',kind:String(kind||'light')});
                    }catch(e){}
                },
                getDeviceState:function(){
                    return window.__lmxDeviceState||{platform:'ios',lowPowerMode:false,thermalState:'nominal',batteryPct:-1,charging:false};
                }
            };
        })();
        """
    }

    private func pushDeviceStateToWeb() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self,
                  let host = self.webView?.url?.host,
                  Self.isAllowedEntryHost(host) else { return }
            let json = self.buildDeviceStateJsonString()
            let js = "try{var s=\(json);window.__lmxDeviceState=s;if(typeof window.__lmxOnDeviceState==='function')window.__lmxOnDeviceState(s);}catch(e){}"
            self.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func triggerNativeHaptic(kind: String) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            switch kind.lowercased() {
            case "heavy":
                self.heavyHaptic.impactOccurred()
                self.heavyHaptic.prepare()
            case "medium":
                self.mediumHaptic.impactOccurred()
                self.mediumHaptic.prepare()
            case "selection":
                self.selectionHaptic.selectionChanged()
                self.selectionHaptic.prepare()
            default:
                self.lightHaptic.impactOccurred()
                self.lightHaptic.prepare()
            }
        }
    }

    // MARK: - WKScriptMessageHandler (Strictly origin-checked to https://agar.io / www.agar.io main frame)

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === self.webView else { return }
        guard message.frameInfo.isMainFrame else { return }

        let sec = message.frameInfo.securityOrigin
        let host = sec.host.lowercased()
        guard sec.protocol == "https" else { return }

        if message.name == Self.nativeHandlerName {
            guard Self.isAllowedEntryHost(host),
                  let body = message.body as? [String: Any],
                  (body["op"] as? String) == "haptic" else { return }
            let kind = body["kind"] as? String ?? "light"
            triggerNativeHaptic(kind: kind)
            return
        }

        guard message.name == Self.bridgeHandlerName,
              (host == "agar.io" || host == "www.agar.io") else { return }

        guard let body = message.body as? [String: Any],
              let op = body["op"] as? String,
              let reqId = body["reqId"] as? String else { return }

        switch op {
        case "syncRules":
            resolveBridge(reqId: reqId, payload: ["ok": true, "on": true])

        case "storageGet":
            let keysJson = body["keysJson"] as? String ?? "{}"
            let values = readExtStorage(keysJson: keysJson)
            resolveBridge(reqId: reqId, payload: ["ok": true, "values": values])

        case "storageSet":
            let itemsJson = body["itemsJson"] as? String ?? "{}"
            let changes = writeExtStorage(itemsJson: itemsJson)
            resolveBridge(reqId: reqId, payload: ["ok": true, "changes": changes])

        case "storageRemove":
            let keysJson = body["keysJson"] as? String ?? "[]"
            removeExtStorage(keysJson: keysJson)
            resolveBridge(reqId: reqId, payload: ["ok": true])

        case "fetch":
            let urlStr = body["url"] as? String ?? ""
            handleApprovedFetch(urlStr: urlStr, reqId: reqId)

        default:
            resolveBridge(reqId: reqId, payload: ["ok": false, "error": "Unsupported op"])
        }
    }

    private func resolveBridge(reqId: String, payload: [String: Any]) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self,
                  let currentHost = self.webView.url?.host?.lowercased(),
                  (currentHost == "agar.io" || currentHost == "www.agar.io"),
                  let data = try? JSONSerialization.data(withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8),
                  let idData = try? JSONSerialization.data(withJSONObject: [reqId]),
                  let idArr = String(data: idData, encoding: .utf8) else { return }
            let js = "window.__lmxIosResolve&&window.__lmxIosResolve((\(idArr))[0],\(json));"
            self.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - Persistent Storage (UserDefaults)

    private func readExtStorage(keysJson: String) -> [String: Any] {
        var out: [String: Any] = [:]
        let defaults = UserDefaults.standard
        guard let rawData = keysJson.data(using: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: rawData) else {
            return out
        }
        if let arr = parsed as? [String] {
            for k in arr {
                if let val = defaults.string(forKey: Self.storagePrefix + k),
                   let obj = decodeJsonValue(val) {
                    out[k] = obj
                }
            }
        } else if let dict = parsed as? [String: Any] {
            if dict.isEmpty {
                for (fullKey, rawVal) in defaults.dictionaryRepresentation() {
                    if fullKey.hasPrefix(Self.storagePrefix),
                       let s = rawVal as? String,
                       let decoded = decodeJsonValue(s) {
                        let k = String(fullKey.dropFirst(Self.storagePrefix.count))
                        out[k] = decoded
                    }
                }
            } else {
                for (k, fallback) in dict {
                    if let val = defaults.string(forKey: Self.storagePrefix + k),
                       let obj = decodeJsonValue(val) {
                        out[k] = obj
                    } else {
                        out[k] = fallback
                    }
                }
            }
        }
        return out
    }

    private func writeExtStorage(itemsJson: String) -> [String: [String: Any]] {
        var changes: [String: [String: Any]] = [:]
        let defaults = UserDefaults.standard
        guard let data = itemsJson.data(using: .utf8),
              let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return changes
        }
        for (k, v) in dict {
            let fullKey = Self.storagePrefix + k
            let oldDecoded = defaults.string(forKey: fullKey).flatMap { decodeJsonValue($0) }
            if v is NSNull {
                defaults.removeObject(forKey: fullKey)
            } else if let encoded = encodeJsonValue(v) {
                defaults.set(encoded, forKey: fullKey)
            }
            var ch: [String: Any] = ["newValue": v]
            if let oldDecoded = oldDecoded {
                ch["oldValue"] = oldDecoded
            }
            changes[k] = ch
        }
        return changes
    }

    private func removeExtStorage(keysJson: String) {
        let defaults = UserDefaults.standard
        guard let data = keysJson.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [String] else { return }
        for k in arr {
            defaults.removeObject(forKey: Self.storagePrefix + k)
        }
    }

    private func encodeJsonValue(_ value: Any) -> String? {
        guard let d = try? JSONSerialization.data(withJSONObject: [value]) else { return nil }
        return String(data: d, encoding: .utf8)
    }

    private func decodeJsonValue(_ raw: String) -> Any? {
        guard let d = raw.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: d) as? [Any],
              let first = arr.first else { return nil }
        return first
    }

    // MARK: - Allowlisted Page Fetch

    private func handleApprovedFetch(urlStr: String, reqId: String) {
        guard let url = URL(string: urlStr), Self.isAllowedExtensionFetchUrl(url) else {
            resolveBridge(reqId: reqId, payload: ["ok": false, "error": "URL not on approved list"])
            return
        }
        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        req.setValue(buildDesktopSafariUserAgent(), forHTTPHeaderField: "User-Agent")

        urlSession.dataTask(with: req) { [weak self] data, response, error in
            guard let self = self else { return }
            if let error = error {
                self.resolveBridge(reqId: reqId, payload: ["ok": false, "error": error.localizedDescription])
                return
            }
            guard let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode),
                  let finalUrl = http.url,
                  Self.isAllowedExtensionFetchUrl(finalUrl),
                  let data = data,
                  let text = String(data: data, encoding: .utf8) else {
                let code = (response as? HTTPURLResponse)?.statusCode ?? 0
                self.resolveBridge(reqId: reqId, payload: ["ok": false, "error": "HTTP \(code)"])
                return
            }
            self.resolveBridge(reqId: reqId, payload: ["ok": true, "data": text])
        }.resume()
    }

    // MARK: - WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        preferences: WKWebpagePreferences,
        decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void
    ) {
        preferences.preferredContentMode = .desktop
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download, preferences)
            return
        }
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow, preferences)
            return
        }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme != "https" {
            if ["http", "mailto", "tel"].contains(scheme) {
                UIApplication.shared.open(url)
                decisionHandler(.cancel, preferences)
            } else {
                decisionHandler(.allow, preferences)
            }
            return
        }
        let host = url.host?.lowercased() ?? ""
        if Self.isAllowedInAppHost(host) {
            decisionHandler(.allow, preferences)
            return
        }
        if navigationAction.targetFrame?.isMainFrame == true {
            UIApplication.shared.open(url)
            decisionHandler(.cancel, preferences)
            return
        }
        decisionHandler(.allow, preferences)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === self.webView, let url = webView.url else { return }
        hideGoogleLoginInPage()
        let host = url.host?.lowercased() ?? ""
        if host == "agar.io" || host == "www.agar.io" {
            let p = url.path.lowercased()
            if !p.contains("/auth") && !p.contains("cdn-cgi/challenge") {
                injectExtensionFallbackIfNeeded()
                if p.contains("/normal") {
                    injectDesktopViewportForVanilla()
                }
                if !scriptVanilla.isEmpty {
                    webView.evaluateJavaScript(scriptVanilla, completionHandler: nil)
                }
            }
        }
    }

    private func injectExtensionFallbackIfNeeded() {
        guard !scriptShim.isEmpty && !scriptContent.isEmpty else { return }
        let js = """
        (function(){
            if(window.__lmxPageBootstrapped)return;
            if(location.hostname!=='agar.io'&&location.hostname!=='www.agar.io')return;
            if(document.getElementById('challenge-form')||document.getElementById('cf-please-wait')||document.getElementById('challenge-running')||/Just a moment/i.test(document.title||''))return;
            window.__lmxPageBootstrapped=true;
            try{localStorage.setItem('lmExpressEnabled','1');}catch(e){}
            \(scriptShim)
            \(scriptWriter)
            \(scriptTexts)
            \(scriptContent)
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private func injectDesktopViewportForVanilla() {
        let js = "(function(){if(window.LM_IS_MOBILE||window.application)return;var m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';document.head&&document.head.appendChild(m);}if(m)m.content='width=1280, user-scalable=yes';})();"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private func hideGoogleLoginInPage() {
        let js = """
        (function(){
            if(!window.webkit||!window.webkit.messageHandlers||!window.webkit.messageHandlers.lmxBridge)return;
            var apply=function(){try{
                if(!document||!document.documentElement)return;
                if(!document.getElementById('lm-ios-hide-gplus')){
                    var s=document.createElement('style');s.id='lm-ios-hide-gplus';
                    s.textContent='#gplusLogin,#lm-gis-btn,.btn-gplus{display:none!important;}';
                    (document.head||document.documentElement).appendChild(s);
                }
                var g=document.getElementById('gplusLogin');
                if(g){
                    g.style.setProperty('display','none','important');
                    if(g.parentElement&&g.parentElement.classList&&g.parentElement.classList.contains('row')){
                        g.parentElement.style.setProperty('display','none','important');
                    }
                }
                var gis=document.getElementById('lm-gis-btn');
                if(gis)gis.style.setProperty('display','none','important');
            }catch(e){}};
            apply();
            try{
                if(typeof MutationObserver==='function'&&document.documentElement&&window.__lmxGplusObservedRoot!==document.documentElement){
                    if(window.__lmxGplusObserver&&typeof window.__lmxGplusObserver.disconnect==='function')window.__lmxGplusObserver.disconnect();
                    var mo=new MutationObserver(apply);
                    mo.observe(document.documentElement,{childList:true,subtree:true});
                    window.__lmxGplusObserver=mo;
                    window.__lmxGplusObservedRoot=document.documentElement;
                }
            }catch(e){}
        })();
        """
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - WKUIDelegate (OAuth Popup Window Handling)

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let u = navigationAction.request.url, u.host?.lowercased() == "accounts.google.com" {
            UIApplication.shared.open(u)
            return nil
        }
        configuration.defaultWebpagePreferences.preferredContentMode = .desktop
        let pop = WKWebView(frame: .zero, configuration: configuration)
        pop.navigationDelegate = self
        pop.uiDelegate = self
        pop.customUserAgent = buildDesktopSafariUserAgent()
        pop.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        let vc = UIViewController()
        vc.view.backgroundColor = .black
        pop.frame = vc.view.bounds
        vc.view.addSubview(pop)
        vc.navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .close, target: self, action: #selector(closePopupPressed))

        let nav = UINavigationController(rootViewController: vc)
        nav.modalPresentationStyle = .pageSheet
        nav.presentationController?.delegate = self
        popupController = nav
        popupWebView = pop
        present(nav, animated: true)
        return pop
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        popupController = nil
        popupWebView = nil
    }

    func webViewDidClose(_ webView: WKWebView) {
        if webView === popupWebView {
            closePopupPressed()
        }
    }

    @objc private func closePopupPressed() {
        popupController?.dismiss(animated: true)
        popupController = nil
        popupWebView = nil
    }

    // MARK: - WKDownloadDelegate (Export Settings / Themes / Replays)

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let baseName = (suggestedFilename as NSString).lastPathComponent
        let safeName = (baseName.isEmpty || baseName == "." || baseName == "..") ? "legendmod-export.dat" : baseName
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("lmx-downloads", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let namedUrl = dir.appendingPathComponent(safeName)
        activeDownloads[ObjectIdentifier(download)] = namedUrl
        completionHandler(namedUrl)
    }

    func downloadDidFinish(_ download: WKDownload) {
        let key = ObjectIdentifier(download)
        guard let fileUrl = activeDownloads.removeValue(forKey: key) else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                try? FileManager.default.removeItem(at: fileUrl.deletingLastPathComponent())
                return
            }
            self.activeExportDirs.append(fileUrl.deletingLastPathComponent())
            let picker = UIDocumentPickerViewController(forExporting: [fileUrl], asCopy: true)
            picker.delegate = self
            let presenter = self.presentedViewController ?? self
            presenter.present(picker, animated: true)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let fileUrl = activeDownloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: fileUrl.deletingLastPathComponent())
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        cleanupCompletedExportDirs()
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        cleanupCompletedExportDirs()
    }

    private func cleanupCompletedExportDirs() {
        for dir in activeExportDirs {
            try? FileManager.default.removeItem(at: dir)
        }
        activeExportDirs.removeAll()
    }

    // MARK: - Host / URL Allowlists

    private static func isAllowedEntryHost(_ host: String?) -> Bool {
        guard let h = host?.lowercased() else { return false }
        return h == "agar.io" || h == "www.agar.io"
            || h == "expanding.land" || h.hasSuffix(".expanding.land")
            || h == "www.legendmod.ml" || h == "legendmod.ml"
            || h == "jimboy3100.github.io"
    }

    private static func isAllowedInAppHost(_ host: String) -> Bool {
        return host == "agar.io" || host.hasSuffix(".agar.io")
            || host == "expanding.land" || host.hasSuffix(".expanding.land")
            || host == "legendmod.ml" || host.hasSuffix(".legendmod.ml")
            || host == "jimboy3100.github.io"
            || host == "hslo.io" || host.hasSuffix(".hslo.io")
            || host == "agartool.io" || host.hasSuffix(".agartool.io")
            || host == "facebook.com" || host.hasSuffix(".facebook.com")
            || host == "discord.com" || host.hasSuffix(".discord.com")
            || host == "cloudflare.com" || host.hasSuffix(".cloudflare.com")
            || host == "google.com" || host.hasSuffix(".google.com")
            || host == "gstatic.com" || host.hasSuffix(".gstatic.com")
            || host == "googleapis.com" || host.hasSuffix(".googleapis.com")
    }

    private static func isAllowedExtensionFetchUrl(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              url.user == nil, url.password == nil, url.fragment == nil,
              let host = url.host?.lowercased(),
              (host == "www.legendmod.ml" || host == "jimboy3100.github.io") else {
            return false
        }
        let path = url.path
        let query = url.query
        if path == "/play.html" {
            return query == nil || query!.allSatisfy(\.isNumber)
        }
        if path == "/LMexpress/engine/captcha.html" {
            return query == nil || query!.isEmpty
        }
        return false
    }
}

private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

private final class NoRedirectSessionDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
