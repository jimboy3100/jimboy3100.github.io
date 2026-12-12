// @ts-check
/* agar.io's own page texts (data-itr="page_play" and the like, filled by ogario.v4.master.js setUI), in
 * the language chosen in Legend Mod's Choose Language list. The texts are the "agario." keys of
 * developers/i18n/src/agario.json, loaded by languages/lm-i18n.js (this used to be English only and
 * followed the browser language). */
(function () {
    var build =  function (code: string) { return window.LMi18n ? window.LMi18n.prefixed('agario.', code) : {}; };
    window.i18n_lang = (window.LMi18n && window.LMi18n.lang()) || 'en';
    window.i18n_dict = { en: build('en') };
    window.i18n_dict[window.i18n_lang] = build(window.i18n_lang);
    window.i18_list = window.i18n_dict[window.i18n_lang];
    if (window.LMi18n) window.LMi18n.onChange( function (code: string) {
        window.i18n_lang = code;
        window.i18n_dict[code] = build(code);
        window.i18_list = window.i18n_dict[code];
        /* setUI filled these once at start: fill them again (the language pack handler runs after this) */
        var els = document.querySelectorAll('[data-itr]');
        for (var i = 0; i < els.length; i++) {
            var k = els[i].getAttribute('data-itr');
            if (k && Object.prototype.hasOwnProperty.call(window.i18n_dict['en'], k)) els[i].innerHTML = i18n(k);
        }
    });
})();
function i18n(s: string): string {
    var has = Object.prototype.hasOwnProperty;
    var list = window['i18_list'];
    if (list && has.call(list, s)) return list[s];
    var dict = window['i18n_dict'] && window['i18n_dict']['en'];
    if (dict && has.call(dict, s)) return dict[s];
    return s;
}
/* arr: readonly unknown[]: agar.io's bundle passes numbers too (the minutes, seconds and mass); String() turns them into text */
function parseString(tag: string, token: string, arr: readonly unknown[]) {
    var finalText = i18n(tag);
    for (var i = 0; i < arr.length; i++) finalText = finalText.replace(token, String(arr[i]));
    return finalText;
}
window["parseString"] = parseString;
