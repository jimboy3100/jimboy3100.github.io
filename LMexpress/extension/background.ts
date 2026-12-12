// @ts-check
// Background Service Worker for LMexpress Extension
// Fetches the Legend Mod pages for content.js (cross-origin requests are blocked in content scripts)
/*MIT License*/

/* The worker fetches only the two public pages requested by the content adapter. */
const allowedOrigins = ['https://www.legendmod.ml', 'https://jimboy3100.github.io'];
const requestTimeoutMs = 30000;

/** @param {unknown} url */
function isAllowedUrl(url: unknown) {
    if (typeof url !== 'string') return false;
    try {
        const u = new URL(url);
        return allowedOrigins.includes(u.origin) && !u.username && !u.password && !u.hash &&
            (u.pathname === '/play.html' ? /^\?\d+$/.test(u.search) || !u.search
                : u.pathname === '/LMexpress/engine/captcha.html' && !u.search);
    } catch (e) {
        return false;
    }
}

/*
 * rules_legend.json sends agar.io/ to agar.io/legendmod/, a small page of agar.io's own (its 404 page;
 * content.js puts the address back): agar.io's front page made the browser download its game scripts
 * and ads next to Legend Mod's, although content.js stops that page before they run.
 * The rule follows the on/off switch, so with the switch off agar.io/ is agar.io's page again.
 */
const legendRuleset = 'legend_page';
const preferenceReadTimeoutMs = 3000;
/** @typedef {{on: boolean}|{error: string}} RuleResult */
/** @type {Promise<unknown>} */
type RuleResult = {on: boolean}|{error: string};
let ruleQueue: Promise<unknown> = Promise.resolve();
/** @returns {Promise<RuleResult>} */
function syncLegendRules(): Promise<RuleResult> {
    // Serialize writes and read the current preference when each operation starts.
    /** @type {Promise<RuleResult>} */
    const next: Promise<RuleResult> = ruleQueue.then(() => new Promise<RuleResult>((resolve) => {
        // A read has no side effects, so it can safely time out. Ignore any late result before issuing a write.
        let readPending = true;
        const timer = setTimeout(() => {
            readPending = false;
            resolve({ error: 'Extension switch read timed out' });
        }, preferenceReadTimeoutMs);
        try {
            chrome.storage.local.get({ enabled: true }, (result) => {
                const error = chrome.runtime.lastError;
                if (!readPending) return;
                readPending = false;
                clearTimeout(timer);
                if (error || !result) {
                    resolve({ error: 'Could not read the extension switch' });
                    return;
                }
                const on = result['enabled'] !== false;
                const change = on ? { enableRulesetIds: [legendRuleset] } : { disableRulesetIds: [legendRuleset] };
                // A synchronous throw here occurs in an asynchronous storage callback, outside the Promise executor.
                // Do not release serialization on a write timeout: its eventual mutation could overwrite a newer write.
                try {
                    chrome.declarativeNetRequest.updateEnabledRulesets(change, () => {
                        const error = chrome.runtime.lastError;
                        resolve(error ? { error: error.message || 'Could not switch the agar.io rule' } : { on });
                    });
                } catch (e) {
                    resolve({ error: 'Could not switch the agar.io rule' });
                }
            });
        } catch (e) {
            if (!readPending) return;
            readPending = false;
            clearTimeout(timer);
            resolve({ error: 'Could not read the extension switch' });
        }
    })).catch(() => ({ error: 'Could not synchronize the agar.io rule' }));
    ruleQueue = next;
    return next;
}
function syncAndLog() {
    syncLegendRules().then(result => {
        if ('error' in result) console.error('[LMexpress] ' + result.error);
    });
}
/** @param {chrome.runtime.MessageSender} sender */
function isContentSender(sender: chrome.runtime.MessageSender) {
    try { return sender.id === chrome.runtime.id && typeof sender.url === 'string' && new URL(sender.url).origin === 'https://agar.io'; }
    catch (e) { return false; }
}
/** @param {chrome.runtime.MessageSender} sender */
function isPopupSender(sender: chrome.runtime.MessageSender) {
    return sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL('popup.html');
}
/* an update or a browser start can bring back the manifest's default (on) */
chrome.runtime.onInstalled.addListener(syncAndLog);
chrome.runtime.onStartup.addListener(syncAndLog);
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes['enabled']) syncAndLog();
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    /* content.js, before it leaves agar.io/legendmod with the switch off: the rule must be off first */
    if (!request || ((request as { type?: unknown }).type !== 'fetch' && (request as { type?: unknown }).type !== 'syncRules')) {
        return false;
    }
    // The popup may synchronize rules, but only the Agar.io content script may fetch pages.
    if (!isContentSender(sender) && !((request as { type?: unknown }).type === 'syncRules' && isPopupSender(sender))) {
        sendResponse({ error: 'request not from an agar.io content script' });
        return false;
    }
    if ((request as { type?: unknown }).type === 'syncRules') {
        syncLegendRules().then(sendResponse);
        return true;
    }
    if (!isAllowedUrl((request as { url?: unknown }).url)) {
        sendResponse({ error: 'refusing to fetch an unapproved page' });
        return false;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);

    /* play.html is asked of the server every time (no-cache: a 304 when unchanged), as the userscript
     * does: from the HTTP cache (max-age 600) a release published since was not seen for up to 10 minutes */
    const url = (request as { url?: unknown }).url as string;
    const fresh = new URL(url).pathname === '/play.html';
    fetch(url, { method: 'GET', signal: controller.signal, credentials: 'omit', redirect: 'error', cache: fresh ? 'no-cache' : 'default' })
        .then((response) => {
            /* An error page (404/5xx) or a redirect away from the allowed https hosts is not the page we asked for */
            if (!response.ok) {
                throw new Error('status ' + response.status);
            }
            if (response.url && !isAllowedUrl(response.url)) {
                throw new Error('redirected to ' + response.url);
            }
            return response.text();
        })
        .then((data) => sendResponse({ data }))
        .catch((error: Error) => {
            const message = error.name === 'AbortError'
                ? 'timed out after ' + (requestTimeoutMs / 1000) + ' s'
                : error.message;
            console.error('[LMexpress] Fetch failed for ' + (request as { url?: unknown }).url + ': ' + message);
            sendResponse({ error: message });
        })
        .finally(() => clearTimeout(timer));

    return true; // Keep the message channel open for sendResponse
});
