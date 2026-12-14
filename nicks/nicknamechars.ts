/* the focus goes back on close to what had it before the menu was hidden (hiding it moves the focus to the page) */
var _lmNcFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
/* the menu panels that were shown come back on close (ogario.v4.js lmMenuPanelsHide) */
if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
else $("#main-menu, #skins-panel, #quick-menu, #exp-bar").hide();
$('body').append(
    '<div class="modal fade in" id="legendchars" role="dialog" aria-modal="true" aria-labelledby="lm-nc-title" aria-hidden="false" style="display:block;">' +
    '<div class="modal-backdrop fade in"></div>' +
    '<div class="modal-dialog" style="width:462px;">' +
    '<div class="modal-content">' +

    '<div class="modal-header">' +
    '<button type="button" class="close" onclick="closecustomskinsIframe(); return false;" data-i18n-title="misc.close" data-i18n-aria-label="misc.close"><span aria-hidden="true">&#10005;</span></button>' +
    '<h4 class="modal-title" id="lm-nc-title" style="font-family: Roboto Condensed, sans-serif" data-i18n="misc.helper.nickChars">' +
    /* from the language packs (developers/i18n/src/misc.json); data-i18n follows a language change */
    String(window.lmT ? window.lmT('misc.helper.nickChars') : 'misc.helper.nickChars').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</h4>' +
    '</div>' +

    '<div style="padding:10px;">' +
    /* the theme goes in the link too, so the page is themed even before the theme message arrives */
    '<iframe id="customskinsIframe2" src="https://www.legendmod.ml/nicks/' + (typeof lmThemeHash === 'function' ? lmThemeHash() : '') + '" height="490" width="420" style="border:0;max-width:100%;display:block;"></iframe>' +
    '</div>' +

    '</div>' +
    '</div>' +
    '</div>'
);

/* _lmEsc: it closes on the "Close window" key, so a window under it (User Scripts in the menu) leaves the key to it (#233) */
(function () { var nc = document.getElementById('legendchars') as (HTMLElement & { _lmEsc?: boolean }) | null; if (nc) nc._lmEsc = true; })();
if (window.LMi18n) window.LMi18n.apply(document.getElementById('legendchars'));
if (typeof lmPromoChrome === 'function') lmPromoChrome('#legendchars');

/* Esc closes it as it closes Mod Info: a window in front of it (winstack.js escFor) closes first. A key
 * pressed inside the cross-origin page of characters stays in that page (a browser limit); the close
 * button remains. */
function _lmNcEsc(e: KeyboardEvent & { _lmEscTaken?: boolean }) {
    var ws = window.LMWinStack;
    /* the Hotkeys window's "Close window" key (#233), Escape without the window stack; no Ctrl, Alt or Meta
     * with the Escape default, a bound combination closes it (DLM-R04) */
    if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e, true) : (e.key === 'Escape' || e.keyCode === 27) && !e.ctrlKey && !e.altKey && !e.metaKey) || e._lmEscTaken) return;
    var win = document.getElementById('legendchars');
    if (!win || win.style.display === 'none') return;
    if (ws && typeof ws.escFor === 'function' && !ws.escFor(win, e)) return;
    e._lmEscTaken = true;
    e.preventDefault();
    e.stopPropagation();
    window.closecustomskinsIframe();
}
window.addEventListener('keydown', _lmNcEsc, true);
(function () {
    var closeBtn = document.querySelector('#legendchars .close');
    if (closeBtn instanceof HTMLElement) { try { closeBtn.focus(); } catch (e) { } }
})();

window.closecustomskinsIframe = function closecustomskinsIframe(){
    window.removeEventListener('keydown', _lmNcEsc, true);
    $("#legendchars").remove();
    if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
    else $("#main-menu, #skins-panel, #quick-menu, #exp-bar").show();
    var back = _lmNcFocus;
    _lmNcFocus = null;
    try { if (back && document.body.contains(back)) back.focus(); } catch (e) { }
};
