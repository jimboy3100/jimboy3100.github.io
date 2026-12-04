/* Original footer year update; preserve the classic callable name. */
(function (): void {
    function year(): void {
        var d = new Date();
        var y = d.getFullYear();
        var years = document.getElementsByTagName("year");
        if (years.length > 0) years[0].innerHTML = String(y);
    }
    (window as Window & { year?: () => void }).year = year;
    year();
})();
