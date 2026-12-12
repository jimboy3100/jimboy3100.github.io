// @ts-check
/* Fills the data-i18n texts (texts.js, generated from developers/i18n/src) in the language chosen in
 * Legend Mod: content.js saves it when agar.io opens; before that the browser's language, else English. */
/** @param {number} lang the language number (1..16, lmxExtLang) */
function showTexts(lang: number) {
    document.documentElement.lang = lang === 13 ? 'pt-BR' : lang === 7 ? 'zh-Hant' : LMX_EXT_CODES[lang - 1];
    document.documentElement.dir = lang === 6 ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = lmxExtText(/** @type {string} the selector matched it */ ((el.getAttribute('data-i18n')) as string), lang); });
    document.querySelectorAll('[data-i18n-alt]').forEach((el) => { /** @type {HTMLImageElement} the logo (popup.html) */ ((el) as HTMLImageElement).alt = lmxExtText(/** @type {string} the selector matched it */ ((el.getAttribute('data-i18n-alt')) as string), lang); });
}

document.addEventListener('DOMContentLoaded', () => {
    const toggle = /** @type {HTMLInputElement} the switch is in popup.html, as are the elements below */ ((document.getElementById('extensionToggle')) as HTMLInputElement);
    let language = lmxExtLang(null);
    showTexts(language);
    const hint = /** @type {HTMLElement} */ ((document.getElementById('reloadHint')) as HTMLElement);
    const state = /** @type {HTMLElement} */ ((document.getElementById('extensionState')) as HTMLElement);
    const stateText = /** @type {HTMLElement} */ ((document.getElementById('extensionStateText')) as HTMLElement);
    const play = /** @type {HTMLElement} */ ((document.getElementById('play')) as HTMLElement);
    const playLabel = /** @type {HTMLElement} */ ((document.getElementById('playLabel')) as HTMLElement);
    const retry = /** @type {HTMLButtonElement} */ ((document.getElementById('retryPreference')) as HTMLButtonElement);
    let stateKey = 'lmx.ext.stateLoading';
    let playKey = 'lmx.ext.openAgario';
    let hintKey = '';
    const launchHref = play.dataset['href'] || 'https://agar.io/';
    let preferenceOperation = 0;
    let preferenceTimer = 0;
    let preferenceRevision = 0;
    let preferencePending = false;
    /** @param {'loading'|'enabled'|'disabled'|'saving'|'error'} value */
    function showState(value: 'loading'|'enabled'|'disabled'|'saving'|'error') {
        state.dataset['state'] = value;
        retry.hidden = value !== 'error';
        stateKey = 'lmx.ext.state' + value[0].toUpperCase() + value.slice(1);
        stateText.textContent = lmxExtText(stateKey, language);
        const pending = value === 'loading' || value === 'saving';
        playKey = value === 'enabled' ? 'lmx.ext.playNow' : 'lmx.ext.openAgario';
        play.dataset['mode'] = pending ? 'pending' : value === 'enabled' ? 'legend' : 'neutral';
        if (pending) {
            // Remove navigation itself, not just pointer events: Enter, middle click and context-menu opens must wait too.
            play.removeAttribute('href');
            play.setAttribute('role', 'link');
            play.setAttribute('aria-disabled', 'true');
        } else {
            play.setAttribute('href', launchHref);
            play.removeAttribute('role');
            play.removeAttribute('aria-disabled');
        }
        playLabel.textContent = lmxExtText(playKey, language);
    }
    showState('loading');
    /** @param {string} key */
    function showHint(key: string) {
        hintKey = key;
        hint.textContent = lmxExtText(key, language);
        hint.dataset['tone'] = key === 'lmx.ext.noAnswer' ? 'error' : 'info';
        hint.style.display = 'block';
    }
    /** @type {HTMLElement} */ ((document.getElementById('extensionVersion')) as HTMLElement).textContent = chrome.runtime.getManifest().version;
    try {
        chrome.storage.local.get(['languagemod'], (result) => {
            if (!chrome.runtime.lastError && result && result['languagemod']) { language = lmxExtLang(result['languagemod']); showTexts(language); stateText.textContent = lmxExtText(stateKey, language); playLabel.textContent = lmxExtText(playKey, language); if (hintKey) showHint(hintKey); }
        });
    } catch (e) { /* The browser language remains usable if the extension context was invalidated. */ }
    let savedEnabled = true;

    function preferenceUnavailable() {
        toggle.disabled = true;
        showState('error');
        showHint('lmx.ext.noAnswer');
    }
    /** @param {'loading'|'saving'} value */
    function beginPreference(value: 'loading'|'saving') {
        const id = ++preferenceOperation;
        preferencePending = true;
        toggle.disabled = true;
        showState(value);
        clearTimeout(preferenceTimer);
        preferenceTimer = window.setTimeout(() => {
            if (finishPreference(id)) preferenceUnavailable();
        }, 5000);
        return id;
    }
    /** @param {number} id */
    function finishPreference(id: number) {
        if (id !== preferenceOperation) return false;
        preferenceOperation++;
        preferencePending = false;
        clearTimeout(preferenceTimer);
        return true;
    }

    // Use the existing serialized worker operation as the authority for the applied preference.
    // A storage callback alone cannot establish that the redirect ruleset has been updated.
    /** @param {number} id @param {boolean|undefined} requested @param {boolean} writeFailed */
    function confirmPreference(id: number, requested: boolean|undefined, writeFailed: boolean) {
        if (id !== preferenceOperation) return;
        const revision = preferenceRevision;
        try {
            chrome.runtime.sendMessage({ type: 'syncRules' }, (result) => {
                const error = chrome.runtime.lastError;
                if (id !== preferenceOperation) return;
                // A preference changed while the worker was applying rules. Reconfirm under the original deadline.
                if (!error && result && !result.error && typeof result.on === 'boolean' && revision !== preferenceRevision) {
                    confirmPreference(id, requested, writeFailed);
                    return;
                }
                if (!finishPreference(id)) return;
                if (error || !result || result.error || typeof result.on !== 'boolean') {
                    preferenceUnavailable();
                    return;
                }
                savedEnabled = result.on;
                toggle.checked = savedEnabled;
                toggle.disabled = false;
                showState(savedEnabled ? 'enabled' : 'disabled');
                if (requested !== undefined) showHint(writeFailed || requested !== savedEnabled ? 'lmx.ext.noAnswer' : 'lmx.ext.reloadHint');
            });
        } catch (e) { if (finishPreference(id)) preferenceUnavailable(); }
    }

    function refreshPreference() {
        hintKey = '';
        hint.style.display = 'none';
        confirmPreference(beginPreference('loading'), undefined, false);
    }
    retry.addEventListener('click', () => {
        if (!preferencePending) refreshPreference();
    });
    // Observe external changes without polling or keeping the worker alive.
    chrome.storage.onChanged.addListener((changes, area) => {
        const change = changes['enabled'];
        if (area !== 'local' || !change || change.oldValue === change.newValue) return;
        preferenceRevision++;
        if (!preferencePending) refreshPreference();
    });
    refreshPreference();

    // Handle toggle changes
    toggle.addEventListener('change', () => {
        if (toggle.disabled) return;
        const requested = toggle.checked;
        hintKey = '';
        hint.style.display = 'none';
        const writeId = beginPreference('saving');
        try {
            chrome.storage.local.set({ enabled: requested }, () => {
                const error = chrome.runtime.lastError;
                confirmPreference(writeId, requested, !!error);
            });
        } catch (e) { if (finishPreference(writeId)) preferenceUnavailable(); }
    });

});
