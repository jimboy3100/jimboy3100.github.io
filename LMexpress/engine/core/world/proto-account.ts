// @ts-check
/* proto-account.js: the protobuf (102) channel and the account responses: onMobileData (decode and
 * inflate, with the stale-connection guard _lmProtoStillCurrent and the account context
 * _lmAccountResponseContext), unpackageMessage (the message type switch), the server disconnect
 * (disconnectMessage), pong, configuration change, login, user settings and stats, friends, leagues,
 * party, match history, daily challenges and server events. Moved unchanged from
 * world/packet-dispatcher.js (ARCH-A5); loaded just after proto-economy.js.
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;

    interface LmProto102Outcome {
        status: 'committed' | 'queued' | 'ignored' | 'failed' | 'refused' | 'obsolete';
        seq: number;
        epoch: number;
        async: boolean;
        type?: number;
        error?: unknown;
    }

    window._lmMergeDescriptors(LM, {
        onMobileData: function (msg, onSettle?: (outcome: LmProto102Outcome) => void) {
            var selfLM = this;
            var protoState = selfLM as typeof selfLM & {
                _lmProtoLastOutcome?: LmProto102Outcome | null;
                _lmOnProto102Settle?: ((outcome: LmProto102Outcome) => void) | null;
            };
            var curSeq = this._connectSeq || 0;
            var curEpoch = this._lmProtoEpoch || 0;
            var settle = function (status: LmProto102Outcome['status'], isAsync: boolean, type?: number, err?: unknown) {
                var outcome: LmProto102Outcome = {
                    status: status,
                    seq: curSeq,
                    epoch: curEpoch,
                    async: isAsync
                };
                if (type !== undefined) outcome.type = type;
                if (err !== undefined) outcome.error = err;
                protoState._lmProtoLastOutcome = outcome;
                if (typeof onSettle === 'function') {
                    try { onSettle(outcome); } catch (_cbErr) { }
                }
                if (typeof protoState._lmOnProto102Settle === 'function') {
                    try { protoState._lmOnProto102Settle(outcome); } catch (_hookErr) { }
                }
            };
            if (msg == null) {
                if (typeof this._lmRejectPkt === 'function') this._lmRejectPkt();
                settle('failed', false, undefined, 'null message');
                return
            }
            /* DEBUG: hex dump before decode to catch broken packets */
            var response;
            try {
                response = window.decodeMobileData(msg);
            } catch (decodeErr) {
                if (typeof this._lmRejectPkt === 'function') this._lmRejectPkt();
                else window.lmCounters && window.lmCounters.inc('invalidPackets');
                /* bounded (LM-R01): every one is counted above, the log is at most one every 5 s per connection,
                 * with the first 64 bytes. The whole message in hex, every time, took a string three times
                 * its size (up to the 32 MiB of a decompressed packet) on the main thread for each broken
                 * Expanding Land 102 */
                var _lmDfNow = Date.now();
                if (LM.isLegendWorld && !((selfLM._lmProto102FailAt as number) > _lmDfNow - 5000)) {
                    selfLM._lmProto102FailAt = _lmDfNow;
                    var hex = Array.from(msg.subarray(0, 64)).map(function (b) { return b.toString(16).padStart(2, '0') }).join(' ');
                    console.error('[LW 102 DECODE FAIL] len=' + msg.byteLength + ' hex=' + hex + (msg.byteLength > 64 ? ' ...' : ''), decodeErr);
                }
                settle('failed', false, undefined, decodeErr);
                return;
            }
            /* Compressed and queued uncompressed 102 messages share a per-session FIFO chain so
             * async inflation never reorders causal responses and one exception never poisons the chain. */
            var compData = response && !response.uncompressedData && response.compressedData && response.compressedData.length ? response.compressedData : null;
            var isCompressed = !!compData;
            if (!compData && (!response || !response.uncompressedData)) {
                if (typeof this._lmRejectPkt === 'function') this._lmRejectPkt();
                settle('failed', false, undefined, 'empty envelope');
                return;
            }
            /* Mixed gameplay/connection messages: they belong to the live socket, not to an account */
            var gameplayType = function (t: number | undefined) { return t === 20 || t === 31 || t === 33 || t === 62 || t === 63 || t === 64 || t === 66 || t === 68 || t === 196; };
            /* a 102 of a recording played back (Replay Studio, a replay file) is not this page's account: only
             * its gameplay types are read, and a game over without its account part (stats, XP, level,
             * challenges, products), as one whose account changed (LM-B27). The recorded login, wallet, gifts,
             * leagues, quests, ... replaced the live account's (logged in, its user, coins and level) */
            var fromReplay = typeof lmIsReplayConn === 'function' ? lmIsReplayConn(this) : String(this.ws || '').indexOf('imsolo.pro.replay') !== -1;
            var curKey = curSeq + ':' + curEpoch;
            if (selfLM._lmProtoTailKey !== curKey) {
                selfLM._lmProtoTail = null;
                selfLM._lmProtoTailLen = 0;
                selfLM._lmProtoTailKey = curKey;
            }
            if (compData || (selfLM._lmProtoTail && response.uncompressedData && response.uncompressedData.type !== 31)) {
                var inflateSeq = curSeq;
                var inflateSock = this.socket;
                var inflateEpoch = curEpoch;
                var inflateLife = +this._lmLife || 0;
                var inflateQuiet: 0 | 1 | 2 = (typeof window !== 'undefined' && window._lmReplayQuiet) || 0;
                var inflateRpAt = typeof window !== 'undefined' && typeof window._lmRpAt === 'number' ? window._lmRpAt : -1;
                var inflateRpSess = typeof window !== 'undefined' && typeof window._lmRpSess === 'number' ? window._lmRpSess : 0;
                var accountStillCurrent = this._lmAccountResponseContext();
                var inflateAudit = window._lmProtocolAuditEnabled && window.lmProtocolAudit ? window.lmProtocolAudit.epoch : undefined;
                var queuedType = response && response.uncompressedData ? response.uncompressedData.type : undefined;
                if ((selfLM._lmProtoTailLen || 0) >= 256) {
                    selfLM._lmProtoOverflow(curSeq, curEpoch, 'session queue', selfLM._lmProtoTailLen || 0);
                    settle('refused', false, queuedType, 'session queue full');
                    return;
                }
                var rawDec: Promise<LmProtoMessage | null | undefined>;
                if (compData) {
                    try {
                        rawDec = window.decodeCompressedMobileData(compData, function () {
                            return !!(selfLM._lmProtoStillCurrent && selfLM._lmProtoStillCurrent(inflateSeq, inflateSock, inflateEpoch));
                        });
                    } catch (syncInflateErr) {
                        rawDec = Promise.reject(syncInflateErr);
                    }
                } else {
                    rawDec = Promise.resolve(response.uncompressedData);
                }
                var decPromise = Promise.resolve(rawDec).then(
                    function (req: LmProtoMessage | null | undefined) { return { ok: true as const, req: req }; },
                    function (inflateErr: unknown) { return { ok: false as const, err: inflateErr }; }
                );
                selfLM._lmProtoTailLen = (selfLM._lmProtoTailLen || 0) + 1;
                var queuedOutcome: LmProto102Outcome = { status: 'queued', seq: curSeq, epoch: curEpoch, async: true };
                if (queuedType !== undefined) queuedOutcome.type = queuedType;
                protoState._lmProtoLastOutcome = queuedOutcome;
                var prevTail: Promise<void> = selfLM._lmProtoTail || Promise.resolve();
                var nextTail: Promise<void> = prevTail.catch(function () { }).then(function () { return decPromise; }).then(function (res) {
                    if (selfLM._lmProtoTailKey === curKey && selfLM._lmProtoTailLen) selfLM._lmProtoTailLen--;
                    if (selfLM._lmProtoTail === nextTail) selfLM._lmProtoTail = null;
                    if (!selfLM._lmProtoStillCurrent || !selfLM._lmProtoStillCurrent(inflateSeq, inflateSock, inflateEpoch)) {
                        settle('obsolete', true, queuedType);
                        return;
                    }
                    if (!res.ok) {
                        /* refused by the shared inflate queue (full: native-proto.js), not a broken message: the
                         * later ones would apply over the one lost, so the session's queue ends as when its own is
                         * full (#146 LM-B55); still current here, so once per epoch */
                        if (res.err && (res.err as { lmOverload?: boolean }).lmOverload === true) {
                            selfLM._lmProtoOverflow(inflateSeq, inflateEpoch, 'shared inflate queue', 1);
                            settle('refused', true, queuedType, res.err);
                            return;
                        }
                        console.warn('[LM] Could not inflate compressed 102 message:', res.err);
                        settle('failed', true, queuedType, res.err);
                        return;
                    }
                    var req = res.req;
                    if (!req) {
                        settle('failed', true, queuedType, 'empty decoded message');
                        return;
                    }
                    /* Mixed gameplay/connection packets still belong to the live socket. Every other
                     * response (accounts, login, wallet, inventory, friends, leagues, party 145)
                     * requires matching account context whether originally compressed or deferred. */
                    var isGameplayType = gameplayType(req.type);
                    var accountOk = !fromReplay && accountStillCurrent(req.type === 11);
                    if (!isGameplayType && !accountOk) {
                        if (!fromReplay) window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                        settle(fromReplay ? 'ignored' : 'obsolete', true, req.type);
                        return;
                    }
                    var prevQuiet: 0 | 1 | 2 = window._lmReplayQuiet ?? 0, prevAt = window._lmRpAt, prevSess = window._lmRpSess;
                    var committed = false;
                    var commitErr: unknown;
                    var _unpFz = window.clientProfiler && window.clientProfiler.freeze, _unpTok = 0;
                    try { if (_unpFz && (_unpFz.diagnosticOnly || _unpFz.on) && _unpFz.enterScope) _unpTok = _unpFz.enterScope(40, 0); } catch (eUnpSc) { }
                    try {
                        if (fromReplay || inflateQuiet) {
                            (window as LmReplayFlagsWrite)._lmReplayQuiet = inflateQuiet;
                            window._lmRpAt = inflateRpAt;
                            window._lmRpSess = inflateRpSess;
                        }
                        if (LM.isLegendWorld && !isCompressed) console.log('[LW 102 TRACE] onMobileData decoded, type=' + req.type);
                        selfLM.unpackageMessage({ contentType: 1, uncompressedData: req, _lmAuditEpoch: inflateAudit, _lmFromLife: inflateLife, _lmAccountOk: accountOk });
                        committed = true;
                    } catch (unpErr) {
                        commitErr = unpErr;
                        console.error('[LM] Error handling protobuf 102 message:', unpErr);
                    } finally {
                        if (fromReplay || inflateQuiet) {
                            (window as LmReplayFlagsWrite)._lmReplayQuiet = prevQuiet;
                            window._lmRpAt = prevAt;
                            window._lmRpSess = prevSess;
                        }
                        try { if (_unpTok && _unpFz && _unpFz.leaveScope) _unpFz.leaveScope(_unpTok, !committed); } catch (eUnpEnd) { }
                    }
                    if (committed) settle('committed', true, req.type);
                    else settle('failed', true, req.type, commitErr);
                });
                selfLM._lmProtoTail = nextTail;
                return;
            }
            var syncType = response.uncompressedData!.type;
            if (LM.isLegendWorld) console.log('[LW 102 TRACE] onMobileData decoded, type=' + syncType);
            if (fromReplay) {
                if (gameplayType(syncType)) {
                    try {
                        this.unpackageMessage({ contentType: 1, uncompressedData: response.uncompressedData!, _lmAccountOk: false });
                        settle('committed', false, syncType);
                    } catch (syncReplayErr) {
                        settle('failed', false, syncType, syncReplayErr);
                        throw syncReplayErr;
                    }
                } else {
                    settle('ignored', false, syncType);
                }
                return;
            }
            try {
                this.unpackageMessage(response);
                settle('committed', false, syncType);
            } catch (syncErr) {
                settle('failed', false, syncType, syncErr);
                throw syncErr;
            }
        },
        /* The 102 queue of connection seq and queue epoch could not keep a message (its 256 waiting, or the
         * shared inflate queue full: #146 LM-B55): the epoch ends (its later messages are dropped, never
         * applied over the one lost) and a live socket is dropped as a lost connection; a replay asks no one. */
        _lmProtoOverflow(seq: number, epoch: number, why: string, n: number) {
            var selfLM = this;
            window.lmCounters && window.lmCounters.inc('protoQueueOverflow');
            console.warn('[LM] Protobuf 102 queue overflow (' + why + '), resetting session state');
            if (typeof lmFmFault === 'function') lmFmFault('proto-queue-overflow', 0, seq, 0, n);
            selfLM._lmProtoEpoch = epoch + 1;
            selfLM._lmProtoTail = null;
            selfLM._lmProtoTailLen = 0;
            selfLM._lmProtoTailKey = '';
            var isRep = typeof lmIsReplayConn === 'function' ? lmIsReplayConn(selfLM) : !!(selfLM.ws && selfLM.ws.indexOf('replay') !== -1);
            if (!isRep && typeof selfLM.isSocketOpen === 'function' && selfLM.isSocketOpen()) {
                /* The socket is dropped as a lost connection, as the connection watchdog drops one
                 * (_lmConnWatch): its handlers go at once (nothing more of it is read), then onClose,
                 * the one reconnect path (master.onDisconnect on agar.io, whose connect waits for this
                 * socket's close before it opens the next; the retries on Expanding Land), which also
                 * brings the menu back when the player was in a game. A closeConnection with a connect
                 * of its own 50 ms later opened the next agar.io socket before the old one's close
                 * (the overlap of reason 3), left the menu hidden over a world the player was no
                 * longer in, and took back a server pick or a disconnect made in those 50 ms.
                 * onClose runs after this message, while this socket is still the connection's
                 * (#266 FX-WORLD-17: the watchdog's drop, ws-lifecycle.ts _lmDropAsLost, deferred). */
                selfLM._lmDropAsLost(selfLM.socket, 4413, 'protobuf 102 queue overflow', seq);
            }
        },
        unpackageMessage: function (r) {
            //var returnMessage = r;
            if (!r || !r.uncompressedData || !Number.isInteger(r.uncompressedData.type)) return;
            var type = r.uncompressedData.type;
            /* AP-23: counts and the per-type field presence mask, one check when the inventory is off */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.add(this, 'proto', type, 0, r._lmAuditEpoch); window.lmProtocolAudit.protoFields(this, type, r.uncompressedData, r._lmAuditEpoch); } catch (eA) { } }
            if (LM.isLegendWorld) console.log('[LW 102 TRACE] unpackageMessage type=' + type);
            if (defaultmapsettings.showDevConsole) console.log(r);
            switch (type) {
                case 11:
                    this._lmProtoLogin(r.uncompressedData.loginResponseField);
                    break;
                case 20:
                    this._lmProtoDisconnect(r.uncompressedData.disconnectField);
                    break;
                case 22:
                    this._lmProtoNoProperResponse(r.uncompressedData.noProperResponseField);
                    break;
                case 31:
                    this._lmProtoPong(r.uncompressedData.pongField);
                    break;
                //ping 30 pong 31
                case 33:
                    this._lmProtoConfigChange(r.uncompressedData.configurationChangeField);
                    break;
                case 41:
                    this._lmProtoGameEnterResponse(r.uncompressedData.gameEnterResponseField, r._lmAccountOk === false);
                    break;
                case 62:
                    this._lmProtoGameOver(r.uncompressedData.gameOverField, typeof r._lmFromLife === 'number' && (+(this._lmLife || 0) !== r._lmFromLife), r._lmAccountOk);
                    break;
                case 63:
                    this._lmProtoPartyCellUpdates(r.uncompressedData.gameArenaPartyCellUpdatesField);
                    break;
                case 64:
                    this._lmProtoPartyLeaderboard(r.uncompressedData.gameArenaPartyLeaderboardEntriesUpdatesField);
                    break;
                case 71:
                    this._lmProtoSoftPurchase(r.uncompressedData.softPurchaseResponseField);
                    break;
                case 74:
                    this._lmProtoIapResponse && this._lmProtoIapResponse(r.uncompressedData.inappPurchaseResponseField);
                    break;
                case 75:
                    this._lmProtoWalletUpdate && this._lmProtoWalletUpdate(r.uncompressedData.walletUpdatesField);
                    break;
                case 76:
                    this._lmProtoPurchaseWallet && this._lmProtoPurchaseWallet(r.uncompressedData.purchaseWalletUpdatesField);
                    break;
                case 78:
                    this._lmProtoOfferBundle && this._lmProtoOfferBundle(r.uncompressedData.offerBundleResponseField);
                    break;
                case 81:
                    this._lmProtoUserSettings(r.uncompressedData.updateUserSettingsResponseField);
                    break;
                case 83:
                    this._lmProtoUserStats(r.uncompressedData.userStatsResponseField);
                    break;
                case 101:
                    this._lmProtoClaimGifts(r.uncompressedData.claimGiftsResponseField);
                    break;
                case 103:
                    this._lmProtoConsumeGifts(r.uncompressedData.consumeRequestsField);
                    break;
                case 104:
                    this._lmProtoRequestGifts(r.uncompressedData.requestGiftsField);
                    break;
                case 105:
                    this._lmProtoInviteReward(r.uncompressedData.facebookInvitationRewardUpdatesField);
                    break;
                case 111:
                    this._lmProtoTimedEvent(r.uncompressedData.activateTimedEventResponseField);
                    break;
                case 113:
                    this._lmProtoBoost(r.uncompressedData.activateBoostResponseField);
                    break;
                case 115:
                    this._lmProtoQuest(r.uncompressedData.activateQuestResponseField);
                    break;
                case 116:
                    this._lmProtoTimedEventUpdates(r.uncompressedData.userTimedEventUpdatesField);
                    break;
                case 121:
                    this._lmProtoOpenPotionForProduct(r.uncompressedData.openPotionForProductResponseField);
                    break;
                case 123:
                    this._lmProtoBrewPotion(r.uncompressedData.brewPotionForSlotResponseField);
                    break;
                case 125:
                    this._lmProtoOpenPotion(r.uncompressedData.openPotionForSlotResponseField);
                    break;
                case 118:
                    this._lmProtoUserRewards(r.uncompressedData.activateUserRewardsResponseField);
                    break;
                case 131:
                    this._lmProtoLeaguesInfo(r.uncompressedData.userLeaguesInfoResponseField);
                    break;
                case 132:
                    this._lmProtoLeaguesPass(r.uncompressedData.userLeaguesPassUpdateField);
                    break;
                case 145:
                    this._lmProtoPartyMembership(r.uncompressedData.userPartyMembershipUpdateField);
                    break;
                case 1081:
                    this._lmProtoMatchHistory(r.uncompressedData.lmMatchHistoryResponseField);
                    break;
                case 220:
                    this._lmProtoDailyChallenges(r.uncompressedData.lmDailyChallengesField);
                    break;
                case 196:
                    this._lmProtoServerEvents(r.uncompressedData.lmServerEventsField);
                    break;
                case 147:
                    this._lmProtoFriendList(r.uncompressedData.userFriendListUpdateField);
                    break;
                case 66:
                    this._lmProtoSafeArea(r.uncompressedData.gameArenaCurrentSafeAreaField);
                    break;
                case 68:
                    this._lmProtoArenaPhase(r.uncompressedData.gameBattleRoyaleArenaPhaseField);
                    break;
                case 151:
                    this._lmProtoSkinCreate(r.uncompressedData.userSkinsCreateResponseField);
                    break;
                case 152:
                    this._lmProtoSkinDelete(r.uncompressedData.userSkinsDeleteField);
                    break;
                case 170:
                    this._lmProtoActionCounters(r.uncompressedData.actionCountersUpdateField);
                    break;
                case 184:
                    this._lmProtoRewardLink(r.uncompressedData.activateRewardLinkResponseField);
                    break;
                case 186:
                    this._lmProtoAdRewardToken(r.uncompressedData.genericVideoAdRewardTokenResponseField);
                    break;

                default:
                    //null
                    console.log("unknown type", type)
            }
            //return returnMessage
        },
        disconnectMessage(type) {
            switch (type) {
                case 1:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.incompatible')]))
                    break;
                case 2:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.packet')]))
                    break;
                case 3:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.elsewhere')]))
                    break;
                case 4:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.offline')]))
                    break;
                case 5:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.banned')]))
                    break;
                case 6:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.ping')]))
                    break;
                case 7:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.gameType')]))
                    break;
                case 8:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.tooMany')]))
                    break;
                case 9:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.realm')]))
                    break;
                case 10:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.deleted')]))
                    break;
                case 11:
                    /* AUTH-R02: when master owns realm-11 recovery, let master._lmShowRealmStopToast
                     * emit the single deduplicated notification once recovery stops instead of
                     * flashing separate error toasts on every packet 20. */
                    var _realmMaster = window.master;
                    if (
                        _realmMaster &&
                        typeof _realmMaster._lmShowRealmStopToast === 'function' &&
                        !window.legendModFromWebsite &&
                        !_realmMaster.intentionalDisconnect &&
                        _realmMaster.region &&
                        _realmMaster.region !== 'Private' &&
                        (!LM.serverType || LM.serverType === 'agario')
                    ) {
                        break;
                    }
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.realmAuth')]))
                    break;
                case 12:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.badRequest')]))
                    break;
                case 13:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.reset')]))
                    break;
                case 14:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.invalidToken')]))
                    break;
                case 15:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.expiredToken')]))
                    break;
                case 16:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.stateTransfer')]))
                    break;
                default:
                    this._lmUiNotice('error', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.disconnected', [lmT('game2.disc.unknown', [type])]))
            }
        },
        /* #80 C4: stale-connection/epoch guard shared by async compressed protobuf inflation */
        _lmProtoStillCurrent(seq, sock, epoch) {
            if ((this._connectSeq || 0) !== seq || this.socket !== sock || (this._lmProtoEpoch || 0) !== epoch) {
                window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                return false;
            }
            return true;
        },
        /* Account transitions can happen without a replacement game socket.
         * Capture at a request/async boundary, not in the world update loop.
         * Do not compare agarioUID: initial login legitimately fills it in.
         * loginResponse (a type-11 login reply): a newer master.authGeneration alone does not drop it (a token
         * refresh, a profile or status callback, a click bump it for the same account); only a logout
         * (accessTokenSent cleared) or a newer token sent on this socket (_lmAuthSendSerial) does, since the
         * reply then belongs to another login. Dropped, loginConfirmed never came and the realm check waited. */
        _lmAccountResponseContext() {
            var owner = this, socket = this.socket, seq = this._connectSeq || 0;
            var resetEpoch = this._lmAccountResponseEpoch || 0;
            var main = window.legendmod, master = window.master, authGen = master && master.authGeneration;
            var attempt = window._lwAuth && window._lwAuth.attemptId;
            var loginSent = !!this.accessTokenSent, loginSerial = this._lmAuthSendSerial || 0;
            return function (loginResponse?: boolean) {
                if (!(window.legendmod === main && owner.socket === socket && (owner._connectSeq || 0) === seq &&
                    (owner._lmAccountResponseEpoch || 0) === resetEpoch && window.master === master &&
                    (window._lwAuth && window._lwAuth.attemptId) === attempt)) return false;
                if (!master || master.authGeneration === authGen) return true;
                return !!loginResponse && loginSent && !!owner.accessTokenSent && (owner._lmAuthSendSerial || 0) === loginSerial;
            };
        },
        /* #80 C4: server disconnect, recorded for master.onDisconnect (unpackageMessage case 20) */
        _lmProtoDisconnect(u) {
            /* Read by master.onDisconnect() to avoid reconnect loops on fatal reasons.
             * Record it first: a missing sub-message must not throw before this. */
            var _lmDcRecord = {
                reason: u && u.reason,
                time: Date.now(),
                ws: LM.ws,
                socket: LM.socket,
                connectSeq: LM._connectSeq
            };
            LM._lmLastDisconnect = _lmDcRecord;
            window._lmLastDisconnect = _lmDcRecord;
            if (!u) {
                console.warn('[LM] Disconnect (type 20) without disconnectField');
                return;
            }
            console.warn('[LM] Server sent disconnect (type 20), reason:', u.reason);
            this.disconnectMessage(u.reason);

            //window.loggedIn = false;
            //window.logout && window.logout();
        },
        /* #80 C4: no proper response, answers a pending leagues request (unpackageMessage case 22) */
        _lmProtoNoProperResponse(npr) {
            /* No proper response: the server could not answer a request (__for
             * = its type). The official client fails a pending leagues request
             * (130) on it ("no_proper_leagues_response"). */
            try {
                var nprFor = npr ? Number(npr.__for) || 0 : 0;
                console.log("[LM] No proper response" + (nprFor ? " for request type " + nprFor : ""));
                /* __for is a reason code, not the request type (it arrives as 1 for a
                 * leagues request). Like the official LeaguesModel, any 22 while a
                 * leagues request is pending answers that request with "no data". */
                var nprLeagueType = window._lmTakePendingLeagueRequest();
                /* #227 R03: it answered an older request while a newer one of that week still waits (a Retry after
                 * the window's 5 s deadline): the newer one is not failed by it */
                this._lmUiDocEvent('noProperResponse', { forType: nprFor, leagueRequestType: nprLeagueType, olderRequest: this._lmLeagueOlderAnswer(nprLeagueType) });
            } catch (nprErr) { }
        },
        /* #80 C4: pong of a native ping (unpackageMessage case 31) */
        _lmProtoPong(pong) {
            /* a replay's recorded pong: not a ping of this page, the live value stays */
            if (this === window.legendmod && !(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(LM) : !!(LM.ws && String(LM.ws).indexOf('replay') !== -1))) {
                /* the pong names its ping: the time of that ping, not of the last one sent.
                 * AP-03: a pong without an id counts only with one ping waiting, then it is
                 * approximate (the stats line shows ~); pingAt: when the value was measured */
                var pongNow = performance.now();
                var pongRtt = typeof window.lmNativePongRtt === 'function'
                    ? window.lmNativePongRtt(this, pong, pongNow) : null;
                /* #225 3E: the role timing's verified round trip (a pong without an id is approximate: counted apart) */
                var _lmPN = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
                if (_lmPN && pongRtt !== null) { try { _lmPN.rtt(0, pongRtt, this._lmPingApprox === true); } catch (eP) { } }
                if (pongRtt !== null) {
                    /* #125 NET-04: the jitter and count of this connection's last round trips */
                    this._lmMainPingRecord(pongRtt, pongNow, this._lmPingApprox === true,
                        typeof this._lmPingJitter === 'number' ? this._lmPingJitter : null, this._lmPingSamples || 0);
                }
            }
        },
        /* The main connection's round trip where the stats line (app-hud.js PING / PING P1, its ~ and ? marks), the
         * multibox roster, the server browser and Mini Scripts read it: drawRender.ping, pingApprox, pingAt (when it was
         * measured, performance.now()), pingJitter and pingSamples. One writer for every protocol of the main
         * connection: the agar.io pong above and the Sigmally pong (protocols/sigmally.js), which stored it only on the
         * connection, so the stats line showed no ping on Sigmally (#253 ROOT-A01-07) */
        _lmMainPingRecord(rtt: number, at: number, approx: boolean, jitter: number | null, samples: number) {
            drawRender.ping = Math.round(rtt);
            drawRender.pingApprox = approx;
            drawRender.pingAt = at;
            drawRender.pingJitter = jitter;
            drawRender.pingSamples = samples;
        },
        /* #80 C4: live configuration change (unpackageMessage case 33) */
        _lmProtoConfigChange(cc) {
            // Configuration change (live config update from server)
            try {
                if (cc) {
                    console.log("[LM] Configuration Change received");
                    // Reload GameConfiguration if the server pushes a config change
                    if (typeof window.LoadGameConfiguration === 'function') {
                        console.log("[LM] Reloading GameConfiguration due to server config change...");
                        setTimeout(window.LoadGameConfiguration, 1000);
                    }
                }
            } catch (ccErr) {
                console.warn("[LM] Error parsing configuration change:", ccErr);
            }
        },
        /* #80 C4: user settings response (unpackageMessage case 81) */
        _lmProtoUserSettings(u) {
            // Update user settings response
            try {
                if (u && u.updatedUserSettings) {
                    this.updateUserSettings(u.updatedUserSettings);
                }
            } catch (usErr) { console.warn("[LM] Error parsing user settings response:", usErr); }
        },
        /* #80 C4: user stats response (unpackageMessage case 83) */
        _lmProtoUserStats(st) {
            // User stats response
            try {
                if (st && st.userStats) {
                    console.log("[LM] Inspected User Stats for " + st.userId + ":", st.userStats);
                    /* uint64 may decode as a Long object */
                    var stMass = st.userStats.massConsumed;
                    stMass = (stMass && typeof stMass === 'object' && stMass.toNumber) ? stMass.toNumber() : (Number(stMass) || 0);
                    if (typeof window.showUserStatsModal === 'function') {
                        window.showUserStatsModal({
                            level: Number(st.level) || 1,
                            highestMass: Number(st.userStats.highestMass) || 0,
                            mostCellsEaten: Number(st.userStats.mostCellsEaten) || 0,
                            gamesPlayed: Number(st.userStats.gamesPlayed) || 0,
                            /* AP-15: uint32 seconds; massConsumed is uint64, passed as decoded
                             * (Long / string / number) so the modal keeps its exact digits */
                            longestTimeAlive: Number(st.userStats.longestTimeAlive) || 0,
                            massConsumed: st.userStats._lmMassConsumedExact ?? st.userStats.massConsumed,
                            allTimeScore: st.userStats._lmAllTimeScoreExact ?? st.userStats.allTimeScore
                        });
                    } else {
                        this._lmUiNotice('info', _lmG2Tag('stats') + lmT('game2.statsLine', [(st.level || 1), stMass.toLocaleString(), (st.userStats.highestMass || 0)]));
                    }
                }
            } catch (stErr) { console.warn("[LM] Error parsing user stats response:", stErr); }
        },
        /* #80 C4: friend list update (unpackageMessage case 147) */
        _lmProtoFriendList(flu) {
            // Friend list update response
            try {
                if (flu) {
                    console.log("[LM] Friend List Update received:", flu);
                    var friendArr = flu.userFriends || flu.friends || [];
                    var totalOnline = flu.totalOnlineFriends || 0;
                    window.lmIdentitySet({ _friendListData: { friends: friendArr, totalOnline: totalOnline } }, 'friend-list');
                    /* this.user is created by the login response; do not let an early push skip the event */
                    if (this.user) this.user['friendList'] = friendArr;
                    this._lmUiDocEvent('friendListUpdate', { friends: friendArr, totalOnline: totalOnline });
                }
            } catch (fluErr) {
                console.warn("[LM] Error parsing friend list update:", fluErr);
            }
        },
        /*
         * #227: why an unrequested typed 131 reply is not taken ('' = it is whole and of this account and week).
         * Account: the user logged in on this connection is the confirmed account (agarioUID / expandingLandUID).
         * Week: its secondsUntilReset names the reset deadline already known (within 2 min).
         * Whole: the four boards are lists of rows with a userId; a rank, level or trophy count is a whole
         * number >= 0. A requested reply is not checked here (it answers its request as before).
         */
        _lmLeaguesReplyFault(lr: LmProtoFields): string {
            var norm = function (v: unknown) { return typeof window._lmNormalizeOfficialUID === 'function' ? window._lmNormalizeOfficialUID(v) : ''; };
            var mine = norm(this.user && this.user.userId);
            if (!this.accessTokenSent || !mine || (mine !== norm(window.agarioUID) && mine !== norm(window.expandingLandUID))) return 'account';
            var data: Record<string, unknown> = Object(lr);
            var info: Record<string, unknown> = Object(data['userLeaguesInfo'] || {});
            var secs = Number(info['secondsUntilReset']);
            var resetAt = Number(window._lmLeaguesResetAt) || 0;
            var now = Date.now();
            if (!(secs > 0 && isFinite(secs)) || !(resetAt > now) || Math.abs(now + secs * 1000 - resetAt) > 120000) return 'week';
            var lists = ['league', 'country', 'world', 'friends'];
            for (var i = 0; i < lists.length; i++) {
                var rows: unknown = data[lists[i] as string];
                if (!Array.isArray(rows)) return 'malformed';
                for (var j = 0; j < rows.length; j++) {
                    var row: unknown = rows[j];
                    if (!row || typeof row !== 'object' || Array.isArray(row)) return 'malformed';
                    var fields: Record<string, unknown> = Object(row);
                    if (typeof fields['userId'] !== 'string' || !fields['userId']) return 'malformed';
                    var bad = ['rank', 'level', 'trophies'].some(function (k) {
                        var v = fields[k];
                        return v != null && !(typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
                    });
                    if (bad) return 'malformed';
                }
            }
            return '';
        },
        /*
         * #227 R03: after a reply (131 or 22) took the oldest pending request of a type, is a newer request of that
         * type still waiting? Then two were sent (a Retry or a reopen after the window's 5 s answer time, while
         * the native pending list keeps an entry for 30 s) and the reply cannot be told to be the newer one's: the
         * protocol has no request id, the official order says it answers the older. It must not settle the newer.
         */
        _lmLeagueOlderAnswer(type: number): boolean {
            var list = window._lmPendingLeagueRequests;
            if (!type || !Array.isArray(list)) return false;
            for (var i = 0; i < list.length; i++) {
                var entry = list[i];
                if (entry && entry.type === type) return true;
            }
            return false;
        },
        /*
         * #232 ARCH-06: the one accepted-snapshot commit of a week (1 current, 2 last), after the reply was classified
         * and normalized: its metadata (the week, the account it was accepted for, the reset deadline known then) is
         * written on it and the compatibility aliases are this one object: current week currentLeaguesResponse and
         * lastLeaguesResponse (agar-identity.js), last week lastWeekLeaguesResponse. The Leagues window
         * (leagues-modal.js) only reads them; its pending request and its rendering stay its own. Before the league
         * files load the snapshot is kept with no account key (shown nowhere as the account's own); the account
         * resets (agar-auth.js, ws-client.js) clear the aliases.
         */
        _lmCommitLeaguesSnapshot(lr: LmLeaguesInfoDetail, type: number) {
            lr.leagueRequestType = type;
            lr.isLastWeek = type === 2;
            lr._lmAccountKey = typeof window._leagueAccountKey === 'function' ? window._leagueAccountKey() : '';
            lr._lmResetAt = Number(window._lmLeaguesResetAt) || 0;
            if (type === 2) {
                window.lastWeekLeaguesResponse = lr;
            } else {
                window.currentLeaguesResponse = lr;
                window.lmIdentitySet({ lastLeaguesResponse: lr }, 'leagues-131');
            }
        },
        /* #80 C4: leagues info response (unpackageMessage case 131) */
        _lmProtoLeaguesInfo(lr) {
            // Leagues info response — classify and store the complete official response
            try {
                if (lr) {
                    var responseRequestType = Number(lr.leagueRequestType);
                    /* #227 R03: a reply to an older request while a newer one of that week waits is taken only as
                     * an unrequested refresh is (checked whole, settles no request); the newer keeps its own deadline */
                    var olderAnswer = false;
                    if (responseRequestType === 1 || responseRequestType === 2) {
                        /* #227 (owner decision 2026-12-13): a typed reply no request is waiting for is taken
                         * only when it is whole and of this account and week (a refresh of the shown week:
                         * it settles no request, leagues-modal.js); otherwise dropped, counted */
                        var requested = window._lmTakePendingLeagueRequest(responseRequestType) === responseRequestType;
                        olderAnswer = requested && this._lmLeagueOlderAnswer(responseRequestType);
                        if (!requested || olderAnswer) {
                            var fault = this._lmLeaguesReplyFault(lr);
                            if (fault) {
                                window._lmLeaguesUnrequestedDropped = (window._lmLeaguesUnrequestedDropped || 0) + 1;
                                console.debug('[LM] ' + (olderAnswer ? 'Older' : 'Unrequested') + ' leagues reply dropped (' + fault + '), ' + window._lmLeaguesUnrequestedDropped + ' so far');
                                return;
                            }
                            lr.unrequested = true;
                        }
                    } else {
                        /* Missing in the reply (decodes as 0): this is the answer to the
                         * oldest pending request. Dropping it left "Please wait..." forever. */
                        responseRequestType = window._lmTakePendingLeagueRequest();
                        if (!responseRequestType) {
                            window._lmLeaguesUnrequestedDropped = (window._lmLeaguesUnrequestedDropped || 0) + 1;
                            console.debug('[LM] Unrequested leagues reply dropped (no type), ' + window._lmLeaguesUnrequestedDropped + ' so far');
                            return;
                        }
                        if (this._lmLeagueOlderAnswer(responseRequestType)) {
                            var olderFault = this._lmLeaguesReplyFault(lr);
                            if (olderFault) {
                                window._lmLeaguesUnrequestedDropped = (window._lmLeaguesUnrequestedDropped || 0) + 1;
                                console.debug('[LM] Older leagues reply dropped (' + olderFault + '), ' + window._lmLeaguesUnrequestedDropped + ' so far');
                                return;
                            }
                            lr.unrequested = true;
                        }
                        lr.leagueRequestType = responseRequestType;
                    }
                    try { window._lmNoteLeaguesReset(lr.userLeaguesInfo); } catch (e) { }
                    console.log("[LM] Leagues response for " + (responseRequestType === 2 ? "last week" : "this week") +
                        ": league " + ((lr.league || []).length) + ", country " + ((lr.country || []).length) +
                        ", world " + ((lr.world || []).length) + ", friends " + ((lr.friends || []).length) + " rows");
                    /* Field 8 is a realmInfo message; keep the flat avatarUrl/realm/realmId the UI reads. */
                    (['league', 'country', 'world', 'friends'] as const).forEach(function (listName) {
                        (lr[listName] || []).forEach(/** @param {LmProtoFields} entry a decoded list entry */ function (entry: LmProtoFields) {
                            var ri = entry && entry.realmInfo;
                            if (!ri) return;
                            if (entry.avatarUrl == null) entry.avatarUrl = ri.avatarUrl;
                            if (entry.realm == null) entry.realm = ri.realm;
                            if (entry.realmId == null) entry.realmId = ri.realmId;
                        });
                    });
                    /* #232 ARCH-06: the one commit of the normalized, accepted snapshot of its week (before the UI
                     * loads too), then the existing UI event without synthesizing leagueEntries */
                    this._lmCommitLeaguesSnapshot(lr, responseRequestType);
                    this._lmUiDocEvent('leaguesInfoUpdate', lr);
                }
            } catch (lrErr) {
                console.warn("[LM] Error parsing leagues info response:", lrErr);
            }
        },
        /* #80 C4: leagues pass update (unpackageMessage case 132) */
        _lmProtoLeaguesPass(lpu) {
            // Leagues pass update — someone passed you or you passed someone
            try {
                if (lpu) {
                    console.log("[LM] Leagues Pass Update received");
                    window.lastLeaguesPassUpdate = lpu;
                    /* Official User_leagues_pass_update: leagueType, playerThatPassed,
                     * playerThatWasPassed (no position field). Either one can be this
                     * account: word the toast from our side. Names are escaped (the toast is HTML). */
                    var passedBy = lpu.playerThatPassed;
                    var passedWho = lpu.playerThatWasPassed;
                    /* Compare ids without a "provider$" prefix (login userId is "google$<id>"). */
                    /** @param {string | null | undefined} id a userId ("provider$<id>") */
                    var lpuId = function (id: string | null | undefined) { id = String(id || '').trim(); var k = id.lastIndexOf('$'); return k >= 0 ? id.slice(k + 1) : id; };
                    var myUserId = lpuId(this.user && this.user.userId);
                    /** @param {LmProtoFields | null | undefined} p */
                    var isMe = function (p: LmProtoFields | null | undefined) { return !!(p && myUserId && p.userId && lpuId(p.userId) === myUserId); };
                    /* Name the leaderboard like the official notifications (leagueType 1 world,
                     * 2 country, 3 league, 4 friends); other values keep the generic text. */
                    var lpuType = Number(lpu.leagueType);
                    if (!(lpuType >= 1 && lpuType <= 4)) lpuType = 0;
                    /** @param {string} key @param {string} en @param {string} name */
                    /* a friend's account name: held while Streamer Mode is on (notifications.js) */
                    var LPU_PRIVATE: LmToastrOptions = { lmPrivate: 'account' };
                    var lpuSay = function (key: string, en: string, name: string) { return _lmTH(key + lpuType, en).replace('{name}', function () { return name; }); };
                    if (isMe(passedBy) && passedWho && passedWho.displayName) {
                        if (lpuType) this._lmUiNotice('info', _lmG2Tag('league') + lpuSay('leaguePassMe', '', application.escapeHTML(String(passedWho.displayName))), '', LPU_PRIVATE);
                        else
                        this._lmUiNotice('info', _lmG2Tag('league') + lmT('game2.leaguePassMe', [application.escapeHTML(String(passedWho.displayName))]), '', LPU_PRIVATE);
                    /* #227 L7-08: "passed you" only when the passed player is this account (it was any pair) */
                    } else if (passedBy && passedBy.displayName && !isMe(passedBy) && isMe(passedWho)) {
                        if (lpuType) this._lmUiNotice('info', _lmG2Tag('league') + lpuSay('leaguePassYou', '', application.escapeHTML(String(passedBy.displayName))), '', LPU_PRIVATE);
                        else
                        this._lmUiNotice('info', _lmG2Tag('league') + lmT('game2.leaguePassYou', [application.escapeHTML(String(passedBy.displayName))]), '', LPU_PRIVATE);
                    }
                    /* Our rank, when the server filled it in on our entry. */
                    var myEntry = isMe(passedBy) ? passedBy : (isMe(passedWho) ? passedWho : null);
                    if (myEntry && Number(myEntry.rank) > 0 && this.user) {
                        this.user['leaguePosition'] = Number(myEntry.rank);
                        console.log("[LM] New league position: " + this.user['leaguePosition']);
                    }
                    this._lmUiDocEvent('leaguesPassUpdate', lpu);
                }
            } catch (lpuErr) {
                console.warn("[LM] Error parsing leagues pass update:", lpuErr);
            }
        },
        /* #80 C4: party membership update (unpackageMessage case 145) */
        _lmProtoPartyMembership(pmu) {
            /* Party membership update (official enum: 1 joined, 2 left, 3 invited_you).
             * The official web client registers no handler for it; an invite with a code
             * offers to join through the normal party-code path. */
            try {
                if (pmu) {
                    /* #311: a deferred invite action belongs to the account that received it. */
                    var inviteCurrent = this._lmAccountResponseContext();
                    console.log("[LM] Party membership update:", pmu);
                    this._lmUiDocEvent('partyMembershipUpdate', pmu);
                    var pmuCode = pmu.code ? String(pmu.code).trim() : '';
                    if (inviteCurrent() && Number(pmu.updateType) === 3 && pmuCode &&
                        typeof window.joinAgarPartyToken === 'function') {
                        var pmuName = (pmu.member && pmu.member.displayName) ? String(pmu.member.displayName) : lmT('game2.aFriend');
                        /* another player's name: escape it, the toast is HTML */
                        this._lmUiNotice('info', _lmG2Tag('party') + lmT('game2.partyInvite', [application.escapeHTML(pmuName)]), '', {
                            timeOut: 15000,
                            extendedTimeOut: 5000,
                            /* held while Streamer Mode is on (notifications.js) */
                            lmPrivate: 'invite',
                            /* Keep the received code and account scope even if the toast is delayed. */
                            onclick: function () {
                                if (inviteCurrent() && typeof window.joinAgarPartyToken === 'function') window.joinAgarPartyToken(pmuCode);
                            }
                        });
                    }
                }
            } catch (pmuErr) {
                console.warn("[LM] Error parsing party membership update:", pmuErr);
            }
        },
        /* #311: official arena enter response (unpackageMessage case 41, agario/mc/agario.js: 1 success, 2 user_party_full). */
        _lmProtoGameEnterResponse(ger, fromReplay) {
            try {
                var own = Object.prototype.hasOwnProperty;
                if (fromReplay || !ger || this !== window.legendmod || LM.isLegendWorld || LM.serverType !== 'agario') return;
                if (!own.call(ger, 'result') || typeof ger.result !== 'number' || !Number.isFinite(ger.result)) return;
                if (ger.result === 2) {
                    this._lmUiNotice('error', lmT('agario.page_party_is_full_message'));
                }
                this._lmUiDocEvent('gameEnterResponse', ger);
            } catch (gerErr) {
                console.warn("[LM] Error parsing game enter response:", gerErr);
            }
        },
        /* #311: official party cell updates (unpackageMessage case 63). Stored by verified server ownerId only (never nickname matching, no minimap changes). */
        _lmProtoPartyCellUpdates(pcu) {
            try {
                if (!pcu || this !== window.legendmod || LM.isLegendWorld || LM.serverType !== 'agario' || this.gameMode !== ':party') return;
                var own = Object.prototype.hasOwnProperty;
                var seq = this._connectSeq || 0;
                var st = this._lmNativePartyState;
                if (!st || st.seq !== seq) {
                    st = this._lmNativePartyState = {
                        seq: seq, ownerIds: new Set(), lbOwnerIds: new Set(),
                        members: new Map(), lbPositions: new Map(), totalInArena: 0
                    };
                }
                if (own.call(pcu, 'totalPartyMembersInArena') && typeof pcu.totalPartyMembersInArena === 'number' &&
                    Number.isFinite(pcu.totalPartyMembersInArena) && pcu.totalPartyMembersInArena >= 0) {
                    st.totalInArena = pcu.totalPartyMembersInArena | 0;
                }
                if (Array.isArray(pcu.gameArenaPartyCells)) {
                    st.ownerIds.clear();
                    st.members.clear();
                    for (var i = 0; i < pcu.gameArenaPartyCells.length && st.ownerIds.size < 64; i++) {
                        var c = pcu.gameArenaPartyCells[i];
                        var oid = c && typeof c.ownerId === 'number' && Number.isFinite(c.ownerId) && c.ownerId > 0 ? c.ownerId : 0;
                        if (!oid) continue;
                        st.ownerIds.add(oid);
                        var m = c && c.userPartyMember;
                        if (m && typeof m === 'object') {
                            st.members.set(oid, {
                                displayName: typeof m.displayName === 'string' ? m.displayName.slice(0, 64) : '',
                                userId: typeof m.userId === 'string' ? m.userId.slice(0, 64) : ''
                            });
                        }
                    }
                }
                this._lmUiDocEvent('partyCellUpdates', pcu);
            } catch (pcuErr) {
                console.warn("[LM] Error parsing party cell updates:", pcuErr);
            }
        },
        /* #311: official party leaderboard entries (unpackageMessage case 64). Verified by ownerId only, distinct from LM clan. */
        _lmProtoPartyLeaderboard(plu) {
            try {
                if (!plu || this !== window.legendmod || LM.isLegendWorld || LM.serverType !== 'agario' || this.gameMode !== ':party') return;
                var seq = this._connectSeq || 0;
                var st = this._lmNativePartyState;
                if (!st || st.seq !== seq) {
                    st = this._lmNativePartyState = {
                        seq: seq, ownerIds: new Set(), lbOwnerIds: new Set(),
                        members: new Map(), lbPositions: new Map(), totalInArena: 0
                    };
                }
                if (Array.isArray(plu.gameArenaPartyLeaderboardEntries)) {
                    st.lbOwnerIds.clear();
                    st.lbPositions.clear();
                    for (var i = 0; i < plu.gameArenaPartyLeaderboardEntries.length && st.lbOwnerIds.size < 100; i++) {
                        var e = plu.gameArenaPartyLeaderboardEntries[i];
                        var oid = e && typeof e.ownerId === 'number' && Number.isFinite(e.ownerId) && e.ownerId > 0 ? e.ownerId : 0;
                        if (!oid) continue;
                        st.lbOwnerIds.add(oid);
                        if (typeof e.playerPosition === 'number' && Number.isFinite(e.playerPosition) && e.playerPosition > 0) {
                            st.lbPositions.set(oid, e.playerPosition | 0);
                        }
                    }
                }
                this._lmUiDocEvent('partyLeaderboardUpdates', plu);
            } catch (pluErr) {
                console.warn("[LM] Error parsing party leaderboard updates:", pluErr);
            }
        },
        /* #80 C4: Expanding Land match history (unpackageMessage case 1081) */
        _lmProtoMatchHistory(lmh) {
            /* Expanding Land server match history (answer to our type 1080): this
             * account's own last games, oldest first. Shown with textContent only. */
            try {
                if (lmh && LM.isLegendWorld) _lmMatchHistoryServerReply(lmh);
            } catch (lmhErr) {
                console.warn("[LM] Error reading the server match history:", lmhErr);
            }
        },
        /* #80 C4: Expanding Land daily challenges (unpackageMessage case 220) */
        _lmProtoDailyChallenges(dch) {
            /* Expanding Land daily challenges (not official; only after our opcode 240 caps bit 1) */
            try {
                if (dch && typeof window._lmApplyDailyChallenges === 'function') window._lmApplyDailyChallenges(dch);
            } catch (dchErr) {
                console.warn("[LM] Error parsing daily challenges:", dchErr);
            }
        },
        /* #80 C4: Expanding Land scheduled events (unpackageMessage case 196) */
        _lmProtoServerEvents(lmEv) {
            /* Expanding Land scheduled events (sent only after our opcode 240 caps bit 0x04) */
            try {
                _lmEventBanner({ serverTime: lmEv ? lmEv.serverTime : 0, events: lmEv && Array.isArray(lmEv.events) ? lmEv.events : [], socket: this.socket || null });
            } catch (lmEvErr) {
                console.warn("[LM] Error parsing server events:", lmEvErr);
            }
        },
        /* #80 C4: login response, unchanged order of its state, timers and events (unpackageMessage case 11) */
        _lmProtoLogin(u) {
            /* Without the sub-message nothing below can run: do not mark the
             * connection logged in (account requests would be ungated). */
            if (!u) {
                console.warn('[LM] Login response (type 11) without loginResponseField, ignored');
                return;
            }
            if (LM.isLegendWorld) {
                window._lw_protobuf102Received = true; /* debug marker */
                /* Transition: login confirmed by server */
                if (window._lwAuth && (window._lwAuth.state === 'waiting_server' || window._lwAuth.state === 'processing_oauth')) {
                    window._lwAuth.state = 'logged_in';
                    window._lwAuth.done = true;
                    /* Keep the pending Discord profile (opcode 204): it is meant to follow the login. */
                    window._lwCancelAuthAsync(['discord:204']);
                    console.log('[LW AUTH] Login confirmed by server, provider=' + window._lwAuth.provider);
                }
                console.log('[LW 102] Protobuf type-11 login response received — fallback disabled');
            } else {
                window._wasLoggedInOfficial = true;
            }
            window.lmIdentitySet({ loggedIn: true }, 'login 11');
            /* The server accepted the login: never resend the token on this socket. */
            LM.accessTokenSent = true;
            LM.loginConfirmed = true;
            if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
            /* The menu's login state (#helloContainer[data-logged-in]: the login buttons and the full Profile tab)
             * follows a server-confirmed login. The quiet logout of a server switch set it to "0", and the re-login
             * that follows (saved token, not the Facebook/Google buttons) never set it back: a logged-in player
             * saw only Daily Challenges in the Profile tab. */
            var _lmHello = document.getElementById('helloContainer');
            if (_lmHello) _lmHello.setAttribute('data-logged-in', '1');
            /* Lets the auto-login retry tell a fresh login from stale flags. */
            window._lmLoginResponseAt = Date.now();
            if (window.master) {
                window.master._reason3Retried = false;
                if (typeof window.master._lmResetRealmRecovery === 'function') window.master._lmResetRealmRecovery(true);
            }
            /* Field 19: the official client enables Leagues only when the login carries it. */
            window._lmLoginHasLeaguesInfo = !!(u && u.userLeaguesInfo);
            try { window._lmNoteLeaguesReset(u && u.userLeaguesInfo); } catch (e) { }
            /* Preserve previous coins/dna/trophy across re-login to prevent
             * the UI from flashing to 0 between reset and updateWalletInfo */
            /* Only carry values over for the SAME account; after an account
             * switch the previous account's skins/trophy/level stayed visible. */
            var _newUserId = u && u.userInfo && u.userInfo.userId;
            var _prevUser = (this.user && (!this.user.userId || !_newUserId || this.user.userId === _newUserId)) ? this.user : null;
            var prevCoins = (_prevUser && _prevUser.coins) || 0;
            var prevDna = (_prevUser && _prevUser.dna) || 0;
            var prevTrophy = (_prevUser && _prevUser.trophy) || 0;
            var prevSkins = (_prevUser && _prevUser.skins) || {};
            var prevLevel = (_prevUser && _prevUser.level) || (u && u.userInfo && u.userInfo.level) || window.agarioLEVEL || 1;
            var prevXp = (_prevUser && _prevUser.xp) || 0;
            var prevNextXp = (_prevUser && _prevUser.nextLevelXp) || 0;
            this.user = {
                coins: prevCoins,
                dna: prevDna,
                trophy: prevTrophy,
                level: prevLevel,
                xp: prevXp,
                nextLevelXp: prevNextXp,
                boosts: {},
                rushBoosts: {},
                skins: prevSkins,
                skinPieces: {},
                potions: {},
                potionsStatus: {},
                skipBrew: {},
                sessionId: u.userSessionId,
                tokens: u.tokens,
                info: u.userInfo,
                hasVIPSubscription: false
            };

            /* Extract VIP subscription state from protobuf field 20.
             * Official agario.js (line ~19314): checks if enum value 1
             * is in data.get_userSubscriptions().get_active() */
            try {
                var subs = u.userSubscriptions;
                if (subs && subs.active && Array.isArray(subs.active)) {
                    this.user.hasVIPSubscription = subs.active.indexOf(1) !== -1;
                } else if (subs && typeof subs.get_active === 'function') {
                    var activeList = subs.get_active();
                    if (activeList) this.user.hasVIPSubscription = activeList.indexOf(1) !== -1;
                }
            } catch (vipErr) {
                console.warn('[LM VIP] Error parsing userSubscriptions:', vipErr);
            }
            window._lmHasVIPSubscription = this.user.hasVIPSubscription;

            /* Update agarversion with fresh configId from server and rebuild skin map.
             * Only an official agar.io login carries a real config id: Expanding Land
             * sends 1, which made agarversion "v15/1/" (saved for the next page load). */
            if (u.latestConfiguration && this.serverType === 'agario' && !LM.isLegendWorld) {
                var freshVersion = "v" + (window.getLatestconfigVersion || "15") + "/" + u.latestConfiguration + "/";
                window.agarversion = freshVersion;
                /* saved for the next page load only: a full or blocked storage must not stop the rest of the login */
                try {
                    window.localStorage.setItem("getLatestID", String(u.latestConfiguration));
                    window.localStorage.setItem("EnvConfig.configVersion", window.getLatestconfigVersion || "15");
                } catch (e) { }
                if (typeof window._lmAddAgarVersion === 'function') window._lmAddAgarVersion(freshVersion);
                /* the login brings the current configuration id: build the skin map again */
                _lmBuildVanillaSkinUrlMap();
            }

            /* Every server change re-sends the login, which lists a held quest item again:
             * activate it there only when no quest runs (official QuestsController INIT). */
            /* #266 FX-WORLD-21: whether a quest runs is the login's, passed to the wallet update (not a field set around the call) */
            var _lmQuestRuns = Array.isArray(u.userActiveQuests) && u.userActiveQuests.length > 0;
            try { this.updateWalletInfo(u.userWallet, _lmQuestRuns); } catch (e) { console.error('[LW 102] updateWalletInfo error:', e); }

            try { this.displayActiveBoosts(u.userBoosts); } catch (e) { console.error('[LW 102] displayActiveBoosts error:', e); }

            this.user['stats'] = u.userStats;
            try { this.displayStats(u.userStats); } catch (e) { console.error('[LW 102] displayStats error:', e); }

            /* The login list is the whole timed-event state (the official client replaces
             * it): drop the previous session's entries. Official createFirstTimeEvent: a
             * hourlyBonus missing from the list is available now. */
            window._lmTimedEventState = Object.create(null);
            try { this.updateEvents(u.userTimedEvents); } catch (e) { console.error('[LW 102] updateEvents error:', e); }
            if (!window._lmTimedEventState['hourlyBonus']) {
                var _hbNow = Date.now();
                window._lmTimedEventState['hourlyBonus'] = { eventId: 'hourlyBonus', nextAvailableInSeconds: 0, receivedAt: _hbNow, readyAt: _hbNow, raw: null };
                window.hourlyBonusFinalTimer = _hbNow;
                /* #266 FX-WORLD-20: the free coins are claimed once from the timed-event state: available now, 3 s after
                 * the login (updateEvents arms the deadline of a listed hourlyBonus). The login armed this 3 s timer first
                 * for every login, and the event list replaced it. */
                if (window.coinsTimer) clearTimeout(window.coinsTimer);
                window.coinsTimer = setTimeout(() => {
                    window.autocoins();
                }, 3000);
            }

            try { this.displayActiveQuests(u.userActiveQuests); } catch (e) { console.error('[LW 102] displayActiveQuests error:', e); }

            window._lmUserGifts = u.userGifts || null;

            /*
             * Daily quest start, as the official QuestsController INIT state:
             * no active quest and no "dailyQuest" timed event -> activate the
             * timed event (110); its reply credits quest_activation_24h and the
             * wallet update sends the quest activation (114). A listed event is
             * handled by the timer in updateEvents, a held activation item by
             * updateWalletInfo. New users get no quests.
             */
            try {
                var _hasActiveQuest = Array.isArray(u.userActiveQuests) && u.userActiveQuests.length > 0;
                var _hasDailyEvent = Array.isArray(u.userTimedEvents) && u.userTimedEvents.some(/** @param {LmProtoFields | null | undefined} te */ function (te: LmProtoFields | null | undefined) { return te && te.eventId === 'dailyQuest'; });
                var _isNewUser = !!(u.userInfo && u.userInfo.isNewUser);
                if (!_hasActiveQuest && !_hasDailyEvent && !_isNewUser && typeof window.questActivationReq === 'function') {
                    window.questActivationReq();
                }
            } catch (e) { console.error('[LW 102] daily quest start error:', e); }

            try { this.createSkinsHTML(); } catch (e) { console.error('[LW 102] createSkinsHTML error:', e); }

            try { this.updateUserSettings(u.userSettings); } catch (e) { console.error('[LW 102] updateUserSettings error:', e); }

            try {
                if (LM.isLegendWorld && u.userInfo) console.log('[LW 102 TRACE] userInfo.userId=' + (u.userInfo.userId || 'EMPTY') + ' realmInfo=' + JSON.stringify(u.userInfo.realmInfo || {}));
                this.updateUserInfo(u.userInfo);
            } catch (e) { console.error('[LW 102] updateUserInfo error:', e); }

            /* The decoded response owns UID and Xsolla token, not raw packet text. */
            try {
                if (this.serverType === 'agario' && !LM.isLegendWorld && u) {
                    var _uid = window._lmNormalizeOfficialUID(u.userInfo && u.userInfo.userId);
                    var _xsolla = _uid && u.tokens && u.tokens.xsolla
                        ? encodeURIComponent(String(u.tokens.xsolla)) : '';
                    window.lmIdentitySet({ agarioUID: _uid, agarioEncodedUID: _xsolla }, 'login 11');
                    if (window._lmHooks) window._lmHooks.emit('accountChanged', { uid: _uid }); /* the profile tab (ui/match-results.js) */
                }
            } catch (e) {
                window.lmIdentitySet({ agarioUID: '', agarioEncodedUID: '' }, 'login 11 error');
                console.error('[LM 102] agar.io UID from login error:', e);
            }
            /* Expanding Land: tokens.auth is "el$<numeric uid>" (LegendWorld proto102.c); the
             * raw-text parse that used to read it is skipped there. */
            try {
                if ((LM.isLegendWorld || this.serverType === 'expandingland') && u && u.tokens && u.tokens.auth) {
                    var _elAuth = String(u.tokens.auth).split('$');
                    if (_elAuth.length >= 2 && /^\d+$/.test(_elAuth[1])) window.lmIdentitySet({ agarioUID: _elAuth[1].substr(0, 36) }, 'el login');
                }
            } catch (e) { console.error('[LW 102] UID from login error:', e); }

            try { this.updatePotions(u.userPotions); } catch (e) { console.error('[LW 102] updatePotions error:', e); }

            if (u.userUnapprovedSkinsIds && u.userUnapprovedSkinsIds.length) {
                this.user['unapprovedSkins'] = u.userUnapprovedSkinsIds;

            }

            /* Refresh after both identifiers and profile data have been set. */
            if (typeof window._lmRefreshIdentityUI === 'function') window._lmRefreshIdentityUI();
            else if (window._lmHooks) window._lmHooks.emit('profileDataChanged', undefined); /* modules/profile syncs (DEP-D3b) */

            /* LW: Show agar.io-style login notification after confirmed
             * server login (protobuf type-11). Uses server-confirmed data. */
            if (window.expandingLand || window.legendModFromWebsite) {
                try {
                    var _provider = lmT('game2.unknown');
                    if (u.userInfo && u.userInfo.userId) {
                        var _prov = u.userInfo.userId.split('$')[0];
                        if (_prov === 'google') _provider = 'Google';
                        else if (_prov === 'facebook') _provider = 'Facebook';
                        else if (_prov === 'discord') _provider = 'Discord';
                    }
                    var _name = (u.userInfo && u.userInfo.displayName) || lmT('game2.player');
                    window._lw_showLoginSuccess(_provider, _name);
                } catch (e) { console.error('[LW 102] loginSuccess notification error:', e); }
            }
        }
    });
    window._lmCore_proto_account = true;
})();
