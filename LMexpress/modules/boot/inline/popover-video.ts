/* 3.4.1 sanitizes popover HTML: allow the <video> of the video-skin preview popover.
 * Existing Bootstrap 3.4.1 video-skin preview whitelist entry only.
 * Never loosen any other sanitizer rule. */
(function (): void {
    interface PopoverPlugin {
        Constructor?: {DEFAULTS?: {whiteList?: Record<string, string[]>}};
    }
    const jquery = $ as unknown as {fn: {popover?: PopoverPlugin}};
    const whiteList = jquery.fn.popover?.Constructor?.DEFAULTS?.whiteList;
    if (whiteList) whiteList['video'] = ['src','width','height','autoplay','loop','muted'];
})();
