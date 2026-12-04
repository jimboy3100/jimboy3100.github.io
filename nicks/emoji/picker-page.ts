/* Legacy public emoji picker page. Keep existing external plugin order:
 * jQuery, twemoji and DisMojiPicker load before this script. */
(function ():void {
    interface PickerPlugin {
        disMojiPicker():unknown;
        picker(callback:(emoji:string|undefined)=>void):unknown;
    }
    interface EmojiRuntime {
        $:(selector:string)=>PickerPlugin;
        twemoji:{parse(node:HTMLElement):unknown};
    }
    // Narrow structural views of the vendor globals (jQuery with the DisMojiPicker plugin, twemoji).
    const w=window as unknown as EmojiRuntime;
    w.$('#emojis').disMojiPicker();
    w.$('#emojis').picker(emoji=>{
        const target=document.getElementById('jim');
        if(!(target instanceof HTMLInputElement))
            throw Error('Emoji picker: missing input');
        // Original += coerces undefined to the literal string "undefined".
        // Retain parity for the existing plugin callback; a missing-alt
        // behavior correction needs a separate reviewed change.
        target.value+=String(emoji);
    });
    w.twemoji.parse(document.body);
})();
