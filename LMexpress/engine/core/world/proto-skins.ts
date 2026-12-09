// @ts-check
/* proto-skins.js: the protobuf (102) skin responses: soft purchase, skin create and skin delete.
 * Moved unchanged from world/packet-dispatcher.js (ARCH-A5); loaded just after proto-account.js,
 * unpackageMessage (proto-account.js) calls them.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /* #80 C4: skin delete response (unpackageMessage case 152) */
        _lmProtoSkinDelete(sdr) {
            // Skin delete response/notification
            try {
                /* clear the recovery timer of this skin's delete only (skin-equip.js): another pending delete
                 * keeps its own; a response without an id settles none (#146 LM-SHOP-OP-02) */
                var delTimers = window._lmSkinDeleteTimers, delId = sdr && sdr.skinId ? String(sdr.skinId) : '';
                var delTimer = delId && delTimers ? delTimers[delId] : undefined;
                if (delTimers && delTimer) { clearTimeout(delTimer); delete delTimers[delId]; }
                if (sdr) {
                    var deletedId = sdr.skinId || '';
                    console.log("[LM] Skin Delete Response — skinId: " + deletedId);
                    // Remove from user.skins so isSkinOwned stops matching
                    if (deletedId && this.user && this.user.skins) {
                        delete this.user.skins[deletedId];
                        // Also try removing the getLink-mapped key
                        var skinLink = this.getLink(deletedId);
                        if (skinLink && skinLink[0]) delete this.user.skins[skinLink[0]];
                    }
                    // Unequip if this skin was currently equipped
                    /* #146 RA-17-01: storage is optional; the acknowledged delete must settle even if reads or writes throw. */
                    if (deletedId) {
                        try {
                            if (localStorage.getItem('equippedSkinId') === deletedId) {
                                try { localStorage.removeItem('equippedSkinImage'); } catch (e) { }
                                try { localStorage.removeItem('equippedSkinId'); } catch (e) { }
                            }
                        } catch (e) { }
                    }
                    /* the server's equipped id and a pending equip of the deleted skin go too: the shop's
                     * next sync (syncEquippedSkinFromServer) wrote the deleted id back from them
                     * (#146 LM-CONCEPT-SKIN-04); another skin's equip stays */
                    if (deletedId && window.serverEquippedSkinId === deletedId) window.serverEquippedSkinId = '';
                    if (deletedId && window._lmSkinEquipId === deletedId) { window._lmSkinEquipId = null; window._lmSkinEquipTime = 0; }
                    this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.skinDeleted') + (deletedId ? ' (' + deletedId.substring(0, 20) + '...)' : ''));
                } else {
                    console.log("[LM] Skin Delete — opcode 152 received (no response data)");
                    this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.skinDeleted'));
                }
                try { this.createSkinsHTML(); } catch (e) { }
                this._lmRefreshPurchaseUi(true, false);

            } catch (sdErr) {
                console.warn("[LM] Error handling skin delete:", sdErr);
            }
        },
        /* #80 C4: soft purchase response (unpackageMessage case 71) */
        _lmProtoSoftPurchase(sp) {
            // Soft purchase response (DNA/coin purchase)
            try {

                if (!sp) {
                    console.warn(
                        "[LM] Opcode 71 contained no softPurchaseResponseField."
                    );

                    return;
                }

                /*
                 * Do not convert a missing result into zero.
                 *
                 * Result zero may be a legitimate protocol value,
                 * but an absent result is not a successful purchase.
                 */
                /* protobufjs puts the proto3 default (0) on the prototype,
                 * so only an own property is a real result. */
                var hasSoftPurchaseResult =
                    Object.prototype.hasOwnProperty.call(sp, 'result') &&
                    sp.result !==
                        undefined &&
                    sp.result !==
                        null;

                var spResult =
                    hasSoftPurchaseResult
                        ? Number(
                            sp.result
                        )
                        : NaN;

                var spId =
                    String(
                        sp.purchaseId ||
                        ""
                    ).trim();

                console.log(
                    "[LM] Soft Purchase Response:",
                    {
                        result:
                            spResult,

                        purchaseId:
                            spId,

                        productUpdates:
                            sp.productUpdates ||
                            []
                    }
                );

                if (
                    !Number.isFinite(
                        spResult
                    )
                ) {
                    console.error(
                        "[LM] Soft-purchase response has no valid result code:",
                        sp
                    );

                    this._lmUiNotice('error',
                        _lmG2Tag('server') + lmT('game2.invalidPurchase')
                    );

                    return;
                }

                /*
                 * Resolve only the request with the matching
                 * purchaseId. An unrelated purchase response must
                 * not trigger a skin-token upload or auto-equip.
                 */
                var pendingPurchase =
                    typeof window
                        ._lmTakeSoftPurchase ===
                        "function"
                        ? window
                            ._lmTakeSoftPurchase(
                                spId
                            )
                        : null;

                if (
                    sp.productUpdates &&
                    sp.productUpdates
                        .length
                ) {
                    this.updateProducts(
                        sp.productUpdates
                    );
                }

                /* Official enum: success = 1, insufficient_funds = 2,
                 * preconditions_failed = 3; 0 is not a valid value. */
                var purchaseSucceeded =
                    spResult === 1;

                if (
                    purchaseSucceeded
                ) {
                    var handledSuccess =
                        false;

                    if (
                        pendingPurchase &&
                        pendingPurchase
                            .context &&
                        typeof pendingPurchase
                            .context
                            .onSuccess ===
                            "function"
                    ) {
                        handledSuccess =
                            true;

                        try {
                            pendingPurchase
                                .context
                                .onSuccess(
                                    sp,
                                    pendingPurchase
                                );
                        } catch (
                            purchaseSuccessError
                        ) {
                            console.error(
                                "[LM] Soft-purchase success callback failed:",
                                purchaseSuccessError
                            );
                        }
                    }

                    if (
                        !handledSuccess
                    ) {
                        this._lmUiNotice('success',
                            _lmG2Tag('server') + lmT('game2.purchaseOk') + ' &#x2714; ' +
                            _lmG1e(spId.replace( /* server text: escaped */
                                /^com\.miniclip\.agar\.io\./i,
                                ""
                            ))
                        );
                    }

                    try {
                        this
                            .createSkinsHTML();
                    } catch (e) { }

                    /* the shop refreshes its skin grid and deals tab (hooks, DEP-D3b) */
                    this._lmShopHookLater('shopSkinsChanged', 500);
                    this._lmShopHookLater('shopDealsChanged', 500);
                } else {
                    var handledFailure =
                        false;

                    if (
                        pendingPurchase &&
                        pendingPurchase
                            .context &&
                        typeof pendingPurchase
                            .context
                            .onFailure ===
                            "function"
                    ) {
                        handledFailure =
                            true;

                        try {
                            pendingPurchase
                                .context
                                .onFailure(
                                    spResult,
                                    sp,
                                    pendingPurchase
                                );
                        } catch (
                            purchaseFailureError
                        ) {
                            console.error(
                                "[LM] Soft-purchase failure callback failed:",
                                purchaseFailureError
                            );
                        }
                    }

                    if (
                        !handledFailure
                    ) {
                        if (
                            spResult === 2
                        ) {
                            this._lmUiNotice('error',
                                _lmG2Tag('server') + lmT('game2.purchaseNoFunds')
                            );
                        } else if (
                            spResult === 3
                        ) {
                            this._lmUiNotice('error',
                                _lmG2Tag('server') + lmT('game2.purchaseUnavailable')
                            );
                        } else {
                            this._lmUiNotice('warning',
                                _lmG2Tag('server') + lmT('game2.purchaseCode') + ' ' +
                                spResult
                            );
                        }
                    }
                }
            } catch (spErr) {
                console.warn(
                    "[LM] Error parsing soft purchase response:",
                    spErr
                );
            }

        },
        /* #80 C4: skin create response (unpackageMessage case 151) */
        _lmProtoSkinCreate(skinResp) {
            // Skin create response
            try {

                if (skinResp) {

                    if (
                        typeof window
                            ._lmClearSkinCreatePending ===
                            "function"
                    ) {
                        window
                            ._lmClearSkinCreatePending();
                    } else {
                        window
                            ._lmSkinCreatePending =
                            null;
                    }

                    var skinResult =
                        Number(
                            skinResp.result ||
                            0
                        );

                    var skinProducts =
                        Array.isArray(
                            skinResp
                                .productUpdates
                        )
                            ? skinResp
                                .productUpdates
                            : [];

                    var createdSkinId =
                        '';

                    for (
                        var skinProductIndex = 0;
                        skinProductIndex <
                        skinProducts.length;
                        skinProductIndex++
                    ) {
                        var skinProductUpdate =
                            skinProducts[
                            skinProductIndex
                            ];

                        var skinWalletItem =
                            skinProductUpdate &&
                            (skinProductUpdate.userWalletItem || skinProductUpdate.walletItem);

                        var skinProductId =
                            skinWalletItem &&
                                (skinWalletItem.productId || skinWalletItem.id)
                                ? String(
                                    skinWalletItem.productId || skinWalletItem.id
                                )
                                : '';

                        var delta = Number(skinProductUpdate && skinProductUpdate.deltaAmount) || 0;

                        if (
                            delta > 0 &&
                            skinProductId.indexOf('skin_custom_') === 0 &&
                            skinProductId.indexOf(':result_info') === -1
                        ) {
                            createdSkinId = skinProductId;
                            break;
                        }
                    }

                    console.log(
                        '[LM] Skin Create Response:',
                        {
                            result: skinResult,
                            createdSkinId: createdSkinId,
                            productUpdates: skinProducts
                        }
                    );

                    if (skinResult === 1) {
                        if (!createdSkinId) {
                            console.error(
                                '[LM SKIN] Result 1 contained no published positive skin_custom_ product:',
                                skinResp
                            );

                            if (
                                typeof window
                                    ._lmFinishSkinUploadUi ===
                                    "function"
                            ) {
                                window
                                    ._lmFinishSkinUploadUi(
                                        false,
                                        lmT('game2.skinNoId')
                                    );
                            }

                            this._lmUiNotice('error',
                                _lmG2Tag('server') + lmT('game2.skinNotPublished')
                            );

                            return;
                        }

                        if (skinProducts.length && typeof this.updateProducts === 'function') {
                            this.updateProducts(skinProducts);
                        }

                        var customSkinSections: LmGcSections =
                            Object(window.GameConfiguration && window.GameConfiguration.gameConfig);
                        var customSkinConfig =
                            customSkinSections[
                            'Gameplay - Equippable Skins'
                            ];

                        if (
                            Array.isArray(
                                customSkinConfig
                            )
                        ) {
                            var customSkinExists =
                                customSkinConfig
                                    .some(
                                        function (
                                            item
                                        ) {
                                            return (
                                                item &&
                                                item
                                                    .productId ===
                                                createdSkinId
                                            );
                                        }
                                    );

                            if (
                                !customSkinExists
                            ) {
                                var customSkinBase =
                                    (
                                        window
                                            .EnvConfig &&
                                        window
                                            .EnvConfig
                                            .custom_skins_url
                                    ) ||
                                    '';

                                if (
                                    customSkinBase &&
                                    customSkinBase
                                        .slice(-1) !==
                                    '/'
                                ) {
                                    customSkinBase +=
                                        '/';
                                }

                                customSkinConfig
                                    .unshift({
                                        productId:
                                            createdSkinId,

                                        gameplayId:
                                            createdSkinId,

                                        image:
                                            customSkinBase +
                                            createdSkinId +
                                            '.png',

                                        cellColor:
                                            '0x888888FF',

                                        type:
                                            'CUSTOM'
                                    });
                            }
                        }

                        if (
                            typeof window
                                ._lmFinishSkinUploadUi ===
                                "function"
                        ) {
                            window
                                ._lmFinishSkinUploadUi(
                                    true,
                                    lmT('game2.skinCreated')
                                );
                        }

                        this._lmUiNotice('success',
                            _lmG2Tag('server') + lmT('game2.skinRegistered') + ' ' +
                            createdSkinId
                        );

                        try {
                            this.createSkinsHTML();
                        } catch (e) { }

                        /* the shop refreshes its skin grid (hook, DEP-D3b) */
                        this._lmShopHookLater('shopSkinsChanged', 750);

                        $('#custom-skin-uploader')
                            .fadeOut(200);
                    } else {
                        var uploadErrorMessage =
                            lmT('game2.skinFailed');

                        if (
                            skinResult === 2
                        ) {
                            uploadErrorMessage =
                                lmT('game2.insufficientFunds');

                            this._lmUiNotice('error',
                                _lmG2Tag('server') + lmT('game2.skinNoFunds')
                            );
                        } else if (
                            skinResult === 3
                        ) {
                            uploadErrorMessage =
                                lmT('game2.txError');

                            this._lmUiNotice('error',
                                _lmG2Tag('server') + lmT('game2.txErrorRetry')
                            );
                        } else {
                            uploadErrorMessage =
                                lmT('game2.resultCode') + ' ' +
                                skinResult +
                                ".";

                            this._lmUiNotice('warning',
                                _lmG2Tag('server') + lmT('game2.skinCode') + ' ' +
                                skinResult
                            );
                        }

                        if (
                            typeof window
                                ._lmFinishSkinUploadUi ===
                                "function"
                        ) {
                            window
                                ._lmFinishSkinUploadUi(
                                    false,
                                    uploadErrorMessage
                                );
                        }
                    }
                } else {
                    console.log(
                        'returnMessage = r.get_userSkinsCreateResponseField(); (no data)'
                    );
                }
            } catch (skinErr) {
                if (
                    typeof window
                        ._lmClearSkinCreatePending ===
                        "function"
                ) {
                    window
                        ._lmClearSkinCreatePending();
                } else {
                    window
                        ._lmSkinCreatePending =
                        null;
                }

                if (
                    typeof window
                        ._lmFinishSkinUploadUi ===
                        "function"
                ) {
                    window
                        ._lmFinishSkinUploadUi(
                            false,
                            lmT('game2.skinResponseFailed')
                        );
                }

                console.warn(
                    '[LM] Error parsing skin create response:',
                    skinErr
                );
            }
        }
    });
    window._lmCore_proto_skins = true;
})();
