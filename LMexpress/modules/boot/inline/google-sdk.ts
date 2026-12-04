/* Keep existing host-specific Google SDK selection and timing. */
(function (): void {
    interface GoogleInitWindow { gapiAsyncInit?: () => void; }
    const w = window as Window & GoogleInitWindow;
    if (/(^|\.)(legendmod\.ml|expanding\.land|jimboy3100\.github\.io)$/i.test(location.hostname || "")) {
        /* On our own domains, GIS handles login: skip the deprecated gapi library entirely.
           Still call gapiAsyncInit so setup() runs (it branches to GIS). On DOMContentLoaded, not on
           load: a stalled third-party script (async, it holds load) left the Google button without
           its sign-in. */
        if (document.readyState !== "loading") {
            if (w.gapiAsyncInit) w.gapiAsyncInit();
        } else document.addEventListener("DOMContentLoaded", function () {
            if (w.gapiAsyncInit) w.gapiAsyncInit();
        });
    } else {
        /* On agar.io (extension): load gapi.auth2 for their Google client ID (a failed script:
           master-oauth.js hears its error and the Google button says it is blocked) */
        var s = document.createElement("script");
        s.src = "https://apis.google.com/js/client:platform.js?onload=gapiAsyncInit";
        s.async = true;
        s.defer = true;
        document.head.appendChild(s);
    }
})();
