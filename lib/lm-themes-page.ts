/* The themes page (themes/index.html): "Download Theme" of the theme submission form (its button handler
 * calls SNEZOgarDownload, so it stays a global). The request goes through the one lm-settings client,
 * LMexpress/modules/server/snez-api.js (getSNEZ), which the page loads before this script.
 * The old cloud record of a Social ID (saved with the "LMSettings" password). The mod now keeps cloud
 * settings behind the player's Facebook / Google login (cloud-settings.js) and leaves "{}" here, which
 * this page cannot read: it says so instead of showing an empty theme. */
var _lmRunThemeDownload = (function () {
    var THEME_DOWNLOAD_TIMEOUT_MS = 10000;
    var activeReqGen = 0;
    var exportedOwnerId = '';
    var boundInput: HTMLTextAreaElement | null = null;

    function safeThemeText(key: string, fallback: string, vars?: unknown): string {
        var fullKey = 'site.themes.' + key;
        var w = typeof window !== 'undefined' ? (window as Window & { lmT?: (k: string, v?: unknown) => string }) : null;
        if (w && typeof w.lmT === 'function') return w.lmT(fullKey, vars) || fallback; /* i18n-ok: local keys defined in site-themes.json */
        return fallback;
    }

    function area(id: string): HTMLTextAreaElement {
        var el = document.getElementById(id);
        if (!(el instanceof HTMLTextAreaElement)) throw new TypeError('themes page: missing #' + id);
        return el;
    }

    function downloadButton(): HTMLElement | null {
        return document.getElementById('lm-theme-download');
    }

    function ensureStatusNode(): HTMLElement | null {
        var node = document.getElementById('lm-theme-status');
        if (node) return node;
        var btn = downloadButton();
        if (!btn || !btn.parentNode) return null;
        node = document.createElement('div');
        node.id = 'lm-theme-status';
        node.setAttribute('role', 'status');
        node.setAttribute('aria-live', 'polite');
        node.hidden = true;
        node.style.marginTop = '8px';
        node.style.textAlign = 'center';
        if (typeof btn.parentNode.insertBefore === 'function') {
            btn.parentNode.insertBefore(node, btn.nextSibling);
        } else {
            btn.parentNode.appendChild(node);
        }
        return node;
    }

    function setThemeStatus(kind: 'idle' | 'busy' | 'ok' | 'warn' | 'error', message: string, canRetry: boolean): void {
        var btn = downloadButton();
        if (btn) {
            if (kind === 'busy') btn.setAttribute('aria-busy', 'true');
            else btn.removeAttribute('aria-busy');
        }
        var node = ensureStatusNode();
        if (!node) return;
        node.textContent = '';
        node.setAttribute('data-state', kind);
        if (!message) {
            node.hidden = true;
            return;
        }
        node.hidden = false;
        var span = document.createElement('span');
        span.textContent = message;
        node.appendChild(span);
        if (canRetry) {
            var retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'btn btn-default btn-xs lm-theme-retry';
            retryBtn.style.marginLeft = '8px';
            retryBtn.textContent = safeThemeText('retry', 'Retry'); // i18n-ok: English fallback when language bundle not loaded
            retryBtn.addEventListener('click', function () {
                SNEZOgarDownload();
            });
            node.appendChild(retryBtn);
        }
    }

    function clearExportOutput(): void {
        exportedOwnerId = '';
        var exp = document.getElementById('export-settings');
        if (exp instanceof HTMLTextAreaElement) exp.value = '';
    }

    function ensureInputBinding(): void {
        var imp = document.getElementById('import-settings');
        if (!(imp instanceof HTMLTextAreaElement) || boundInput === imp) return;
        boundInput = imp;
        imp.addEventListener('input', function () {
            var nextId = imp instanceof HTMLTextAreaElement ? imp.value.trim() : '';
            activeReqGen++;
            if (nextId !== exportedOwnerId || !nextId) clearExportOutput();
            setThemeStatus('idle', '', false);
        });
    }

    function isMovedJsonValue(parsed: unknown): boolean {
        if (parsed === null) return true;
        if (typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed as Record<string, unknown>).length === 0) {
            return true;
        }
        return false;
    }

    /* Inspect raw JSON BEFORE attempting legacy URI decoding (WEB-044), so raw JSON
     * containing '%' (e.g. "50% off", "%22") is never corrupted by decodeURIComponent/unescape. */
    function parseThemePayload(rawText: string): { kind: 'ok'; value: string } | { kind: 'empty' } | { kind: 'invalid' } {
        var trimmed = rawText.trim();
        if (!trimmed || trimmed === '{}' || trimmed === 'null') return { kind: 'empty' };
        try {
            var rawParsed: unknown = JSON.parse(trimmed);
            if (isMovedJsonValue(rawParsed)) return { kind: 'empty' };
            if (typeof rawParsed === 'object') return { kind: 'ok', value: rawText };
        } catch (_rawErr) {
            // Fall through to legacy URI-encoded payload check
        }
        var decoded = trimmed;
        try {
            decoded = decodeURIComponent(trimmed);
        } catch (_uriErr) {
            try {
                decoded = unescape(trimmed);
            } catch (_unescErr) {
                return { kind: 'invalid' };
            }
        }
        var decTrimmed = decoded.trim();
        if (!decTrimmed || decTrimmed === '{}' || decTrimmed === 'null') return { kind: 'empty' };
        try {
            var decParsed: unknown = JSON.parse(decTrimmed);
            if (isMovedJsonValue(decParsed)) return { kind: 'empty' };
            if (typeof decParsed === 'object') return { kind: 'ok', value: decoded };
        } catch (_decErr) {
            // Invalid payload after decoding
        }
        return { kind: 'invalid' };
    }

    function SNEZOgarDownload(): void {
        ensureInputBinding();
        var importEl = area('import-settings');
        var exportEl = area('export-settings');
        var userid = importEl.value.trim();

        var myGen = ++activeReqGen;
        clearExportOutput();

        if (!userid) {
            setThemeStatus('warn', safeThemeText('pleaseUseAValidSocialId', 'Please enter a valid Social ID'), false); // i18n-ok: English fallback when language bundle not loaded
            return;
        }

        setThemeStatus('busy', safeThemeText('cloudDownloading', 'Downloading...'), false); // i18n-ok: English fallback when language bundle not loaded
        getSNEZ('https://api.legendmod.ml/lm-settings', userid, 'LMSettings', function (xhttp) {
            /* Ownership check (WEB-043): ignore stale responses or callbacks after input changed */
            var currentInput = document.getElementById('import-settings');
            var currentId = currentInput instanceof HTMLTextAreaElement ? currentInput.value.trim() : '';
            if (myGen !== activeReqGen || currentId !== userid) return;

            /* snez-api answers with status 0 and no text after network error or timeout */
            var status = xhttp.status;
            var text = typeof xhttp.responseText === 'string' ? xhttp.responseText : '';
            if (status === 0) {
                clearExportOutput();
                setThemeStatus('error', safeThemeText('cloudDownloadNetwork', 'Network error'), true); // i18n-ok: English fallback when language bundle not loaded
                return;
            }
            if (status === 404) {
                clearExportOutput();
                setThemeStatus('warn', safeThemeText('cloudDownloadMoved', 'No cloud theme found'), false); // i18n-ok: English fallback when language bundle not loaded
                return;
            }
            if (status !== 200) {
                clearExportOutput();
                setThemeStatus('error', safeThemeText('cloudDownloadFailed', 'Download failed (' + status + ')', [status]), true); // i18n-ok: English fallback when language bundle not loaded
                return;
            }

            var parsed = parseThemePayload(text);
            if (parsed.kind === 'empty') {
                clearExportOutput();
                setThemeStatus('warn', safeThemeText('cloudDownloadMoved', 'No cloud theme found'), false); // i18n-ok: English fallback when language bundle not loaded
                return;
            }
            if (parsed.kind === 'invalid') {
                clearExportOutput();
                setThemeStatus('error', safeThemeText('cloudDownloadInvalid', 'Invalid cloud theme data'), true); // i18n-ok: English fallback when language bundle not loaded
                return;
            }
            exportEl.value = parsed.value;
            exportedOwnerId = userid;
            setThemeStatus('ok', safeThemeText('cloudDownloadReady', 'Cloud theme ready for ' + userid, [userid]), false); // i18n-ok: English fallback when language bundle not loaded
        }, THEME_DOWNLOAD_TIMEOUT_MS);
    }

    try {
        ensureInputBinding();
    } catch (_e) { }
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureInputBinding, { once: true });
    }
    return SNEZOgarDownload;
})();
function SNEZOgarDownload(): void { _lmRunThemeDownload(); }
