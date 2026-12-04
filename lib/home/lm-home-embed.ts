/* Native source of index.html inline region: embed. */
(function (): void {
    if (document.location.search.match(/type=embed/gi)) {
            window.parent.postMessage("resize", "*");
        }
})();
