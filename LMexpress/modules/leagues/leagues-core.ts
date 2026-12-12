// @ts-check
/* Legend Mod — Weekly Leagues core helpers, identity resolution, and prize resolver
 * (extracted from LMexpress/lm_extended_ui.js L417-1824).
 *
 * Exposes on LM.leagues and window.*:
 *   currentLeagueTab, getLeagueTierFromLevel, _escapeLeagueHtmlText,
 *   _normalizeLeagueCountryCode, _leagueCurrentUserIdentity,
 *   _normalizeLeagueIdentityId, _normalizeLeagueIdentityName,
 *   _getLeagueEntryIdentityId, _getLeagueEntryIdentityName,
 *   _captureLeagueCurrentUserIdentity, _isLeagueCurrentUser,
 *   _normalizeLeagueAvatarUrl, _resolveOfficialLeaguePrizeData
 * and on LM.leagues only: getLeagueTierFromName
 *
 * Depends on: LM namespace (_namespace.js), LM.utils.escapeHtml (html-escape.js),
 *             LM.theme.getModalTheme (modal-chrome.js), _lmUR / lmT (i18n)
 */
(function () {
    'use strict';
    if (window._lmLeaguesCoreLoaded) return;
    window._lmLeaguesCoreLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.leagues present) */
    var LM = Object.assign(window.LM = window.LM || {}, { leagues: window.LM.leagues || {} });
    /* Canonical owners, checked: theme/ui/auth/utils (modal-chrome.js, html-escape.js) load before leagues-core.js */
    if (!LM.theme || !LM.theme.getModalTheme) throw new Error('leagues-core.js: theme/modal-chrome.js loads first');
    var getTheme = LM.theme.getModalTheme;
    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('leagues-core.js: utils/html-escape.js loads first');
    var escapeLeagueText = LM.utils.escapeHtml;
    var _lmUR = window._lmUR;

    // ─── Component 1: 🏆 Leaderboards & Weekly Leagues Modal ───
    if (window.currentLeagueTab === undefined) {
        window.currentLeagueTab = 1; // 1 = My League, 2 = Country, 3 = World, 4 = Friends
    }

    /*
     * ═════════════════════════════════════════════════════════════════════
     * CONFIG-DRIVEN LEAGUE TIER PRESENTATION
     * ═════════════════════════════════════════════════════════════════════
     *
     * RANGE / NAME:
     *
     *      Leagues - Tiers
     *
     * PRESENTATION:
     *
     *      LM theme layer
     *
     * Do not hardcode account-level thresholds here anymore.
     */


    /*
     * ═════════════════════════════════════════════════════════════════════
     * CONFIG-DRIVEN LEAGUE TIER + VISUAL PRESENTATION
     * ═════════════════════════════════════════════════════════════════════
     *
     * LEVEL RANGE:
     *
     *      Leagues - Tiers
     *
     * COLOR / ICON / LOCALE:
     *
     *      Visual - Leagues
     *
     * WEEKLY RANK / PRIZES:
     *
     *      official Agar.io league response only
     *
     * _resolveOfficialLeaguePrizeData() remains completely untouched.
     */
    /** @param {unknown} level the account level */
    function getLeagueTierFromLevel(level: unknown) {
        var configuredTier =
            typeof window
                .getAgarLeagueTierFromLevel ===
                'function'
                ? window
                    .getAgarLeagueTierFromLevel(
                        level
                    )
                : null;


        var theme =
            getTheme();


        if (
            !configuredTier
        ) {
            return {
                id:
                    'unknown',

                configName:
                    '',

                name:
                    _lmUR('lmx.ui.league'),

                localeTag:
                    '',

                color:
                    theme.mc,

                gradient:
                    (
                        'linear-gradient(135deg, ' +
                        theme.mc +
                        ' 0%, ' +
                        theme.pc2 +
                        ' 100%)'
                    ),

                icon:
                    null,

                isTiered:
                    false,

                levelFrom:
                    null,

                levelTo:
                    null,

                spread:
                    0,

                topSize:
                    0,

                raw:
                    null,

                rawVisual:
                    null
            };
        }


        var visualLookupName =
            configuredTier
                .configName ||
            configuredTier
                .name ||
            configuredTier
                .id ||
            '';


        var visual =
            typeof window
                .getAgarVisualLeague ===
                'function'
                ? window
                    .getAgarVisualLeague(
                        visualLookupName
                    )
                : null;


        /*
         * Do not recreate the old fly/wasp/bat/... hardcoded palette.
         */
        var visualColor =
            (
                visual &&
                visual.outlineColor &&
                visual.outlineColor.valid &&
                visual.outlineColor.css
            )
                ? visual.outlineColor.css
                : theme.mc;


        var gradientEnd =
            theme.pc2;


        if (
            visual &&
            visual.outlineColor &&
            visual.outlineColor.valid
        ) {
            gradientEnd =
                (
                    'rgba(' +
                    visual.outlineColor.r +
                    ',' +
                    visual.outlineColor.g +
                    ',' +
                    visual.outlineColor.b +
                    ',0.42)'
                );
        }


        return {
            id:
                configuredTier.id,

            configName:
                configuredTier
                    .configName,

            /*
             * Keep the tier resolver's configured name as the visible
             * fallback until LM's localization layer resolves localeTag.
             */
            name:
                configuredTier
                    .name,

            localeTag:
                visual
                    ? visual.localeTag
                    : '',

            color:
                visualColor,

            gradient:
                (
                    'linear-gradient(135deg, ' +
                    visualColor +
                    ' 0%, ' +
                    gradientEnd +
                    ' 100%)'
                ),

            icon:
                visual
                    ? visual.icon
                    : null,

            isTiered:
                visual
                    ? visual.isTiered
                    : true,

            levelFrom:
                configuredTier
                    .levelFrom,

            levelTo:
                configuredTier
                    .levelTo,

            spread:
                configuredTier
                    .spread,

            topSize:
                configuredTier
                    .topSize,

            raw:
                configuredTier
                    .raw,

            rawVisual:
                visual
                    ? visual.raw
                    : null
        };
    }

    /*
     * The tier of a weekly league name (Fox, fox_league, "Fox League"): its "Leagues - Tiers" row read
     * through getLeagueTierFromLevel at the row's first level, so the name, colour and icon are the ones
     * that level shows. null when the name is not a configured tier.
     */
    /** @param {unknown} leagueName */
    function getLeagueTierFromName(leagueName: unknown) {
        var key = String(leagueName || '').replace(/_/g, ' ').trim().replace(/\s*\bleague$/i, '').toLowerCase();
        var index = key && typeof window.getAgarConfigIndex === 'function' ? window.getAgarConfigIndex() : null;
        var rows = index && Array.isArray(index.leagueTiers) ? index.leagueTiers : [];
        for (var i = 0; i < rows.length; i++) {
            if (rows[i] && String(rows[i]['leagueName'] || '').trim().toLowerCase() === key && Number.isFinite(Number(rows[i]['levelFrom']))) {
                return getLeagueTierFromLevel(rows[i]['levelFrom']);
            }
        }
        return null;
    }

    /** @param {unknown} value @returns {string} '' unless a string or number */
    function _escapeLeagueHtmlText(value: unknown): string {
        if (typeof value !== 'string' && typeof value !== 'number') return '';
        return escapeLeagueText(value);
    }

    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueCountryCode(value: unknown): string {
        if (typeof value !== 'string') {
            return 'us';
        }

        var normalized = value.trim().toLowerCase();

        return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)
            ? normalized
            : 'us';
    }

    /*
     * The current-user identity is resolved exactly once from the authoritative
     * My League rows and is then reused across every leaderboard category.
     *
     * Never independently guess the user again in Country, World or Friends.
     */
    window._leagueCurrentUserIdentity =
        window._leagueCurrentUserIdentity ||
        null;

    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueIdentityId(value: unknown): string {
        if (
            value === undefined ||
            value === null
        ) {
            return '';
        }

        var normalized =
            String(value).trim();

        if (!normalized) {
            return '';
        }

        /*
         * Some account sources contain:
         *
         *     google$UUID
         *     facebook$UUID
         *     discord$UUID
         *
         * League rows normally contain only the UUID section.
         */
        var dollarIndex =
            normalized.lastIndexOf('$');

        if (
            dollarIndex !== -1 &&
            dollarIndex + 1 <
                normalized.length
        ) {
            normalized =
                normalized.substring(
                    dollarIndex + 1
                );
        }

        return normalized
            .trim()
            .toLowerCase();
    }

    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueIdentityName(value: unknown): string {
        if (
            value === undefined ||
            value === null
        ) {
            return '';
        }

        return String(value)
            .trim()
            .toLowerCase();
    }

    /** @param {LmLeagueEntry | null | undefined} entry @returns {string} */
    function _getLeagueEntryIdentityId(entry: unknown): string {
        if (!entry) {
            return '';
        }

        const row: Record<string, unknown> = Object(entry);
        return window
            ._normalizeLeagueIdentityId(
                row['userId'] ||
                row['uid'] ||
                row['id'] ||
                ''
            );
    }

    /** @param {LmLeagueEntry | null | undefined} entry @returns {string} */
    function _getLeagueEntryIdentityName(entry: LmLeagueEntry | null | undefined): string {
        if (!entry) {
            return '';
        }

        return window
            ._normalizeLeagueIdentityName(
                entry.displayName ||
                entry.name ||
                ''
            );
    }

    /*
     * Capture the real user exclusively from My League.
     *
     * Other categories must never redefine the identity. In particular, an
     * isUser flag found in Country or World is not trusted independently.
     */
    /** @param {LmLeagueResponse | null | undefined} data a league response (only My League, type 1, sets the identity) */
    function _captureLeagueCurrentUserIdentity(data: LmLeagueResponse | null | undefined) {
        data =
            data || {};

        if (
            Number(
                data.leagueRequestType
            ) !== 1
        ) {
            return window
                ._leagueCurrentUserIdentity;
        }

        /* the rows of the server JSON (LmLeagueEntry: fields the code checks before it compares them) */
        var leagueRows: LmLeagueEntry[] =
            Array.isArray(data.league)
                ? data.league
                : [];

        if (!leagueRows.length) {
            return window
                ._leagueCurrentUserIdentity;
        }

        /* a cast, so the flow does not keep it null: selectRow below sets it */
        var selectedRow = /** @type {LmLeagueEntry | null} */ ((
            null) as LmLeagueEntry | null);

        var selectedSource =
            '';

        /** @type {string[]} */
        var knownIds: string[] =
            [];

        /** @param {unknown} value */
        function addKnownId(value: unknown) {
            var normalized =
                window
                    ._normalizeLeagueIdentityId(
                        value
                    );

            if (
                normalized &&
                knownIds.indexOf(
                    normalized
                ) === -1
            ) {
                knownIds.push(
                    normalized
                );
            }
        }

        /** @param {LmLeagueEntry | null | undefined} row @param {string} source */
        function selectRow(
            row: LmLeagueEntry | null | undefined,
            source: string
        ) {
            if (
                selectedRow ||
                !row
            ) {
                return;
            }

            selectedRow =
                row;

            selectedSource =
                source || '';
        }

        /*
         * 1. Read authoritative account IDs.
         */
        var officialUser =
            null;

        try {
            if (
                window.agarApp &&
                window.agarApp.API &&
                typeof window.agarApp.API
                    .getUserInfo ===
                    'function'
            ) {
                officialUser =
                    window.agarApp.API
                        .getUserInfo();
            }
        } catch (
            officialUserError
        ) {
            officialUser =
                null;
        }

        if (officialUser) {
            addKnownId(
                officialUser.id
            );

            addKnownId(
                officialUser.userId
            );

            if (
                officialUser.userInfo
            ) {
                addKnownId(
                    officialUser
                        .userInfo
                        .id
                );

                addKnownId(
                    officialUser
                        .userInfo
                        .userId
                );
            }
        }

        var applicationUser =
            window.application &&
            window.application.user
                ? window.application.user
                : null;

        if (applicationUser) {
            addKnownId(
                applicationUser.userId
            );

            addKnownId(
                applicationUser['id']
            );
        }

        try {
            if (
                window.Core &&
                window.Core.user
            ) {
                addKnownId(
                    window.Core.user.id
                );

                addKnownId(
                    window.Core.user.userId
                );

                if (
                    window.Core.user
                        .userInfo
                ) {
                    addKnownId(
                        window.Core.user
                            .userInfo
                            .id
                    );

                    addKnownId(
                        window.Core.user
                            .userInfo
                            .userId
                    );
                }
            }
        } catch (
            coreIdentityError
        ) {
        }

        addKnownId(
            window.agarioUID
        );

        addKnownId(
            window.expandingLandUID
        );

        /*
         * Match a known account ID against My League.
         */
        for (
            var idIndex = 0;
            idIndex <
                knownIds.length &&
            !selectedRow;
            idIndex++
        ) {
            for (
                var rowIndex = 0;
                rowIndex <
                    leagueRows.length;
                rowIndex++
            ) {
                var row =
                    leagueRows[
                        rowIndex
                    ];

                if (
                    window
                        ._getLeagueEntryIdentityId(
                            row
                        ) ===
                    knownIds[idIndex]
                ) {
                    selectRow(
                        row,
                        'account-id'
                    );

                    break;
                }
            }
        }

        /*
         * 2. Use Agar.io's cached My League row, if available.
         */
        if (!selectedRow) {
            var cachedLeagueRow: unknown = null;

            try {
                if (
                    window.agarApp &&
                    window.agarApp.API &&
                    typeof window.agarApp.API
                        .getCachedDataLeague ===
                        'function'
                ) {
                    cachedLeagueRow =
                        window.agarApp.API
                            .getCachedDataLeague();
                } else if (
                    window.MC &&
                    typeof window.MC
                        .getCachedDataLeague ===
                        'function'
                ) {
                    cachedLeagueRow =
                        window.MC
                            .getCachedDataLeague();
                }
            } catch (
                cachedLeagueError
            ) {
                cachedLeagueRow =
                    null;
            }

            var cachedLeagueId =
                window
                    ._getLeagueEntryIdentityId(
                        cachedLeagueRow
                    );

            if (cachedLeagueId) {
                for (
                    var cachedIndex = 0;
                    cachedIndex <
                        leagueRows.length;
                    cachedIndex++
                ) {
                    if (
                        window
                            ._getLeagueEntryIdentityId(
                                leagueRows[
                                    cachedIndex
                                ]
                            ) ===
                        cachedLeagueId
                    ) {
                        selectRow(
                            leagueRows[
                                cachedIndex
                            ],
                            'official-cache'
                        );

                        break;
                    }
                }
            }
        }

        /*
         * 3. Accept an explicit marker only inside My League.
         *
         * Require exactly one marked row. Multiple marked rows are treated
         * as invalid instead of arbitrarily selecting the first row.
         */
        if (!selectedRow) {
            var markedRows =
                [];

            for (
                var markerIndex = 0;
                markerIndex <
                    leagueRows.length;
                markerIndex++
            ) {
                var markerRow =
                    leagueRows[
                        markerIndex
                    ];

                if (
                    markerRow &&
                    (
                        markerRow.isUser ===
                            true ||
                        markerRow.isCurrentUser ===
                            true
                    )
                ) {
                    markedRows.push(
                        markerRow
                    );
                }
            }

            if (
                markedRows.length === 1
            ) {
                selectRow(
                    markedRows[0],
                    'my-league-marker'
                );
            }
        }

        /*
         * 4. Use the authenticated display name only when it identifies
         * exactly one My League row.
         */
        if (!selectedRow) {
            /** @type {string[]} */
            var knownNames: string[] =
                [];

            /** @param {unknown} value */
            function addKnownName(
                value: unknown
            ) {
                var normalizedName =
                    window
                        ._normalizeLeagueIdentityName(
                            value
                        );

                if (
                    normalizedName &&
                    normalizedName !==
                        'guest' &&
                    normalizedName !==
                        'you' &&
                    knownNames.indexOf(
                        normalizedName
                    ) === -1
                ) {
                    knownNames.push(
                        normalizedName
                    );
                }
            }

            if (officialUser) {
                addKnownName(
                    officialUser.displayName
                );

                addKnownName(
                    officialUser.name
                );

                if (
                    officialUser.userInfo
                ) {
                    addKnownName(
                        officialUser
                            .userInfo
                            .displayName
                    );

                    addKnownName(
                        officialUser
                            .userInfo
                            .name
                    );
                }
            }

            if (applicationUser) {
                addKnownName(
                    applicationUser['displayName']
                );

                addKnownName(
                    applicationUser['name']
                );
            }

            try {
                if (
                    window.Core &&
                    window.Core.user &&
                    window.Core.user
                        .userInfo
                ) {
                    addKnownName(
                        window.Core.user
                            .userInfo
                            .displayName
                    );

                    addKnownName(
                        window.Core.user
                            .userInfo
                            .name
                    );
                }
            } catch (
                coreNameError
            ) {
            }

            addKnownName(
                window.agarioProfileName
            );

            var profileNameElement =
                document.querySelector(
                    '.agario-profile-name'
                );

            if (profileNameElement) {
                addKnownName(
                    profileNameElement
                        .textContent
                );
            }

            var nameMatches =
                [];

            for (
                var nameRowIndex = 0;
                nameRowIndex <
                    leagueRows.length;
                nameRowIndex++
            ) {
                var candidateName =
                    window
                        ._getLeagueEntryIdentityName(
                            leagueRows[
                                nameRowIndex
                            ]
                        );

                if (
                    candidateName &&
                    knownNames.indexOf(
                        candidateName
                    ) !== -1
                ) {
                    nameMatches.push(
                        leagueRows[
                            nameRowIndex
                        ]
                    );
                }
            }

            if (
                nameMatches.length === 1
            ) {
                selectRow(
                    nameMatches[0],
                    'unique-profile-name'
                );
            }
        }

        /*
         * 5. Last authoritative fallback: the response's My League rank.
         */
        if (
            !selectedRow &&
            data.userPosition !==
                undefined &&
            data.userPosition !==
                null
        ) {
            var userPosition =
                Number(
                    data.userPosition
                );

            if (
                Number.isFinite(
                    userPosition
                ) &&
                userPosition >= 1
            ) {
                for (
                    var positionIndex = 0;
                    positionIndex <
                        leagueRows.length;
                    positionIndex++
                ) {
                    if (
                        Number(
                            leagueRows[
                                positionIndex
                            ].rank
                        ) ===
                        userPosition
                    ) {
                        selectRow(
                            leagueRows[
                                positionIndex
                            ],
                            'user-position-rank'
                        );

                        break;
                    }
                }

                if (
                    !selectedRow &&
                    leagueRows[
                        userPosition - 1
                    ]
                ) {
                    selectRow(
                        leagueRows[
                            userPosition - 1
                        ],
                        'user-position-index'
                    );
                }
            }
        }

        if (!selectedRow) {
            console.warn(
                '[LM LEAGUES] Could not resolve current user from My League.'
            );

            return window
                ._leagueCurrentUserIdentity;
        }

        window._leagueCurrentUserIdentity = {
            normalizedId:
                window
                    ._getLeagueEntryIdentityId(
                        selectedRow
                    ),

            userId:
                selectedRow.userId ||
                selectedRow.uid ||
                selectedRow.id ||
                '',

            displayName:
                selectedRow.displayName ||
                selectedRow.name ||
                '',

            level:
                selectedRow.level,

            countryCode:
                selectedRow.countryCode ||
                selectedRow.country ||
                '',

            avatarUrl:
                selectedRow.avatarUrl ||
                selectedRow.icon ||
                selectedRow.avatar ||
                '',

            /* the weekly tier of his row: it stays for the week while his level changes */
            leagueName:
                selectedRow.leagueName ||
                '',

            source:
                selectedSource,

            capturedAt:
                Date.now()
        };

        return window
            ._leagueCurrentUserIdentity;
    }

    /** @param {LmLeagueEntry | null | undefined} entry @param {unknown} _currentUserName @param {unknown} _isOfficialEntry @returns {boolean} */
    function _isLeagueCurrentUser(
        entry: LmLeagueEntry | null | undefined,
        _currentUserName: unknown,
        _isOfficialEntry: unknown
    ): boolean {
        if (!entry) {
            return false;
        }

        var identity =
            window
                ._leagueCurrentUserIdentity;

        if (!identity) {
            return false;
        }

        var entryId =
            window
                ._getLeagueEntryIdentityId(
                    entry
                );

        var identityId =
            identity.normalizedId ||
            '';

        /*
         * IDs are authoritative.
         *
         * When either side has an ID, never fall back to a name comparison.
         * This prevents another player with a similar or duplicated name
         * from receiving the green "(You)" marker.
         */
        if (
            identityId ||
            entryId
        ) {
            return !!(
                identityId &&
                entryId &&
                identityId ===
                    entryId
            );
        }

        /*
         * Name matching exists only for legacy responses with no IDs.
         */
        var entryName =
            window
                ._getLeagueEntryIdentityName(
                    entry
                );

        var identityName =
            window
                ._normalizeLeagueIdentityName(
                    identity.displayName
                );

        return !!(
            entryName &&
            identityName &&
            entryName ===
                identityName
        );
    }

    /** @param {unknown} value @returns {string} */
    function _normalizeLeagueAvatarUrl(value: unknown): string {
        var fallback =
            'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';

        if (typeof value !== 'string') {
            return fallback;
        }

        var url = value.trim();
        if (!url) {
            return fallback;
        }

        /*
         * Recover a valid URL if a binary prefix, account ID or control
         * character was accidentally placed before the real URL.
         */
        var embeddedUrl = url.match(
            /https?:\/\/[^\u0000-\u0020"'<>]+/i
        );

        if (embeddedUrl) {
            url = embeddedUrl[0];
        }

        try {
            var parsed = new URL(url);

            if (
                parsed.protocol !== 'https:' &&
                parsed.protocol !== 'http:'
            ) {
                return fallback;
            }

            /*
             * Reject malformed relative requests such as:
             * https://agar.io/<id>%1Ahttps://platform-lookaside...
             */
            if (
                parsed.hostname === window.location.hostname &&
                /https?:\/\//i.test(
                    parsed.pathname + parsed.search
                )
            ) {
                return fallback;
            }

            return parsed.href;
        } catch (error) {
            return fallback;
        }
    }

    /*
     * Resolve League prizes exclusively through Agar.io's official
     * MiniclipAPI instance.
     *
     * The original Agar.io bundle exposes that same instance through:
     *   window.agarApp.API
     *   window.MC
     *
     * No manual GameConfiguration parsing and no hardcoded quantities
     * are permitted in this resolver.
     */
    /** @param {unknown} tabType 1 my league, 2 country, 3 world, 4 friends @param {LmLeagueResponse | null | undefined} response @returns {LmLeaguePrizeData} */
    function _resolveOfficialLeaguePrizeData(
        tabType: unknown,
        response: LmLeagueResponse | null | undefined
    ): LmLeaguePrizeData {
        /** @type {LmLeaguePrizeData} */
        var result: LmLeaguePrizeData = {
            ok: false,
            reason: '',
            api: null,
            user: null,
            userTier: '',
            league: '',
            total: 100,
            entries: [],
            prizes: []
        };

        var api: LmMiniclipApi | null = null;

        if (
            window.agarApp &&
            window.agarApp.API &&
            typeof window.agarApp.API
                .getLeaguesPrizes === 'function'
        ) {
            api =
                window.agarApp.API;
        } else if (
            window.MC &&
            typeof window.MC
                .getLeaguesPrizes === 'function'
        ) {
            /*
             * Official bundle:
             *   agarApp.API = MC;
             *   window.MC = MC;
             */
            api =
                window.MC;
        }

        if (!api) {
            result.reason =
                'api-unavailable';

            return result;
        }

        result.api =
            api;

        try {
            if (
                typeof api.getUserInfo ===
                'function'
            ) {
                result.user =
                    api.getUserInfo();
            }
        } catch (userError) {
            console.warn(
                '[LM LEAGUES] Official getUserInfo failed:',
                userError
            );
        }

        /* never null after this (|| {}); the cast keeps the any window value from widening it */
        response = /** @type {LmLeagueResponse} */ ((
            response ||
            window.currentLeaguesResponse ||
            {}) as LmLeagueResponse);

        var officialUserId = '';

        if (result.user) {
            const officialUserView: Record<string, unknown> = Object(result.user);
            officialUserId =
                String(
                    officialUserView['id'] ||
                    officialUserView['userId'] ||
                    ''
                ).trim();
        }

        if (
            !officialUserId &&
            typeof window.agarioUID ===
                'string'
        ) {
            officialUserId =
                window.agarioUID.trim();
        }

        /*
         * Match official Agar.io:
         * derive the user's weekly tier from their row in res.league.
         *
         * Do not derive it from current account level because the weekly
         * tier can remain fixed while the account level changes.
         */
        var userLeagueEntry: unknown = null;

        if (Array.isArray(response.league)) {
            for (
                var leagueIndex = 0;
                leagueIndex <
                    response.league.length;
                leagueIndex++
            ) {
                var candidate: LmLeagueEntry | null | undefined =
                    response.league[
                        leagueIndex
                    ];

                if (!candidate) {
                    continue;
                }

                var candidateId =
                    String(
                        candidate.userId ||
                        candidate.id ||
                        candidate.uid ||
                        ''
                    ).trim();

                if (
                    officialUserId &&
                    candidateId ===
                        officialUserId
                ) {
                    userLeagueEntry =
                        candidate;

                    break;
                }

                if (
                    !officialUserId &&
                    candidate.isUser === true
                ) {
                    userLeagueEntry =
                        candidate;

                    break;
                }
            }
        }

        /*
         * Official cached-row fallback.
         * This still uses Agar.io's own Leagues model.
         */
        if (
            !userLeagueEntry &&
            typeof api.getCachedDataLeague ===
                'function'
        ) {
            try {
                userLeagueEntry =
                    api.getCachedDataLeague() ||
                    null;
            } catch (
                cachedLeagueError
            ) {
                console.warn(
                    '[LM LEAGUES] Official cached league lookup failed:',
                    cachedLeagueError
                );
            }
        }

        const weeklyRow: Record<string, unknown> | null = userLeagueEntry ? Object(userLeagueEntry) : null;
        if (
            weeklyRow &&
            weeklyRow['leagueName']
        ) {
            /*
             * Preserve the exact official value.
             * Do not lowercase it or strip "League".
             */
            result.userTier =
                String(
                    weeklyRow['leagueName']
                ).trim();
        }

        var currentTab =
            Number(tabType) || 1;

        switch (currentTab) {
            case 2:
                result.league =
                    'country';

                result.entries =
                    Array.isArray(
                        response.country
                    )
                        ? response.country
                        : [];
                break;

            case 3:
                result.league =
                    'world';

                result.entries =
                    Array.isArray(
                        response.world
                    )
                        ? response.world
                        : [];
                break;

            case 4:
                result.league =
                    'friends';

                result.entries =
                    Array.isArray(
                        response.friends
                    )
                        ? response.friends
                        : [];
                break;

            case 1:
            default:
                result.league =
                    result.userTier;

                result.entries =
                    Array.isArray(
                        response.league
                    )
                        ? response.league
                        : [];
                break;
        }

        if (!result.league) {
            result.reason =
                'tier-unavailable';

            return result;
        }

        /*
         * Exact official fallback:
         * if no selected records exist, pass 100, not zero.
         */
        result.total =
            result.entries.length > 0
                ? result.entries.length
                : 100;

        try {
            if (typeof api.getLeaguesPrizes !== 'function') throw new TypeError('MC.getLeaguesPrizes is not a function');
            const rawPrizes: unknown = api.getLeaguesPrizes(result.league, result.total);
            /* The existing consumer validates row fields when rendering. Keep the array
             * itself, including order and identity, and retain the old empty result. */
            result.prizes = Array.isArray(rawPrizes) ? rawPrizes : [];
        } catch (prizeError) {
            result.reason =
                'lookup-failed';

            result.error =
                prizeError;

            console.error(
                '[LM LEAGUES] Official getLeaguesPrizes failed:',
                {
                    league:
                        result.league,

                    total:
                        result.total,

                    error:
                        prizeError
                }
            );

            return result;
        }

        if (
            !Array.isArray(
                result.prizes
            ) ||
            result.prizes.length === 0
        ) {
            result.reason =
                'empty';

            result.prizes =
                [];

            return result;
        }

        result.ok =
            true;

        return result;
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.leagues.currentLeagueTab                 = window.currentLeagueTab;
    LM.leagues.getLeagueTierFromLevel           = getLeagueTierFromLevel;
    LM.leagues.getLeagueTierFromName            = getLeagueTierFromName;
    LM.leagues._escapeLeagueHtmlText            = _escapeLeagueHtmlText;
    LM.leagues._normalizeLeagueCountryCode      = _normalizeLeagueCountryCode;
    LM.leagues._normalizeLeagueIdentityId       = _normalizeLeagueIdentityId;
    LM.leagues._normalizeLeagueIdentityName     = _normalizeLeagueIdentityName;
    LM.leagues._getLeagueEntryIdentityId        = _getLeagueEntryIdentityId;
    LM.leagues._getLeagueEntryIdentityName      = _getLeagueEntryIdentityName;
    LM.leagues._captureLeagueCurrentUserIdentity = _captureLeagueCurrentUserIdentity;
    LM.leagues._isLeagueCurrentUser             = _isLeagueCurrentUser;
    LM.leagues._normalizeLeagueAvatarUrl        = _normalizeLeagueAvatarUrl;
    LM.leagues._resolveOfficialLeaguePrizeData  = _resolveOfficialLeaguePrizeData;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} Alias transfer only: no calls through this map. */
    var globals: Record<string, (...args: never[]) => unknown> = {
        getLeagueTierFromLevel:           getLeagueTierFromLevel,
        _escapeLeagueHtmlText:            _escapeLeagueHtmlText,
        _normalizeLeagueCountryCode:      _normalizeLeagueCountryCode,
        _normalizeLeagueIdentityId:       _normalizeLeagueIdentityId,
        _normalizeLeagueIdentityName:     _normalizeLeagueIdentityName,
        _getLeagueEntryIdentityId:        _getLeagueEntryIdentityId,
        _getLeagueEntryIdentityName:      _getLeagueEntryIdentityName,
        _captureLeagueCurrentUserIdentity: _captureLeagueCurrentUserIdentity,
        _isLeagueCurrentUser:             _isLeagueCurrentUser,
        _normalizeLeagueAvatarUrl:        _normalizeLeagueAvatarUrl,
        _resolveOfficialLeaguePrizeData:  _resolveOfficialLeaguePrizeData
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') {
            window.lmWinSet(name, globals[name]);
        }
    });
})();
