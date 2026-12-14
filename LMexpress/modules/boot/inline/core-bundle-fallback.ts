/* The fallback of the core bundle (#233 first load; developers/tools/build-core-bundle.js writes the
 * <script data-lm-core> tags above, each optional, and each file's first statement sets
 * window._lmCoreBundleRan[<file>]). When the bundle files from some file to the last never started (a failed
 * download), the modules of those files are written here as their own tags, in order, while the page is still
 * being parsed, so they run before feature-loaders.js as the bundle would have. Nothing is written when every
 * file started (a module that failed inside a file is not run twice: feature-loaders.js reports it, as for any
 * core file), when a later file started after a missing one (written now its modules would run out of order:
 * the same report) or when the page is no longer parsed (the ordered runner of the userscript and extension on
 * agar.io: the same report). */
(function (): void {
    const ran = (window as unknown as { _lmCoreBundleRan?: Record<string, boolean> })._lmCoreBundleRan || {};
    const tags = document.querySelectorAll<HTMLScriptElement>('script[data-lm-core]');
    const files: Array<{ started: boolean; urls: string[] }> = [];
    for (let i = 0; i < tags.length; i++) {
        const tag = tags[i]!, src = tag.src || '', file = /\/bundle\/([^/?#]+)(?:[?#]|$)/.exec(src);
        if (!file) return;
        const base = src.slice(0, file.index) + '/core/', query = /\?[^#]*/.exec(src), urls: string[] = [];
        for (const item of (tag.getAttribute('data-lm-core') || '').split(/\s+/)) {
            const path = item.slice(item.indexOf(':') + 1);
            if (/^[a-z0-9_-]+\/[a-z0-9_.-]+\.js$/i.test(path)) urls.push(base + path + (query ? query[0] : ''));
        }
        files.push({ started: ran[file[1]!] === true, urls });
    }
    let first = 0;
    while (first < files.length && files[first]!.started) first++;
    if (first === files.length || document.readyState !== 'loading') return;
    for (let i = first; i < files.length; i++) if (files[i]!.started) return;
    let html = '';
    for (let i = first; i < files.length; i++) for (const url of files[i]!.urls) html += '<script src="' + url.replace(/"/g, '&quot;') + '" charset="utf-8"></' + 'script>';
    document.write(html);
})();
