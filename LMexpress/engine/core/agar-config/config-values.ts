// @ts-check
/* config-values.js — GameConfiguration value parsing (the unavailable sentinel, booleans, league and RGBA colours, visual
 * league), the visual / settings scalar resolvers that share lmAgarScalarSetting and the visual source
 * normalizer. Moved unchanged from config-evaluators.js (#80 D3).
 */


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GAMECONFIGURATION VISUAL + CLIENT DEFAULT RESOLVERS
 * ═════════════════════════════════════════════════════════════════════════════
 */


/*
 * Only the literal GameConfiguration sentinel "undefined" is treated as
 * missing here.
 *
 * Do NOT globally treat "na" as missing because "na" is also used as a
 * meaningful configured visual/string value in several sections.
 */
window.isAgarUnavailableConfigValue =
    function (
        /** @type {unknown} */ value: unknown
    ) {
        if (
            value ===
                undefined ||
            value ===
                null
        ) {
            return true;
        }

        return (
            typeof value ===
                'string' &&
            value
                .trim()
                .toLowerCase() ===
                'undefined'
        );
    };


/*
 * Convert explicit Agar YES/NO fields.
 *
 * Anything else is returned as fallback rather than guessed.
 */
window.parseAgarConfigBoolean =
    function (
        /** @type {unknown} */ value: unknown,
        /** @type {unknown} */ fallback: unknown
    ) {
        if (
            value === true ||
            value === false
        ) {
            return value;
        }

        var normalized =
            String(
                value ===
                    undefined ||
                value ===
                    null
                    ? ''
                    : value
            )
                .trim()
                .toUpperCase();

        if (
            normalized ===
            'YES'
        ) {
            return true;
        }

        if (
            normalized ===
            'NO'
        ) {
            return false;
        }

        return fallback;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * COLOR DECODERS
 * ═════════════════════════════════════════════════════════════════════════════
 */


/*
 * Visual - Leagues uses values such as:
 *
 *      0xca8f0100
 *
 * Existing LM league colors and the visible RGB bytes show that the
 * first six digits are the configured league RGB value.
 *
 * Do NOT interpret the trailing league byte as alpha. Doing so would make
 * the configured tier outlines completely transparent.
 */
window.parseAgarLeagueColor =
    function (
        /** @type {unknown} */ value: unknown
    ) {
        var raw =
            value ===
                undefined ||
            value ===
                null
                ? ''
                : String(
                    value
                ).trim();

        if (
            !raw ||
            raw.toLowerCase() ===
                'na'
        ) {
            return {
                valid:
                    false,

                raw:
                    value,

                css:
                    null,

                r:
                    null,

                g:
                    null,

                b:
                    null
            };
        }

        var hex =
            raw
                .replace(
                    /^0x/i,
                    ''
                )
                .replace(
                    /^#/,
                    ''
                );

        /*
         * Leagues may contain RRGGBB or RRGGBB00-style values.
         */
        if (
            hex.length ===
            8
        ) {
            hex =
                hex.substring(
                    0,
                    6
                );
        }

        if (
            !/^[0-9a-fA-F]{6}$/
                .test(
                    hex
                )
        ) {
            return {
                valid:
                    false,

                raw:
                    value,

                css:
                    null,

                r:
                    null,

                g:
                    null,

                b:
                    null
            };
        }

        var colorInt =
            parseInt(
                hex,
                16
            );

        var r =
            (
                colorInt >>
                16
            ) &
            255;

        var g =
            (
                colorInt >>
                8
            ) &
            255;

        var b =
            colorInt &
            255;

        return {
            valid:
                true,

            raw:
                value,

            hex:
                hex
                    .toLowerCase(),

            css:
                '#' +
                hex
                    .toLowerCase(),

            r:
                r,

            g:
                g,

            b:
                b
        };
    };


/*
 * Visual - Minimap clearly uses RRGGBBAA:
 *
 *      0x00000040     black with partial alpha
 *      0xff000040     red with partial alpha
 *      0xff0000ff     red opaque
 *      0x00ff00ff     green opaque
 *
 * Reject unsupported lengths instead of truncating them.
 *
 * This intentionally means the current odd:
 *
 *      playerDotColor = 0xfffffffff
 *
 * remains raw/invalid rather than silently "fixed."
 */
window.parseAgarRgbaColor =
    function (
        /** @type {unknown} */ value: unknown
    ) {
        var raw =
            value ===
                undefined ||
            value ===
                null
                ? ''
                : String(
                    value
                ).trim();

        if (
            !raw ||
            raw.toLowerCase() ===
                'na'
        ) {
            return {
                valid:
                    false,

                raw:
                    value,

                css:
                    null
            };
        }

        var hex =
            raw
                .replace(
                    /^0x/i,
                    ''
                )
                .replace(
                    /^#/,
                    ''
                );

        if (
            !/^[0-9a-fA-F]+$/
                .test(
                    hex
                )
        ) {
            return {
                valid:
                    false,

                raw:
                    value,

                css:
                    null
            };
        }

        if (
            hex.length !==
                6 &&
            hex.length !==
                8
        ) {
            return {
                valid:
                    false,

                raw:
                    value,

                css:
                    null
            };
        }


        var r =
            parseInt(
                hex.substring(
                    0,
                    2
                ),
                16
            );

        var g =
            parseInt(
                hex.substring(
                    2,
                    4
                ),
                16
            );

        var b =
            parseInt(
                hex.substring(
                    4,
                    6
                ),
                16
            );

        var a =
            hex.length ===
                8
                ? (
                    parseInt(
                        hex.substring(
                            6,
                            8
                        ),
                        16
                    ) /
                    255
                )
                : 1;


        return {
            valid:
                true,

            raw:
                value,

            r:
                r,

            g:
                g,

            b:
                b,

            a:
                a,

            hex:
                hex
                    .toLowerCase(),

            css:
                (
                    a >=
                    0.999
                )
                    ? (
                        '#' +
                        hex.substring(
                            0,
                            6
                        )
                            .toLowerCase()
                    )
                    : (
                        'rgba(' +
                        r +
                        ',' +
                        g +
                        ',' +
                        b +
                        ',' +
                        Number(
                            a.toFixed(
                                4
                            )
                        ) +
                        ')'
                    )
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - LEAGUES
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarVisualLeague =
    function (
        /** @type {unknown} */ leagueName: unknown
    ) {
        var name =
            String(
                leagueName ||
                ''
            )
                .trim()
                .toLowerCase();

        if (!name) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        var row =
            index
                .visualLeagueByName[
                    name
                ] ||
            null;

        if (!row) {
            return null;
        }

        var parsed =
            window
                .parseAgarLeagueColor(
                    row.outlineColor
                );

        return {
            leagueName:
                row
                    .leagueName,

            localeTag:
                row
                    .localeTag ||
                null,

            icon:
                row
                    .icon ||
                null,

            isTiered:
                window
                    .parseAgarConfigBoolean(
                        row.isTiered,
                        false
                    ),

            outlineColor:
                parsed,

            css:
                parsed.valid
                    ? parsed.css
                    : null,

            raw:
                row
        };
    };


(function () {
/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - MINIMAP
 * ═════════════════════════════════════════════════════════════════════════════
 */
/* Shared lookup of scalar settings; gameplay and party have different contracts. */
/** @param {'visualMinimapSettingByKey' | 'helpSettingByKey' | 'userSettingByKey' | 'controlSettingByKey' | 'battleRoyaleSettingByKey' | 'leagueSettingByKey' | 'commSettingByKey'} section
 * @param {string} key @param {unknown} fallback */
function lmAgarScalarSetting(section: 'visualMinimapSettingByKey' | 'helpSettingByKey' | 'userSettingByKey' | 'controlSettingByKey' | 'battleRoyaleSettingByKey' | 'leagueSettingByKey' | 'commSettingByKey', key: string, fallback: unknown) {
    var index = window.getAgarConfigIndex();
    var map = index && index[section];
    if (!map) return fallback;
    var row = map[key];
    if (!row || window.isAgarUnavailableConfigValue(row.value)) return fallback;
    return row.value;
}

/** @param {string} key @param {unknown} fallback */
window.getAgarMinimapSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('visualMinimapSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - MINIMAP AGGREGATE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Returns all minimap visual settings as parsed RGBA color objects.
 *
 * Consumers should check .valid on each color before using .css.
 */
window.getAgarMinimapVisuals =
    function () {
        if (
            typeof window
                .getAgarMinimapSetting !==
                'function' ||
            typeof window
                .parseAgarRgbaColor !==
                'function'
        ) {
            return null;
        }


        function colorSetting(
            /** @type {string} */ key: string
        ) {
            var raw =
                window
                    .getAgarMinimapSetting(
                        key,
                        null
                    );

            if (
                raw === null ||
                raw === undefined
            ) {
                return {
                    valid:
                        false,

                    css:
                        null,

                    r: 0,
                    g: 0,
                    b: 0,
                    a: 0,

                    raw:
                        null
                };
            }

            var parsed =
                window
                    .parseAgarRgbaColor(
                        raw
                    );

            if (
                !parsed
            ) {
                return {
                    valid:
                        false,

                    css:
                        null,

                    r: 0,
                    g: 0,
                    b: 0,
                    a: 0,

                    raw:
                        raw
                };
            }

            parsed.raw =
                raw;

            return parsed;
        }


        return {
            minimapFillColor:
                colorSetting(
                    'minimapFillColor'
                ),

            minimapOutlineColor:
                colorSetting(
                    'minimapOutlineColor'
                ),

            dangerAreaFillColor:
                colorSetting(
                    'dangerAreaFillColor'
                ),

            dangerAreaOutlineColor:
                colorSetting(
                    'dangerAreaOutlineColor'
                ),

            safeAreaOutlineColor:
                colorSetting(
                    'safeAreaOutlineColor'
                ),

            playerDotColor:
                colorSetting(
                    'playerDotColor'
                ),

            playerDotRadius:
                Number(
                    window
                        .getAgarMinimapSetting(
                            'playerDotRadius',
                            3
                        )
                ) ||
                3
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * BATTLE ROYALE — OFFICIAL MINIMAP VISUALS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * IMPORTANT OWNERSHIP RULE:
 *
 *      World / arena BR rendering:
 *          Legend Mod theme/user settings remain authoritative.
 *
 *      Minimap BR rendering:
 *          "Visual - Minimap" is the correct static presentation source.
 *
 * We intentionally do NOT overwrite:
 *
 *      defaultSettings.dangerAreaColor
 *      defaultSettings.safeAreaColor
 *
 * because those are LM user/theme presentation preferences outside the
 * official minimap-specific visual configuration.
 */
window.getAgarBattleRoyaleMinimapStyle =
    function () {
        var visuals =
            typeof window
                .getAgarMinimapVisuals ===
                'function'
                ? window
                    .getAgarMinimapVisuals()
                : null;


        var lmDefaults =
            (
                typeof defaultSettings !==
                    'undefined' &&
                defaultSettings
            )
                ? defaultSettings
                : {};


        var dangerFill =
            (
                visuals &&
                visuals
                    .dangerAreaFillColor &&
                visuals
                    .dangerAreaFillColor
                    .valid
            )
                ? visuals
                    .dangerAreaFillColor
                : null;


        var dangerOutline =
            (
                visuals &&
                visuals
                    .dangerAreaOutlineColor &&
                visuals
                    .dangerAreaOutlineColor
                    .valid
            )
                ? visuals
                    .dangerAreaOutlineColor
                : null;


        var safeOutline =
            (
                visuals &&
                visuals
                    .safeAreaOutlineColor &&
                visuals
                    .safeAreaOutlineColor
                    .valid
            )
                ? visuals
                    .safeAreaOutlineColor
                : null;


        /*
         * parseAgarRgbaColor() already encodes the configured alpha into
         * its CSS result.
         *
         * Example:
         *
         *      0xff000040
         *
         * becomes approximately:
         *
         *      rgba(255,0,0,0.251)
         *
         * Therefore drawDangerArea() must use globalAlpha = 1 when the
         * configured RGBA value is used. Applying 0.25 again would make
         * the danger area ~6% opaque instead of ~25%.
         */
        var dangerFillCss =
            dangerFill
                ? dangerFill.css
                : (
                    lmDefaults
                        .dangerAreaColor ||
                    '#bf00aa'
                );


        var dangerFillAlpha =
            dangerFill
                ? 1
                : 0.25;


        var dangerOutlineCss =
            dangerOutline
                ? dangerOutline.css
                : (
                    lmDefaults
                        .dangerAreaColor ||
                    '#bf00aa'
                );


        var safeOutlineCss =
            safeOutline
                ? safeOutline.css
                : (
                    lmDefaults
                        .safeAreaColor ||
                    '#ffffff'
                );


        return {
            /*
             * Filled unsafe region outside the current BR circle.
             */
            dangerFillCss:
                dangerFillCss,

            dangerFillAlpha:
                dangerFillAlpha,


            /*
             * Solid border around the current unsafe/safe boundary.
             */
            dangerOutlineCss:
                dangerOutlineCss,


            /*
             * Dashed target/safe-area circle.
             */
            safeOutlineCss:
                safeOutlineCss,


            configured:
                !!(
                    dangerFill ||
                    dangerOutline ||
                    safeOutline
                ),


            rawDangerFill:
                dangerFill,

            rawDangerOutline:
                dangerOutline,

            rawSafeOutline:
                safeOutline,

            rawMinimapVisuals:
                visuals
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - POPUP PRIORITIES
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarPopupPriority =
    function (
        /** @type {unknown} */ popupId: unknown,
        /** @type {unknown} */ stateId: unknown
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        if (
            stateId !==
                undefined &&
            stateId !==
                null
        ) {
            var compositeKey =
                String(stateId) +
                ':' +
                String(popupId);

            var rows =
                index
                    .popupPriorityByCompositeKey[
                        compositeKey
                    ];

            return rows && rows.length
                ? rows[0]
                : null;
        }

        var byPopup =
            index
                .popupPrioritiesByPopupId[
                    String(popupId)
                ];

        return byPopup && byPopup.length
            ? byPopup[0]
            : null;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - HELP SETTINGS
 * ═════════════════════════════════════════════════════════════════════════════
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarHelpSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('helpSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - SPINE ANIMATIONS
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarSpineAnimations =
    function (
        /** @type {string} */ productId: string
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        return (
            index
                .spineAnimationsByProductId[
                    productId
                ] ||
            null
        );
    };


window.getAgarSpineAnimation =
    function (
        /** @type {string} */ productId: string,
        /** @type {string} */ action: string
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        var byProduct =
            index
                .spineAnimationByProductAndAction[
                    productId
                ];

        if (!byProduct) {
            return null;
        }

        return (
            byProduct[
                action
            ] ||
            null
        );
    };


window.getAgarSpineFile =
    function (
        /** @type {string} */ productId: string
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        return (
            index
                .spineFileByProductId[
                    productId
                ] ||
            null
        );
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - GAMEPLAY
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarGameplaySetting =
    function (
        /** @type {string} */ key: string,
        /** @type {string | undefined} */ mode: string | undefined
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .gameplaySettingByKey
        ) {
            return undefined;
        }

        var row =
            index
                .gameplaySettingByKey[
                    key
                ];

        if (!row) {
            return undefined;
        }

        if (
            mode &&
            row[mode] !==
                undefined
        ) {
            return row[mode];
        }

        return row;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GAMEPLAY MODE NORMALIZER
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Maps user-facing / internal mode names to the
 * Default Settings - Gameplay column keys.
 */
window.normalizeAgarGameplayConfigMode =
    function (
        /** @type {unknown} */ mode: unknown
    ) {
        if (
            !mode
        ) {
            return 'free_for_all';
        }

        var lower =
            String(
                mode
            )
                .trim()
                .toLowerCase()
                /* LM stores modes as ':ffa', ':teams', ':battleroyale' ... */
                .replace(/^:/, '');


        if (
            lower === 'ffa' ||
            lower === 'classic' ||
            lower === 'freeforall' ||
            lower === 'free for all'
        ) {
            return 'free_for_all';
        }

        if (
            lower === 'rush' ||
            lower === 'rushmode'
        ) {
            return 'rush_mode';
        }

        if (
            lower === 'br' ||
            lower === 'battleroyale' ||
            lower === 'battle royale'
        ) {
            return 'battle_royale';
        }

        if (
            lower === 'teamrush' ||
            lower === 'team_rush'
        ) {
            return 'team_rush';
        }

        return lower;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * CLIENT-SIDE GAMEPLAY CAPABILITY SNAPSHOT
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * For HUD hints / local prediction / UI only.
 *
 * Do NOT feed these values back into authoritative player/cell state.
 */
window.getAgarGameplayCapabilities =
    function (
        /** @type {unknown} */ mode: unknown
    ) {
        var effectiveMode =
            window
                .normalizeAgarGameplayConfigMode(
                    mode ||
                    (
                        window.LM &&
                        window.LM.gameMode
                    ) ||
                    (
                        window.legendmod &&
                        window.legendmod.gameMode
                    ) ||
                    ''
                );

        function configuredNumber(
            /** @type {string} */ key: string
        ) {
            var value =
                window
                    .getAgarGameplaySetting(
                        key,
                        effectiveMode
                    );

            if (
                value ===
                    null ||
                value ===
                    undefined
            ) {
                return null;
            }

            var number =
                Number(
                    value
                );

            return Number.isFinite(
                number
            )
                ? number
                : null;
        }


        return {
            mode:
                effectiveMode,

            baseMass:
                configuredNumber(
                    'baseMass'
                ),

            minMassToShoot:
                configuredNumber(
                    'minMassToShoot'
                ),

            minMassToSplit:
                configuredNumber(
                    'minMassToSplit'
                ),

            maxPlayerCells:
                configuredNumber(
                    'maxPlayerCells'
                ),

            timeToSendDirection:
                configuredNumber(
                    'timeToSendDirection'
                ),

            angleToSendDirection:
                configuredNumber(
                    'angleToSendDirection'
                ),

            levelLock:
                configuredNumber(
                    'levelLock'
                ),

            respawnTimer:
                configuredNumber(
                    'respawnTimer'
                ),

            gameTimeMins:
                configuredNumber(
                    'gameTimeMins'
                ),

            pressurePeriod:
                configuredNumber(
                    'pressurePeriod'
                ),

            stressPeriod:
                configuredNumber(
                    'stressPeriod'
                ),

            timeBeforeStartSecs:
                configuredNumber(
                    'timeBeforeStartSecs'
                ),

            zoomMultiplier:
                configuredNumber(
                    'zoomMultiplier'
                ),

            mysterySkinGlowInterval:
                configuredNumber(
                    'mysterySkinGlowInterval'
                ),

            mysterySkinEatInterval:
                configuredNumber(
                    'mysterySkinEatInterval'
                ),

            mysterySkinAnimationFramesToSkip:
                configuredNumber(
                    'mysterySkinAnimationFramesToSkip'
                ),

            spineTextureCacheCapacity:
                configuredNumber(
                    'spineTextureCacheCapacity'
                )
        };
    };


/*
 * Convenience helpers for UI prediction.
 *
 * They answer:
 *
 *      "According to the currently loaded client configuration,
 *       would this mass normally satisfy the configured threshold?"
 *
 * They DO NOT authorize an action and they do not replace the server.
 */
window.canAgarConfigShootMass =
    function (
        /** @type {unknown} */ mass: unknown,
        /** @type {unknown} */ mode: unknown
    ) {
        var threshold =
            window
                .getAgarGameplayCapabilities(
                    mode
                )
                .minMassToShoot;

        if (
            threshold ===
                null
        ) {
            return null;
        }

        var currentMass =
            Number(
                mass
            );

        if (
            !Number.isFinite(
                currentMass
            )
        ) {
            return null;
        }

        return (
            currentMass >=
            threshold
        );
    };


window.canAgarConfigSplitMass =
    function (
        /** @type {unknown} */ mass: unknown,
        /** @type {unknown} */ mode: unknown
    ) {
        var threshold =
            window
                .getAgarGameplayCapabilities(
                    mode
                )
                .minMassToSplit;

        if (
            threshold ===
                null
        ) {
            return null;
        }

        var currentMass =
            Number(
                mass
            );

        if (
            !Number.isFinite(
                currentMass
            )
        ) {
            return null;
        }

        return (
            currentMass >=
            threshold
        );
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - USER
 * ═════════════════════════════════════════════════════════════════════════════
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarUserSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('userSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - CONTROLS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * IMPORTANT: these must NOT blindly replace desktop LM control settings.
 * They are advisory / initial defaults from the server configuration.
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarControlSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('controlSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - BATTLE R.
 * ═════════════════════════════════════════════════════════════════════════════
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarBattleRoyaleSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('battleRoyaleSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - LEAGUES
 * ═════════════════════════════════════════════════════════════════════════════
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarLeagueDefaultSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('leagueSettingByKey', key, fallback);
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - COMM.
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Metadata only. LM does NOT turn WebSocket into fake UDP.
 */
/** @param {string} key @param {unknown} fallback */
window.getAgarCommSetting = function (key: string, fallback: unknown) {
    return lmAgarScalarSetting('commSettingByKey', key, fallback);
};
})();


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GENERIC AGAR PRODUCT / VISUAL / SKIN CONFIGURATION RESOLVERS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * These are READ-ONLY configuration resolvers.
 *
 * They do NOT:
 *
 *      - buy products
 *      - credit wallet products
 *      - equip skins
 *      - decide experiment assignments
 *      - override live wallet state
 *
 * GameConfiguration supplies metadata.
 * Live Agar.io state/server responses remain authoritative.
 */


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * VISUAL SOURCE NORMALIZER
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * VisualProductVO.visualSource can be represented by a source object.
 *
 * Preserve the original raw value but expose the actual source string when
 * available.
 */
window.getAgarVisualSourceValue =
    function (
        /** @type {{ visualSource?: string | { source?: unknown } | null } | null | undefined} */ visualProduct: { visualSource?: string | { source?: unknown } | null } | null | undefined
    ) {
        if (!visualProduct) {
            return '';
        }

        var source =
            visualProduct
                .visualSource;


        if (
            typeof source ===
            'string'
        ) {
            return source;
        }


        if (
            source &&
            typeof source ===
                'object' &&
            typeof source.source ===
                'string'
        ) {
            return source.source;
        }


        return '';
    };

window._lmCore_config_values = true;
