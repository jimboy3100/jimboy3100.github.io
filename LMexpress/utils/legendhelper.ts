// @ts-check
//v2.0
/* Texts from the language packs (developers/i18n/src: pack.* are the old Externalletter texts,
 * misc.* this window's own), escaped for the HTML below. data-i18n marks let a language change
 * update the window while it is open. */
/**
 * @param {string} key
 * @param {unknown} [vars]
 */
function _lmHT(key: string, vars?: unknown) {
    var s = window.lmT ? window.lmT(key, vars) : key;
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/** @param {string} key */
function _lmHTx(key: string) { return '<span data-i18n="' + key + '">' + _lmHT(key) + '</span>'; }

/* Mod Info (#218). One page: the Legend logo, the installed version, a short introduction,
 * What's new of the installed release and the actions. What's new is the release's own
 * page of the release archive (releases/v<N>.html, written with changelog.html from the version commits:
 * no second list here), read when the window opens, at most once per page while it answers. The actions
 * use the features' own openers: the Spectator Director (director.js, loaded at boot; L.retry loads a
 * failed one again) and the Practice arena (window.lmPractice, which loads it the first time); the
 * Changelog and the Community open in a new tab. A feature still loading or not loaded says so on its
 * action, which tries again when pressed. */
var LM_MI_SITE = 'https://www.legendmod.ml/';
/* the Legend Clan Discord server (the site's community link) */
var LM_MI_COMMUNITY = 'https://discord.com/invite/JUfpR9k';
/* the number of the installed release: 3.7093 -> 3709 (0: unknown) */
function _lmMiRelease(): number {
    var n = Math.floor(Number(window.OgVer) * 1000 + 1e-6);
    return isFinite(n) && n > 0 ? n : 0;
}
/* the version as the menu shows it (dom-setup.js) */
function _lmMiVersion(): string {
    var v: unknown = window.OgVer;
    return typeof v === 'number' ? v.toFixed(3) : v != null ? String(v) : '';
}
/* one open of the window: a continuation of an earlier open (a load, a release page) does nothing */
var _lmMiSession = 0;
var _lmMiEscOff: (() => void) | null = null;
var _lmMiLangOff: (() => void) | null = null;
/* the release of its Tab trap (modal-chrome.js LM.ui.trapFocus) */
var _lmMiUntrap: (() => void) | null = null;
var _lmMiLastFocus: HTMLElement | null = null;
/* the latest launch from the page (#218 218-R4): a Director or Practice press that has to load opens its window
 * only while it is still the latest launch of the same open; the other action, a close or a reopen
 * retires it (its shared download still ends, opening nothing). _lmMiLaunchAct: the action that loads, '' none */
var _lmMiLaunch = 0;
var _lmMiLaunchAct = '';

type LmMiNews = { title: string; items: string[] };
var _lmMiNews: Promise<LmMiNews> | null = null;
/* the installed release's notes (title and its first 4 lines); a failure is asked again on the next open or Retry */
function _lmMiNewsLoad(): Promise<LmMiNews> {
    if (_lmMiNews) return _lmMiNews;
    var n = _lmMiRelease();
    var p: Promise<LmMiNews> = new Promise(function (resolve, reject) {
        if (!n || typeof fetch !== 'function' || typeof DOMParser !== 'function') { reject(new Error('[LM] no release page')); return; }
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctrl) ctrl.abort(); reject(new Error('[LM] release page timeout')); }, 10000);
        fetch(LM_MI_SITE + 'releases/v' + n + '.html', ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
            if (!r.ok) throw new Error('[LM] release page ' + r.status);
            return r.text();
        }).then(function (html) {
            clearTimeout(timer);
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var h = doc.querySelector('main h1'), ul = doc.querySelector('main ul');
            var items: string[] = [];
            if (ul) for (var i = 0; i < ul.children.length && items.length < 4; i++) {
                var t = (ul.children[i]!.textContent || '').replace(/\s+/g, ' ').trim();
                if (t) items.push(t.length > 180 ? t.slice(0, 177) + '...' : t);
            }
            if (!items.length) throw new Error('[LM] release page without notes');
            /* "Legend Mod v3.709: Texts, ..." -> "Texts, ..." */
            resolve({ title: h ? (h.textContent || '').replace(/^[^:]*:\s*/, '').trim() : '', items: items });
        }).catch(function (e: unknown) { clearTimeout(timer); reject(e); });
    });
    _lmMiNews = p;
    p.catch(function () { if (_lmMiNews === p) _lmMiNews = null; });
    return p;
}
function _lmMiNewsShow() {
    var box = $('#lm-mi-news-body');
    if (!box.length) return;
    var sess = _lmMiSession;
    box.attr('aria-busy', 'true').html('<p class="lm-mi-muted">' + _lmHTx('misc.modInfo.newsLoading') + '</p>');
    _lmMiNewsLoad().then(function (news) {
        if (sess !== _lmMiSession) return;
        var list = $('<ul class="lm-mi-news-list" lang="en"></ul>');
        news.items.forEach(function (t) { list.append($('<li></li>').text(t)); });
        box.empty().attr('aria-busy', 'false');
        if (news.title) box.append($('<div class="lm-mi-news-title" lang="en"></div>').text(news.title));
        box.append(list);
    }, function () {
        if (sess !== _lmMiSession) return;
        box.attr('aria-busy', 'false').html('<p class="lm-mi-muted">' + _lmHTx('misc.modInfo.newsFailed') +
            ' <button type="button" class="btn btn-xs lm-mi-retry">' + _lmHTx('retry') + '</button></p>');
    });
}

/* the actions of the first page: [id, Font Awesome icon, name key, description key, link] */
var LM_MI_ACTIONS: Array<[string, string, string, string, string]> = [
    ['director', 'fa-video-camera', 'misc.modInfo.director', 'misc.modInfo.directorDesc', ''],
    ['practice', 'fa-crosshairs', 'misc.modInfo.practice', 'misc.modInfo.practiceDesc', ''],
    ['changelog', 'fa-list-alt', 'agario.page_changelog', 'misc.modInfo.changelogDesc', 'changelog'],
    ['community', 'fa-comments', 'misc.modInfo.community', 'misc.modInfo.communityDesc', LM_MI_COMMUNITY]
];
function _lmMiActionsHtml() {
    var rel = _lmMiRelease();
    return LM_MI_ACTIONS.map(function (a) {
        var inner = '<i class="fa ' + a[1] + '" aria-hidden="true"></i><span class="lm-mi-act-txt"><span class="lm-mi-act-name">' + _lmHTx(a[2]) +
            '</span><span class="lm-mi-act-desc">' + _lmHTx(a[3]) + '</span><span class="lm-mi-act-state" role="status"></span></span>';
        if (a[4]) {
            var href = a[4] === 'changelog' ? LM_MI_SITE + 'changelog.html' + (rel ? '#v' + rel : '') : a[4];
            return '<a class="lm-mi-act" data-act="' + a[0] + '" href="' + href + '" target="_blank" rel="noopener">' + inner + '</a>';
        }
        return '<button type="button" class="lm-mi-act" data-act="' + a[0] + '">' + inner + '</button>';
    }).join('');
}
/** @param {string} id @param {string} key '' clears it */
function _lmMiActState(id: string, key: string) {
    var b = $('#legendhelper .lm-mi-act[data-act="' + id + '"]');
    b.attr('aria-busy', key === 'misc.modInfo.loading' ? 'true' : 'false').toggleClass('is-busy', key === 'misc.modInfo.loading');
    b.find('.lm-mi-act-state').html(key ? _lmHTx(key) : '');
}
/* retires the pending launch: its continuation opens nothing and its busy state is cleared */
function _lmMiLaunchStop() {
    _lmMiLaunch++;
    if (_lmMiLaunchAct) _lmMiActState(_lmMiLaunchAct, '');
    _lmMiLaunchAct = '';
}
/** @param {string} act @returns {number} the new launch, the only one that may open a window */
function _lmMiLaunchStart(act: string): number {
    _lmMiLaunchStop();
    _lmMiLaunchAct = act;
    _lmMiActState(act, 'misc.modInfo.loading');
    return _lmMiLaunch;
}
/** @param {number} gen @param {number} sess @returns {boolean} still the latest launch of this open; it ends here */
function _lmMiLaunchEnd(gen: number, sess: number): boolean {
    if (gen !== _lmMiLaunch || sess !== _lmMiSession) return false;
    _lmMiLaunchAct = '';
    return true;
}
function _lmMiDirectorOpen() {
    /* open: added by director.js once its window is set up */
    var d = window.LMDirector as (LmDirectorApi & { open?: () => void }) | undefined;
    if (!d || typeof d.open !== 'function') return false;
    closeLegendHelper();
    d.open();
    return true;
}
function _lmMiDirector() {
    if (_lmMiDirectorOpen()) return;
    /* a second press while it loads does nothing */
    if (_lmMiLaunchAct === 'director') return;
    var L = window._lmLoader, sess = _lmMiSession;
    if (!L || typeof L.retry !== 'function') { _lmMiLaunchStop(); _lmMiActState('director', 'misc.modInfo.unavailable'); return; }
    var gen = _lmMiLaunchStart('director');
    L.retry('director').then(function () {
        if (_lmMiLaunchEnd(gen, sess) && !_lmMiDirectorOpen()) _lmMiActState('director', 'misc.modInfo.unavailable');
    }, function () {
        if (_lmMiLaunchEnd(gen, sess)) _lmMiActState('director', 'misc.modInfo.unavailable');
    });
}
function _lmMiPracticeReady() { var p = window.LMPractice; return !!p && typeof p.run === 'function'; }
function _lmMiPractice() {
    var open = window.lmPractice;
    if (typeof open !== 'function') { _lmMiLaunchStop(); _lmMiActState('practice', 'misc.modInfo.unavailable'); return; }
    if (_lmMiPracticeReady()) { closeLegendHelper(); open('open'); return; }
    var prepare = open.prepare;
    /* an older loader without prepare(): it opens Practice itself once loaded */
    if (typeof prepare !== 'function') { closeLegendHelper(); open('open'); return; }
    /* a second press while it loads does nothing */
    if (_lmMiLaunchAct === 'practice') return;
    /* only loaded here: Practice opens when the load ends and it is still the latest launch of this same
     * open of the window; after a close (or close and reopen) or the Director nothing opens.
     * A failed load (the loader's timeout bounds it) says so on the action, and the next press loads it again */
    var sess = _lmMiSession, gen = _lmMiLaunchStart('practice');
    var done = function (ok: boolean) {
        if (!_lmMiLaunchEnd(gen, sess)) return;
        if (ok && _lmMiPracticeReady() && typeof window.lmPractice === 'function') { closeLegendHelper(); window.lmPractice('open'); }
        else _lmMiActState('practice', 'misc.modInfo.unavailable');
    };
    prepare().then(done, function () { done(false); });
}
/* each open starts at the top with the focus on the first action */
function _lmMiHome() {
    var body = document.getElementById('lm-mi-body');
    if (body) body.scrollTop = 0;
    try { $('#legendhelper .lm-mi-act').first().trigger('focus'); } catch (e) { }
}
function _lmMiStyle() {
    if (document.getElementById('lm-mi-style')) return;
    var st = document.createElement('style');
    st.id = 'lm-mi-style';
    st.textContent =
        '#legendhelper .modal-dialog{width:640px;max-width:calc(100vw - 16px);margin:8px auto}' +
        '#legendhelper .modal-content{display:flex;flex-direction:column;max-height:calc(100vh - 16px)}' +
        '#legendhelper .modal-header{flex:0 0 auto}' +
        '#lm-mi-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:10px 12px;font-size:var(--lm-w-fs,12px);color:var(--lm-tc,#fff)}' +
        '.lm-mi-head{display:flex;align-items:center;gap:10px;margin:0 0 8px}' +
        '.lm-mi-head img{width:48px;height:48px;flex:0 0 auto;border-radius:var(--lm-radius-s,4px)}' +
        '.lm-mi-name{font-size:16px;font-weight:700;color:var(--lm-mc,#01d9cc);line-height:1.2}' +
        '.lm-mi-ver{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,#8096a7);margin-left:6px;font-weight:400}' +
        '.lm-mi-intro{margin:2px 0 0;color:var(--lm-tc2,#8096a7);line-height:1.35}' +
        '.lm-mi-sec{margin:0 0 8px;padding:6px 8px;border:1px solid var(--lm-pc2,rgba(255,255,255,.12));border-radius:var(--lm-radius,6px);background:rgba(0,0,0,.12)}' +
        '.lm-mi-sec h5{margin:0 0 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--lm-mc,#01d9cc)}' +
        '.lm-mi-news-title{font-weight:700;margin:0 0 2px}' +
        '.lm-mi-news-list{margin:0;padding-inline-start:18px;line-height:1.35}' +
        '.lm-mi-news-list li{margin:1px 0}' +
        '.lm-mi-muted{margin:0;color:var(--lm-tc2,#8096a7)}' +
        '.lm-mi-acts{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px}' +
        '.lm-mi-act{display:flex;align-items:flex-start;gap:8px;min-height:44px;padding:6px 8px;text-align:start;font:inherit;color:var(--lm-tc,#fff)!important;text-decoration:none!important;cursor:pointer;touch-action:manipulation;' +
        'background:var(--lm-w-btn,rgba(255,255,255,.05));border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-radius:var(--lm-radius-s,4px)}' +
        '.lm-mi-act:hover,.lm-mi-act:focus-visible{background:var(--lm-w-btn-h,rgba(255,255,255,.12));border-color:var(--lm-mc,#01d9cc);outline:none}' +
        '.lm-mi-act .fa{flex:0 0 18px;margin-top:2px;font-size:15px;text-align:center;color:var(--lm-mc,#01d9cc)}' +
        '.lm-mi-act-txt{display:flex;flex-direction:column;min-width:0}' +
        '.lm-mi-act-name{font-weight:700}' +
        '.lm-mi-act-desc,.lm-mi-act-state{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,#8096a7);line-height:1.3}' +
        '.lm-mi-act-state:empty{display:none}.lm-mi-act.is-busy{cursor:progress}' +
        '@media (max-height:500px){.lm-mi-head img{width:36px;height:36px}#lm-mi-body{padding:6px 8px}}';
    (document.head || document.documentElement).appendChild(st);
}

function openLegendHelper() {
    /* the focus goes back on close to what had it before the menu was hidden (hiding it moves the
     * focus to the page); a second open while shown keeps the first one's */
    var prevFocus = document.activeElement;
    var wasOpen = !!(window.LMLegendHelper && window.LMLegendHelper._open) && !!$('#legendhelper').length;
    if (!wasOpen) _lmMiLastFocus = prevFocus instanceof HTMLElement && prevFocus !== document.body && !$(prevFocus).closest('#legendhelper').length ? prevFocus : null;
    /* the menu panels that were shown come back on close (ogario.v4.js lmMenuPanelsHide) */
    if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
    else $("#main-menu, #skins-panel, #quick-menu, #exp-bar").hide();
    if (window.LMLegendHelper) window.LMLegendHelper._open = true;
    if (!$('#legendhelper').length) {
        _lmMiStyle();
        $('body').append(
            '<div class="modal fade in" id="legendhelper" role="dialog" aria-modal="true" aria-labelledby="lm-mi-title" aria-hidden="false" style="display:block;">' +
            '<div class="modal-backdrop fade in"></div>' +
            '<div class="modal-dialog">' +
            '<div class="modal-content">' +
            '<div class="modal-header">' +
            '<button type="button" class="close" onclick="return closeLegendHelper(event);" data-i18n-aria-label="misc.close" aria-label="' + _lmHT('misc.close') + '"><span aria-hidden="true">&#10005;</span></button>' +
            '<h4 class="modal-title" id="lm-mi-title">' + _lmHTx('pack.modInfoTemplates') + '</h4>' +
            '</div>' +
            '<div id="lm-mi-body">' +
            '<div class="lm-mi-head"><img src="https://www.legendmod.ml/LMexpress/assets/icons/CropedImage128.gif" alt="">' +
            '<div><div class="lm-mi-name">Legend Mod<span class="lm-mi-ver" dir="ltr">v' + _lmMiVersion().replace(/[<>&"]/g, '') + '</span></div>' + /* i18n-ok: the product name */
            '<p class="lm-mi-intro">' + _lmHTx('misc.modInfo.intro') + '</p></div></div>' +
            '<div class="lm-mi-sec"><h5>' + _lmHTx('misc.modInfo.whatsNew') + '</h5><div id="lm-mi-news-body"></div></div>' +
            '<div class="lm-mi-acts">' + _lmMiActionsHtml() + '</div>' +
            '</div>' +
            '</div>' +
            '</div>' +
            '</div>'
        );
        var root = $('#legendhelper');
        root.on('click', 'button.lm-mi-act', /** @this {HTMLElement} */ function (this: HTMLElement) {
            var act = this.getAttribute('data-act');
            if (act === 'director') _lmMiDirector();
            else if (act === 'practice') _lmMiPractice();
        });
        root.on('click', '.lm-mi-retry', function () { _lmMiNewsShow(); });
        if (typeof lmPromoChrome === 'function') { try { lmPromoChrome('#legendhelper'); } catch (e) { } }
    } else $('#legendhelper').show();
    _lmMiSession++;
    _lmMiLaunch++;
    _lmMiLaunchAct = '';
    var content = document.querySelector('#legendhelper .modal-content');
    var setDir = function () { if (content) content.setAttribute('dir', window.LMi18n && typeof window.LMi18n.dir === 'function' ? window.LMi18n.dir() : 'ltr'); };
    setDir();
    if (!_lmMiLangOff && window.LMi18n && typeof window.LMi18n.onChange === 'function') _lmMiLangOff = window.LMi18n.onChange(setDir);
    /* Esc closes it wherever the focus is; a window opened over it that took this Esc, or that is in
     * front of it in the window stack (winstack.js escFor), closes first */
    /* _lmEsc: it closes on that key, so a window under it (User Scripts in the menu) leaves the key to it (#233) */
    var miRoot = document.getElementById('legendhelper') as (HTMLElement & { _lmEsc?: boolean }) | null;
    if (miRoot) miRoot._lmEsc = true;
    if (!_lmMiEscOff) {
        var onEsc =function (e: KeyboardEvent & { _lmEscTaken?: boolean }) {
            var ws = window.LMWinStack;
            /* the Hotkeys window's "Close window" key (#233), Escape without the window stack; no Ctrl, Alt or
             * Meta with the Escape default, a bound combination closes it (DLM-R04) */
            if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e, true) : (e.key === 'Escape' || e.keyCode === 27) && !e.ctrlKey && !e.altKey && !e.metaKey) || e._lmEscTaken) return;
            if (ws && typeof ws.escFor === 'function' && !ws.escFor(document.getElementById('legendhelper'), e)) return;
            e._lmEscTaken = true;
            e.preventDefault();
            e.stopPropagation();
            closeLegendHelper();
        };
        window.addEventListener('keydown', onEsc, true);
        _lmMiEscOff = function () { window.removeEventListener('keydown', onEsc, true); };
    }
    /* Tab and Shift+Tab stay inside it while it is the window in front (the shared modal trap) */
    if (_lmMiUntrap) { _lmMiUntrap(); _lmMiUntrap = null; }
    var lmUi = window.LM && window.LM.ui;
    if (content instanceof HTMLElement && lmUi && typeof lmUi.trapFocus === 'function') _lmMiUntrap = lmUi.trapFocus(content, document.getElementById('legendhelper') || undefined);
    _lmMiHome();
    _lmMiActState('director', '');
    _lmMiActState('practice', '');
    _lmMiNewsShow();
}

/** @param {Event} [event] */
function closeLegendHelper(event?: Event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();

        if (typeof event.stopImmediatePropagation === "function") {
            event.stopImmediatePropagation();
        }
    }

    var existed = !!(window.LMLegendHelper && window.LMLegendHelper._open) || !!$('#legendhelper').length;
    if (window.LMLegendHelper) window.LMLegendHelper._open = false;
    _lmMiSession++;
    _lmMiLaunch++;
    _lmMiLaunchAct = '';
    if (_lmMiEscOff) { _lmMiEscOff(); _lmMiEscOff = null; }
    if (_lmMiLangOff) { _lmMiLangOff(); _lmMiLangOff = null; }
    if (_lmMiUntrap) { _lmMiUntrap(); _lmMiUntrap = null; }
    $("#legendhelper")
        .stop(true, true)
        .remove();

    if (existed) {
        $("#main-menu, #skins-panel, #quick-menu, #exp-bar").stop(true, true);
        if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
        else $("#main-menu, #skins-panel, #quick-menu, #exp-bar").show();
    }
    var back = _lmMiLastFocus;
    _lmMiLastFocus = null;
    try { if (back && document.body.contains(back)) back.focus(); } catch (e) { }

    return false;
}
/* openbleedmod / openrotatingmod (the nick easter eggs) live in LMexpress.js only: copies here
 * replaced them once this window was opened (extras/bleedmod.js is not there, and the load-once
 * guard was lost) */
window.LMLegendHelper = {
    _open: false,
    open: openLegendHelper,
    close: closeLegendHelper
};
