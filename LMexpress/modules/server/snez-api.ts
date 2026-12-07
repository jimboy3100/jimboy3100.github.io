// @ts-check
/* SNEZ / lm-settings HTTP API helpers (postSNEZ / getSNEZ).
 * Extracted from LMexpress.js (L306-326).
 *
 * Load order: after _namespace.js, before cloud-settings.js / ban-system.js / agar-versions.js.
 */
(function () {
    'use strict';
    if (window._lmSnezApiLoaded) return;
    window._lmSnezApiLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.server = LM.server || {};

    /**
     * Send an authenticated POST payload to an lm-settings endpoint.
     * @param {string} server
     * @param {string} username
     * @param {string} password
     * @param {string} data
     */
    function postSNEZ(server: string, username: string, password: string, data: string) {
        try {
            var xhttp = new XMLHttpRequest();
            xhttp.open('POST', server, true);
            xhttp.setRequestHeader('username', username);
            xhttp.setRequestHeader('password', password);
            xhttp.send(data);
        } catch (e) { }
    }

    /**
     * Send an authenticated GET request to an lm-settings endpoint.
     * @param {string} server
     * @param {string} username
     * @param {string} password
     * @param {(xhr: XMLHttpRequest) => void} [callback]
     * @param {number} [timeoutMs] a deadline (#130, the ban list): after it the callback gets the request with
     *        status 0, like a network error; without it the request waits as before (the other callers)
     */
    function getSNEZ(server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void, timeoutMs?: number) {
        var xhttp = new XMLHttpRequest();
        try {
            xhttp.open('GET', server, true);
            xhttp.setRequestHeader('username', username);
            xhttp.setRequestHeader('password', password);
            xhttp.onload = function () { if (callback) callback(xhttp); };
            xhttp.onerror = function () { if (callback) callback(xhttp); };
            if (timeoutMs && timeoutMs > 0) {
                xhttp.timeout = timeoutMs;
                xhttp.ontimeout = function () { if (callback) callback(xhttp); };
            }
            xhttp.send();
        } catch (e) {
            if (callback) callback(xhttp);
        }
    }

    LM.server.postSNEZ = postSNEZ;
    LM.server.getSNEZ  = getSNEZ;

    if (typeof window.postSNEZ !== 'function') window.postSNEZ = postSNEZ;
    if (typeof window.getSNEZ !== 'function')  window.getSNEZ  = getSNEZ;
})();
