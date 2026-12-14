// @ts-check
//v0.13c

/* review 7650841371 SHOP-F01: the Shop button's request (BeforeLegendmodShop, shop-loader.js) marks its tag
 * data-lm-req and keeps data-lm-loading until the tag's load. A run whose request already ended (timed out or
 * failed: the mark is gone and the tag is out of the page; or a newer click replaced the tag) builds nothing,
 * so a late download never opens a window nor replaces a newer one. Any other tag (an older loader) builds the
 * window as before */
var _lmShopReqTag = document.currentScript;
if (!(_lmShopReqTag && _lmShopReqTag.id === 'lm-shop-script' && _lmShopReqTag.hasAttribute('data-lm-req') &&
	(!_lmShopReqTag.isConnected || _lmShopReqTag.getAttribute('data-lm-loading') !== '1'))) {

	window.tempModeratorSkin=""
		if (String($("#nick").val() || "").includes('℄')){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="LegendHeroes" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="LegendClan" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan2.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="AbsolutVodka" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsAbsolutVodka.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Chemistry" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsChemistry.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Japan" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJapan.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Japan2" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJapan2.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Kebab" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsKebab.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Meditation" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMeditation.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Splash" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSplash.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="PanicAtDisco" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPanicAtDisco.png"></div>'
	}
	if (typeof ProLicenceUsersTable !== "undefined" && /** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID]){
		//localStorage.setItem("ProLicenceUsersreason", ProLicenceUsersTable.ProLicenceUsers[window.agarioUID].reason);
		if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Moderator"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Moderator" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsModerator.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Ddev" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsDdev.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "LMauthor"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="RedArrow" data-original="https://www.legendmod.ml/LMexpress/assets/icons/drawCommander5.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="WhiteArrow" data-original="https://www.legendmod.ml/LMexpress/assets/icons/drawCommander5.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="BabyBoss" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBabyBoss.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Gladiator" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsGladiator.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero1" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero1.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero2" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero2.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Key" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsKey.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="MetalOfHonor" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMetalOfHonor.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="PeaceMaker" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPeaceMaker.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Survivor" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSurvivor.png"></div>'
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Tiger" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsTiger.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Hano"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="BabyBoss" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBabyBoss.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Junky"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Survivor" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSurvivor.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Hilde"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="PeaceMaker" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPeaceMaker.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Dabous"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Tiger" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsTiger.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Shiro"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Shiro" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsShiro.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "WinnerPrizeAccountAge"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero1" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero1.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "WinnerPrizeQuestsCompleted"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Key" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsKey.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "WinnerPrizeLongestTimeAlive"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "WinnerPrizeMassDisputeOverPrizes"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="Hero2" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHero2.png"></div>'
		}
		else if (/** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "WinnerPrizeMassConsumedMassCellsEaten"){
			window.tempModeratorSkin += '<div class="skin-box"><img class="lazy" name="MetalOfHonor" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMetalOfHonor.png"></div>'
		}
	}
	window.tempAnimatedCool=""
	/* #209 SHOP-R10: the free animated list is made again on every open (it grew by the whole list on
	 * each open); animatedskins also holds the players' running animations under their nicks (their
	 * id is the effect's, not the key): only the definitions (id === key) are catalogue entries */
	var _lmFreeAnimated: string[] = [];
	/* review 7644274748 R4: no definitions yet (or none at all): the list stays as it is instead of being emptied */
	var _lmAnimDefs = !!animatedskins && Object.keys(animatedskins).length > 0;
	if (_lmAnimDefs){
		Object.keys(animatedskins).forEach(function(key) {
			/* animatedskins[key] is null for a skin the shop turned off: the first test skips it, the casts below rely on it */
			if (animatedskins[key] && /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id === key && Array.isArray(/** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames) && /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames[0] && /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames[0].id){
				if (/** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id=="Only_For_Shiro" || /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id=="Only_For_Shiro_1" || /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id=="Only_For_Shiro_2"){
					if (typeof ProLicenceUsersTable !== "undefined" && /** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID] && /** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "Shiro"){
						window.tempAnimatedCool += '<div class="skin-box"><img class="lazy" name="' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id + '" data-original="https://i.imgur.com/' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames[0].id + '.png"></div>'
					}
				}
				else if (/** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id=="Just_Watch_Pro"){
					if (typeof ProLicenceUsersTable !== "undefined" && /** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID] && /** @type {LmProLicenceUsers} */ ((ProLicenceUsersTable.ProLicenceUsers) as LmProLicenceUsers)[window.agarioUID].reason == "LMauthor"){
						window.tempAnimatedCool += '<div class="skin-box"><img class="lazy" name="' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id + '" data-original="https://i.imgur.com/' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames[0].id + '.png"></div>'
					}
				}
				else{
					window.tempAnimatedCool += '<div class="skin-box"><img class="lazy" name="' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).id + '" data-original="https://i.imgur.com/' + /** @type {LmAnimatedSkin} */ ((animatedskins[key]) as LmAnimatedSkin).frames[0].id + '.png"></div>'
					if (_lmFreeAnimated.indexOf(key) < 0) _lmFreeAnimated.push(key)
				}
			}
		});
	}
	/* the same array object (app-ppv7.js and team-panels.js read it for the free animated effects) */
	if (_lmAnimDefs) {
		window.tempAnimatedCoolArray.length = 0;
		Array.prototype.push.apply(window.tempAnimatedCoolArray, _lmFreeAnimated);
	}
	window.freeSkinCelebrationDays=""
	if (window.celebrationDay=="LcDay"){
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="LegendHeroes" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan.png"></div>'
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="LegendClan" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsLegendclan2.png"></div>'
	}
	else if (window.celebrationDay=="NewYear"){
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="HappyNewYear" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHappyNewYear.png"></div>'
	}
	else if (window.celebrationDay=="ThanksGiving"){
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="ThanksGivings" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsThanksGivings.png"></div>'
	}
	else if (window.celebrationDay=="Christmas"){
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="ChristmasTree" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsChristmasTree.png"></div>'
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="SantaHat" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSantaHat.png"></div>'
	}
	else if (window.celebrationDay=="4July"){
		window.freeSkinCelebrationDays += '<div class="skin-box"><img class="lazy" name="Flag4July" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsUSAFlag4July.png"></div>'
	}

            /* shopscript.js tells its own window from a newer one by this */
            var _lmShopThisOpen = window._lmShopOpenId = (window._lmShopOpenId || 0) + 1;
            /* the window open before closes through its own path (only what it added goes) */
            /* review 7650841371 SHOP-F02: before shopscript.js ever loaded, the window is told it goes (its open
             * takes its Esc listener off and gives the focus back at once) and then removed */
            if (typeof window._lmShopClose === 'function') window._lmShopClose();
            else {
                var _lmShopOld = document.getElementById('LMShop');
                if (_lmShopOld) {
                    try { _lmShopOld.dispatchEvent(new Event('lm-shop-close')); } catch (e) { console.warn('[LM SHOP] close:', e); }
                    $(_lmShopOld).remove();
                }
            }
            /* the windows' shared look (ui-kit: --lm-w-bg, --lm-w-head, --lm-w-*) */
            if (typeof window.lmUiKit === 'function') { try { window.lmUiKit(); } catch (e) { console.warn('[LM SHOP] ui kit:', e); } }
            /* #209 SHOP-R05: a window of its own on <body>, not inside the menu (#overlays): it hid with
             * the menu. Its backdrop is its own (inside it), no other window's is touched */
            $('body').append('<div class="modal fade in" id="LMShop" data-lm-open="' + _lmShopThisOpen + '" role="dialog" aria-modal="true" aria-labelledby="lm-shop-title" style="display: block;">' +
				'<link rel="stylesheet" type="text/css" href="https://www.legendmod.ml/LMexpress/css/specialeffects.css?v=' + encodeURIComponent(String(window.OgVer || '')) + '">' +
				'<style>' +
				/* #209 SHOP-R01: the windows' theme (ui-kit, modal-chrome): Themes' menu picture over the panel
				 * colour, the fading header, the theme's text, buttons, corners, font scale and scrollbars */
				'#LMShop .modal-content { background: var(--lm-w-bg, var(--lm-pc,#00243e)) !important; color: var(--lm-tc,#fff) !important; font-size: var(--lm-w-fs,12px); }' +
				'#LMShop .modal-header { min-height: 0 !important; padding: 10px 52px 8px !important; text-align: center !important; background: var(--lm-w-head, linear-gradient(180deg, var(--lm-pc2,#002f52) 0%, transparent 100%)) !important; color: var(--lm-tc,#fff) !important; border-bottom: 1px solid var(--lm-w-sep, var(--lm-pc2,#002f52)) !important; position: relative !important; }' +
				'#LMShop .modal-title { color: var(--lm-w-acc, var(--lm-mc,#01d9cc)) !important; font-size: var(--lm-w-title,14px) !important; font-weight: 700 !important; letter-spacing: 1px !important; text-transform: uppercase !important; line-height: 1.4 !important; margin: 0 !important; }' +
				'#LMShop .modal-header .close { position: absolute !important; top: 6px !important; right: 10px !important; float: none !important; margin: 0 !important; padding: 0 !important; min-width: var(--lm-w-ctl,28px) !important; min-height: var(--lm-w-ctl,28px) !important; display: flex !important; align-items: center !important; justify-content: center !important; border-radius: var(--lm-radius-s,4px) !important; background: var(--lm-w-btn, rgba(255,255,255,.05)) !important; color: var(--lm-tc2,#8096a7) !important; opacity: 1 !important; text-shadow: none !important; font-size: 18px !important; line-height: 1 !important; cursor: pointer !important; border: none !important; }' +
				'#LMShop .modal-header .close:hover { color: var(--lm-tc,#fff) !important; background: var(--lm-w-btn-h, rgba(255,255,255,.12)) !important; }' +
				/* #209 SHOP-R13: the categories and the buttons stay at the top while the catalogue scrolls */
				'#LMShop #navbar { position: sticky !important; top: 0 !important; width: 100% !important; height: auto !important; margin: 0 !important; padding: 8px 12px !important; background: var(--lm-w-surface, var(--lm-pc,#00243e)) !important; border-bottom: 1px solid var(--lm-w-sep, var(--lm-pc2,#002f52)) !important; z-index: 2 !important; }' +
				'#LMShop #nav ul { margin: 0 !important; padding: 0 !important; float: none !important; display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: var(--lm-w-gap,6px) !important; }' +
				'#LMShop #nav ul li { float: none !important; margin: 0 !important; list-style: none !important; }' +
				'#LMShop #nav a, #LMShop #nav button { display: inline-block !important; margin-top: 0 !important; padding: 5px 12px !important; font-size: var(--lm-w-fs,12px) !important; line-height: 1.4 !important; border-radius: var(--lm-radius-s,4px) !important; font-weight: 700 !important; text-decoration: none !important; cursor: pointer !important; color: var(--lm-tc2,#8096a7) !important; border: 1px solid var(--lm-w-sep, var(--lm-pc2,#002f52)) !important; background: var(--lm-w-btn, rgba(255,255,255,.05)) !important; }' +
				'#LMShop #nav a:hover { color: var(--lm-w-acc, var(--lm-mc,#01d9cc)) !important; border-color: var(--lm-w-acc, var(--lm-mc,#01d9cc)) !important; }' +
				'#LMShop #nav a.active { color: var(--lm-btn-tc,#fff) !important; background: var(--lm-btn1,#018cf6) !important; border-color: var(--lm-btn1,#018cf6) !important; }' +
				'#LMShop #nav #UseEffect { color: var(--lm-btn-tc,#fff) !important; background: var(--lm-btn2,#00b9e8) !important; border-color: var(--lm-btn2,#00b9e8) !important; }' +
				'#LMShop #nav #UseEffect2 { color: var(--lm-btn-tc,#fff) !important; background: var(--lm-btn4,#bf00aa) !important; border-color: var(--lm-btn4,#bf00aa) !important; }' +
				'#LMShop #nav #UseEffect:hover:not(:disabled), #LMShop #nav #UseEffect2:hover:not(:disabled) { filter: brightness(1.12); }' +
				/* #209 SHOP-R14: nothing to do: the button says so */
				'#LMShop #nav button:disabled { opacity: .45 !important; cursor: default !important; filter: none !important; }' +
				'#LMShop #skin-url { margin-top: 0 !important; height: var(--lm-w-ctl,28px) !important; font-size: var(--lm-w-fs,12px) !important; padding: 4px 8px !important; width: 140px !important; border-radius: var(--lm-radius-s,4px) !important; background: var(--lm-w-field, rgba(0,0,0,.25)) !important; color: var(--lm-tc,#fff) !important; border: 1px solid var(--lm-w-sep, var(--lm-pc2,#002f52)) !important; }' +
				'#LMShop #skin-url::placeholder { color: var(--lm-tc2,#8096a7) !important; }' +
				'</style>' +
				/* its own backdrop class: the native Shop's close and the phone stylesheet act on .modal-backdrop (review R6) */
				'<div class="lm-shop-backdrop" style="position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 1040; background: #000; opacity: .5;"></div>' +
				'<div class="modal-dialog" style="position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 900px; max-width: calc(100vw - 16px); max-height: 85vh; margin: 0; z-index: 1050;">' +
                '<div class="modal-content lm-modal-container lm-w" style="overflow: hidden; position: relative; z-index: 1051; max-height: 85vh; display: flex; flex-direction: column;">' +
                '<div id="CloseLMShop2" class="modal-header">' +
                '<button id="CloseLMShop" type="button" class="close" title="Close" data-i18n-title="shop.close" aria-label="Close" data-i18n-aria-label="shop.close"><span aria-hidden="true">&times;</span></button>' +
                '<h4 class="modal-title" id="lm-shop-title"><i class="fa fa-shopping-cart" aria-hidden="true"></i> <span data-i18n="shop.title">Shop</span></h4>' +
                '</div>' +

				'<div id="LMShop3" style="overflow-y: auto; max-height: 70vh;">' +

        '<div id="customskins">' +
    '<div id="navbar">' +
        '<div id="nav">' +
            '<ul>' +

                '<li><a href="#imgur" class="active" aria-controls="imgur" aria-current="true" data-i18n="shop.premium">Premium</a></li>' +
				'<li><a href="#lowres" aria-controls="lowres" data-i18n="shop.watermarks">WaterMarks</a></li>' +
				'<li><a href="#animatedLikeGif" aria-controls="animatedLikeGif" data-i18n="shop.animatedFree">Animated-Free</a></li>' +
				'<li><a href="#free" aria-controls="free" data-i18n="shop.free">Free</a></li>' +
				'<li><a href="#vanillaskins" aria-controls="vanillaskins" data-i18n="shop.inUse">In Use</a></li>' +
                '<li><input type="text" id="skin-url" placeholder="Special Skin Effect" data-i18n-placeholder="shop.effect" aria-label="Special Skin Effect" data-i18n-aria-label="shop.effect" readonly></li>' +
		'<li><button type="button" id="UseEffect" data-i18n="shop.use" disabled>Use</button></li>' +
		'<li><button type="button" id="UseEffect2" data-i18n="shop.stop" disabled>Stop</button></li>' +
		    '</ul>' +
        '</div>' +
    '</div>' +

    '<div id="imgur" class="skins-wrapper" data-lm-cat="premium">' +
		'<div class="skin-box"><img class="lazy" name="Hat" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHat3.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="ChristmasHat" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsChristmasHat.png"></div>' +
        '<div class="skin-box"><img class="lazy" name="JellyFish" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsJellyFish.png"></div>' +
        '<div class="skin-box"><img class="lazy" name="King" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsCrown.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="Smoke" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSmoke.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="USA" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsUSA.png"></div>' +
        '<div class="skin-box"><img class="lazy" name="Sword" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSword.png"></div>' +
        '<div class="skin-box"><img class="lazy" name="Mask" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMask.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="Heart" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsHeart.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="Vip" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsVip.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="Youtube" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsYoutube.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="SunGlasses" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsSunGlasses.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="Bird" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBird.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="Butterfly" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsButterfly.png"></div>' +
	    '<div class="skin-box"><img class="lazy" name="Mouse" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsMouse.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="Turtle" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsTurtle.png"></div>' +
		'<div class="skin-box"><img class="lazy" name="Coffee" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsCoffee.png"></div>' +
		window.tempModeratorSkin +
   '</div>' +
	        '<div id="lowres" class="skins-wrapper" data-lm-cat="watermarks">' +
			//'<div class="skin-box"><img class="lazy" name="Byzantium" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsByzantium.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Close" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsClose.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Earth" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEarth.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="FootStep" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFootStep.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Forward" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsForward.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Forever" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Forever2" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever2.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Forever3" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsFriendsForever3.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Police" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPolice.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Police2" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsPolice2.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Unrest" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsUnrest.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Eagle" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEagle.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="BobMarley" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsBobMarley.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="Einstein" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsEinstein.png"></div>' +
			'<div class="skin-box"><img class="lazy" name="DeadTable" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsDeadTable.png"></div>' +
	'</div>' +
	        '<div id="animatedLikeGif" class="skins-wrapper" data-lm-cat="animated">' +
			window.tempAnimatedCool	+
	'</div>' +
	        '<div id="free" class="skins-wrapper" data-lm-cat="free">' +
			'<div class="skin-box"><img class="lazy" name="Byzantium" data-original="https://www.legendmod.ml/LMexpress/assets/icons/iconSpecialSkinEffectsByzantium.png"></div>' +
			window.freeSkinCelebrationDays +
	'</div>' +
        '<div id="vanillaskins" class="skins-wrapper" data-lm-inuse="1" aria-live="polite">' +
	'</div>' +
	'</div>' +
                '</div>' +
                '</div>' +
                '</div>' +
                '</div>');
			if (window.LMi18n) window.LMi18n.apply(document.getElementById("LMShop"));
			/* #209 SHOP-R04: the window works as soon as its script is there (no fixed wait); the script
			 * is loaded once by the one feature loader, an open that is no longer the newest is ignored,
			 * a failed load is tried again on the next open and the window can still be closed */
			/* the one close path (shopscript.js), also while its script is still loading or failed */
			/* review 7644274748 R1/R2: from the moment the window is in the page (its script may still be loading), per open
			 * (openId: this open's number, not the shared var a later run of this file changes): the keys pressed in it stay
			 * in it (the game's document handler never sees them; keyup passes, so a held game key is released), its taps
			 * and wheel too (the windows' shield), and Esc closes it before the game's handler opens the menu (capture on
			 * window, also from the read-only name field). A failed load closes the window it left inert. */
			(function (openId: number) {
				var el = document.getElementById('LMShop');
				if (!el) return;
				var shopEl: HTMLElement & { _lmEsc?: boolean } = el;
				/* #209 review 7657326433 SHOP-F07: the window closes on Esc from its insertion, so the window stack
				 * (winstack.js escFor, also the shared Tab trap's arbiter) counts it in front of an older window while
				 * shopscript.js is still loading: before, only shopscript.js set the flag, and the older window took
				 * the Esc and the Tab of the newly opened Shop */
				shopEl._lmEsc = true;
				/* review 7650841371 SHOP-F02/F03: the element that had the focus before this open (the Shop button) */
				var act = document.activeElement as HTMLElement | null;
				var back = act && act !== document.body && !shopEl.contains(act) ? act : null;
				/* #209 browser check: a pointer click on the Shop button leaves no focus (every .btn blurs on mouseup,
				 * app-ui-bindings.js), so the focus went back to the page. A request of the Shop button's loader (its
				 * tag, BeforeLegendmodShop) made with the focus nowhere has that button as its opener; release() still
				 * gives it the focus only while it is in the page and shown */
				if (!back && (!act || act === document.body) && _lmShopReqTag && _lmShopReqTag.id === 'lm-shop-script' && _lmShopReqTag.hasAttribute('data-lm-req')) back = document.getElementById('LegendmodShop');
				/* this open's own cleanup, once, on every way the window goes (its close, a newer open, a failed
				 * load, shopscript.js's close): its Esc listener goes at once (no key needed) and the focus goes back */
				var released = false;
				/* this open's Tab trap (set below, once the window's listeners are in) */
				var untrap: (() => void) | null = null;
				var release = function () {
					if (released) return;
					released = true;
					window.removeEventListener('keydown', onEsc, true);
					if (untrap) { untrap(); untrap = null; }
					/* #209 review 7657326433 SHOP-F08: only while the focus is still this window's (in it, or nowhere) and no
					 * other window is in front of it: a late failure or close under another dialog leaves that dialog's
					 * focus alone; an opener that is gone or hidden gets nothing */
					var at = document.activeElement;
					var ownsFocus = !at || at === document.body || shopEl.contains(at);
					var ws = window.LMWinStack;
					var inFront = !shopEl.isConnected || !ws || typeof ws.escFor !== 'function' || ws.escFor(shopEl);
					if (ownsFocus && inFront && back && back.isConnected && back.getClientRects().length > 0 && typeof back.focus === 'function') { try { back.focus(); } catch (e) { console.warn('[LM SHOP] focus:', e); } }
				};
				var close = function () {
					if (typeof window._lmShopClose === 'function') window._lmShopClose();
					else { release(); $(shopEl).remove(); }
				};
				var onEsc = function (e: KeyboardEvent) {
					if (!shopEl.isConnected) { window.removeEventListener('keydown', onEsc, true); return; }
					var ws = window.LMWinStack;
					/* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
					if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27)) return;
					if (ws && typeof ws.escFor === 'function' && !ws.escFor(shopEl, e)) return;
					e.preventDefault();
					e.stopPropagation();
					close();
				};
				window.addEventListener('keydown', onEsc, true);
				/* the close path (shopscript.js) tells its window it is going */
				shopEl.addEventListener('lm-shop-close', release);
				shopEl.addEventListener('keydown', function (e: KeyboardEvent) { e.stopPropagation(); });
				if (window.LM && window.LM.ui && typeof window.LM.ui.shield === 'function') window.LM.ui.shield(shopEl);
				$('#CloseLMShop').on('click', function (e: Event) {
					e.preventDefault();
					close();
				});
				/* review 7650841371 SHOP-F03: the focus goes into the window when it is inserted (not once its script
				 * loaded), so the keys pressed meanwhile stay in it and never reach the game */
				var focusTo = shopEl.querySelector('#CloseLMShop') as HTMLElement | null;
				/* #209 review SHOP-F03: Tab / Shift+Tab stay in the window while it is in front (the shared modal trap,
				 * modal-chrome.js LM.ui.trapFocus), from its insertion; release() takes it off on every way the window goes */
				var trapBox = (shopEl.querySelector('.modal-content') as HTMLElement | null) || shopEl;
				untrap = window.LM && window.LM.ui && typeof window.LM.ui.trapFocus === 'function' ? window.LM.ui.trapFocus(trapBox, shopEl) : null;
				if (focusTo && typeof focusTo.focus === 'function') { try { focusTo.focus({ preventScroll: true }); } catch (e) { console.warn('[LM SHOP] focus:', e); } }
				var L = window._lmLoader;
				var url = 'https://www.legendmod.ml/LMexpress/shop/shopscript.js?v=' + encodeURIComponent(String(window.OgVer || ''));
				var p = L && typeof L.load === 'function' ? L.load('lmShopScript', url) : Promise.reject(new Error('[LM SHOP] no feature loader'));
				var current = function () { return shopEl.isConnected && openId === window._lmShopOpenId; };
				p.then(function () {
					if (current() && typeof window._lmShopInit === 'function') window._lmShopInit(openId);
				}, function (err) {
					console.warn('[LM SHOP] shopscript.js:', err);
					/* the next open tries again (the loader does not keep a failure) */
					if (!current()) return;
					if (window.toastr) toastr.error(lmT('lmx.ex.shopLoadFailed'));
					release();
					$(shopEl).remove();
				});
			})(_lmShopThisOpen);
}
//$(".modal-dialog").draggable()
