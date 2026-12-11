// @ts-check
//v0.4u
/* Every .lazyload() call binds a "scroll" and a "resize" handler on window and never removes
 * them (even for an empty selection), so each shop open left 12 more handlers looping over the
 * removed window's images. Keep the ones this window added; shop.js removes them before the
 * window is opened again or closed. */
window._lmShopLazyHandlers = window._lmShopLazyHandlers || [];
window._lmShopUnbindLazy = function () {
    var list = window._lmShopLazyHandlers;
    for (var i = 0; i < list.length; i++) jQuery(window).off(list[i].type, list[i].handler);
    window._lmShopLazyHandlers = [];
};
function _lmShopWindowHandlers() {
    var events = jQuery._data(window, "events") || {};
    var found: { type: string, handler: LmJqHandler }[] = [];
    ["scroll", "resize"].forEach(function (type) {
        (events[type] || []).forEach(/* a jQuery handler record */ function (h: { handler: LmJqHandler }) { found.push({ type: type, handler: h.handler }); });
    });
    return found;
}
/* shop.js counts the opens and this script runs while its own window is being added: keep
 * that count in a closure (a global would already hold the next open's count) */
(function (_lmShopThisOpen) {
//$(document).ready(function() {
jQuery(/* the page's jQuery */ function($: LmJQueryStatic) {
setTimeout(function() {
    /* closed, or opened again, during the wait: the elements below belong to no window or to a newer one */
    if (_lmShopThisOpen !== window._lmShopOpenId || !document.getElementById("LMShop")) return;
    var _lmBefore = _lmShopWindowHandlers();
    $("#imgur img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
    $("#hizliresim img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
     $("#lowres img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
     $("#free img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
     $("#vanillaskins img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
     $("#animatedLikeGif img.lazy").lazyload({
        effect : "fadeIn",
        skip_invisible : true
    });
    /* the handlers the calls above added */
    _lmShopWindowHandlers().forEach(function (h) {
        var known = _lmBefore.some(function (b) { return b.type === h.type && b.handler === h.handler; });
        if (!known) window._lmShopLazyHandlers.push(h);
    });
    /* this window's skins only (it is the only place that shows lazy skin images) */
    $("#LMShop img.lazy").on("click",  function(this: HTMLElement, e: Event) {
        e.preventDefault();
		var url = $(this).attr("name");
        $("#skin-url").val(url).select();
        try {
        } catch (e) {}
    });
    $("#skin-url").on("click",  function(this: HTMLElement, _e: Event) {
        $(this).select();
        try {
        } catch (e) {}
    });
	$("#nav a").on("click",  function(this: HTMLElement) {
        var _this = $(this);
        if (_this.hasClass("link")) {
            return;
        }
        $("#nav a").removeClass("active");
        _this.addClass("active");
        var id = _this.attr("href");
        $(".skins-wrapper").hide();
        $(id).show();
        $(window).scrollTop(0).trigger("scroll");
        return false;
    });
    $("#UseEffect").on("click",  function(e: Event) {
		loadSpecialEffectSkin(e)
    });
    $("#UseEffect2").on("click",  function(_e: Event) {
		if (document.getElementsByClassName("skins-wrapper")[4].children[0]){
			document.getElementsByClassName("skins-wrapper")[4].children[0].remove()
			toastr.info(lmT('shop.erased'));
		}
			/* setItem(null) stored the text "null"; storage failure must never prevent clearing local/relay state */
			try { localStorage.removeItem("isActualUsingSpecialEffectsSkin"); } catch (e) { }
			if (window.application && typeof window.application.setLocalSpecialEffect === "function") {
				window.application.setLocalSpecialEffect(null);
			} else {
				SpecialEffectPlayers[application.lastSentNick] = null;
				animatedskins[application.lastSentNick] = null;
			}
    });
	//setTimeout(function() {
		if ($("#nav a")[0]){
			($("#nav a")[0] as HTMLElement).click();
		}
		startSpecialEffectSkin();
	//}, 950);
	}, 900);
});
})(window._lmShopOpenId);
function startSpecialEffectSkin(){
	if (window.lmUtil.lsGet("isActualUsingSpecialEffectsSkin")){ /* null when the storage is blocked (it threw at the shop open) */
			try {
			for (var i = 0; i < $(".skins-wrapper").length; i++){
				if (($(".skins-wrapper")[i] as HTMLElement).style.display != "none"){
					for (var j = 0; j < document.getElementsByClassName("skins-wrapper")[i].children.length; j++)
						if (((document.getElementsByClassName("skins-wrapper")[i].children[j].children[0]) as HTMLImageElement).name ==localStorage.getItem("isActualUsingSpecialEffectsSkin")){
							if (document.getElementsByClassName("skins-wrapper")[4].children[0]) document.getElementsByClassName("skins-wrapper")[4].children[0].remove()
							document.getElementsByClassName("skins-wrapper")[4].append(document.getElementsByClassName("skins-wrapper")[i].children[j])
						}
				}
			}
			//if (application.lastSentNick == "") application.lastSentNick = $("#nick").val()
			//SpecialEffectPlayers[application.lastSentNick]=localStorage.getItem("isActualUsingSpecialEffectsSkin")
			} catch (e) {}
	}
}
/* the click event (unused) */
function loadSpecialEffectSkin(_e: unknown){
	var skinPick = String($("#skin-url").val() || "");
	if (skinPick != ""){
		var shopEntitled = window.application && typeof window.application._lmCanUseSpecialEffect === "function"
			? window.application._lmCanUseSpecialEffect(skinPick)
			: ((String($("#nick").val() || "").includes('℄') && $("#clantag").val() == window.atob(window.clanTagLc)) || window.proLicenceUID ||
			(skinPick == "Byzantium" || skinPick == "LegendHeroes" || skinPick == "LegendClan" || skinPick == "HappyNewYear" || skinPick == "ThanksGivings" || skinPick == "ChristmasTree" || skinPick == "SantaHat" || skinPick == "Flag4July")
			|| window.tempAnimatedCoolArray.includes(skinPick));
		if (shopEntitled){
			try {
			toastr.info(lmT('shop.activated', [String($('#skin-url').val() || '').replace(/[&<>"']/g, function(c) { return  (({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}) as Record<string, string>)[c]; })]));
			for (var i = 0; i < $(".skins-wrapper").length; i++){
				if (($(".skins-wrapper")[i] as HTMLElement).style.display != "none"){
					for (var j = 0; j < document.getElementsByClassName("skins-wrapper")[i].children.length; j++)
						if (((document.getElementsByClassName("skins-wrapper")[i].children[j].children[0]) as HTMLImageElement).name ==$("#skin-url").val()){
							if (document.getElementsByClassName("skins-wrapper")[4].children[0]) document.getElementsByClassName("skins-wrapper")[4].children[0].remove()
							document.getElementsByClassName("skins-wrapper")[4].append(document.getElementsByClassName("skins-wrapper")[i].children[j])
						}
				}
			}
			/* Save storage in isolation so blocked/quota storage cannot abort applying locally or syncing over Agile */
			try { localStorage.setItem("isActualUsingSpecialEffectsSkin", String($("#skin-url").val() || "")); } catch (e) { }
			var picked = String($("#skin-url").val() || "");
			if (window.application && typeof window.application.setLocalSpecialEffect === "function") {
				window.application.setLocalSpecialEffect(picked);
			} else if (picked) {
				var fbNick = String($("#nick").val() || application.lastSentNick || "");
				if (application.lastSentNick == "") application.lastSentNick = fbNick;
				if (fbNick) SpecialEffectPlayers[fbNick] = picked;
			}
			} catch (e) {}
		}
		else{
			toastr.warning(lmT('shop.notPremium')).css("width", "350px");
		}
	}
	else{
		toastr.warning(lmT('shop.noEffect')).css("width", "350px");
	}
}
