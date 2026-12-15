// @ts-check
/* texts from the language packs (developers/i18n/src), escaped for the HTML below */
/** @param {string} key */
function _lmLcT(key: string) {
    var s = window.lmT ? window.lmT(key) : key;
    return '<span data-i18n="' + key + '">' + String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</span>';
}
/* the menu panels through their one owner (team-panels.js): Close shows again only the panels that were
 * shown (it showed all four, so a skins panel turned off in the settings or the quick menu the quick bots
 * replace came back). #266 FX-OTHER-38: no fallback that hides or shows all four itself (the old bug): the
 * banner is loaded only by the game page, where team-panels.js is part of the core */
if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
/* menu background values from settings: no quotes/brackets, so they stay inside url(...) and the style attribute (as userscripts.js) */
var _lmBgPic = String(typeof window.legbgpic !== 'undefined' ? window.legbgpic : '').replace(/["'()<>\\\s`]/g, '');
var _lmBgColor = String(typeof window.legbgcolor !== 'undefined' ? window.legbgcolor : '').replace(/[^#a-zA-Z0-9(),.%\s-]/g, '');
/* i18n-ok: the flagged piece is the style attribute (legbgpic, legbgcolor), not text */
$("#menu-footer").after('<div id="lcHistoryBanner" style="background-image: url('+_lmBgPic+'); background-color: '+_lmBgColor+'; border: 1px solid black; position:absolute;  height: 560px; width: 940px; margin-top: 0px;margin-left: -240px; ">'+
	'<div id="lcHistoryBannerHud" style="display:block; margin-left: 10px; margin-right: 10px;">'+ //margin-left: 10px"
	'<br><div id="lcHistoryBannerHud2"><iframe id="lcHistoryBannerIframe" src="https://jimboy3100.github.io/LMexpress/utils/LcHistory/LcHistory.html" width="920" height="490" >'+
    '<p>' + _lmLcT('misc.noIframes') + '</p>'+
	'</iframe>'	+
											'</div></div>'+
											    '<button id= "lcHistoryBannerClose" onclick="closeLcHistoryBanner(); return false" style="margin-left: 10px;" class="btn btn-danger"  data-original-title="" title="">' + _lmLcT('misc.close') + '</button>');



function closeLcHistoryBanner(){
if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
$("#lcHistoryBanner").remove();
}
