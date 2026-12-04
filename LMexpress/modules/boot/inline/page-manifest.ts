/* Inline game page manifest, before external boot resources. */
(function (): void {
    if (location.hostname.indexOf('legendmod.ml') === -1) return;
    var manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/manifest.json';
    document.head.appendChild(manifest);
})();
