// @ts-check
/* Canvas text effects (tcm2: the animated rainbow text of the animatedRainbowColor setting) and the
 * retired Copy Names entry points (#195). Extracted from LMexpress.js (L330-365, L3214-3347).
 */
(function () {
    'use strict';
    if (window._lmCopyToolsLoaded) return;
    window._lmCopyToolsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    /* the patched prototype's methods by name (a monkey-patch of CanvasRenderingContext2D.prototype) */
    /** @typedef {Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>} LmProtoMethods */
    /** @typedef {(ctx: CanvasRenderingContext2D, args: IArguments) => void} LmFillTextHook */
    type LmProtoMethods = Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>;
    type LmFillTextHook = (ctx: CanvasRenderingContext2D, args: IArguments) => void;

    /* Animated gradient canvas text override helper */
    var tcm2 = {
        prototypes: /** @type {{ canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }} */ (({
            canvas: typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : {},
            old: {}
        }) as { canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }),
        f: {
            /** @param {'canvas'} type @param {string} name @param {string} runat @param {LmFillTextHook} callback */
            prototype_override: function (type: 'canvas', name: string, runat: string, callback: LmFillTextHook) {
                if (!(type in tcm2.prototypes.old)) tcm2.prototypes.old[type] = {};
                if (!(name in tcm2.prototypes.old[type])) tcm2.prototypes.old[type][name] = tcm2.prototypes[type][name];
                tcm2.prototypes[type][name] = /** @this {CanvasRenderingContext2D} */ function (this: CanvasRenderingContext2D) {
                    if (runat === 'before') callback(this, arguments);
                    tcm2.prototypes.old[type][name].apply(this, arguments as unknown as unknown[]);
                    if (runat === 'after') callback(this, arguments);
                };
            },
            /** @param {CanvasRenderingContext2D} a */
            gradient: function (a: CanvasRenderingContext2D) {
                var c = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
                var g = a.createLinearGradient(0, 0, a.canvas.width, 0);
                g.addColorStop(0, c[Math.floor(Math.random() * c.length)]);
                g.addColorStop(1, c[Math.floor(Math.random() * c.length)]);
                return g;
            },
            /* The rainbow text: one fillText wrapper, installed once and switched by rainbowOn.
             * Turning it off once put the saved fillText back on the prototype, which also took off
             * every wrapper installed after it (the Copy Tools name collector: #146 LM-B76). The
             * gradient is the text's own: the fill style is put back after the text, it was left on
             * the context for the drawing after it (#146 LM-B78). */
            override: function () {
                tcm2.rainbowOn = true;
                if (tcm2.installed) return;
                tcm2.installed = true;
                var proto = tcm2.prototypes.canvas, prev = proto['fillText'];
                proto['fillText'] = /** @this {CanvasRenderingContext2D} */ function (this: CanvasRenderingContext2D) {
                    var a = this;
                    if (!tcm2.rainbowOn || !a.canvas || a.canvas.id === 'minimap' || a.canvas.id === 'minimap-sectors') {
                        return prev.apply(a, arguments as unknown as unknown[]);
                    }
                    var style = a.fillStyle;
                    a.fillStyle = tcm2.f.gradient(a);
                    try { return prev.apply(a, arguments as unknown as unknown[]); }
                    finally { a.fillStyle = style; }
                };
            },
            restore: function () {
                tcm2.rainbowOn = false;
            }
        },
        rainbowOn: false,
        installed: false
    };

    /* #195: the Copy Names panel (#tcm, the Mini Scripts row's old scissors button) is retired: it
     * guessed names from every text drawn on the canvas through a second fillText wrapper, loaded a
     * web font and copied with prompt(). Mini Scripts (ui/mini-scripts.js) has its place. Its three
     * public names stay for a script that still calls them, and do nothing. */
    function retiredCopyNames() { }
    var StartEditGameNames = retiredCopyNames, StopEditGameNames = retiredCopyNames, ContinueEditGameNames = retiredCopyNames;

    LM.ui.tcm2                 = tcm2;
    LM.ui.StartEditGameNames   = StartEditGameNames;
    LM.ui.StopEditGameNames    = StopEditGameNames;
    LM.ui.ContinueEditGameNames = ContinueEditGameNames;

    if (typeof window.tcm2 === 'undefined')                  window.tcm2                 = tcm2;
    if (typeof window.StartEditGameNames !== 'function')     window.StartEditGameNames   = StartEditGameNames;
    if (typeof window.StopEditGameNames !== 'function')      window.StopEditGameNames    = StopEditGameNames;
    if (typeof window.ContinueEditGameNames !== 'function')  window.ContinueEditGameNames = ContinueEditGameNames;
})();
