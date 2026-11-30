/* engine/core/boot/core-init.js and engine/core/app/app-core.js (both checked): window.core, the
 * public API core-init.js merges into it, and the members of window.application that app-core.js
 * merges (LmApplication, one interface block; the other app files declare theirs in app.d.ts). */

/* ---- engine/core/boot/core-init.js ---- */
/* the actions core.act sends: a method of both protocols (ws-client.js LM.send*, spect.js Spect.send*) */
type LmCoreAction = 'sendBotEject' | 'sendBotSplit' | 'sendEject' | 'sendSplit' | 'sendDoubleSplit' | 'sendTripleSplit' | 'sendQuadSplit';
/* spect.js (not checked): the actions core.act calls on a multibox unit (lmActiveUnit(true).target) */
interface LmMbUnit {
    sendBotEject(): void;
    sendBotSplit(): void;
    sendEject(): void;
    sendSplit(): void;
    sendDoubleSplit(): void;
    sendTripleSplit(): void;
    sendQuadSplit(): void;
}
/* window.core: the manual actions and the server-facing calls of the UI, userscripts and the mobile
 * app. The action methods take the lmActiveUnit(true) record taken when a held or timed action
 * started (bound) and return whether it was sent. */
interface LmCore {
    connect(url: string): void;
    disconnect(): void;
    sendNick(nick: string): void;
    sendSpectate(): void;
    act(m: LmCoreAction, bound?: LmActiveUnitLite | null): boolean;
    Botseject(bound?: LmActiveUnitLite | null): boolean;
    Botsplit(bound?: LmActiveUnitLite | null): boolean;
    eject(bound?: LmActiveUnitLite | null): boolean;
    split(bound?: LmActiveUnitLite | null): boolean;
    doubleSplit(bound?: LmActiveUnitLite | null): boolean;
    tripleSplit(bound?: LmActiveUnitLite | null): boolean;
    quadSplit(bound?: LmActiveUnitLite | null): boolean;
    specialOn(): void;
    specialOff(): void;
    sendFbToken(token: string): void;
    sendGplusToken(token: string): void;
    recaptchaHandlerResponse(token: string): void;
    recaptchaResponse(token: string): void;
    recaptchaBotResponse(token: string): void;
    setClientVersion(version: number, strVersion: string): void;
    /* a protobuf envelope (first byte 8) or an opcode 102 packet; true: sent */
    proxyMobileData(arr?: ArrayLike<number>): boolean;
    /* nick, (unused: a colour), skin URL, animated (loadSkin's flag; addons pass their own values) */
    registerSkin(a: string, b?: unknown, c?: string | null, d?: unknown): void;
    playerHasCells(): boolean;
    /* a raw packet (bytes) */
    proxy(data: number[]): void;
}
/* boot/core-init.js thelegendmodproject: the mass graph of the life, one point per stride seconds
 * (the highest mass of the stride; Acc / AccN: the stride being summed). app-menu.js resets it at a
 * spawn, economy-handlers.js draws it on the Game Over card. */
interface LmApplication {
    _lmMassHist?: number[];
    _lmMassStride?: number;
    _lmMassAcc?: number;
    _lmMassAccN?: number;
    /* app-menu.js: the switches read back from the page and the settings at start */
    getDefaultSettings(): void;
}
declare function ogarhusettingsImportExportMobile(): void;   /* engine/core/input/input-handlers.js */
