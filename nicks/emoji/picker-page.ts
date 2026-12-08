/* Legacy public emoji picker page. Keep existing external plugin order:
 * jQuery, twemoji and DisMojiPicker load before this script. */
(function (): void {
    interface PickerPlugin {
        disMojiPicker(): unknown;
        picker(callback: (emoji: unknown) => void): unknown;
    }
    interface EmojiRuntime {
        $?: (selector: string) => PickerPlugin;
        twemoji?: { parse(node: HTMLElement): unknown };
    }
    var w = window as unknown as EmojiRuntime;
    if (typeof w.$ !== 'function') return;
    var container = w.$('#emojis');
    if (!container || typeof container.disMojiPicker !== 'function' || typeof container.picker !== 'function') return;
    container.disMojiPicker();
    container.picker(function (emoji) {
        if (typeof emoji !== 'string' || !emoji.length) return;
        var target = document.getElementById('jim');
        if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement))
            throw Error('Emoji picker: missing input');
        target.value += emoji;
    });
    if (w.twemoji && typeof w.twemoji.parse === 'function' && document.body) {
        w.twemoji.parse(document.body);
    }
})();
