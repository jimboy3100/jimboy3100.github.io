// @ts-check
/* Legend Mod — Config-Driven Potions Help Guide Modal.
 *
 * Exposes on LM.economy:
 *   showPotionsHelpModal(activeTabName)
 *
 * Backward-compat global: window.showPotionsHelpModal
 */
(function () {
    'use strict';
    if (window._lmPotionsHelpLoaded) return;
    window._lmPotionsHelpLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.economy present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { economy: window.LM.economy || {} });

    var _ur = window._lmUR || String;
    var _ue = window._lmUE || String;
    var _esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    /** @param {string} [activeTabName] 'howto', 'rewards' (default) or 'mystery' */
    function showPotionsHelpModal(activeTabName?: string) {
        if (!LM.theme || !LM.theme.getModalTheme || !LM.theme.getWalletBalances || !LM.ui || !LM.ui.createModalOverlay) throw new Error('potions-help.js: theme/modal-chrome.js loads first');
        var t = LM.theme.getModalTheme();
        var bal = LM.theme.getWalletBalances();
        var currentTab = activeTabName || 'rewards';

        var modal = LM.ui.createModalOverlay('lm-potions-help-modal', 1000000);

        /** @param {string} tab @returns {string} */
        function buildBodyContent(tab: string): string {
            if (tab === 'howto') {
                /** @param {string} key @param {unknown} fallback */
                var getHelp = function (key: string, fallback: unknown) {
                    return typeof window.getAgarHelpSetting === 'function'
                        ? window.getAgarHelpSetting(key, fallback) : fallback;
                };

                var minPosFFA = getHelp('potionsMinPositionFreeForAll', 10);
                var minTimeFFA = getHelp('potionsMinTimeFreeForAll', 20);

                window.AgarPotionHelpAnimationConfig = {
                    startingDelayInSecs:             Number(getHelp('startingDelayInSecs', 2)),
                    waveDurationInSecs:              Number(getHelp('waveDurationInSecs', 2)),
                    timeBetweenWaveAnimationsInSecs: Number(getHelp('timeBetweenWaveAnimationsInSecs', 2)),
                    timeAfterGlowAnimationsInSecs:   Number(getHelp('timeAfterGlowAnimationsInSecs', 1)),
                    timeAfterEatAnimationsInSecs:    Number(getHelp('timeAfterEatAnimationsInSecs', 2)),
                    skinToShowInPotionsHelpMenu:     String(getHelp('skinToShowInPotionsHelpMenu', '') || '')
                };

                return (
                    '<div style="display:flex;gap:16px;padding:10px;">' +
                        '<div style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:var(--lm-radius,6px);padding:16px;">' +
                            '<div style="font-weight:800;font-size:14px;color:' + t.mc + ';margin-bottom:12px;">🏆 ' + _ue('lmx.ui.lbWinPotions') + '</div>' +
                            '<div style="font-size:12px;color:' + t.tc + ';line-height:1.8;">' +
                                /* the text keeps its <b> markup; the two values are GameConfiguration (server) text */
                                '<div>' + _ur('lmx.ui.ruleFfa', [_esc(minPosFFA), _esc(minTimeFFA)]) + '</div>' +
                                '<div>' + _ur('lmx.ui.ruleTeams') + '</div>' +
                                '<div>' + _ur('lmx.ui.ruleBrRush') + '</div>' +
                            '</div>' +
                            '<div style="margin-top:14px;font-size:11px;color:#ffd700;font-weight:700;background:rgba(255,215,0,0.1);padding:8px;border-radius:var(--lm-radius,6px);">' +
                                '💡 ' + _ue('lmx.ui.rankHigher') +
                            '</div>' +
                        '</div>' +
                        '<div style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:var(--lm-radius,6px);padding:16px;text-align:center;display:flex;flex-direction:column;justify-content:space-between;">' +
                            '<div>' +
                                '<div style="font-weight:800;font-size:14px;color:' + t.mc + ';margin-bottom:12px;">🛍️ ' + _ue('lmx.ui.buyPremiumPotions') + '</div>' +
                                '<div style="font-size:12px;color:' + t.tc2 + ';margin-bottom:16px;">' + _ue('lmx.ui.premiumPotionsInfo') + '</div>' +
                            '</div>' +
                            '<button class="btn" onclick="document.getElementById(\'lm-potions-help-modal\').remove();if(window.openShop)window.openShop(\'potions\');" style="background:' + t.b2 + ';color:' + t.btc + ';font-weight:800;padding:10px;border-radius:var(--lm-radius,6px);border:none;cursor:pointer;">' +
                                _ue('lmx.ui.openShop') +
                            '</button>' +
                        '</div>' +
                    '</div>'
                );
            }

            if (tab === 'mystery') {
                return (
                    '<div style="display:flex;gap:16px;padding:10px;">' +
                        '<div style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:var(--lm-radius,6px);padding:16px;">' +
                            '<div style="font-weight:800;font-size:14px;color:#00e676;margin-bottom:8px;">🔓 ' + _ue('lmx.ui.unlockSkins') + '</div>' +
                            '<div style="font-size:12px;color:' + t.tc + ';line-height:1.6;">' + _ue('lmx.ui.unlockSkinsInfo') + '</div>' +
                        '</div>' +
                        '<div style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:var(--lm-radius,6px);padding:16px;">' +
                            '<div style="font-weight:800;font-size:14px;color:#ffd700;margin-bottom:8px;">⭐ ' + _ue('lmx.ui.upgradeSkins') + '</div>' +
                            '<div style="font-size:12px;color:' + t.tc + ';line-height:1.6;">' + _ue('lmx.ui.upgradeSkinsInfo') + '</div>' +
                            '<div style="margin-top:10px;font-size:11px;color:#00d3ff;font-weight:700;">✨ ' + _ue('lmx.ui.upgradedAnimations') + '</div>' +
                        '</div>' +
                    '</div>'
                );
            }

            /* a 'Visual - Potion Help' row (server JSON): the fields read here. window.PotionHelpConfig (that section)
             * and window.LMAgarGameConfiguration (the envelope, its gameConfig indexed only after the truthy check below)
             * are LmGcField on Window (config.d.ts) */
            interface LmPotionHelpRow { potionId?: string; minSpecialPieces?: string | number; coinText?: string; skinPieces?: string | number; [field: string]: unknown; }
            type LmPotionHelpEnvelope = { gameConfig: LmGcSections };
            var potionGc: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
            var rawItems: LmPotionHelpRow[] | null | undefined = (window.PotionHelpConfig && (window.PotionHelpConfig as LmPotionHelpRow[]).length) ? window.PotionHelpConfig :
                (potionGc['Visual - Potion Help'] ||
                 (window.LMAgarGameConfiguration && (window.LMAgarGameConfiguration as LmPotionHelpEnvelope).gameConfig && (window.LMAgarGameConfiguration as LmPotionHelpEnvelope).gameConfig['Visual - Potion Help']));

            var officialTiers = [
                { id: 'common',   name: _ue('lmx.ui.tierCommon'),   color: '#4caf50', skin: 'x1', spec: '', coins: '💰 +',    trophies: '🏆 x1' },
                { id: 'rare',     name: _ue('lmx.ui.tierRare'),     color: '#00d3ff', skin: 'x3', spec: '', coins: '💰 ++',   trophies: '🏆🏆 x2' },
                { id: 'exotic',   name: _ue('lmx.ui.tierExotic'),   color: '#e91e63', skin: 'x4', spec: _ue('lmx.ui.atLeastSpecial', ['1']), coins: '💰 +++',  trophies: '🏆🏆 x2' },
                { id: 'mystical', name: _ue('lmx.ui.tierMystical'), color: '#ffb300', skin: 'x6', spec: _ue('lmx.ui.atLeastSpecial', ['3']), coins: '💰 ++++', trophies: '🏆🏆🏆 x3' }
            ];

            /** @param {string} name @param {string} color @param {string} skinHtml @param {string} coinHtml @param {string} trophyHtml */
            var renderTierRow = function (name: string, color: string, skinHtml: string, coinHtml: string, trophyHtml: string) {
                return (
                    '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 16px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:var(--lm-radius,6px);">' +
                        '<div style="width:120px;display:flex;align-items:center;gap:8px;font-weight:800;color:' + color + ';font-size:13px;">🧪 ' + name + '</div>' +
                        '<div style="width:170px;text-align:center;font-weight:700;color:' + t.tc + ';font-size:12px;">' + skinHtml + '</div>' +
                        '<div style="width:90px;text-align:center;font-weight:800;color:#ffd700;font-size:12px;">' + coinHtml + '</div>' +
                        '<div style="width:90px;text-align:center;font-weight:800;color:#ff9800;font-size:12px;">' + trophyHtml + '</div>' +
                        '<div style="width:80px;text-align:right;font-size:11px;color:' + t.tc2 + ';font-weight:600;">' + _ue('lmx.ui.andMore') + '</div>' +
                    '</div>'
                );
            };

            var rowsHtml = '';
            if (rawItems && rawItems.length) {
                /** @type {Record<string, (typeof officialTiers)[number] | undefined>} */
                var tierMap: Record<string, (typeof officialTiers)[number] | undefined> = {
                    potion_common: officialTiers[0], common: officialTiers[0],
                    potion_rare: officialTiers[1],   rare: officialTiers[1],
                    potion_exotic: officialTiers[2], exotic: officialTiers[2],
                    potion_mystical: officialTiers[3], mystical: officialTiers[3]
                };
                for (var p = 0; p < rawItems.length; p++) {
                    var ph = rawItems[p];
                    var tObj = tierMap[(ph.potionId || '').toLowerCase()];
                    if (!tObj) continue;
                    var specText = (ph.minSpecialPieces && ph.minSpecialPieces !== '0')
                        ? ' <span style="font-size:10px;color:' + tObj.color + ';font-weight:800;">' + _ue('lmx.ui.atLeastSpecial', [ph.minSpecialPieces]) + '</span>' : '';
                    var coinVal = (ph.coinText && ph.coinText !== 'na') ? ('💰 ' + _esc(ph.coinText)) : tObj.coins;
                    var skinVal = (ph.skinPieces ? _esc(ph.skinPieces) : tObj.skin) + specText;
                    rowsHtml += renderTierRow(tObj.name, tObj.color, skinVal, coinVal, tObj.trophies);
                }
            }

            if (!rowsHtml) {
                for (var ot = 0; ot < officialTiers.length; ot++) {
                    var tier = officialTiers[ot];
                    var specHtml = tier.spec ? ' <span style="font-size:10px;color:' + tier.color + ';font-weight:800;">' + tier.spec + '</span>' : '';
                    rowsHtml += renderTierRow(tier.name, tier.color, tier.skin + specHtml, tier.coins, tier.trophies);
                }
            }

            return (
                '<div style="text-align:center;font-size:13px;font-weight:700;color:' + t.tc2 + ';margin-bottom:14px;">' + _ue('lmx.ui.potionRewardsIntro') + '</div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 16px;font-size:11px;font-weight:800;color:' + t.tc2 + ';text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">' +
                    '<div style="width:120px;">' + _ue('lmx.ui.colPotions') + '</div>' +
                    '<div style="width:170px;text-align:center;">' + _ue('lmx.ui.colSkinPieces') + '</div>' +
                    '<div style="width:90px;text-align:center;">' + _ue('lmx.ui.colCoins') + '</div>' +
                    '<div style="width:90px;text-align:center;">' + _ue('lmx.ui.colTrophies') + '</div>' +
                    '<div style="width:80px;text-align:right;"></div>' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div>'
            );
        }

        modal.innerHTML =
            '<div class="lm-modal-container" style="background:' + t.pc + ';width:640px;">' +
                '<div class="lm-modal-header" style="background:' + t.pc2 + ';padding:12px 20px;border-bottom:1px solid rgba(255,255,255,0.1);display:flex;align-items:center;justify-content:space-between;">' +
                    '<div style="display:flex;align-items:center;gap:12px;">' +
                        '<span style="font-size:18px;font-weight:900;color:' + t.mc + ';text-transform:uppercase;letter-spacing:1px;">' + _ue('help') + '</span>' +
                    '</div>' +
                    '<div style="display:flex;align-items:center;gap:10px;">' +
                        '<div style="background:rgba(0,211,255,0.15);border:1px solid #00d3ff;padding:4px 10px;border-radius:20px;font-size:12px;font-weight:800;color:#00d3ff;">🧬 ' + bal.dna.toLocaleString() + '</div>' +
                        '<div style="background:rgba(255,215,0,0.15);border:1px solid #ffd700;padding:4px 10px;border-radius:20px;font-size:12px;font-weight:800;color:#ffd700;">💰 ' + bal.coins.toLocaleString() + '</div>' +
                        '<button type="button" aria-label="' + _ue('close') + '" class="lm-modal-close" onclick="document.getElementById(\'lm-potions-help-modal\').remove();">&times;</button>' +
                    '</div>' +
                '</div>' +
                '<div style="display:flex;gap:10px;padding:12px 20px;background:rgba(0,0,0,0.2);border-bottom:1px solid rgba(255,255,255,0.05);justify-content:center;">' +
                    '<button id="lm-tab-howto" class="btn" style="flex:1;padding:8px;border-radius:var(--lm-radius,6px);font-weight:800;font-size:12px;cursor:pointer;border:2px solid ' + t.b2 + ';background:' + (currentTab === 'howto' ? t.b2 : 'transparent') + ';color:' + (currentTab === 'howto' ? t.btc : t.tc) + ';">' + _ue('lmx.ui.howToGetPotions') + '</button>' +
                    '<button id="lm-tab-rewards" class="btn" style="flex:1;padding:8px;border-radius:var(--lm-radius,6px);font-weight:800;font-size:12px;cursor:pointer;border:2px solid ' + t.b2 + ';background:' + (currentTab === 'rewards' ? t.b2 : 'transparent') + ';color:' + (currentTab === 'rewards' ? t.btc : t.tc) + ';">' + _ue('lmx.ui.rewards') + '</button>' +
                    '<button id="lm-tab-mystery" class="btn" style="flex:1;padding:8px;border-radius:var(--lm-radius,6px);font-weight:800;font-size:12px;cursor:pointer;border:2px solid ' + t.b2 + ';background:' + (currentTab === 'mystery' ? t.b2 : 'transparent') + ';color:' + (currentTab === 'mystery' ? t.btc : t.tc) + ';">' + _ue('lmx.ui.mysterySkins') + '</button>' +
                '</div>' +
                '<div id="lm-potions-help-body" class="lm-modal-body" style="padding:16px;">' + buildBodyContent(currentTab) + '</div>' +
                '<div style="padding:12px 20px;text-align:center;background:' + t.pc2 + ';border-top:1px solid rgba(255,255,255,0.1);">' +
                    '<button class="btn" onclick="document.getElementById(\'lm-potions-help-modal\').remove();" style="background:' + t.b1 + ';color:' + t.btc + ';font-weight:800;padding:8px 24px;border-radius:var(--lm-radius,6px);border:none;cursor:pointer;">' + _ue('close') + '</button>' +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);

        /** @param {string} newTab */
        function updateTabs(newTab: string) {
            $('#lm-potions-help-body').html(buildBodyContent(newTab));
            $('#lm-tab-howto').css({ background: newTab === 'howto' ? t.b2 : 'transparent', color: newTab === 'howto' ? t.btc : t.tc });
            $('#lm-tab-rewards').css({ background: newTab === 'rewards' ? t.b2 : 'transparent', color: newTab === 'rewards' ? t.btc : t.tc });
            $('#lm-tab-mystery').css({ background: newTab === 'mystery' ? t.b2 : 'transparent', color: newTab === 'mystery' ? t.btc : t.tc });
        }

        $('#lm-tab-howto').on('click', function () { updateTabs('howto'); });
        $('#lm-tab-rewards').on('click', function () { updateTabs('rewards'); });
        $('#lm-tab-mystery').on('click', function () { updateTabs('mystery'); });
    }

    LM.economy.showPotionsHelpModal = showPotionsHelpModal;
    window.showPotionsHelpModal = showPotionsHelpModal;
})();
