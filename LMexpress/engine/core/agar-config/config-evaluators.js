// @ts-check
/* config-evaluators.js — GameConfiguration color, visual, product, rush boost, and VIP evaluators.
 * Extracted from LMexpress/engine/ogario.v4.js (L14880-L18761).
 */


/*
 * Lazy accessor.
 */
window.getAgarConfigIndex =
    function () {
        /*
         * The index belongs to one GameConfiguration object. The shop's version
         * picker replaces window.GameConfiguration directly, and an index built
         * before any config loaded is empty: rebuild (and re-derive the config
         * globals) when the object changes, and never cache an empty index.
         */
        var gc =
            window.GameConfiguration ||
            window.LMAgarGameConfiguration ||
            window.LMGameConfiguration ||
            null;

        if (
            window._agarConfigIndex &&
            gc &&
            window._agarConfigIndexSource === gc
        ) {
            return window._agarConfigIndex;
        }

        if (
            gc &&
            gc.gameConfig &&
            window._lmGameConfigInitSource !== gc &&
            /* An init that threw for this object would throw again on every
             * lookup: only the ready hooks or a new config object retry it. */
            window._lmGameConfigInitFailed !== gc
        ) {
            _initGameConfigSections(gc);
        }

        var index =
            window._agarConfigIndexSource === gc &&
            window._agarConfigIndex
                ? window._agarConfigIndex
                : window.rebuildAgarConfigIndex();

        window._agarConfigIndexSource = gc;
        if (!gc) {
            window._agarConfigIndex = null;
        }
        return index;
    };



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
        /** @type {unknown} */ value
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
        /** @type {unknown} */ value,
        /** @type {unknown} */ fallback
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
        /** @type {unknown} */ value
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
        /** @type {unknown} */ value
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
        /** @type {unknown} */ leagueName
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


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - MINIMAP
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarMinimapSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .visualMinimapSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .visualMinimapSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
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
            /** @type {string} */ key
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
        /** @type {unknown} */ popupId,
        /** @type {unknown} */ stateId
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
window.getAgarHelpSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .helpSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .helpSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VISUAL - SPINE ANIMATIONS
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarSpineAnimations =
    function (
        /** @type {string} */ productId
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
        /** @type {string} */ productId,
        /** @type {string} */ action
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
        /** @type {string} */ productId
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
        /** @type {string} */ key,
        /** @type {string | undefined} */ mode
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
        /** @type {unknown} */ mode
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
        /** @type {unknown} */ mode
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
            /** @type {string} */ key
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
        /** @type {unknown} */ mass,
        /** @type {unknown} */ mode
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
        /** @type {unknown} */ mass,
        /** @type {unknown} */ mode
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
window.getAgarUserSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .userSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .userSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - CONTROLS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * IMPORTANT: these must NOT blindly replace desktop LM control settings.
 * They are advisory / initial defaults from the server configuration.
 */
window.getAgarControlSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .controlSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .controlSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - BATTLE R.
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarBattleRoyaleSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .battleRoyaleSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .battleRoyaleSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - LEAGUES
 * ═════════════════════════════════════════════════════════════════════════════
 */
window.getAgarLeagueDefaultSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .leagueSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .leagueSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * DEFAULT SETTINGS - COMM.
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Metadata only. LM does NOT turn WebSocket into fake UDP.
 */
window.getAgarCommSetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallback
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .commSettingByKey
        ) {
            return fallback;
        }

        var row =
            index
                .commSettingByKey[
                    key
                ];

        if (
            !row ||
            window
                .isAgarUnavailableConfigValue(
                    row.value
                )
        ) {
            return fallback;
        }

        return row.value;
    };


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
        /** @type {{ visualSource?: string | { source?: unknown } | null } | null | undefined} */ visualProduct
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


/*
 * Exact Wallet - Products row.
 *
 * IMPORTANT:
 *
 * WalletProductVO uses:
 *
 *      id
 *
 * not:
 *
 *      productId
 */
window.getAgarWalletProductInfo =
    function (
        /** @type {unknown} */ productId
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var index =
            window
                .getAgarConfigIndex();


        if (
            !index ||
            !index.walletProductById
        ) {
            return null;
        }


        return (
            index
                .walletProductById[
                    id
                ] ||
            null
        );
    };


/*
 * Exact Visual - Products row.
 */
window.getAgarVisualProductInfo =
    function (
        /** @type {unknown} */ productId
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var index =
            window
                .getAgarConfigIndex();


        if (
            !index ||
            !index.visualProductById
        ) {
            return null;
        }


        return (
            index
                .visualProductById[
                    id
                ] ||
            null
        );
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GENERIC PRODUCT
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Resolve:
 *
 *      Wallet - Products
 *
 *                  +
 *
 *      Visual - Products
 *
 * into one non-lossy LM object.
 *
 * WalletProductVO.visual is respected first as a visual lookup key.
 * Direct productId lookup is retained as a config-derived fallback.
 *
 * We deliberately DO NOT use:
 *
 *      productId.indexOf("coin")
 *      productId.indexOf("dna")
 *      productId.startsWith("skin")
 *
 * to invent product semantics.
 */
window.getAgarProductInfo =
    function (
        /** @type {unknown} */ productId
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var wallet =
            window
                .getAgarWalletProductInfo(
                    id
                );


        var visualKey =
            (
                wallet &&
                wallet.visual
            )
                ? String(
                    wallet.visual
                )
                : '';


        var visual =
            null;


        /*
         * Wallet metadata may explicitly reference another visual key.
         */
        if (visualKey) {
            visual =
                window
                    .getAgarVisualProductInfo(
                        visualKey
                    );
        }


        /*
         * Many products simply use their own product ID as the visual key.
         */
        if (!visual) {
            visual =
                window
                    .getAgarVisualProductInfo(
                        id
                    );
        }


        if (
            !wallet &&
            !visual
        ) {
            return null;
        }


        return {
            productId:
                id,

            type:
                (
                    wallet &&
                    wallet.type != null
                )
                    ? wallet.type
                    : '',

            productFamily:
                (
                    wallet &&
                    wallet.productFamily !=
                        null
                )
                    ? wallet.productFamily
                    : '',

            localizedName:
                (
                    wallet &&
                    wallet.localizedName !=
                        null
                )
                    ? wallet.localizedName
                    : '',

            walletVisualKey:
                visualKey,

            imageType:
                (
                    visual &&
                    visual.imageType !=
                        null
                )
                    ? visual.imageType
                    : '',

            visualSource:
                visual
                    ? visual.visualSource
                    : null,

            visualUrl:
                window
                    .getAgarVisualSourceValue(
                        visual
                    ),

            rawWallet:
                wallet,

            rawVisual:
                visual
        };
    };


/*
 * Return every product known to either Wallet - Products
 * or Visual - Products, once.
 */
window.getAgarProductCatalog =
    function () {
        var index =
            window
                .getAgarConfigIndex();


        if (!index) {
            return [];
        }


        var seen =
            Object.create(
                null
            );

        /** @type {string[]} */
        var ids =
            [];


        function collect(
            /** @type {unknown} */ object
        ) {
            if (!object) {
                return;
            }

            var keys =
                Object.keys(
                    object
                );

            for (
                var i = 0;
                i < keys.length;
                i++
            ) {
                var id =
                    keys[i];

                if (
                    seen[id]
                ) {
                    continue;
                }

                seen[id] =
                    true;

                ids.push(
                    id
                );
            }
        }


        collect(
            index
                .walletProductById
        );

        collect(
            index
                .visualProductById
        );


        ids.sort();


        var result =
            [];

        for (
            var i = 0;
            i < ids.length;
            i++
        ) {
            var info =
                window
                    .getAgarProductInfo(
                        ids[i]
                    );

            if (info) {
                result.push(
                    info
                );
            }
        }

        return result;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GENERIC LIVE WALLET BALANCE READER
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * This NEVER derives a product from its name.
 *
 * Only exact product ID matches are accepted.
 *
 * Unknown state returns null rather than incorrectly returning zero.
 */


/*
 * Read one wallet/inventory record.
 */
window._readAgarBalanceRecord =
    function (
        /** @type {Record<string, unknown> | null | undefined} */ record,
        /** @type {string} */ productId
    ) {
        if (
            !record ||
            typeof record !==
                'object'
        ) {
            return null;
        }

        var recordId =
            record.productId !=
                null
                ? record.productId
                : record.id;

        if (
            recordId ==
                null ||
            String(
                recordId
            ) !==
                productId
        ) {
            return null;
        }

        var fields = [
            'balance',
            'amount',
            'quantity',
            'count'
        ];

        for (
            var i = 0;
            i < fields.length;
            i++
        ) {
            var field =
                fields[i];

            if (
                record[field] ===
                    undefined ||
                record[field] ===
                    null
            ) {
                continue;
            }

            var value =
                Number(
                    record[field]
                );

            if (
                Number.isFinite(
                    value
                )
            ) {
                return Math.max(
                    0,
                    value
                );
            }
        }

        return null;
    };


/*
 * Read an array/map style inventory container.
 */
window._readAgarBalanceContainer =
    function (
        /** @type {unknown[] | Record<string, Record<string, unknown> | number | string | null> | null | undefined} */ container,
        /** @type {string} */ productId
    ) {
        if (!container) {
            return null;
        }

        if (
            Array.isArray(
                container
            )
        ) {
            for (
                var i = 0;
                i < container.length;
                i++
            ) {
                var arrayValue =
                    window
                        ._readAgarBalanceRecord(
                            container[i],
                            productId
                        );

                if (
                    arrayValue !==
                    null
                ) {
                    return arrayValue;
                }
            }

            return null;
        }

        if (
            typeof container !==
                'object'
        ) {
            return null;
        }

        if (
            Object
                .prototype
                .hasOwnProperty
                .call(
                    container,
                    productId
                )
        ) {
            var exact =
                container[
                    productId
                ];

            if (
                typeof exact ===
                    'number' ||
                typeof exact ===
                    'string'
            ) {
                var numericExact =
                    Number(exact);

                if (
                    Number.isFinite(
                        numericExact
                    )
                ) {
                    return Math.max(
                        0,
                        numericExact
                    );
                }
            }

            var exactRecord =
                window
                    ._readAgarBalanceRecord(
                        exact,
                        productId
                    );

            if (
                exactRecord !==
                null
            ) {
                return exactRecord;
            }

            if (
                exact &&
                typeof exact ===
                    'object'
            ) {
                var valueFields = [
                    'balance',
                    'amount',
                    'quantity',
                    'count'
                ];

                for (
                    var valueIndex = 0;
                    valueIndex <
                        valueFields.length;
                    valueIndex++
                ) {
                    var valueField =
                        valueFields[
                            valueIndex
                        ];

                    if (
                        exact[
                            valueField
                        ] ==
                        null
                    ) {
                        continue;
                    }

                    var exactValue =
                        Number(
                            exact[
                                valueField
                            ]
                        );

                    if (
                        Number.isFinite(
                            exactValue
                        )
                    ) {
                        return Math.max(
                            0,
                            exactValue
                        );
                    }
                }
            }
        }

        return null;
    };


/*
 * Read exact live product balance from the currently available LM/Agar user.
 *
 * Returns:
 *
 *      number  → known
 *      null    → currently unknown
 *
 * Never substitute zero for unknown.
 */
window.getAgarLiveProductBalance =
    function (
        /** @type {unknown} */ productId
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();

        if (!id) {
            return null;
        }

        var users =
            [];

        if (
            window.application &&
            window.application.user
        ) {
            users.push(
                window
                    .application
                    .user
            );
        }

        if (
            window.LM &&
            window.LM.user &&
            users.indexOf(
                window.LM.user
            ) ===
                -1
        ) {
            users.push(
                window.LM.user
            );
        }

        if (
            window.legendmod &&
            window.legendmod.user &&
            users.indexOf(
                window
                    .legendmod
                    .user
            ) ===
                -1
        ) {
            users.push(
                window
                    .legendmod
                    .user
            );
        }

        for (
            var userIndex = 0;
            userIndex <
                users.length;
            userIndex++
        ) {
            var user =
                users[
                    userIndex
                ];

            var containers = [
                user.wallet,
                user.products,
                user.inventory,
                user.items
            ];

            for (
                var containerIndex = 0;
                containerIndex <
                    containers.length;
                containerIndex++
            ) {
                var balance =
                    window
                        ._readAgarBalanceContainer(
                            containers[
                                containerIndex
                            ],
                            id
                        );

                if (
                    balance !==
                    null
                ) {
                    return balance;
                }
            }
        }

        return null;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * WALLET - PRODUCT BUNDLE CONDITIONS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * The official VO exposes only:
 *
 *      bundleId
 *      productId
 *      quantity
 *
 * Therefore the UI can inspect the configured product/quantity requirement,
 * but MUST NOT treat this as stronger authority than the server.
 */


/*
 * Raw configured requirements.
 */
window.getAgarBundleConditions =
    function (
        /** @type {unknown} */ bundleId
    ) {
        var id =
            String(
                bundleId ||
                ''
            ).trim();

        if (!id) {
            return [];
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index.bundleConditionsByBundleId
        ) {
            return [];
        }

        return (
            index
                .bundleConditionsByBundleId[
                    id
                ] ||
            []
        );
    };


/*
 * Evaluate the current UI projection of bundle requirements.
 *
 * quantity is treated as the minimum configured quantity requirement.
 *
 * If live wallet data cannot be resolved:
 *
 *      eligible = null
 *
 * NEVER:
 *
 *      eligible = false
 *
 * merely because LM does not currently know the balance.
 *
 * The actual server purchase response is always authoritative.
 */
window.evaluateAgarBundleConditions =
    function (
        /** @type {unknown} */ bundleId,
        /** @type {unknown} */ balanceResolver
    ) {
        var id =
            String(
                bundleId ||
                ''
            ).trim();

        if (!id) {
            return null;
        }

        var conditionRows =
            window
                .getAgarBundleConditions(
                    id
                );

        var resolver =
            typeof balanceResolver ===
                'function'
                ? balanceResolver
                : window
                    .getAgarLiveProductBalance;

        var conditions =
            [];

        var allKnown =
            true;

        var allMet =
            true;

        for (
            var i = 0;
            i <
                conditionRows.length;
            i++
        ) {
            var row =
                conditionRows[i];

            var productId =
                String(
                    (
                        row &&
                        row.productId
                    ) ||
                    ''
                ).trim();

            var required =
                Math.max(
                    0,
                    Number(
                        row &&
                        row.quantity
                    ) ||
                    0
                );

            var liveBalance =
                productId
                    ? resolver(
                        productId
                    )
                    : null;

            /* Number(null) is 0: an unknown balance must not count as a known 0. */
            var known =
                liveBalance !== null &&
                liveBalance !== undefined &&
                liveBalance !== '' &&
                Number.isFinite(
                    Number(
                        liveBalance
                    )
                );

            var numericBalance =
                known
                    ? Math.max(
                        0,
                        Number(
                            liveBalance
                        )
                    )
                    : null;

            /* "=<" rows mean "must not own more than quantity" (e.g. not own the skin yet). */
            var compareOp =
                String(
                    (row && row.compareOp) || '>='
                ).trim();

            /* known: numericBalance is a number (the casts only tell the checker) */
            var met =
                known
                    ? (
                        compareOp === '=<' || compareOp === '<='
                            ? /** @type {number} */ (numericBalance) <= required
                            : compareOp === '=' || compareOp === '=='
                                ? numericBalance === required
                                : /** @type {number} */ (numericBalance) >= required
                    )
                    : null;

            if (!known) {
                allKnown =
                    false;
            }

            if (
                known &&
                !met
            ) {
                allMet =
                    false;
            }

            conditions.push({
                productId:
                    productId,

                requiredQuantity:
                    required,

                balance:
                    numericBalance,

                known:
                    known,

                met:
                    met,

                product:
                    window
                        .getAgarProductInfo(
                            productId
                        ),

                raw:
                    row
            });
        }

        return {
            bundleId:
                id,

            hasConditions:
                conditionRows.length >
                0,

            known:
                conditionRows.length ===
                    0
                    ? true
                    : allKnown,

            /*
             * true:  requirements known and satisfied
             * false: requirements known and not satisfied
             * null:  LM lacks sufficient live wallet state
             */
            eligible:
                conditionRows.length ===
                    0
                    ? true
                    : (
                        allKnown
                            ? allMet
                            : null
                    ),

            conditions:
                conditions
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * EXTENDED GAMECONFIGURATION RESOLVERS
 * ═════════════════════════════════════════════════════════════════════════════
 */


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * RUSH BOOST
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Resolve:
 *
 *      Gameplay - Rush Boosts
 *              +
 *      Shop - Rush Boosts
 *              +
 *      Wallet - Soft Purchases
 *
 * into one useful object.
 */
window.getAgarRushBoostInfo =
    function (
        /** @type {unknown} */ productId
    ) {
        var id =
            String(
                productId || ''
            ).trim();

        if (!id) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        var gameplay =
            index
                .rushGameplayByProductId
                ? (
                    index
                        .rushGameplayByProductId[
                            id
                        ] ||
                    null
                )
                : null;

        var shop =
            index
                .rushShopByProductId
                ? (
                    index
                        .rushShopByProductId[
                            id
                        ] ||
                    null
                )
                : null;

        if (
            !gameplay &&
            !shop
        ) {
            return null;
        }

        var purchaseId =
            shop &&
            shop.purchaseId
                ? String(
                    shop.purchaseId
                )
                : '';

        var purchase =
            (
                purchaseId &&
                index.softPurchaseById
            )
                ? (
                    index
                        .softPurchaseById[
                            purchaseId
                        ] ||
                    null
                )
                : null;

        var addition =
            gameplay &&
            gameplay.addition !==
                undefined &&
            gameplay.addition !==
                null
                ? Number(
                    gameplay.addition
                )
                : 0;

        if (
            !Number.isFinite(
                addition
            )
        ) {
            addition =
                0;
        }

        var price =
            purchase &&
            purchase.currencyAmount !==
                undefined &&
            purchase.currencyAmount !==
                null
                ? Number(
                    purchase
                        .currencyAmount
                )
                : null;

        if (
            price !== null &&
            !Number.isFinite(
                price
            )
        ) {
            price =
                null;
        }

        return {
            productId:
                id,

            addition:
                addition,

            purchaseId:
                purchaseId,

            price:
                price,

            currency:
                purchase &&
                purchase.currencyProductId
                    ? String(
                        purchase
                            .currencyProductId
                    )
                    : '',

            family:
                purchase &&
                purchase.family
                    ? String(
                        purchase.family
                    )
                    : '',

            position:
                shop &&
                shop.position
                    ? String(
                        shop.position
                    )
                    : '',

            visibility:
                shop &&
                shop.visibility
                    ? String(
                        shop.visibility
                    )
                    : '',

            rawGameplay:
                gameplay,

            rawShop:
                shop,

            rawPurchase:
                purchase
        };
    };


/*
 * Return every configured Rush boost.
 */
window.getAgarRushBoostCatalog =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .rushGameplayByProductId
        ) {
            return [];
        }

        /** @type {{ position: string, addition: unknown }[]} */
        var result =
            [];

        Object
            .keys(
                index
                    .rushGameplayByProductId
            )
            .forEach(
                function (
                    productId
                ) {
                    var info =
                        window
                            .getAgarRushBoostInfo(
                                productId
                            );

                    if (info) {
                        result.push(
                            info
                        );
                    }
                }
            );

        result.sort(
            function (
                a,
                b
            ) {
                /** @type {Record<string, number>} */
                var order = {
                    left:
                        0,

                    right:
                        1
                };

                var aOrder =
                    order[
                        a.position
                    ];

                var bOrder =
                    order[
                        b.position
                    ];

                if (
                    aOrder ===
                    undefined
                ) {
                    aOrder =
                        99;
                }

                if (
                    bOrder ===
                    undefined
                ) {
                    bOrder =
                        99;
                }

                if (
                    aOrder !==
                    bOrder
                ) {
                    return (
                        aOrder -
                        bOrder
                    );
                }

                return (
                    (
                        Number(
                            a.addition
                        ) ||
                        0
                    ) -
                    (
                        Number(
                            b.addition
                        ) ||
                        0
                    )
                );
            }
        );

        return result;
    };


/*
 * Buy one configured Rush boost.
 *
 * IMPORTANT:
 *
 * There is deliberately NO raw protobuf table here.
 *
 * window.softPurchase() already owns:
 *
 *      application.softPurchase()
 *      opcode 70 fallback
 *      pending-purchase tracking
 *      success/failure callbacks
 *      timeout callbacks
 */
window.buyAgarRushBoost =
    function (
        /** @type {unknown} */ productId
    ) {
        if (
            typeof window
                .validateShopIntegrity ===
                'function' &&
            !window
                .validateShopIntegrity(
                    'buy rush boost'
                )
        ) {
            return false;
        }

        var info =
            window
                .getAgarRushBoostInfo(
                    productId
                );

        if (
            !info ||
            !info.purchaseId
        ) {
            console.error(
                '[LM RUSH] Configured purchase was not found:',
                productId
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noConfig')
                );
            }

            return false;
        }

        if (
            typeof window
                .softPurchase !==
                'function'
        ) {
            console.error(
                '[LM RUSH] softPurchase() is unavailable.'
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noTransport')
                );
            }

            return false;
        }

        if (
            typeof window
                ._lmHasPendingSoftPurchase ===
                'function' &&
            window
                ._lmHasPendingSoftPurchase(
                    info.purchaseId
                )
        ) {
            if (
                window.toastr
            ) {
                toastr.info(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.pending')
                );
            }

            return false;
        }

        return window
            .softPurchase(
                info.purchaseId,
                {
                    kind:
                        'rush-boost',

                    productId:
                        info.productId,

                    purchaseId:
                        info.purchaseId,

                    config:
                        info,

                    onSuccess:
                        function (
                            /** @type {unknown} */ response,
                            /** @type {unknown} */ pendingPurchase
                        ) {
                            console.log(
                                '[LM RUSH] Purchase successful:',
                                info.productId,
                                response
                            );

                            if (
                                window.toastr
                            ) {
                                toastr.success(
                                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.rushBought', [info.addition])
                                );
                            }

                            try {
                                document
                                    .dispatchEvent(
                                        new CustomEvent(
                                            'lm-rush-boost-purchased',
                                            {
                                                detail: {
                                                    info:
                                                        info,

                                                    response:
                                                        response,

                                                    pendingPurchase:
                                                        pendingPurchase
                                                }
                                            }
                                        )
                                    );
                            } catch (
                                eventError
                            ) {
                            }
                        },

                    onFailure:
                        function (
                            /** @type {unknown} */ result,
                            /** @type {unknown} */ response,
                            /** @type {unknown} */ pendingPurchase
                        ) {
                            console.warn(
                                '[LM RUSH] Purchase failed:',
                                {
                                    productId:
                                        info.productId,

                                    purchaseId:
                                        info.purchaseId,

                                    result:
                                        result,

                                    response:
                                        response,

                                    pendingPurchase:
                                        pendingPurchase
                                }
                            );

                            if (
                                window.toastr
                            ) {
                                if (
                                    Number(
                                        result
                                    ) ===
                                    2
                                ) {
                                    toastr.error(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.shop.notEnoughOf', [_lmG1e(info.currency || lmT('game1.shop.currency'))])
                                    );

                                } else if (
                                    Number(
                                        result
                                    ) ===
                                    3
                                ) {
                                    toastr.error(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.shop.boostUnavailable')
                                    );

                                } else {
                                    toastr.warning(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.purchase.failed')
                                    );
                                }
                            }
                        },

                    onTimeout:
                        function (
                            /** @type {unknown} */ pendingPurchase
                        ) {
                            console.warn(
                                '[LM RUSH] Purchase timeout:',
                                info.productId,
                                pendingPurchase
                            );

                            if (
                                window.toastr
                            ) {
                                toastr.warning(
                                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noResponse')
                                );
                            }
                        }
                }
            );
    };


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * SUBSCRIPTIONS
 * ─────────────────────────────────────────────────────────────────────────────
 */


/*
 * Get one static subscription definition.
 */
window.getAgarSubscription =
    function (
        /** @type {unknown} */ type
    ) {
        var subscriptionType =
            String(
                type ||
                'vip_weekly'
            ).trim();

        if (!subscriptionType) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .subscriptionByType
        ) {
            return null;
        }

        return (
            index
                .subscriptionByType[
                    subscriptionType
                ] ||
            null
        );
    };


/*
 * Return all configured subscription types.
 */
window.getAgarSubscriptions =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .subscriptionByType
        ) {
            return [];
        }

        return Object
            .keys(
                index
                    .subscriptionByType
            )
            .map(
                function (
                    type
                ) {
                    return index
                        .subscriptionByType[
                            type
                        ];
                }
            );
    };


/*
 * Resolve one Subscriptions - Visual Rules entry.
 *
 * If Agar.io config returns an experiment object, preserve it.
 *
 * configDefault is useful as a safe display fallback but must NOT
 * be described as the user's assigned experiment branch.
 */
window.getAgarSubscriptionRule =
    function (
        /** @type {unknown} */ ruleId,
        /** @type {unknown} */ type
    ) {
        var id =
            String(
                ruleId || ''
            ).trim();

        var subscriptionType =
            String(
                type ||
                'vip_weekly'
            ).trim();

        if (
            !id ||
            !subscriptionType
        ) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        var row =
            index &&
            index
                .subscriptionRuleById
                ? (
                    index
                        .subscriptionRuleById[
                            id
                        ] ||
                    null
                )
                : null;

        if (!row) {
            return null;
        }

        var rawValue =
            row[
                subscriptionType
            ];

        var isExperiment =
            !!(
                rawValue &&
                typeof rawValue ===
                    'object' &&
                !Array.isArray(
                    rawValue
                )
            );

        var configDefault =
            rawValue;

        if (
            isExperiment
        ) {
            if (
                rawValue.default !==
                    undefined
            ) {
                configDefault =
                    rawValue.default;

            } else if (
                rawValue.Control !==
                    undefined
            ) {
                configDefault =
                    rawValue.Control;

            } else {
                configDefault =
                    null;
            }
        }

        return {
            ruleId:
                id,

            subscriptionType:
                subscriptionType,

            value:
                configDefault,

            configDefault:
                configDefault,

            isExperiment:
                isExperiment,

            experimentName:
                isExperiment &&
                rawValue.name
                    ? String(
                        rawValue.name
                    )
                    : '',

            rawValue:
                rawValue,

            raw:
                row
        };
    };


/*
 * Live VIP state.
 *
 * GameConfiguration tells us what VIP IS.
 * The account object tells us whether THIS USER currently has it.
 */
window.getAgarVipStatus =
    function () {
        var officialUser =
            null;

        try {
            if (
                window.agarApp &&
                window.agarApp.API &&
                typeof window
                    .agarApp
                    .API
                    .getUserInfo ===
                    'function'
            ) {
                officialUser =
                    window
                        .agarApp
                        .API
                        .getUserInfo();
            }
        } catch (
            officialUserError
        ) {
            officialUser =
                null;
        }

        if (
            officialUser &&
            typeof officialUser
                .hasVIPSubscription ===
                'boolean'
        ) {
            return {
                known:
                    true,

                active:
                    officialUser
                        .hasVIPSubscription,

                source:
                    'agarApp.API.getUserInfo',

                subscription:
                    window
                        .getAgarSubscription(
                            'vip_weekly'
                        ),

                raw:
                    officialUser
            };
        }

        try {
            if (
                window.Core &&
                window.Core.user &&
                typeof window.Core
                    .user
                    .hasVIPSubscription ===
                    'boolean'
            ) {
                return {
                    known:
                        true,

                    active:
                        window.Core
                            .user
                            .hasVIPSubscription,

                    source:
                        'Core.user',

                    subscription:
                        window
                            .getAgarSubscription(
                                'vip_weekly'
                            ),

                    raw:
                        window.Core.user
                };
            }
        } catch (
            coreUserError
        ) {
        }

        /*
         * LegendMod fallback: official agarApp.API / Core.user are not
         * available because LM doesn't load bundle_end.js or the Haxe
         * runtime. Read the VIP flag extracted from the protobuf
         * loginResponseField.userSubscriptions during login.
         */
        if (typeof window._lmHasVIPSubscription === 'boolean') {
            return {
                known: true,
                active: window._lmHasVIPSubscription,
                source: 'legendmod-protobuf',
                subscription:
                    window.getAgarSubscription('vip_weekly'),
                raw: null
            };
        }

        return {
            known:
                false,

            active:
                false,

            source:
                '',

            subscription:
                window
                    .getAgarSubscription(
                        'vip_weekly'
                    ),

            raw:
                null
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP / SUBSCRIPTION AGGREGATE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * STATIC:   GameConfiguration (subscription type, IAP product, rules)
 * LIVE:     Agar.io account object (hasVIPSubscription)
 * PURCHASE: openOfficialAgarIAP() — NOT softPurchase / opcode 70
 *
 * Never persist VIP-active state to localStorage.
 * Never infer VIP-active from GameConfiguration.
 * Never send subscription IAP through softPurchase().
 */


window.getAgarVipInfo =
    function (/** @type {unknown} */ type) {
        var subscriptionType = String(type || 'vip_weekly').trim() || 'vip_weekly';

        var subscription =
            typeof window.getAgarSubscription === 'function'
                ? window.getAgarSubscription(subscriptionType)
                : null;

        var status =
            typeof window.getAgarVipStatus === 'function'
                ? window.getAgarVipStatus()
                : { known: false, active: false, source: '', subscription: subscription, raw: null };

        function resolveTimedEvent(/** @type {unknown} */ eventId) {
            if (typeof window.getAgarTimedEventInfo !== 'function') return null;
            try { return window.getAgarTimedEventInfo(eventId); }
            catch (e) { return null; }
        }

        var ruleIds = [
            'buttonCycleWhenSubscribed',
            'buttonCycleShowForSeconds',
            'buttonCycleHideForSeconds',
            'popupQueueWhenSubscribed',
            'popupQueueRequiredLevel',
            'popupQueueSessionRecurrence',
            'popupQueueAfterMatch',
            'popupQueueAfterMatchForNewUser',
            'popupQueueAfterLoginPriority',
            'popupQueueAfterMatchPriority',
            'activationInFullScreen',
            'rewardPopupsSuppressed',
            'rewardPopupsColorTheme',
            'popupShowSaveCustomSkinIOS',
            'popupShowSaveCustomSkinAndroid'
        ];

        var rules = Object.create(null);
        for (var ri = 0; ri < ruleIds.length; ri++) {
            rules[ruleIds[ri]] =
                typeof window.getAgarSubscriptionRule === 'function'
                    ? window.getAgarSubscriptionRule(ruleIds[ri], subscriptionType)
                    : null;
        }

        return {
            type: subscriptionType,
            configured: !!subscription,
            purchaseId: subscription && subscription.purchaseId ? String(subscription.purchaseId) : '',
            customSkinPurchaseId: subscription && subscription.purchaseForCustomSkinToken
                ? String(subscription.purchaseForCustomSkinToken) : '',
            availability: {
                android: subscription && subscription.availabilityAndroid !== undefined
                    ? String(subscription.availabilityAndroid) : '',
                ios: subscription && subscription.availabilityIOS !== undefined
                    ? String(subscription.availabilityIOS) : ''
            },
            status: status,
            dailyEvent: resolveTimedEvent('weeklySubscriptionDaily'),
            weeklyEvent: resolveTimedEvent('weeklySubscriptionWeekly'),
            rules: rules,
            raw: subscription
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * LIVE VIP STATUS EVENT CACHE
 * ═════════════════════════════════════════════════════════════════════════════
 */

window._lmVipStatusCache = window._lmVipStatusCache || null;

window.refreshAgarVipStatus =
    function (/** @type {unknown} */ force) {
        var next =
            typeof window.getAgarVipStatus === 'function'
                ? window.getAgarVipStatus()
                : { known: false, active: false, source: '', subscription: null, raw: null };

        if (!next || typeof next !== 'object') {
            next = { known: false, active: false, source: '', subscription: null, raw: null };
        }

        var previous = window._lmVipStatusCache;

        function getPurchaseId(/** @type {{ subscription?: { purchaseId?: unknown } } | null | undefined} */ s) {
            return (s && s.subscription && s.subscription.purchaseId)
                ? String(s.subscription.purchaseId) : '';
        }

        var changed = !!force || !previous ||
            !!previous.known !== !!next.known ||
            !!previous.active !== !!next.active ||
            String((previous && previous.source) || '') !== String(next.source || '') ||
            getPurchaseId(previous) !== getPurchaseId(next);

        window._lmVipStatusCache = next;

        if (changed) {
            try {
                document.dispatchEvent(
                    new CustomEvent('lm-vip-status-updated', {
                        detail: { current: next, previous: previous || null }
                    })
                );
            } catch (e) {}
        }

        return next;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP REAL-MONEY PURCHASE BRIDGE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * CORRECT: openOfficialAgarIAP(purchaseId)
 * WRONG:   softPurchase() / opcode 70
 */

window.buyAgarSubscription =
    function (/** @type {unknown} */ type) {
        var subscriptionType = String(type || 'vip_weekly').trim() || 'vip_weekly';

        var info =
            typeof window.getAgarVipInfo === 'function'
                ? window.getAgarVipInfo(subscriptionType)
                : null;

        if (!info || !info.configured || !info.purchaseId) {
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.vip', 'game1.vip.noProduct'));
            return false;
        }

        if (typeof window.validateShopIntegrity === 'function' &&
            !window.validateShopIntegrity('buy VIP subscription')) {
            return false;
        }

        if (typeof window.checkUserLoggedIn === 'function' && !window.checkUserLoggedIn()) {
            if (window.toastr) toastr.warning(_lmG1tag('game1.tag.vip', 'game1.vip.login'));
            return false;
        }

        var status = info.status || { known: false, active: false };

        if (status.known && status.active) {
            if (window.toastr) toastr.info(_lmG1tag('game1.tag.vip', 'game1.vip.active'));
            return false;
        }

        if (!status.known) {
            if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(true);
            if (window.toastr) toastr.warning(_lmG1tag('game1.tag.vip', 'game1.vip.notReady'));
            return false;
        }

        if (typeof window.openOfficialAgarIAP !== 'function') {
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.vip', 'game1.vip.noBridge'));
            return false;
        }

        return window.openOfficialAgarIAP(info.purchaseId, { description: lmT('game1.vip.weekly') });
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP RUNTIME LISTENERS
 * ═════════════════════════════════════════════════════════════════════════════
 */

if (!window._lmVipRuntimeListenersInstalled) {
    window._lmVipRuntimeListenersInstalled = true;

    document.addEventListener('lm-agar-config-index-ready', function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(false);
    }, false);

    window.addEventListener('focus', function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(false);
    }, false);

    document.addEventListener('visibilitychange', function () {
        if (!document.hidden && typeof window.refreshAgarVipStatus === 'function')
            window.refreshAgarVipStatus(false);
    }, false);

    document.addEventListener('logout', function () {
        delete window._lmHasVIPSubscription;
        var prev = window._lmVipStatusCache;
        var next = { known: false, active: false, source: 'logout',
            subscription: typeof window.getAgarSubscription === 'function'
                ? window.getAgarSubscription('vip_weekly') : null, raw: null };
        window._lmVipStatusCache = next;
        try { document.dispatchEvent(new CustomEvent('lm-vip-status-updated',
            { detail: { current: next, previous: prev || null } })); } catch (e) {}
    }, false);

    document.addEventListener('accountDomainRuntimeReset', function () {
        /* Same as logout: getAgarVipStatus falls back to this flag. */
        delete window._lmHasVIPSubscription;
        window._lmVipStatusCache = null;
        try { document.dispatchEvent(new CustomEvent('lm-vip-status-updated',
            { detail: { current: { known: false, active: false, source: 'runtime-reset',
                subscription: typeof window.getAgarSubscription === 'function'
                    ? window.getAgarSubscription('vip_weekly') : null, raw: null },
                previous: null } })); } catch (e) {}
    }, false);

    setTimeout(function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(true);
    }, 0);
}


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * PARTY MODE
 * ─────────────────────────────────────────────────────────────────────────────
 */


/*
 * Exact static Party setting.
 */
window.getAgarPartySetting =
    function (
        /** @type {string} */ key,
        /** @type {unknown} */ fallbackValue
    ) {
        var id =
            String(
                key || ''
            ).trim();

        if (!id) {
            return fallbackValue;
        }

        var index =
            window
                .getAgarConfigIndex();

        var row =
            index &&
            index
                .partySettingByKey
                ? (
                    index
                        .partySettingByKey[
                            id
                        ] ||
                    null
                )
                : null;

        if (
            !row ||
            row.value ===
                undefined
        ) {
            return fallbackValue;
        }

        return row.value;
    };


/*
 * Full Party configuration as one plain object.
 */
window._lmCore_config_evaluators = true;
