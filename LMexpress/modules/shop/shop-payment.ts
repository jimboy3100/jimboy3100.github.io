// @ts-check
/**
 * shop-payment.js — Payment flow functions extracted from skinsAndDeals.js
 *
 * Handles Xsolla URL validation, IAP beta risk modal, official Agar.io
 * payment service, deal purchases (IAP, soft-currency, bundle), and boosts.
 */
(function () {
    'use strict';
    if (window._lmShopPaymentLoaded) return;
    window._lmShopPaymentLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} });

    /* ── Helper bridges ─────────────────────────────────────────────── */

    var _lmsdT = (LM.shop && LM.shop._lmsdT) || function (k) { return k || ''; }; /* owner: shop-i18n.js */
    var _lmsdE = (LM.shop && LM.shop._lmsdE) || function (k) { return k; }; /* owner: shop-i18n.js */
    var lmShopMsg = (LM.shop && LM.shop.lmShopMsg) || function (_c, k) { return k; }; /* owner: shop-i18n.js */
    /* the fallback has 5 of the 12 slots, so a slot may be missing */
    /** @type {() => Partial<LmShopTheme>} */
    var getShopTheme: () => Partial<LmShopTheme> = (LM.shop && LM.shop.getShopTheme) || function () { return { mc: '#fff', pc: '#1e1e2e', pc2: '#16161e', tc: '#e0e0e0', tc2: '#888' }; }; /* owner: shop-theme.js */

    /* owner: deal-utils.js (LM.shop._showDealBuyConfirmationModal, window alias), loaded before this
     * file; onConfirm runs only after its Confirm button, never without a confirmation. */
    /** @param {string} title @param {string | null} priceText @param {() => void} onConfirm */
    function _confirmDealPurchase(title: string, priceText: string | null, onConfirm: () => void) {
        var confirmFn = (LM.shop && typeof LM.shop._showDealBuyConfirmationModal === 'function')
            ? LM.shop._showDealBuyConfirmationModal
            : (typeof window._showDealBuyConfirmationModal === 'function' ? window._showDealBuyConfirmationModal : null);
        if (confirmFn) return confirmFn(title, priceText, onConfirm);
        console.warn('[SHOP] confirmation modal missing (deal-utils.js), purchase not run');
    }

    /* ── Extracted functions ─────────────────────────────────────────── */

    /** @param {unknown} rawUrl the payment endpoint's iframe_url
     *  @returns {string | null} the URL, null: not an https://secure.xsolla.com/paystation... URL with a token */
    function _getTrustedXsollaPaymentUrl(rawUrl: unknown): string | null {
        try {
            var parsed =
                new URL(
                    String(
                        rawUrl || ''
                    ).trim()
                );

            /*
             * Real-money production payments must use Xsolla's production
             * Pay Station host. Do not permit sandbox, lookalike domains,
             * credentials in the URL, HTTP, or arbitrary ports.
             */
            if (
                parsed.protocol !== 'https:' ||
                parsed.hostname.toLowerCase() !==
                    'secure.xsolla.com' ||
                parsed.port !== '' ||
                parsed.username !== '' ||
                parsed.password !== ''
            ) {
                return null;
            }

            /*
             * Accept Xsolla Pay Station versions used by both the historical
             * Agar.io integration and the current Xsolla integration:
             *
             * /paystation3/...
             * /paystation4/...
             *
             * This deliberately rejects unrelated secure.xsolla.com pages.
             */
            if (
                !/^\/paystation\d*(?:\/|$)/i.test(
                    parsed.pathname
                )
            ) {
                return null;
            }

            /*
             * Legacy Agar.io/Xsolla URLs use access_token.
             * Current Pay Station 4 URLs use token.
             *
             * Accept either, but require a meaningful token value.
             */
            var paymentToken =
                parsed.searchParams.get(
                    'token'
                ) ||
                parsed.searchParams.get(
                    'access_token'
                );

            if (
                !paymentToken ||
                paymentToken.length < 16
            ) {
                return null;
            }

            return parsed.href;
        } catch (error) {
            return null;
        }
    }

    /**
     * Require explicit, per-purchase acceptance before contacting Agar.io's
     * Xsolla endpoint. Consent is never remembered automatically.
     */
    /** @param {string} title @param {string} purchaseId @param {() => void} onAgree runs only after the box is checked and Agree pressed */
    var closeActiveRisk: (() => void) | null = null;
    function _showIAPBetaRiskModal(
        title: string,
        purchaseId: string,
        onAgree: () => void
    ) {
        if (closeActiveRisk) closeActiveRisk();
        var old =
            document.getElementById(
                'iap-beta-risk-modal'
            );

        if (old) {
            old.remove();
        }

        var t =
            getShopTheme();
        if (typeof window.lmUiKit === 'function') window.lmUiKit();

        var modal =
            document.createElement(
                'div'
            );

        modal.id =
            'iap-beta-risk-modal';

        modal.className =
            'lm-modal-overlay';

        modal.setAttribute(
            'role',
            'dialog'
        );

        modal.setAttribute(
            'aria-modal',
            'true'
        );

        modal.setAttribute(
            'aria-labelledby',
            'iap-beta-risk-title'
        );

        modal.style.cssText =
            'position:fixed;' +
            'inset:0;' +
            'z-index:999996;' +
            'display:flex;' +
            'align-items:center;' +
            'justify-content:center;' +
            'background:rgba(0,0,0,0.82);' +
            'backdrop-filter:blur(5px);' +
            'pointer-events:auto;';

        modal.innerHTML =
            '<div style="' +
                /* #200: the main menu panel's look (ui-kit.js --lm-w-bg); the red border and title stay (a warning) */
                'background:var(--lm-w-bg,' + t.pc + ');' + // i18n-ok: CSS
                'border:2px solid #ff5252;' +
                'width:460px;' +
                'max-width:calc(100vw - 30px);' +
                'border-radius:var(--lm-radius,6px);' +
                'overflow:hidden;' +
                'box-shadow:0 14px 40px rgba(0,0,0,0.65);' +
                'font-family:\'Roboto Condensed\',sans-serif;' +
            '">' +

                '<div id="iap-beta-risk-title" style="' +
                    'background:#b71c1c;' +
                    'color:#fff;' +
                    'padding:14px 18px;' +
                    'font-size:17px;' +
                    'font-weight:900;' +
                    'text-align:center;' +
                    'letter-spacing:0.5px;' +
                '">' +
                    '\u26A0 ' + _lmsdE('lmx.sd.betaTitle') +
                '</div>' +

                '<div style="' +
                    'padding:18px 22px;' +
                    'color:' + t.tc + ';' +
                    'font-size:13px;' +
                    'line-height:1.45;' +
                '">' +

                    '<div id="iap-beta-deal-name" style="' +
                        'font-size:15px;' +
                        'font-weight:900;' +
                        'margin-bottom:8px;' +
                    '"></div>' +

                    '<div id="iap-beta-purchase-id" style="' +
                        'font-size:11px;' +
                        'color:' + t.tc2 + ';' +
                        'margin-bottom:14px;' +
                        'word-break:break-all;' +
                    '"></div>' +

                    '<div style="' +
                        'background:rgba(255,82,82,0.12);' +
                        'border:1px solid rgba(255,82,82,0.55);' +
                        'border-radius:var(--lm-radius,6px);' +
                        'padding:12px;' +
                        'margin-bottom:14px;' +
                    '">' +
                        '<b>' + _lmsdE('lmx.sd.betaExperimental') + '</b><br>' +
                        _lmsdE('lmx.sd.betaRisk') + ' ' +
                        '<b>' + _lmsdE('lmx.sd.betaOwnRisk') + '</b>' +
                    '</div>' +

                    '<label style="' +
                        'display:flex;' +
                        'gap:9px;' +
                        'align-items:flex-start;' +
                        'cursor:pointer;' +
                        'font-weight:700;' +
                    '">' +
                        '<input id="iap-beta-risk-checkbox" type="checkbox" style="margin-top:3px;">' +
                        '<span>' + _lmsdE('lmx.sd.betaAccept') + '</span>' +
                    '</label>' +

                '</div>' +

                '<div style="' +
                    'display:flex;' +
                    'gap:10px;' +
                    'padding:13px 18px;' +
                    'background:' + t.pc2 + ';' +
                    'border-top:1px solid rgba(255,255,255,0.1);' +
                '">' +

                    '<button id="iap-beta-disagree" type="button" style="' +
                        'flex:1;' +
                        'padding:11px;' +
                        'border-radius:var(--lm-radius,6px);' +
                        'font-weight:900;' +
                        'font-size:13px;' +
                        'cursor:pointer;' +
                        'background:rgba(255,255,255,0.08);' +
                        'color:' + t.tc + ';' +
                        'border:1px solid rgba(255,255,255,0.18);' +
                    '">' +
                        _lmsdE('lmx.sd.betaDisagree') +
                    '</button>' +

                    '<button id="iap-beta-agree" type="button" disabled style="' +
                        'flex:1;' +
                        'padding:11px;' +
                        'border-radius:var(--lm-radius,6px);' +
                        'font-weight:900;' +
                        'font-size:13px;' +
                        'cursor:not-allowed;' +
                        'background:#d32f2f;' +
                        'color:#fff;' +
                        'border:none;' +
                        'opacity:0.45;' +
                    '">' +
                        _lmsdE('lmx.sd.betaAgree') +
                    '</button>' +

                '</div>' +

            '</div>';

        document.body.appendChild(
            modal
        );

        /* the markup appended just above has these ids */
        /** @type {HTMLElement} */ ((document
            .getElementById(
                'iap-beta-deal-name'
            )) as HTMLElement)
            .textContent =
                String(
                    title ||
                    purchaseId ||
                    _lmsdT('lmx.sd.agarDeal')
                );

        /** @type {HTMLElement} */ ((document
            .getElementById(
                'iap-beta-purchase-id'
            )) as HTMLElement)
            .textContent =
                _lmsdT('lmx.sd.purchaseIdIs', [String(purchaseId || '')]);

        var checkbox = /** @type {HTMLInputElement} */ ((
            document.getElementById(
                'iap-beta-risk-checkbox'
            )) as HTMLInputElement);

        var agreeBtn = /** @type {HTMLButtonElement} */ ((
            document.getElementById(
                'iap-beta-agree'
            )) as HTMLButtonElement);

        var disagreeBtn = /** @type {HTMLButtonElement} */ ((
            document.getElementById(
                'iap-beta-disagree'
            )) as HTMLButtonElement);

        var consumed = false;
        var removalObserver: MutationObserver | null = null;
        function removeModal() {
            consumed = true;
            if (escCtl) escCtl.closed();
            if (closeActiveRisk === removeModal) closeActiveRisk = null;
            if (removalObserver) { removalObserver.disconnect(); removalObserver = null; }
            document.removeEventListener(
                'keydown',
                onKeyDown,
                true
            );

            if (modal.parentNode) {
                modal.parentNode
                    .removeChild(
                        modal
                    );
            }
        }

        function currentRisk() {
            return !consumed && modal.isConnected && document.getElementById('iap-beta-risk-modal') === modal;
        }
        /** @param {Event} [event] */
        function disagree(event?: Event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            removeModal();
        }

        /** @param {Event} [event] */
        function agree(event?: Event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            if (!currentRisk()) {
                removeModal();
                return;
            }
            if (
                !checkbox ||
                !checkbox.checked
            ) {
                return;
            }

            removeModal();

            if (
                typeof onAgree ===
                    'function'
            ) {
                onAgree();
            }
        }

        /* a key pressed after the window stopped being the current one takes it off */
        function onKeyDown() {
            if (!currentRisk()) removeModal();
        }
        /* the Hotkeys window's "Close window" key (#233) answers no: the shared window controller on the close route
         * while it is open (LM.ui.windowControl, modal-chrome.js, #266 FX-UI-19), its own rule (the current one) */
        var payUi = window.LM && window.LM.ui;
        var escCtl = payUi && typeof payUi.windowControl === 'function' ? payUi.windowControl({
            root: function () { return modal; }, shown: currentRisk, close: function (e?: KeyboardEvent) { disagree(e); }, stack: false
        }) : null;

        checkbox.addEventListener(
            'change',
            function() {
                var enabled =
                    checkbox.checked ===
                    true;

                agreeBtn.disabled =
                    !enabled;

                agreeBtn.style.opacity =
                    enabled
                        ? '1'
                        : '0.45';

                agreeBtn.style.cursor =
                    enabled
                        ? 'pointer'
                        : 'not-allowed';
            }
        );

        disagreeBtn.addEventListener(
            'click',
            disagree
        );

        agreeBtn.addEventListener(
            'click',
            agree
        );

        modal.addEventListener(
            'click',
            function(event) {
                if (
                    event.target ===
                    modal
                ) {
                    disagree(
                        event
                    );
                }
            }
        );

        document.addEventListener(
            'keydown',
            onKeyDown,
            true
        );
        if (escCtl) escCtl.listen();

        closeActiveRisk = removeModal;
        if (typeof MutationObserver === 'function') {
            removalObserver = new MutationObserver(function () {
                if (!modal.isConnected || document.getElementById('iap-beta-risk-modal') !== modal) removeModal();
            });
            removalObserver.observe(document.body, { childList: true });
        }
        checkbox.focus();
    }

    /** @returns {LmAgarPaymentService} */
    function getOfficialAgarPaymentService(): LmAgarPaymentService {
        /*
         * agarApp.utils.load is defined in bundle_start.js which Legend Mod
         * does not load. Use a plain XMLHttpRequest instead — it is exactly
         * what the original utils.load() wraps internally.
         */

        /*
         * Production Agar.io Xsolla-session endpoint.
         *
         * agario.js contains a compiled development default, but the production
         * environment config uses payments.agario.miniclippt.com.
         */
        var productionPaymentOrigin =
            'https://payments.agario.miniclippt.com';

        var runtimePaymentEndpoint =
            window.EnvConfig &&
            typeof window.EnvConfig
                .xsolla_endpoint ===
                'string'
                ? window.EnvConfig
                    .xsolla_endpoint
                    .trim()
                : '';

        var paymentEndpoint =
            productionPaymentOrigin;

        if (runtimePaymentEndpoint) {
            try {
                var parsedPaymentEndpoint =
                    new URL(
                        runtimePaymentEndpoint
                    );

                /*
                 * Accept only Agar.io's exact HTTPS production payment origin.
                 * Never silently use payments-dev or another hostname.
                 */
                if (
                    parsedPaymentEndpoint.protocol ===
                        'https:' &&
                    parsedPaymentEndpoint.hostname
                        .toLowerCase() ===
                        'payments.agario.miniclippt.com' &&
                    parsedPaymentEndpoint.port === '' &&
                    (
                        parsedPaymentEndpoint.pathname ===
                            '/' ||
                        parsedPaymentEndpoint.pathname ===
                            ''
                    )
                ) {
                    paymentEndpoint =
                        parsedPaymentEndpoint.origin;
                } else {
                    console.warn(
                        '[SHOP] Ignoring non-production Agar.io payment endpoint:',
                        runtimePaymentEndpoint
                    );
                }
            } catch (
                paymentEndpointError
            ) {
                console.warn(
                    '[SHOP] Invalid runtime Agar.io payment endpoint; using production:',
                    paymentEndpointError
                );
            }
        }

        return {
            payment_endpoint:
                paymentEndpoint,

            getCurrencyCode:
                function() {
                    var selected =
                        String(
                            $(
                                '#BuyDealCurrency'
                            ).val() ||
                            'USD'
                        )
                        .trim()
                        .toUpperCase();

                    return /^[A-Z]{3}$/
                        .test(
                            selected
                        )
                            ? selected
                            : 'USD';
                },

            buyProduct:
                /** @param {string | null | undefined} token @param {string | null | undefined} productId
                 *  @param {string | null | undefined} currencyCode @returns {boolean} true: the request was sent */
                function(
                    token: string | null | undefined,
                    productId: string | null | undefined,
                    currencyCode: string | null | undefined
                ): boolean {
                    token =
                        String(
                            token || ''
                        ).trim();

                    productId =
                        String(
                            productId || ''
                        ).trim();

                    currencyCode =
                        String(
                            currencyCode ||
                            'USD'
                        )
                        .trim()
                        .toUpperCase();

                    if (!token) {
                        throw new Error(
                            'Missing Agar.io Xsolla token.'
                        );
                    }

                    if (
                        !/^[A-Za-z0-9._-]+$/
                            .test(
                                productId
                            )
                    ) {
                        throw new Error(
                            'Invalid purchase ID.'
                        );
                    }

                    if (
                        !/^[A-Z]{3}$/
                            .test(
                                currencyCode
                            )
                    ) {
                        currencyCode =
                            'USD';
                    }

                    /*
                     * Exact request shape from the original client (agario.js line ~39679):
                     *
                     *   endpoint + "/pay/" + token + "/" + productId + "/" + currencyCode
                     *
                     * The token is already encoded by Agar.io. Do not pass it
                     * through encodeURIComponent().
                     */
                    var paymentRequestUrl =
                        paymentEndpoint +
                        '/pay/' +
                        token +
                        '/' +
                        productId +
                        '/' +
                        currencyCode;

                    console.log(
                        '[SHOP] Requesting official Agar.io Xsolla session:',
                        {
                            purchaseId:
                                productId,
                            currency:
                                currencyCode
                        }
                    );

                    var xhr = new XMLHttpRequest();
                    xhr.open('GET', paymentRequestUrl, true);
                    xhr.timeout = 15000;
                    xhr.onload = function() {
                        if (xhr.status < 200 || xhr.status >= 300) {
                            console.error('[SHOP] Agar.io payment endpoint returned HTTP ' + xhr.status);
                            if (window.toastr) {
                                toastr.error(lmShopMsg('shop', 'lmx.sd.payHttp', [xhr.status]));
                            }
                            return;
                        }

                        var data = xhr.responseText;
                        try {
                                /* the endpoint's JSON */
                                var response: { iframe_url?: unknown } | null =
                                    typeof data ===
                                        'string'
                                        ? JSON.parse(
                                            data
                                        )
                                        : data;

                                var trustedXsollaUrl =
                                    _getTrustedXsollaPaymentUrl(
                                        response &&
                                        response
                                            .iframe_url
                                    );

                                if (
                                    !trustedXsollaUrl
                                ) {
                                    throw new Error(
                                        'Rejected payment URL: expected an HTTPS secure.xsolla.com Pay Station URL with an access token. Got: ' +
                                        String(response && response.iframe_url || '(empty)')
                                    );
                                }

                                /* Reproduce exact official flow: #modal-payment-link + .xsolla_container magnificPopup */
                                /* the page's payment <a> */
                                var modalPaymentLink = /** @type {HTMLAnchorElement | null} */ ((
                                    document
                                        .querySelector(
                                            '#modal-payment-link'
                                        )) as HTMLAnchorElement | null);

                                var xsollaContainer: LmJQuery | null =
                                    window.jQuery
                                        ? window
                                            .jQuery(
                                                '.xsolla_container'
                                            )
                                        : null;

                                if (
                                    modalPaymentLink &&
                                    xsollaContainer &&
                                    xsollaContainer
                                        .length &&
                                    typeof xsollaContainer
                                        .magnificPopup ===
                                        'function'
                                ) {
                                    modalPaymentLink
                                        .href =
                                        trustedXsollaUrl;

                                    modalPaymentLink
                                        .rel =
                                        'noopener noreferrer';

                                    xsollaContainer
                                        .magnificPopup({
                                            type:
                                                'iframe',

                                            mainClass:
                                                'mfp-fade',

                                            preloader:
                                                true,

                                            fixedContentPos:
                                                false
                                        });

                                    modalPaymentLink
                                        .click();

                                    console.log(
                                        '[SHOP] Official Xsolla iframe opened:',
                                        { purchaseId: productId }
                                    );

                                    return;
                                }

                                /* Secondary Magnific Popup path */
                                if (
                                    window.jQuery &&
                                    (window.jQuery as LmJQueryStatic)
                                        .magnificPopup &&
                                    typeof (window
                                        .jQuery as LmJQueryStatic)
                                        .magnificPopup
                                        .open ===
                                        'function'
                                ) {
                                    (window.jQuery as LmJQueryStatic)
                                        .magnificPopup
                                        .open({
                                            items: {
                                                src:
                                                    trustedXsollaUrl
                                            },

                                            type:
                                                'iframe',

                                            mainClass:
                                                'mfp-fade',

                                            preloader:
                                                true,

                                            fixedContentPos:
                                                false
                                        });

                                    console.log(
                                        '[SHOP] Xsolla iframe opened through Magnific Popup fallback:',
                                        { purchaseId: productId }
                                    );

                                    return;
                                }

                                /* Last-resort browser tab fallback */
                                var fallbackLink =
                                    document
                                        .createElement(
                                            'a'
                                        );

                                fallbackLink.href =
                                    trustedXsollaUrl;

                                fallbackLink.target =
                                    '_blank';

                                fallbackLink.rel =
                                    'noopener noreferrer';

                                document.body
                                    .appendChild(
                                        fallbackLink
                                    );

                                fallbackLink.click();
                                fallbackLink.remove();
                            } catch (
                                responseError
                            ) {
                                console.error(
                                    '[SHOP] Agar.io returned an invalid or untrusted Xsolla response:',
                                    responseError
                                );

                                if (
                                    window.toastr
                                ) {
                                    toastr.error(
                                        lmShopMsg('shop', 'lmx.sd.payBlocked')
                                    );
                                }
                            }
                    };
                    xhr.onerror = function() {
                        console.error('[SHOP] Network error contacting Agar.io payment endpoint');
                        if (window.toastr) {
                            toastr.error(lmShopMsg('shop', 'lmx.sd.payNetwork'));
                        }
                    };
                    xhr.ontimeout = function() {
                        console.error('[SHOP] Agar.io payment endpoint timed out');
                        if (window.toastr) {
                            toastr.error(lmShopMsg('shop', 'lmx.sd.payTimeout'));
                        }
                    };
                    xhr.send();

                    return true;
                }
        };
    }

    /** @param {string | null | undefined} purchaseId @param {LmIapOptions} [options] riskAccepted: the BETA agreement was accepted
     *  @returns {boolean} true: the purchase was started */
    function openOfficialAgarIAP(
        purchaseId: string | null | undefined,
        options?: LmIapOptions
    ): boolean {
        options =
            options || {};

        purchaseId =
            String(
                purchaseId || ''
            ).trim();

        if (
            !purchaseId ||
            !/^[A-Za-z0-9._-]+$/
                .test(
                    purchaseId
                )
        ) {
            if (
                window.toastr
            ) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.badPurchaseId')
                );
            }

            return false;
        }

        /*
         * Generic mobile price-tier SKUs do not identify a bundle on web:
         * Xsolla charges for them but agar.io delivers nothing. Never sell them.
         */
        if (
            /\.tier_\d+$/
                .test(
                    purchaseId
                )
        ) {
            console.warn(
                '[SHOP] Blocked generic price-tier purchase ID:',
                purchaseId
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.notOnWeb')
                );
            }

            return false;
        }

        var allowedCfg = (LM.shop && typeof LM.shop._lmPurchaseAllowedForShownConfig === 'function')
            ? LM.shop._lmPurchaseAllowedForShownConfig(purchaseId)
            : (typeof window._lmPurchaseAllowedForShownConfig === 'function' && window._lmPurchaseAllowedForShownConfig(purchaseId));
        if (!allowedCfg) {
            console.warn(
                '[SHOP] Blocked purchase from a non-live config:',
                purchaseId,
                window.MiniclipConfigDestination
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.oldVersionItem')
                );
            }

            return false;
        }

        var officialUser =
            window.Core &&
            window.Core.user
                ? window.Core.user
                : null;

        /*
         * xsollaToken is already encoded by the official client.
         */
        var xsollaToken =
            (
                officialUser &&
                officialUser
                    .xsollaToken
            ) ||
            window.agarioEncodedUID ||
            '';

        /* If the "Friend UID" checkbox is checked, override with the manual UID input */
        var usingFriendUID = false;
        var lockUIDCheckbox = /** @type {HTMLInputElement | null} */ ((document.getElementById('checkBoxLockUID')) as HTMLInputElement | null);
        if (lockUIDCheckbox && lockUIDCheckbox.checked) {
            var manualUID = String($('#agario_uid_input').val() || '').trim();
            if (manualUID.length > 10) {
                xsollaToken = manualUID;
                usingFriendUID = true;
            }
        }

        if (!xsollaToken) {
            if (
                window.toastr
            ) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.noPayToken')
                );
            }

            return false;
        }


        var paymentService =
            getOfficialAgarPaymentService();

        if (
            !paymentService ||
            !paymentService
                .payment_endpoint
        ) {
            if (
                window.toastr
            ) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.payServiceNotReady')
                );
            }

            return false;
        }

        var currency =
            typeof paymentService
                .getCurrencyCode ===
                'function'
                ? paymentService
                    .getCurrencyCode()
                : 'USD';

        /*
         * No request is sent to Agar.io and no Xsolla page is opened until the
         * user checks the responsibility box and presses Agree.
         */
        if (
            options.riskAccepted !==
            true
        ) {
            _showIAPBetaRiskModal(
                options.description ||
                    purchaseId,

                purchaseId,

                function() {
                    /** @type {LmIapOptions} */
                    var acceptedOptions: LmIapOptions =
                        {};

                    var optionKey;

                    for (
                        optionKey in
                        options
                    ) {
                        if (
                            Object.prototype
                                .hasOwnProperty
                                .call(
                                    options,
                                    optionKey
                                )
                        ) {
                            acceptedOptions[
                                optionKey
                            ] =
                                options[
                                    optionKey
                                ];
                        }
                    }

                    acceptedOptions
                        .riskAccepted =
                        true;

                    var started =
                        openOfficialAgarIAP(
                            purchaseId,
                            acceptedOptions
                        );

                    if (
                        started &&
                        window.toastr
                    ) {
                        toastr.info(
                            lmShopMsg('shop', 'lmx.sd.payStarted')
                        );
                    }
                }
            );

            return false;
        }

        console.log(
            '[SHOP] User accepted BETA purchase risk:',
            {
                purchaseId:
                    purchaseId,

                currency:
                    currency
            }
        );

        /*
         * Current catalogue products must go through Agar.io's own purchase API.
         * It uses the payment model already configured by the live production
         * environment.
         */
        /*
         * The official makePurchase always credits Core.user.xsollaToken and charges in
         * the client's own currency. Skip it when the user chose a Friend UID (the gift
         * went to the buyer) or a currency other than the client's (the card showed one
         * price, Xsolla charged another): the direct request below honours both.
         */
        var officialCurrency = '';
        try {
            /* a missing part of the pay model gives '' as the throw of the direct read did */
            var officialPay = window.Core && window.Core.services && window.Core.services.shop ? window.Core.services.shop._payModel : null;
            officialCurrency = String(
                (officialPay && officialPay.getCurrencyCode ? officialPay.getCurrencyCode() : '') || ''
            ).toUpperCase();
        } catch (officialCurrencyError) {
            officialCurrency = '';
        }

        var officialPurchaseMatchesChoice =
            !usingFriendUID &&
            (!officialCurrency || officialCurrency === currency);

        if (
            officialPurchaseMatchesChoice &&
            window.agarApp &&
            window.agarApp.API &&
            typeof window.agarApp.API
                .makePurchase ===
                'function'
        ) {
            try {
                var officialPurchaseResult =
                    window.agarApp.API
                        .makePurchase(
                            purchaseId,
                            true,
                            true
                        );

                if (
                    officialPurchaseResult !==
                    false
                ) {
                    console.log(
                        '[SHOP] Purchase accepted by official Agar.io API:',
                        {
                            purchaseId:
                                purchaseId
                        }
                    );

                    return true;
                }

                console.warn(
                    '[SHOP] Product was not accepted by the current Agar.io catalogue; trying production payment fallback:',
                    {
                        purchaseId:
                            purchaseId
                    }
                );
            } catch (
                officialPurchaseError
            ) {
                console.warn(
                    '[SHOP] Official Agar.io API could not open this purchase; trying production payment fallback:',
                    officialPurchaseError
                );
            }
        }

        /*
         * This fallback is only for historical IDs not recognized by the current
         * catalogue. It now uses the production payment origin, never payments-dev.
         */
        console.log(
            '[SHOP] Requesting production Agar.io Xsolla session:',
            {
                purchaseId:
                    purchaseId,

                currency:
                    currency,

                endpoint:
                    paymentService
                        .payment_endpoint
            }
        );

        try {
            return paymentService
                .buyProduct(
                    xsollaToken,
                    purchaseId,
                    currency
                ) === true;
        } catch (
            paymentError
        ) {
            console.error(
                '[SHOP] Agar.io payment request failed:',
                paymentError
            );

            if (window.toastr) {
                toastr.error(
                    lmShopMsg('shop', 'lmx.sd.paySessionFailed')
                );
            }

            return false;
        }
    }

    /**
     * Start an IAP purchase. openOfficialAgarIAP enforces the mandatory BETA
     * agreement itself, so no caller can bypass the warning accidentally.
     */
    /** @param {string} dealId @param {string} [dealDesc] @returns {boolean} */
    function buyDealIAP(
        dealId: string,
        dealDesc?: string
    ): boolean {
        if (
            typeof window
                .validateShopIntegrity ===
                'function' &&
            !window
                .validateShopIntegrity(
                    'buy deal'
                )
        ) {
            return false;
        }

        return openOfficialAgarIAP(
            dealId,
            {
                description:
                    dealDesc ||
                    dealId
            }
        );
    }

    /** @returns {boolean} */
    function _dealLiveCfgOk(): boolean {
        var fn = (LM.shop && typeof LM.shop._lmShopShowsLiveConfig === 'function' && LM.shop._lmShopShowsLiveConfig) ||
            (typeof window._lmShopShowsLiveConfig === 'function' && window._lmShopShowsLiveConfig);
        return typeof fn === 'function' && !!fn();
    }

    /** @param {string} purchaseId @returns {{ hasTable: boolean, row: { cost: number, currencyKind: string } | null }} */
    function _resolveSoftDealInConfig(purchaseId: string): { hasTable: boolean, row: { cost: number, currencyKind: string } | null } {
        var softGc: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
        var rows = softGc['Wallet - Soft Purchases'];
        if (!Array.isArray(rows)) return { hasTable: false, row: null };
        for (var i = 0; i < rows.length; i++) {
            var sp = rows[i];
            if (!sp || (sp['purchaseId'] || sp['id']) !== purchaseId) continue;
            var amt = Number(sp['currencyAmount']);
            if (!isFinite(amt) || amt < 0) amt = 0;
            var rawCur = String(sp['currencyType'] || sp['currencyProductId'] || '').toLowerCase();
            var kind = rawCur.indexOf('dna') !== -1 ? 'dna' : rawCur.indexOf('coin') !== -1 ? 'coin' : rawCur.replace(/[^\w ]/g, '');
            return { hasTable: true, row: { cost: amt, currencyKind: kind } };
        }
        return { hasTable: true, row: null };
    }

    /** @param {string} purchaseId @param {number} cost @param {string} [currencyType] */
    function buyDealSoft(purchaseId: string, cost: number, currencyType?: string) {
        if (window._lmRoomShopOff && window._lmRoomShopOff()) {
            return;
        }
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('buy deal')) {
            return;
        }
        if (typeof window.softPurchase !== 'function') {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.protocolJoin'));
            return;
        }
        /* the price shown comes from the shown config, the server charges today's price: an older
         * library version or a custom config does not buy (shop-config-validation.js; fail closed) */
        if (!_dealLiveCfgOk()) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
            return;
        }
        /* this deal waits for the server's answer (opcode 71): sending it again only failed with an error */
        if (typeof window._lmHasPendingSoftPurchase === 'function' && window._lmHasPendingSoftPurchase(purchaseId)) {
            toastr && toastr.info(lmShopMsg('shop', 'lmx.ui.purchasePending'));
            return;
        }

        var expectedCost = Number(cost);
        if (!isFinite(expectedCost) || expectedCost < 0) expectedCost = 0;
        var reqCurRaw = String(currencyType || '').toLowerCase();
        var expectedKind = reqCurRaw.indexOf('dna') !== -1 ? 'dna' : reqCurRaw.indexOf('coin') !== -1 ? 'coin' : reqCurRaw.replace(/[^\w ]/g, '');
        var initDeal = _resolveSoftDealInConfig(purchaseId);
        if (initDeal.hasTable && (!initDeal.row || initDeal.row.cost !== expectedCost || initDeal.row.currencyKind !== expectedKind)) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
            return;
        }
        var dealSnap = {
            uid: typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '',
            encodedUid: String(window.agarioEncodedUID || ''),
            authGen: window.master && typeof window.master.authGeneration === 'number' ? window.master.authGeneration : 0,
            connSeq: window.legendmod && typeof window.legendmod._connectSeq === 'number' ? window.legendmod._connectSeq : 0,
            cfg: window.GameConfiguration,
            dest: String(window.MiniclipConfigDestination || ''),
            ver: String(window.agarversion || ''),
            hasTable: initDeal.hasTable
        };

        var title = purchaseId.replace(/com\.miniclip\.agar\.io\./g, '').replace(/_/g, ' ');
        var priceText = (currencyType || '').indexOf('dna') !== -1
            ? _lmsdT('lmx.sd.dnaN', [cost.toLocaleString()]) + ' \uD83E\uDDEC'
            : _lmsdT('lmx.sd.coinsN', [cost.toLocaleString()]) + ' \uD83D\uDCB0';

        _confirmDealPurchase(title, priceText, function() {
            if (window._lmRoomShopOff && window._lmRoomShopOff()) return;
            if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('buy deal')) return;
            if (typeof window.softPurchase !== 'function') {
                toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.protocolJoin'));
                return;
            }
            if (!_dealLiveCfgOk()) {
                toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
                return;
            }
            if (typeof window._lmHasPendingSoftPurchase === 'function' && window._lmHasPendingSoftPurchase(purchaseId)) {
                toastr && toastr.info(lmShopMsg('shop', 'lmx.ui.purchasePending'));
                return;
            }
            var nowUid = typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '';
            var nowEnc = String(window.agarioEncodedUID || '');
            var nowAuth = window.master && typeof window.master.authGeneration === 'number' ? window.master.authGeneration : 0;
            var nowConn = window.legendmod && typeof window.legendmod._connectSeq === 'number' ? window.legendmod._connectSeq : 0;
            var nowDest = String(window.MiniclipConfigDestination || '');
            var nowVer = String(window.agarversion || '');
            if (nowUid !== dealSnap.uid || nowEnc !== dealSnap.encodedUid || nowAuth !== dealSnap.authGen ||
                nowConn !== dealSnap.connSeq || window.GameConfiguration !== dealSnap.cfg ||
                nowDest !== dealSnap.dest || nowVer !== dealSnap.ver) {
                toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
                return;
            }
            var curDeal = _resolveSoftDealInConfig(purchaseId);
            if ((dealSnap.hasTable || curDeal.hasTable) &&
                (!curDeal.row || curDeal.row.cost !== expectedCost || curDeal.row.currencyKind !== expectedKind)) {
                toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
                return;
            }

            // Disable all deal Buy buttons to prevent double-clicks
            if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                LM.shop.setDealButtonsEnabled(false);
            }

            var dealReleased = false;
            function reenableDealButtons() {
                if (dealReleased) return;
                dealReleased = true;
                if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                    LM.shop.setDealButtonsEnabled(true);
                }
                if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') LM.shop.updateDealsBalance();
            }

            toastr.info(lmShopMsg('shop', 'lmx.sd.sendingPurchase'));
            /*
             * Re-enable the buttons only when Agar.io answered (opcode 71) or the
             * request timed out. The old fixed 10s re-enable was shorter than the
             * 20s purchase timeout and allowed buying the same deal twice.
             */
            var dealSent = window.softPurchase(purchaseId, {
                kind: 'deal',
                onSuccess: function () {
                    toastr.success(lmShopMsg('shop', 'lmx.sd.purchaseOk'));
                    reenableDealButtons();
                },
                onFailure: /** @param {unknown} resultCode 2: not enough currency */ function (resultCode: unknown) {
                    toastr.error(lmShopMsg('shop', resultCode === 2 ? 'lmx.sd.purchaseNoFunds' : 'lmx.sd.purchaseFailed'));
                    reenableDealButtons();
                },
                onTimeout: function () {
                    toastr.error(lmShopMsg('shop', 'lmx.sd.purchaseUnconfirmed'));
                    reenableDealButtons();
                }
            }) === true;

            if (!dealSent) {
                toastr.error(lmShopMsg('shop', 'lmx.sd.purchaseSendFailed'));
                reenableDealButtons();
            } else if (typeof window._lmRestoreWhenPurchaseSettled === 'function') {
                /* the purchase's owner (agar-actions.js) calls none of the callbacks above when its
                 * connection or login was replaced meanwhile (a reconnect, a token refresh): the Buy
                 * buttons stayed disabled, also after the Shop was closed and opened again (the deals
                 * grid is kept). The settle poller (modal-chrome.js) gives them back then. */
                window._lmRestoreWhenPurchaseSettled(purchaseId, reenableDealButtons);
            }
        });
    }

    /**
     * Buy a deal via offer bundle — opcode 77 (Offer_bundle_request)
     * Used for bundles with type "OFFER" in the official client.
     * Response comes on opcode 78 — ogario.v4.js case 78.
     */
    /** @param {string} bundleId @param {string} [dealDesc] @returns {boolean | void} false: refused before sending */
    function buyDealBundle(bundleId: string, dealDesc?: string): boolean | void {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('purchase deal bundle')) {
            return;
        }
        if (LM.shop && typeof LM.shop._lmIsConfigLoadPendingOrFailed === 'function' && LM.shop._lmIsConfigLoadPendingOrFailed()) {
            if (window.toastr) toastr.error(lmShopMsg('shop', 'lmx.sd.liveConfigOnly'));
            return false;
        }

        var gameConfig: LmGcSections = Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
        var configuredIaps = gameConfig['Wallet - In-App Purchases'] || [];

        /*
         * Some historical configurations expose the same bundle through visual
         * metadata and an IAP entry. In that case, use the IAP purchase ID and
         * the archived payment route — not opcode 77.
         */
        for (var iapIndex = 0; iapIndex < configuredIaps.length; iapIndex++) {
            var historicalIap = configuredIaps[iapIndex];
            if (historicalIap && String(historicalIap['bundleId']) === String(bundleId)) {
                return buyDealIAP(historicalIap['id'], dealDesc || historicalIap['bundleId']);
            }
        }

        var offerableBundles = gameConfig['Wallet - Offerable Bundles'] || [];
        var isOfferable = offerableBundles.some(/** @param {LmGcOfferableBundleRow | null} item */ function(item: LmGcOfferableBundleRow | null) {
            return item && String(item.bundleId) === String(bundleId);
        });

        if (!isOfferable) {
            if (window.toastr) toastr.error(lmShopMsg('shop', 'lmx.sd.bundleUnknown'));
            return false;
        }

        if (!(window.core && window.core.proxyMobileData) || !window.application || !window.application.sendProto) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.protocolJoin'));
            return;
        }

        _confirmDealPurchase(dealDesc || bundleId, _lmsdT('lmx.sd.offerableBundle'), function() {
            if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                LM.shop.setDealButtonsEnabled(false);
            }

            try {
                /*
                 * The official dispatcher resolves this as type OFFER and sends
                 * Offer_bundle_request, opcode 77. No purchase URL is involved.
                 */
                /* sendProto returns false when nothing went out (login not confirmed). */
                if (window.application.sendProto(77, { offerBundleRequestField: { bundleId: bundleId } }) !== true) {
                    throw new Error('Offer bundle request was not sent');
                }
                toastr.info(lmShopMsg('shop', 'lmx.sd.bundleSent'));
                console.log('[SHOP] Sent offer bundle request for ' + bundleId);
            } catch (error) {
                console.error('[SHOP] Official offer purchase failed:', error);
                toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.bundleSendFailed'));
                if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                    LM.shop.setDealButtonsEnabled(true);
                }
                return;
            }

            if (window._dealBundleTimeout) clearTimeout(window._dealBundleTimeout);
            var timer = setTimeout(function() {
                if (window._dealBundleTimeout !== timer) return;
                window._dealBundleTimeout = null;
                if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                    LM.shop.setDealButtonsEnabled(true);
                }
                if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') LM.shop.updateDealsBalance();
            }, 10000);
            window._dealBundleTimeout = timer;
        });
    }

    /**
     * Activate a boost — opcode 112 (Activate_boost_request)
     * Response comes on opcode 113 — ogario.v4.js case 113.
     */
    /** @param {string} productId */
    function activateBoost(productId: string) {
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('activate boost')) {
            return;
        }
        if (!(window.core && window.core.proxyMobileData) || !window.application || !window.application.activateBoost ||
            typeof window.useConfiguredBoost !== 'function') {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.protocolJoin'));
            return;
        }
        var displayName = productId.replace(/_/g, ' ');

        _confirmDealPurchase(_lmsdT('lmx.sd.activateName', [displayName]), null, function() {
            // Disable all deal buttons to prevent double-clicks
            if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                LM.shop.setDealButtonsEnabled(false);
            }

            /* the one boost owner (agar-actions.js useBoost): it refuses a second activation while the
             * first waits for the server (opcode 113), so a boost is not used up twice. An owned boost
             * that the shown config does not list is activated by its own id (unlisted); every refusal
             * is reported once, by the owner (failMsg: the request was not sent) */
            var sent = window.useConfiguredBoost(productId, { unlisted: true, failMsg: lmShopMsg('shop', 'lmx.sd.boostFailed') });
            if (!sent) {
                if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) { LM.shop.setDealButtonsEnabled(true); }
                return;
            }

            if (window._boostTimeout) clearTimeout(window._boostTimeout);
            var timer = setTimeout(function() {
                if (window._boostTimeout !== timer) return;
                window._boostTimeout = null;
                if (window.LM && LM.shop && LM.shop.setDealButtonsEnabled) {
                    LM.shop.setDealButtonsEnabled(true);
                }
                if (LM.shop && typeof LM.shop.updateDealsBalance === 'function') LM.shop.updateDealsBalance();
            }, 10000);
            window._boostTimeout = timer;
        });
    }

    function buydeals() {
        if (!window.loggedIn) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.needLoginDeals'));
            return;
        }
        if (!window.agarioEncodedUID) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.noPaymentUid'));
            return;
        }
        var purchaseId = $("#ss-select-purchases option:selected").val();
        if (!purchaseId) {
            toastr && toastr.warning(lmShopMsg('shop', 'lmx.sd.selectDeal'));
            return;
        }
        /* Use the official IPayment service instead of the dead payments.agar.io hostname */
        var started = openOfficialAgarIAP(purchaseId, { description: purchaseId });
        if (!started) {
            toastr && toastr.error(lmShopMsg('shop', 'lmx.sd.payFlowFailed'));
        }
    }

    /* ── Register on LM.shop ────────────────────────────────────────── */

    LM.shop._getTrustedXsollaPaymentUrl     = _getTrustedXsollaPaymentUrl;
    LM.shop._showIAPBetaRiskModal           = _showIAPBetaRiskModal;
    LM.shop.getOfficialAgarPaymentService   = getOfficialAgarPaymentService;
    LM.shop.openOfficialAgarIAP             = openOfficialAgarIAP;
    LM.shop.buyDealIAP                      = buyDealIAP;
    LM.shop.buyDealSoft                     = buyDealSoft;
    LM.shop.buyDealBundle                   = buyDealBundle;
    LM.shop.activateBoost                   = activateBoost;
    LM.shop.buydeals                        = buydeals;

    /* ── Backward-compat window globals ─────────────────────────────── */

    if (typeof window._getTrustedXsollaPaymentUrl === 'undefined')   window._getTrustedXsollaPaymentUrl   = _getTrustedXsollaPaymentUrl;
    if (typeof window._showIAPBetaRiskModal === 'undefined')         window._showIAPBetaRiskModal         = _showIAPBetaRiskModal;
    if (typeof window.getOfficialAgarPaymentService === 'undefined') window.getOfficialAgarPaymentService = getOfficialAgarPaymentService;
    if (typeof window.openOfficialAgarIAP === 'undefined')           window.openOfficialAgarIAP           = openOfficialAgarIAP;
    if (typeof window.buyDealIAP === 'undefined')                    window.buyDealIAP                    = buyDealIAP;
    if (typeof window.buyDealSoft === 'undefined')                   window.buyDealSoft                   = buyDealSoft;
    if (typeof window.buyDealBundle === 'undefined')                 window.buyDealBundle                 = buyDealBundle;
    if (typeof window.activateBoost === 'undefined')                 window.activateBoost                 = activateBoost;
    if (typeof window.buydeals === 'undefined')                      window.buydeals                      = buydeals;

})();
