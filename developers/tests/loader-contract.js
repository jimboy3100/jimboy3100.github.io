/* Old LMexpress.html must keep the mandatory script order of play.html.
 * No browser or external API calls: this tests the committed markup, not live captcha service. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
function verify(html, name) {
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(['"])(.*?)\2[^>]*>/gi)].map(m => ({ attrs: m[0], src: m[3] }));
    function index(suffix) {
        const hits = tags.map((t,i) => t.src.split('?')[0].endsWith(suffix) ? i : -1).filter(i => i >= 0);
        assert.equal(hits.length, 1, name + ': exactly one ' + suffix);
        return hits[0];
    }
    const order = ['/LMexpress/engine/skinregistry.js','/LMexpress/engine/skinresolver.js','/LMexpress/engine/ogario.v4.js','/LMexpress/engine/captcha.js','/LMexpress/LMexpress.js'].map(index);
    assert(order.every((x,i) => i === 0 || x > order[i-1]), name + ': mandatory script order');
    for (const i of order) assert(!/\s(?:async|defer)(?:\s|=|>)/i.test(tags[i].attrs), name + ': ordered script became async');
    const api = tags.filter(t => t.src.startsWith('https://www.google.com/recaptcha/api.js?'));
    assert.equal(api.length, 1, name + ': single captcha API request');
    assert(api[0].src.includes('onload=onloadRecaptcha'), name + ': combined callback');
    const cb = /function onloadRecaptcha\(\)\s*\{([^}]+)\}/.exec(html);
    assert(cb && cb.index < html.indexOf(api[0].attrs), name + ': callback defined before API');
    const calls = [];
    new Function('onloadCallback','onloadCallbackV3',cb[1])(() => calls.push('v2'), () => calls.push('v3'));
    assert.deepEqual(calls, ['v2','v3'], name + ': both callbacks invoked once in order');
    console.log('ok ' + name + ': ordered skin resolver and single captcha loader');
}
if (require.main === module) {
    for (const name of ['play.html','LMexpress/LMexpress.html']) verify(fs.readFileSync(path.join(root,name),'utf8'),name);
}
module.exports = verify;
