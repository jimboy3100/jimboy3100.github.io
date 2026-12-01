// @ts-check
/* Fills the data-i18n texts (texts.js, generated from developers/i18n/src) in the language chosen in
 * Legend Mod: content.js saves it when agar.io opens; before that the browser's language, else English. */
/** @param {number} lang the language number (1..16, lmxExtLang) */
function showTexts(lang) {
    document.documentElement.lang = lang === 13 ? 'pt-BR' : lang === 7 ? 'zh-Hant' : LMX_EXT_CODES[lang - 1];
    document.documentElement.dir = lang === 6 ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = lmxExtText(/** @type {string} the selector matched it */ (el.getAttribute('data-i18n')), lang); });
    document.querySelectorAll('[data-i18n-alt]').forEach((el) => { /** @type {HTMLImageElement} the logo (popup.html) */ (el).alt = lmxExtText(/** @type {string} the selector matched it */ (el.getAttribute('data-i18n-alt')), lang); });
}

document.addEventListener('DOMContentLoaded', () => {
    const toggle = /** @type {HTMLInputElement} the switch is in popup.html, as are the elements below */ (document.getElementById('extensionToggle'));
    let language = lmxExtLang(null);
    showTexts(language);
    const hint = /** @type {HTMLElement} */ (document.getElementById('reloadHint'));
    const state = /** @type {HTMLElement} */ (document.getElementById('extensionState'));
    const stateText = /** @type {HTMLElement} */ (document.getElementById('extensionStateText'));
    const play = /** @type {HTMLElement} */ (document.getElementById('play'));
    const playLabel = /** @type {HTMLElement} */ (document.getElementById('playLabel'));
    let stateKey = 'lmx.ext.stateLoading';
    let playKey = 'lmx.ext.openAgario';
    let hintKey = '';
    /** @param {'loading'|'enabled'|'disabled'|'saving'|'error'} value */
    function showState(value) {
        state.dataset.state = value;
        stateKey = 'lmx.ext.state' + value[0].toUpperCase() + value.slice(1);
        stateText.textContent = lmxExtText(stateKey, language);
        playKey = value === 'enabled' ? 'lmx.ext.playNow' : 'lmx.ext.openAgario';
        play.dataset.mode = value === 'enabled' ? 'legend' : 'neutral';
        playLabel.textContent = lmxExtText(playKey, language);
    }
    showState('loading');
    /** @param {string} key */
    function showHint(key) {
        hintKey = key;
        hint.textContent = lmxExtText(key, language);
        hint.dataset.tone = key === 'lmx.ext.noAnswer' ? 'error' : 'info';
        hint.style.display = 'block';
    }
    /** @type {HTMLElement} */ (document.getElementById('extensionVersion')).textContent = chrome.runtime.getManifest().version;
    chrome.storage.local.get(['languagemod'], (result) => {
        if (!chrome.runtime.lastError && result && result.languagemod) { language = lmxExtLang(result.languagemod); showTexts(language); stateText.textContent = lmxExtText(stateKey, language); playLabel.textContent = lmxExtText(playKey, language); if (hintKey) showHint(hintKey); }
    });
    let savedEnabled = true;

    // Load current state
    chrome.storage.local.get(['enabled'], (result) => {
        if (chrome.runtime.lastError || !result) {
            showState('error');
            showHint('lmx.ext.noAnswer');
            return;
        }
        savedEnabled = result.enabled !== false;
        toggle.checked = savedEnabled;
        toggle.disabled = false;
        showState(savedEnabled ? 'enabled' : 'disabled');
    });

    // Handle toggle changes
    toggle.addEventListener('change', () => {
        const requested = toggle.checked;
        toggle.disabled = true;
        hintKey = '';
        hint.style.display = 'none';
        showState('saving');
        chrome.storage.local.set({ enabled: requested }, () => {
            const error = chrome.runtime.lastError;
            if (!error) savedEnabled = requested;
            toggle.checked = savedEnabled;
            toggle.disabled = false;
            showState(savedEnabled ? 'enabled' : 'disabled');
            showHint(error ? 'lmx.ext.noAnswer' : 'lmx.ext.reloadHint');
        });
    });

});
