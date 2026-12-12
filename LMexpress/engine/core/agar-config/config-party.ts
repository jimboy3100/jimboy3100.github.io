// @ts-check
/* config-party.js — GameConfiguration Party mode: the static party setting and settings, token normalization, invite and
 * join. Moved unchanged from config-evaluators.js (#80 D3) and config-economy.js (#80 G7).
 */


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
        /** @type {string} */ key: string,
        /** @type {unknown} */ fallbackValue: unknown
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
            row['value'] ===
                undefined
        ) {
            return fallbackValue;
        }

        return row['value'];
    };


/*
 * Full Party configuration as one plain object.
 */
window.getAgarPartySettings =
    function () {
        const index =
            window
                .getAgarConfigIndex();

        var output: Record<string, unknown> =
            Object.create(null);

        if (
            !index ||
            !index
                .partySettingByKey
        ) {
            return output;
        }

        Object
            .keys(
                index
                    .partySettingByKey
            )
            .forEach(
                function (
                    key
                ) {
                    var row =
                        index
                            .partySettingByKey[
                                key
                            ];

                    if (
                        row &&
                        row['value'] !==
                            undefined
                    ) {
                        output[key] =
                            row['value'];
                    }
                }
            );

        return output;
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * PARTY TOKEN NORMALIZATION / VALIDATION
 * ═══════════════════════════════════════════════════════════════════
 *
 * Accept all representations:
 *
 *      ABCDEF
 *      #ABCDEF
 *      https://agar.io/#ABCDEF
 *      https://r.agar.io/?party=ABCDEF
 *
 * GameConfiguration is authoritative for partyCodeLength,
 * partyLinkUrlPrefix, and partyLinkQuery.
 */
/* Side-effect free: returns '' for invalid and for mobile ("M" + code) tokens and sets
 * window._lmLastPartyTokenMobile; only joinAgarPartyToken opens the mobile dialog. */
window.normalizeAgarPartyToken =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        window._lmLastPartyTokenMobile = false;
        var value =
            String(
                partyToken || ''
            ).trim();

        if (!value) {
            return '';
        }

        /* 1. Hash representation: #ABCDEF or https://agar.io/#ABCDEF */
        var hashIndex =
            value.lastIndexOf('#');

        if (hashIndex !== -1) {
            value = value.substring(hashIndex + 1);

        } else {
            /* 2. Configured short-link: https://r.agar.io/?party=ABCDEF */
            try {
                var parsedUrl =
                    new URL(value, window.location.href);

                var queryName =
                    String(
                        window.getAgarPartySetting(
                            'partyLinkQuery', 'party'
                        ) || 'party'
                    ).trim().replace(/^\?+/, '').replace(/=+$/, '');

                var queryToken =
                    parsedUrl.searchParams.get(queryName);

                if (queryToken) {
                    value = queryToken;
                }
            } catch (parseError) {
                /* Plain tokens will fail URL parsing; expected */
            }
        }

        value = String(value || '').trim().replace(/^#+/, '');


        var expectedLength =
            Number(
                window.getAgarPartySetting('partyCodeLength', 6)
            );

        if (!Number.isFinite(expectedLength) || expectedLength <= 0) {
            expectedLength = 6;
        }
        expectedLength = Math.floor(expectedLength);


        /* M-prefixed 7-char code = mobile Party code */
        if (
            value.length === expectedLength + 1 &&
            value.charAt(0).toUpperCase() === 'M'
        ) {
            window._lmLastPartyTokenMobile = true;
            return '';
        }


        if (value.length !== expectedLength) {
            return '';
        }

        return value;
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * CONFIGURED SHORT PARTY INVITE
 * ═══════════════════════════════════════════════════════════════════
 *
 * GameConfiguration:
 *      partyLinkUrlPrefix = https://r.agar.io
 *      partyLinkQuery     = party
 *
 * Result: https://r.agar.io/?party=ABCDEF
 */
window.buildAgarPartyInviteUrl =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token) {
            return '';
        }

        var prefix =
            String(
                window.getAgarPartySetting(
                    'partyLinkUrlPrefix', 'https://r.agar.io'
                ) || 'https://r.agar.io'
            ).trim().replace(/\/+$/, '');

        var query =
            String(
                window.getAgarPartySetting(
                    'partyLinkQuery', 'party'
                ) || 'party'
            ).trim().replace(/^\?+/, '').replace(/=+$/, '');

        if (!prefix || !query) {
            return 'https://agar.io/#' + encodeURIComponent(token);
        }

        return (
            prefix + '/?' +
            encodeURIComponent(query) + '=' +
            encodeURIComponent(token)
        );
    };


/*
 * Standard web-client representation.
 */
window.buildAgarPartyDirectUrl =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token) {
            return '';
        }

        return 'https://agar.io/#' + encodeURIComponent(token);
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * OFFICIAL PARTY JOIN
 * ═══════════════════════════════════════════════════════════════════
 *
 * Uses agarApp.API.joinParty(token, success, failure).
 */
window.joinAgarPartyToken =
    /** @param {unknown} partyToken @param {(token: string) => void} [onSuccess] @param {(reason: unknown) => void} [onError] */
    function (
        partyToken: unknown,
        onSuccess?: (token: string) => void,
        onError?: (reason: unknown) => void
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token && window._lmLastPartyTokenMobile) {
            /* Mobile Party code: the official client shows its own dialog for it. */
            try {
                if (
                    window.agarApp &&
                    window.agarApp.API &&
                    typeof window.agarApp.API.showMobilePartyCodeDialog === 'function'
                ) {
                    window.agarApp.API.showMobilePartyCodeDialog();
                }
            } catch (mobileDialogError) {
                console.warn('[LM PARTY] Mobile dialog error:', mobileDialogError);
            }
            if (typeof onError === 'function') onError('mobile_code');
            return false;
        }

        if (!token) {
            if (window.toastr) {
                toastr.warning(_lmG1tag('game1.tag.party', 'game1.party.badCode'));
            }
            if (typeof onError === 'function') onError('invalid_code');
            return false;
        }


        /* Authoritative official client path */
        if (
            window.agarApp &&
            window.agarApp.API &&
            typeof window.agarApp.API.joinParty === 'function'
        ) {
            try {
                window.agarApp.API.joinParty(
                    token,

                    function () {
                        try {
                            if (
                                window.agarApp && window.agarApp.API &&
                                typeof window.agarApp.API.setPartyToken === 'function'
                            ) {
                                window.agarApp.API.setPartyToken(token);
                            }
                        } catch (setErr) {
                            console.warn('[LM PARTY] setPartyToken failed:', setErr);
                        }

                        try {
                            if (window.history && typeof window.history.replaceState === 'function') {
                                window.history.replaceState(null, '', '#' + token);
                            } else {
                                window.location.hash = token;
                            }
                        } catch (histErr) { }

                        if (typeof onSuccess === 'function') onSuccess(token);
                    },

                    /** @param {unknown} reason */
                    function (reason: unknown) {
                        console.warn('[LM PARTY] Join rejected:', reason);
                        if (window.toastr) {
                            toastr.warning(
                                (reason ? _lmG1tag('game1.tag.party', 'game1.party.joinFailedWhy', [_lmG1e(String(reason))]) : _lmG1tag('game1.tag.party', 'game1.party.joinFailed')),
                                /* the reason can name the party: held while Streamer Mode is on (notifications.js) */
                                '', reason ? { lmPrivate: 'party' } : undefined
                            );
                        }
                        if (typeof onError === 'function') onError(reason);
                    }
                );

                return true;
            } catch (joinErr) {
                console.warn('[LM PARTY] agarApp.API.joinParty failed:', joinErr);
            }
        }


        /* Legacy LM DOM fallback */
        try {
            $('#party-token, #joinPartyToken').val(token);
            var legacyBtn = document.getElementById('join-party-btn');
            if (legacyBtn) {
                legacyBtn.click();
                return true;
            }
        } catch (legacyErr) {
            console.warn('[LM PARTY] Legacy fallback failed:', legacyErr);
        }

        if (window.toastr) {
            toastr.warning(_lmG1tag('game1.tag.party', 'game1.party.noApi'));
        }
        if (typeof onError === 'function') onError('party_api_unavailable');
        return false;
    };

window._lmCore_config_party = true;
