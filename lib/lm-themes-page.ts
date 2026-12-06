/* The themes page (themes/index.html): "Download Theme" of the theme submission form (its onclick calls
 * SNEZOgarDownload, so it stays a global). The request goes through the one lm-settings client,
 * LMexpress/modules/server/snez-api.js (getSNEZ), which the page loads before this script.
 * The old cloud record of a Social ID (saved with the "LMSettings" password). The mod now keeps cloud
 * settings behind the player's Facebook / Google login (cloud-settings.js) and leaves "{}" here, which
 * this page cannot read: it says so instead of showing an empty theme. */
function SNEZOgarDownload(): void {
    /* the two text areas of the form; a missing one throws a TypeError as the old page did */
    function area(id: string): HTMLTextAreaElement {
        var el = document.getElementById(id);
        if (!(el instanceof HTMLTextAreaElement)) throw new TypeError('themes page: missing #' + id);
        return el;
    }
	var userid = area('import-settings').value.trim();
    if (!userid) {
        alert(lmT('site.themes.pleaseUseAValidSocialId'));
        return;
    }
    getSNEZ("https://api.legendmod.ml/lm-settings", userid, "LMSettings", function (xhttp) {
        /* snez-api answers with the request: status 0 and no text after a network error */
        var status = xhttp.status, text = xhttp.responseText;
        if (status === 0) { alert(lmT('site.themes.cloudDownloadNetwork')); return; }
        if (status === 404) { area('export-settings').value = ''; alert(lmT('site.themes.cloudDownloadMoved')); return; }
        if (status !== 200) { alert(lmT('site.themes.cloudDownloadFailed', [status])); return; }
        var body = text || '';
        try { body = decodeURIComponent(body); } catch (e) { try { body = unescape(body); } catch (e2) { } }
        if (!body.trim() || body.trim() === '{}' || body.trim() === 'null') {
            area('export-settings').value = '';
            alert(lmT('site.themes.cloudDownloadMoved'));
            return;
        }
        area('export-settings').value = body;
    });
}
