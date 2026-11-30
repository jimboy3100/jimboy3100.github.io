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
    showTexts(lmxExtLang(null));
    chrome.storage.local.get(['languagemod'], (result) => { if (result && result.languagemod) showTexts(lmxExtLang(result.languagemod)); });

    // Load current state
    chrome.storage.local.get(['enabled'], (result) => {
        // Default to true if not set
        toggle.checked = result.enabled !== false;
    });

    // Handle toggle changes
    toggle.addEventListener('change', () => {
        chrome.storage.local.set({ enabled: toggle.checked }, () => {
            console.log('Legend Express: Enabled set to', toggle.checked);
        });
        /* the content script reads the switch when agar.io loads */
        /** @type {HTMLElement} */ (document.getElementById('reloadHint')).style.display = 'block';
    });

    // Links
    /** @type {HTMLElement} */ (document.getElementById('play')).addEventListener('click', () => {
        window.open('https://agar.io/', '_blank');
    });
    /** @type {HTMLElement} */ (document.getElementById('website')).addEventListener('click', () => {
        window.open('https://www.legendmod.ml', '_blank');
    });

    /** @type {HTMLElement} */ (document.getElementById('library')).addEventListener('click', () => {
        window.open('https://github.com/jimboy3100/jimboy3100.github.io/', '_blank');
    });

    /** @type {HTMLElement} */ (document.getElementById('donate')).addEventListener('click', () => {
        window.open('https://www.buymeacoffee.com/legendmod', '_blank');
    });
});
