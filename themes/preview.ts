/* Legacy theme gallery page: a click on any image shows a larger copy of it in #showImg (2018
 * template). Readable source of the former obfuscated themes/preview.js: the same document-ready
 * handler and markup, without the obfuscator's string table, self-defending check and the globals
 * they leaked (_0x4772, _0x5e98, _0x146bb3, _0x3f4f61). Nothing in this repository loads it since
 * themes/index.html dropped its startup dependencies (c919ad8f4); the public URL stays for outside
 * copies. Needs the page's jQuery. */
$(document).ready(function() {
    $('img').on('click', function(this: HTMLElement) {
        $('#showImg').empty();
        var src: string | undefined = $(this).attr('src');
        $('#showImg').append("<img class='img-responsive' src='" + src + "' />");
    });
});
