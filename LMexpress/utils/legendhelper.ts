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
/* the Quick guide page with the menu theme in its URL (see lmThemeUrl in LMexpress.js) */
function _lmHelperSrc() {
    var u = 'https://www.legendmod.ml/LMexpress/pages/helper.html';
    return typeof lmThemeUrl === 'function' ? lmThemeUrl(u) : u;
}

/* Mod Info & Templates (#218). The first page: the Legend logo, the installed version, a short
 * introduction, What's new of the installed release and the actions. What's new is the release's own
 * page of the release archive (releases/v<N>.html, written with changelog.html from the version commits:
 * no second list here), read when the window opens, at most once per page while it answers. The actions
 * use the features' own openers: the Spectator Director (director.js, loaded at boot; L.retry loads a
 * failed one again), the Practice arena (window.lmPractice, which loads it the first time), Templates
 * and the Quick guide (LMexpress/pages/helper.html in a frame made when it is first shown) in place of
 * the first page with a Back button, the Changelog and the Community in a new tab. A feature still
 * loading or not loaded says so on its action, which tries again when pressed. */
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
/* the latest launch from the first page (#218 218-R4): a Director or Practice press that has to load opens its window
 * only while it is still the latest launch of the same open; another view, the other action, a close or a reopen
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
    ['templates', 'fa-paint-brush', 'pack.templates', 'misc.modInfo.templatesDesc', ''],
    ['guide', 'fa-book', 'misc.modInfo.guide', 'misc.modInfo.guideDesc', ''],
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
     * open of the window; after a close (or close and reopen), another view or the Director nothing opens.
     * A failed load (the loader's timeout bounds it) says so on the action, and the next press loads it again */
    var sess = _lmMiSession, gen = _lmMiLaunchStart('practice');
    var done = function (ok: boolean) {
        if (!_lmMiLaunchEnd(gen, sess)) return;
        if (ok && _lmMiPracticeReady() && typeof window.lmPractice === 'function') { closeLegendHelper(); window.lmPractice('open'); }
        else _lmMiActState('practice', 'misc.modInfo.unavailable');
    };
    prepare().then(done, function () { done(false); });
}
/** @param {string} name 'home', 'templates' or 'guide' */
function _lmMiView(name: string) {
    var root = $('#legendhelper');
    /* leaving the first page retires a pending launch; coming back does not revive it */
    if (name !== 'home') _lmMiLaunchStop();
    root.find('.lm-mi-view').each(/** @this {HTMLElement} */ function (this: HTMLElement) { this.hidden = this.getAttribute('data-view') !== name; });
    var body = document.getElementById('lm-mi-body');
    if (body) body.scrollTop = 0;
    if (name === 'guide' && !document.getElementById('lm-mi-guide-frame')) {
        var f = $('<iframe id="lm-mi-guide-frame" loading="lazy"></iframe>').attr({ src: _lmHelperSrc(), title: _lmHT('misc.modInfo.guide') });
        f.on('load', function () { if (typeof window.lmThemeSendToModalIframes === 'function') { try { window.lmThemeSendToModalIframes('#legendhelper'); } catch (e) { } } });
        root.find('.lm-mi-view[data-view="guide"]').append(f);
    }
    var focus = name === 'home' ? root.find('.lm-mi-act').first() : root.find('.lm-mi-view[data-view="' + name + '"] .lm-mi-back');
    try { focus.trigger('focus'); } catch (e) { }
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
        '#lm-mi-body [hidden]{display:none!important}' +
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
        '.lm-mi-tpl{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 4px;padding:2px;text-align:start;font:inherit;font-size:13px;color:var(--lm-tc,#fff);text-decoration:underline;cursor:pointer;touch-action:manipulation;' +
        'background:none;border:1px solid transparent;border-radius:var(--lm-radius-s,4px)}' +
        '.lm-mi-tpl:hover,.lm-mi-tpl:focus-visible{border-color:var(--lm-mc,#01d9cc);outline:none}.lm-mi-tpl img{flex:0 0 20%;width:20%;height:50px;object-fit:cover}' +
        '.lm-mi-back{margin:0 0 8px}[dir="rtl"] .lm-mi-back .fa{transform:scaleX(-1)}' +
        '#lm-mi-guide-frame{display:block;width:100%;height:min(60vh,480px);border:0;background:transparent}' +
        '@media (max-height:500px){.lm-mi-head img{width:36px;height:36px}#lm-mi-body{padding:6px 8px}#lm-mi-guide-frame{height:calc(100vh - 120px)}}';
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
            '<div class="lm-mi-view" data-view="home">' +
            '<div class="lm-mi-head"><img src="https://www.legendmod.ml/LMexpress/assets/icons/CropedImage128.gif" alt="">' +
            '<div><div class="lm-mi-name">Legend Mod<span class="lm-mi-ver" dir="ltr">v' + _lmMiVersion().replace(/[<>&"]/g, '') + '</span></div>' + /* i18n-ok: the product name */
            '<p class="lm-mi-intro">' + _lmHTx('misc.modInfo.intro') + '</p></div></div>' +
            '<div class="lm-mi-sec"><h5>' + _lmHTx('misc.modInfo.whatsNew') + '</h5><div id="lm-mi-news-body"></div></div>' +
            '<div class="lm-mi-acts">' + _lmMiActionsHtml() + '</div>' +
            '</div>' +
            '<div class="lm-mi-view" data-view="templates" hidden><button type="button" class="btn btn-xs lm-mi-back"><i class="fa fa-arrow-left" aria-hidden="true"></i> ' + _lmHTx('pack.back') + '</button><div id="lm-mi-tpl"></div></div>' +
            '<div class="lm-mi-view" data-view="guide" hidden><button type="button" class="btn btn-xs lm-mi-back"><i class="fa fa-arrow-left" aria-hidden="true"></i> ' + _lmHTx('pack.back') + '</button></div>' +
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
            else if (act === 'templates') templatesIframe();
            else if (act === 'guide') _lmMiView('guide');
        });
        root.on('click', '.lm-mi-back', function () { _lmMiView('home'); });
        root.on('click', '.lm-mi-tpl', /** @this {HTMLElement} */ function (this: HTMLElement) {
            var tpl: Record<string, () => void> = { agarioWhite: agariowhitesettings, noSoups: nosoups, vanillaBetter: vanillabetter, galaxy: galaxysettings, legendDefault: legenddefaultsettings, vanillaLike: vanillalike };
            var f = tpl[this.getAttribute('data-tpl') || ''];
            if (f) f();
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
    if (!_lmMiEscOff) {
        var onEsc = function (e: KeyboardEvent & { _lmEscTaken?: boolean }) {
            if (!(e.key === 'Escape' || e.keyCode === 27) || e.ctrlKey || e.altKey || e.metaKey || e._lmEscTaken) return;
            var ws = window.LMWinStack;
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
    _lmMiView('home');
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
/* the templates in place of the first page (Back returns to it); each one keeps the player's profiles,
 * hotkeys and commands (_lmTemplateKeepPersonal) */
function templatesIframe(){
    if (!$('#legendhelper').length) openLegendHelper();
    if (!$('#lm-mi-tpl').children().length) $("#lm-mi-tpl").html('<div id="tutorial9" style="display:block;">'+
	'<p style="color:var(--lm-mc,#fff); font-size:15px; margin:6px 0;" align="middle"><b>' + _lmHTx('pack.chooseYourTemplate') + '</b></p>'+
	/* each template is one button (keyboard and screen readers), its picture and name inside */
	'<div id="settingbanners">' +
	'<button type="button" class="lm-mi-tpl" data-tpl="agarioWhite"><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconagario.png" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.agarioWhite') + '</span></button>' +
	'<button type="button" class="lm-mi-tpl" data-tpl="noSoups"><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconnosoup.png" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.noSoups') + '</span></button>' +
	'<button type="button" class="lm-mi-tpl" data-tpl="vanillaBetter"><img src="https://www.legendmod.ml/LMexpress/assets/icons/vanillapic.jpg" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.vanillaBetter') + '</span></button>' +
	'<button type="button" class="lm-mi-tpl" data-tpl="galaxy"><img src="https://www.legendmod.ml/LMexpress/assets/icons/galaxybanner.jpg" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.galaxy') + '</span></button>' +
	'<button type="button" class="lm-mi-tpl" data-tpl="legendDefault"><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconmod.png" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.legendDefault') + '</span></button>' +
	'<button type="button" class="lm-mi-tpl" data-tpl="vanillaLike"><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconvanilla.jpg" alt="" class="img-rounded" height="50"><span>' + _lmHTx('misc.helper.vanillaLike') + '</span></button>' +
	'</div>'+
	'<p style="color:var(--lm-mc,#fff); font-size:15px; margin:6px 0;" align="middle"><b>' + _lmHTx('pack.orChooseAnExpansion') + '</b></p>'+
	/* the click is bound once by LMexpress.js (lmDyingLightStartup): data-lm-dl="on" turns it on */
	/* i18n-ok: Dying Light is the game's name */
	'<div class="lm-dl-template"><a class="lm-dl-banner" href="#" role="button" data-lm-dl="on"><img height="70" src="https://www.legendmod.ml/LMexpress/assets/dyinglight/interface/banner2-950.webp" alt="Dying Light" style="width: 40%"></a><a href="#" role="button" data-lm-dl="on" style="color:var(--lm-tc,#fff); font-size:13px; text-decoration:underline;">Dying Light</a></div>'+
	'</div>');
    _lmMiView('templates');
}

/* A theme template must not replace the player's own profiles (nicks, tags, skins), hotkeys and
 * chat commands: they were overwritten with blank ones, with no copy kept. */
function _lmTemplateKeepPersonal() {
    /* every template runs this just before clicking the main import: a transaction left by a direct
     * saveLegendJSONAPI() call (a userscript or addon) is dropped, or that import would take it
     * (a rollback of the addon's write, its language and plugin stops), as settings-ui.js does */
    var _lmIo = window.LM && window.LM.settings;
    if (_lmIo && typeof _lmIo.importTx === 'function') _lmIo.importTx();
    var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
    if (!box) return;
    try {
        var o: Record<string, unknown> = JSON.parse(box.value);
        delete o['ogarioPlayerProfiles'];
        delete o['ogarioHotkeys'];
        delete o['ogarioCommands'];
        box.value = JSON.stringify(o);
    } catch (e) { }
}
function agariowhitesettings(){
var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
if (!box) return; /* no import box: nothing to import (it threw) */
$("#import-settings-btn").attr('class', 'btn btn-success');box.value =
'{"ogarioCommands":{"comm1":"Dont W or Split too much! We dont want to get ANTI","comm2":"Split him! Stick to the Viruses!","comm3":"I am not ANTI. You can give me mass!","comm4":"I am ANTI. Do NOT give me mass!","comm5":"%currentSector%!","comm6":"Need backup at %currentSector%!","comm7":"Enemy spotted at %currentSector%!","comm8":"Hello Team!","comm9":"Tricksplit!","comm0":"Dont Ally with them!","comm10":"They are Allies!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioHotkeys":{"0":"hk-comm0","1":"hk-comm1","2":"hk-comm2","3":"hk-comm3","4":"hk-comm4","5":"hk-comm5","6":"hk-comm6","7":"hk-comm7","8":"hk-comm8","9":"hk-comm9","W":"hk-feed","E":"hk-macroFeed","SPACE":"hk-split","Q":"hk-doubleSplit","ALT+Q":"hk-popSplit","SHIFT":"hk-split16","R":"hk-pause","T":"hk-showTop5","ALT+T":"hk-showTime","U":"hk-showSplitRange","I":"hk-showSplitInd","ALT+I":"hk-showTeammatesInd","O":"hk-showOppColors","A":"hk-toggleSkins","S":"hk-showSkins","ALT+S":"hk-showStats","D":"hk-toggleCells","F":"hk-showFood","G":"hk-showGrid","ALT+G":"hk-showMiniMapGuides","H":"hk-hideChat","ALT+H":"hk-showHUD","L":"hk-copyLb","ALT+L":"hk-showLb","":"hk-privateMiniMap","Z":"hk-resetZoom","X":"hk-toggleDeath","C":"hk-clearChat","B":"hk-showBgSectors","ALT+B":"hk-hideBots","N":"hk-showNames","M":"hk-showMass","ALT+M":"hk-showMiniMap","ENTER":"hk-chatMessage","TILDE":"hk-quickResp","ALT+1":"hk-zoom1","ALT+2":"hk-zoom2","ALT+3":"hk-zoom3","ALT+4":"hk-zoom4","ALT+5":"hk-zoom5","=":"hk-switchServerMode","MOUSE WHEEL":"hk-comm10","LEFT":"hk-comm11","UP":"hk-comm12","RIGHT":"hk-comm13","DOWN":"hk-comm14","spec-messageKey":"ENTER"},"ogarioPlayerProfiles":[{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/cvZgi38.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"https://i.imgur.com/qcgMD45.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/mLZ4lDZ.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/g6Cqym2.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/AlX80bX.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/tyAhouV.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"}],"ogarioSettings":{"quickResp":true,"autoResp":true,"autoZoom":false,"autoHideNames":true,"autoHideMass":true,"autoHideFood":false,"autoHideFoodOnZoom":false,"noNames":false,"optimizedNames":true,"hideMyName":false,"showMass":true,"optimizedMass":true,"shortMass":true,"virMassShots":true,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":true,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":true,"showBgSectors":false,"showMapBorders":false,"showMiniMap":true,"showMiniMapGrid":false,"showMiniMapGuides":true,"oneColoredTeammates":false,"optimizedFood":true,"rainbowFood":true,"oppColors":true,"oppRings":true,"virColors":false,"splitRange":true,"virusesRange":false,"textStroke":true,"namesStroke":false,"massStroke":false,"cursorTracking":false,"teammatesInd":false,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":true,"showChatVideos":true,"showTop5":true,"showTargeting":true,"showTime":true,"normalLb":true,"centeredLb":true,"fpsAtTop":true,"showStats":true,"showStatsMass":true,"showStatsSTE":true,"showStatsN16":true,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"agario-light","darkTheme":false,"mainColor":"#ffffff","bgColor":"#f2fbff","gridColor":"#ced6d9","bordersColor":"#858a8c","foodColor":"#2de52d","virusColor":"#33ff33","virusStrokeColor":"#2de52d","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","teammatesIndColor":"#ffffff","namesFont":"ubuntu-bold","namesFontFamily":"Ubuntu","namesFontWeight":700,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"animation":140,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":40,"sectorsWidth":40,"sectorsFontSize":1200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#01d9cc","menuBtnTextColor":"#ffffff","menuPanelColor":"#00243e","menuPanelColor2":"#002f52","menuTextColor":"#ffffff","menuTextColor2":"#8096a7","btn1Color":"#018cf6","btn1Color2":"#0176ce","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#bf00aa","btn4Color2":"#a80096","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png","menuOpacity":0.96,"hudMainColor":"#ffffff","hudColor":"rgba(0,0,0,0.4)","hudTextColor":"#ffffff","statsHudColor":"#ffffff","timeHudColor":"#ffffff","top5MassColor":"#ffffff","lbMeColor":"#bf00aa","lbTeammateColor":"#018cf6","hudFont":"ubuntu-bold","hudFontFamily":"Ubuntu","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#ffffff","commandsColor":"rgba(255,255,255,0.9)","commandsTextColor":"#000000","commandsTimeColor":"#ffffff","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorsColor":"#ffffff","miniMapSectorColor":"#ffffff","miniMapGuidesColor":"#ffffff","miniMapNickColor":"#ffffff","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#ffffff","miniMapTeammatesColor":"#ffffff","miniMapDeathLocationColor":"#ffffff","miniMapFont":"ubuntu-bold","miniMapFontFamily":"Ubuntu","miniMapFontWeight":700,"miniMapNickFont":"ubuntu-bold","miniMapNickFontFamily":"Roboto","miniMapNickFontWeight":700,"miniMapWidth":240,"miniMapTop":24,"miniMapSectorsOpacity":0.25,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur"}}'
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}


function legenddefaultsettings(){
var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
if (!box) return; /* no import box: nothing to import (it threw) */
$("#import-settings-btn").attr('class', 'btn btn-success');box.value =
'{"ogarioCommands":{"comm1":"Feed me!","comm2":"Split into me!","comm3":"Need backup at %currentSector%!","comm4":"Enemy spotted at %currentSector%!","comm5":"Need a teammate!","comm6":"Tank the virus!","comm7":"Eat the virus!","comm8":"Lets bait!","comm9":"Fake tricksplit!","comm0":"Fuck!","comm10":"Tricksplit!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioHotkeys":{"0":"hk-comm0","1":"hk-comm1","2":"hk-comm2","3":"hk-comm3","4":"hk-comm4","5":"hk-comm5","6":"hk-comm6","7":"hk-comm7","8":"hk-comm8","9":"hk-comm9","W":"hk-feed","E":"hk-macroFeed","SPACE":"hk-split","Q":"hk-doubleSplit","ALT+Q":"hk-popSplit","SHIFT":"hk-split16","R":"hk-pause","T":"hk-showTop5","ALT+T":"hk-showTime","U":"hk-showSplitRange","I":"hk-showSplitInd","ALT+I":"hk-showTeammatesInd","O":"hk-showOppColors","A":"hk-toggleSkins","S":"hk-showSkins","ALT+S":"hk-showStats","D":"hk-toggleCells","F":"hk-showFood","G":"hk-showGrid","ALT+G":"hk-showMiniMapGuides","H":"hk-hideChat","ALT+H":"hk-showHUD","L":"hk-copyLb","ALT+L":"hk-showLb","":"hk-privateMiniMap","Z":"hk-resetZoom","X":"hk-toggleDeath","C":"hk-clearChat","B":"hk-showBgSectors","ALT+B":"hk-hideBots","N":"hk-showNames","M":"hk-showMass","ALT+M":"hk-showMiniMap","ENTER":"hk-chatMessage","TILDE":"hk-quickResp","ALT+1":"hk-zoom1","ALT+2":"hk-zoom2","ALT+3":"hk-zoom3","ALT+4":"hk-zoom4","ALT+5":"hk-zoom5","=":"hk-switchServerMode","MOUSE WHEEL":"hk-comm10","LEFT":"hk-comm11","UP":"hk-comm12","RIGHT":"hk-comm13","DOWN":"hk-comm14","spec-messageKey":"ENTER"},"ogarioPlayerProfiles":[{"nick":"Profile #1","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #2","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #3","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #4","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #5","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #6","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #7","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #8","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #9","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"Profile #10","clanTag":"","skinURL":"","color":"#01d9cc"}],"ogarioSettings":{"quickResp":true,"autoResp":false,"autoZoom":true,"autoHideNames":true,"autoHideMass":true,"autoHideFood":false,"autoHideFoodOnZoom":false,"noNames":false,"optimizedNames":true,"hideMyName":true,"showMass":true,"optimizedMass":true,"shortMass":true,"virMassShots":true,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":false,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":false,"showBgSectors":false,"showMapBorders":true,"showMiniMap":true,"showMiniMapGrid":false,"showMiniMapGuides":true,"oneColoredTeammates":false,"optimizedFood":true,"rainbowFood":false,"oppColors":false,"oppRings":false,"virColors":false,"splitRange":false,"virusesRange":false,"textStroke":false,"namesStroke":false,"massStroke":false,"cursorTracking":true,"teammatesInd":false,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":true,"showChatVideos":true,"showTop5":true,"showTargeting":true,"showTime":true,"normalLb":false,"centeredLb":true,"fpsAtTop":true,"showStats":true,"showStatsMass":true,"showStatsSTE":false,"showStatsN16":false,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"ogario-v3","darkTheme":true,"mainColor":"#01d9cc","bgColor":"#000a11","gridColor":"#00243e","bordersColor":"#01d9cc","foodColor":"#5000ff","virusColor":"#002f52","virusStrokeColor":"#00b9e8","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","teammatesIndColor":"#ffffff","namesFont":"ubuntu-bold","namesFontFamily":"Ubuntu","namesFontWeight":700,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"animation":140,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":40,"sectorsWidth":40,"sectorsFontSize":1200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#01d9cc","menuBtnTextColor":"#ffffff","menuPanelColor":"#00243e","menuPanelColor2":"#002f52","menuTextColor":"#ffffff","menuTextColor2":"#8096a7","btn1Color":"#018cf6","btn1Color2":"#0176ce","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#bf00aa","btn4Color2":"#a80096","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png","menuOpacity":0.96,"hudMainColor":"#01d9cc","hudColor":"rgba(0,0,0,0.4)","hudTextColor":"#ffffff","statsHudColor":"#ffffff","timeHudColor":"#01d9cc","top5MassColor":"#bf00aa","lbMeColor":"#bf00aa","lbTeammateColor":"#018cf6","hudFont":"ubuntu-bold","hudFontFamily":"Ubuntu","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#01d9cc","commandsColor":"rgba(191,0,170,0.9)","commandsTextColor":"#ffffff","commandsTimeColor":"#bf00aa","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorsColor":"#ffffff","miniMapSectorColor":"#01d9cc","miniMapGuidesColor":"#bf00aa","miniMapNickColor":"#ffffff","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#bf00aa","miniMapTeammatesColor":"#01d9cc","miniMapDeathLocationColor":"#bf00aa","miniMapFont":"ubuntu-bold","miniMapFontFamily":"Ubuntu","miniMapFontWeight":700,"miniMapNickFont":"ubuntu-bold","miniMapNickFontFamily":"Ubuntu","miniMapNickFontWeight":700,"miniMapWidth":240,"miniMapTop":24,"miniMapSectorsOpacity":0.1,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur"}}'
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}



function vanillalike(){
var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
if (!box) return; /* no import box: nothing to import (it threw) */
$("#import-settings-btn").attr('class', 'btn btn-success');box.value =
'{"ogarioCommands":{"comm1":"Dont W or Split too much! We dont want to get ANTI","comm2":"Split him! Stick to the Viruses!","comm3":"I am not ANTI. You can give me mass!","comm4":"I am ANTI. Do NOT give me mass!","comm5":"%currentSector%!","comm6":"Need backup at %currentSector%!","comm7":"Enemy spotted at %currentSector%!","comm8":"Hello Team!","comm9":"Tricksplit!","comm0":"Dont Ally with them!","comm10":"They are Allies!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioHotkeys":{"0":"hk-comm0","1":"hk-comm1","2":"hk-comm2","3":"hk-comm3","4":"hk-comm4","5":"hk-comm5","6":"hk-comm6","7":"hk-comm7","8":"hk-comm8","9":"hk-comm9","W":"hk-feed","E":"hk-macroFeed","SPACE":"hk-split","Q":"hk-doubleSplit","ALT+Q":"hk-popSplit","SHIFT":"hk-split16","R":"hk-pause","T":"hk-showTop5","ALT+T":"hk-showTime","U":"hk-showSplitRange","I":"hk-showSplitInd","ALT+I":"hk-showTeammatesInd","O":"hk-showOppColors","A":"hk-toggleSkins","S":"hk-showSkins","ALT+S":"hk-showStats","D":"hk-toggleCells","F":"hk-showFood","G":"hk-showGrid","ALT+G":"hk-showMiniMapGuides","H":"hk-hideChat","ALT+H":"hk-showHUD","L":"hk-copyLb","ALT+L":"hk-showLb","":"hk-privateMiniMap","Z":"hk-resetZoom","X":"hk-toggleDeath","C":"hk-clearChat","B":"hk-showBgSectors","ALT+B":"hk-hideBots","N":"hk-showNames","M":"hk-showMass","ALT+M":"hk-showMiniMap","ENTER":"hk-chatMessage","TILDE":"hk-quickResp","ALT+1":"hk-zoom1","ALT+2":"hk-zoom2","ALT+3":"hk-zoom3","ALT+4":"hk-zoom4","ALT+5":"hk-zoom5","=":"hk-switchServerMode","MOUSE WHEEL":"hk-comm10","LEFT":"hk-comm11","UP":"hk-comm12","RIGHT":"hk-comm13","DOWN":"hk-comm14","spec-messageKey":"ENTER"},"ogarioPlayerProfiles":[{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/cvZgi38.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"https://i.imgur.com/qcgMD45.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/mLZ4lDZ.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/g6Cqym2.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/AlX80bX.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/tyAhouV.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"}],"ogarioSettings":{"quickResp":true,"autoResp":true,"autoZoom":false,"autoHideNames":true,"autoHideMass":true,"autoHideFood":false,"autoHideFoodOnZoom":false,"noNames":false,"optimizedNames":true,"hideMyName":false,"showMass":true,"optimizedMass":true,"shortMass":true,"virMassShots":true,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":true,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":true,"showBgSectors":false,"showMapBorders":false,"showMiniMap":true,"showMiniMapGrid":false,"showMiniMapGuides":true,"oneColoredTeammates":false,"optimizedFood":true,"rainbowFood":true,"oppColors":true,"oppRings":true,"virColors":false,"splitRange":true,"virusesRange":false,"textStroke":true,"namesStroke":false,"massStroke":false,"cursorTracking":false,"teammatesInd":false,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":true,"showChatVideos":true,"showTop5":true,"showTargeting":true,"showTime":true,"normalLb":true,"centeredLb":true,"fpsAtTop":true,"showStats":true,"showStatsMass":true,"showStatsSTE":true,"showStatsN16":true,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"ogario-v3","darkTheme":true,"mainColor":"#01d9cc","bgColor":"#757575","gridColor":"#1c1e1f","bordersColor":"#6e0909","foodColor":"#0038ff","virusColor":"#00523e","virusStrokeColor":"#178a5a","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","teammatesIndColor":"#ffffff","namesFont":"ubuntu-bold","namesFontFamily":"Ubuntu","namesFontWeight":700,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"animation":140,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":40,"sectorsWidth":40,"sectorsFontSize":200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#fafafa","menuBtnTextColor":"#ffffff","menuPanelColor":"#373838","menuPanelColor2":"#4d4c4c","menuTextColor":"#ffffff","menuTextColor2":"#000000","btn1Color":"#018cf6","btn1Color2":"#151a1f","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#960000","btn4Color2":"#19233b","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/grey-08.jpg","menuOpacity":0.97,"hudMainColor":"#ababab","hudColor":"rgba(189,189,189,0.4)","hudTextColor":"#210000","statsHudColor":"#202026","timeHudColor":"#0b2120","top5MassColor":"#bf00aa","lbMeColor":"#f2f0f2","lbTeammateColor":"#1f5431","hudFont":"oswald-bold","hudFontFamily":"Oswald","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#01d9cc","commandsColor":"rgba(191,0,170,0.9)","commandsTextColor":"#ffffff","commandsTimeColor":"#bf00aa","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorsColor":"#ffffff","miniMapSectorColor":"#ffffff","miniMapGuidesColor":"#bf00aa","miniMapNickColor":"#163ec9","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#bf00aa","miniMapTeammatesColor":"#01d9cc","miniMapDeathLocationColor":"#bf00aa","miniMapFont":"ubuntu","miniMapFontFamily":"Ubuntu","miniMapFontWeight":400,"miniMapNickFont":"roboto-bold","miniMapNickFontFamily":"Roboto","miniMapNickFontWeight":700,"miniMapWidth":226,"miniMapTop":23,"miniMapSectorsOpacity":0.66,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_20.cur"}}'
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}

function nosoups(){
var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
if (!box) return; /* no import box: nothing to import (it threw) */
$("#import-settings-btn").attr('class', 'btn btn-success');box.value =
'{"ogarioCommands":{"comm1":"Feed me!","comm2":"Split into me!","comm3":"Check if you are close to me. I in trouble. HELP!!!","comm4":"Enemy spotted at %currentSector%!","comm5":"I am alone, need a teammate, who wants to team with me?","comm6":"Shoot a virus!","comm7":"Eat the virus!","comm8":"Lets bait!","comm9":"Fake tricksplit!","comm0":"Fuck!","comm10":"Tricksplit!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioPlayerProfiles":[{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"},{"nick":"","clanTag":"","skinURL":"","color":"#ff7800"}],"ogarioSettings":{"quickResp":true,"autoResp":false,"autoZoom":true,"autoHideNames":true,"autoHideMass":true,"autoHideFood":false,"autoHideFoodOnZoom":false,"noNames":false,"optimizedNames":true,"hideMyName":false,"showMass":true,"optimizedMass":true,"shortMass":false,"virMassShots":false,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":true,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":true,"showBgSectors":false,"showMapBorders":false,"showMiniMap":true,"showMiniMapGrid":true,"showMiniMapGuides":false,"oneColoredTeammates":false,"optimizedFood":true,"rainbowFood":true,"oppColors":false,"oppRings":false,"virColors":false,"splitRange":true,"virusesRange":false,"textStroke":true,"namesStroke":true,"massStroke":true,"cursorTracking":false,"teammatesInd":true,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":false,"showChatVideos":false,"showTop5":true,"showTargeting":false,"showTime":true,"normalLb":true,"centeredLb":true,"fpsAtTop":false,"showStats":true,"showStatsMass":true,"showStatsSTE":true,"showStatsN16":true,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"agario-dark","darkTheme":false,"mainColor":"#ffffff","bgColor":"#111111","gridColor":"#333333","bordersColor":"#999999","foodColor":"#2de52d","virusColor":"#33ff33","virusStrokeColor":"#2de52d","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","teammatesIndColor":"#ffffff","namesFont":"ubuntu-bold","namesFontFamily":"Ubuntu","namesFontWeight":700,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"animation":140,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":20,"sectorsWidth":40,"sectorsFontSize":1200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#01d9cc","menuBtnTextColor":"#ffffff","menuPanelColor":"#00243e","menuPanelColor2":"#002f52","menuTextColor":"#ffffff","menuTextColor2":"#8096a7","btn1Color":"#018cf6","btn1Color2":"#0176ce","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#bf00aa","btn4Color2":"#a80096","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png","menuOpacity":0.96,"hudMainColor":"#01d9cc","hudColor":"rgba(0,0,0,0.4)","hudTextColor":"#ffffff","statsHudColor":"#ffffff","timeHudColor":"#01d9cc","top5MassColor":"#bf00aa","lbMeColor":"#bf00aa","lbTeammateColor":"#018cf6","hudFont":"ubuntu-bold","hudFontFamily":"Ubuntu","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#01d9cc","commandsColor":"rgba(191,0,170,0.9)","commandsTextColor":"#111111","commandsTimeColor":"#bf00aa","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorsColor":"#ffffff","miniMapSectorColor":"#01d9cc","miniMapGuidesColor":"#bf00aa","miniMapNickColor":"#ffffff","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#bf00aa","miniMapTeammatesColor":"#01d9cc","miniMapDeathLocationColor":"#bf00aa","miniMapFont":"ubuntu-bold","miniMapFontFamily":"Ubuntu","miniMapFontWeight":700,"miniMapNickFont":"ubuntu-bold","miniMapNickFontFamily":"Ubuntu","miniMapNickFontWeight":700,"miniMapWidth":240,"miniMapTop":24,"miniMapSectorsOpacity":0.1,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_02.cur"}}'
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}

function vanillabetter(){
        var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
        if (!box) return; /* no import box: nothing to import (it threw) */
        $("#import-settings-btn").attr('class', 'btn btn-success');
        box.value = '{"ogarioCommands":{"comm1":"Dont W or Split too much! We dont want to get ANTI","comm2":"Split him! Stick to the Viruses!","comm3":"I am not ANTI. You can give me mass!","comm4":"I am ANTI. Do NOT give me mass!","comm5":"%currentSector%!","comm6":"Need backup at %currentSector%!","comm7":"Enemy spotted at %currentSector%!","comm8":"Tricksplit!","comm9":"[img]http://i.imgur.com/TC7VFYr.gif[/img]","comm0":"Dont Ally with them!","comm10":"They are Allies!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioHotkeys":{"0":"hk-comm0","1":"hk-comm1","2":"hk-comm2","3":"hk-comm3","4":"hk-comm4","5":"hk-comm5","6":"hk-comm6","7":"hk-comm7","8":"hk-comm8","9":"hk-comm9","W":"hk-feed","E":"hk-macroFeed","SPACE":"hk-split","Q":"hk-doubleSplit","ALT+Q":"hk-popSplit","SHIFT":"hk-split16","R":"hk-pause","T":"hk-showTop5","ALT+T":"hk-showTime","U":"hk-showSplitRange","I":"hk-showSplitInd","ALT+I":"hk-showTeammatesInd","O":"hk-showOppColors","A":"hk-toggleSkins","S":"hk-showSkins","ALT+S":"hk-showStats","D":"hk-toggleCells","F":"hk-showFood","G":"hk-showGrid","ALT+G":"hk-showMiniMapGuides","H":"hk-hideChat","ALT+H":"hk-showHUD","L":"hk-copyLb","ALT+L":"hk-showLb","":"hk-privateMiniMap","Z":"hk-resetZoom","X":"hk-toggleDeath","C":"hk-clearChat","B":"hk-showBgSectors","ALT+B":"hk-hideBots","N":"hk-showNames","M":"hk-showMass","ALT+M":"hk-showMiniMap","ENTER":"hk-chatMessage","TILDE":"hk-quickResp","ALT+1":"hk-zoom1","ALT+2":"hk-zoom2","ALT+3":"hk-zoom3","ALT+4":"hk-zoom4","ALT+5":"hk-zoom5","=":"hk-switchServerMode","MOUSE WHEEL":"hk-comm10","LEFT":"hk-comm11","UP":"hk-comm12","RIGHT":"hk-comm13","DOWN":"hk-comm14","spec-messageKey":"ENTER"},"ogarioPlayerProfiles":[{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/itbCL0A.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"https://i.imgur.com/qcgMD45.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/mLZ4lDZ.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/ujeKpeV.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/AlX80bX.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/tyAhouV.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"}],"ogarioSettings":{"quickResp":true,"autoResp":false,"autoZoom":false,"autoHideCellsInfo":false,"autoHideFood":false,"hideMyName":false,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":true,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":true,"showBgSectors":false,"showMapBorders":true,"showMiniMap":true,"showMiniMapGrid":false,"showMiniMapGuides":true,"oneColoredTeammates":false,"rainbowFood":true,"oppColors":true,"oppRings":true,"virColors":false,"splitRange":true,"virusesRange":false,"textStroke":true,"cursorTracking":false,"teammatesInd":false,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":true,"showChatVideos":true,"showTop5":true,"showTargeting":true,"showTime":true,"normalLb":true,"centeredLb":true,"fpsAtTop":true,"showStats":true,"showStatsMass":true,"showStatsSTE":true,"showStatsN16":true,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"ogario-v3","darkTheme":true,"mainColor":"#01d9cc","bgColor":"#757575","gridColor":"#1c1e1f","bordersColor":"#6e0909","foodColor":"#0038ff","virusColor":"#00523e","virusStrokeColor":"#178a5a","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","namesFont":"roboto","namesFontFamily":"Roboto","namesFontWeight":400,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":14,"sectorsWidth":40,"sectorsFontSize":200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#fafafa","menuBtnTextColor":"#ffffff","menuPanelColor":"#373838","menuPanelColor2":"#4d4c4c","menuTextColor":"#ffffff","menuTextColor2":"#000000","btn1Color":"#018cf6","btn1Color2":"#151a1f","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#960000","btn4Color2":"#19233b","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/grey-08.jpg","menuOpacity":0.95,"hudMainColor":"#ababab","hudColor":"rgba(189,189,189,0.4)","hudTextColor":"#210000","statsHudColor":"#202026","timeHudColor":"#0b2120","top5MassColor":"#bf00aa","lbMeColor":"#f2f0f2","lbTeammateColor":"#1f5431","hudFont":"oswald-bold","hudFontFamily":"Oswald","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#01d9cc","commandsColor":"rgba(191,0,170,0.9)","commandsTextColor":"#ffffff","commandsTimeColor":"#bf00aa","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorColor":"#ffffff","miniMapGuidesColor":"#bf00aa","miniMapNickColor":"#163ec9","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#bf00aa","miniMapTeammatesColor":"#01d9cc","miniMapDeathLocationColor":"#bf00aa","miniMapFont":"ubuntu","miniMapFontFamily":"Ubuntu","miniMapFontWeight":400,"miniMapNickFont":"roboto-bold","miniMapNickFontFamily":"Roboto","miniMapNickFontWeight":700,"miniMapWidth":226,"miniMapTop":23,"miniMapSectorsOpacity":0.66,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_14.cur"}}';
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}


function galaxysettings(){
var box = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById("import-settings")) as HTMLTextAreaElement | null); /* the import box (app-menu.js) */
if (!box) return; /* no import box: nothing to import (it threw) */
$("#import-settings-btn").attr('class', 'btn btn-success');box.value =
'{"ogarioCommands":{"comm1":"Dont W or Split too much! We dont want to get ANTI","comm2":"Split him! Stick to the Viruses!","comm3":"I am not ANTI. You can give me mass!","comm4":"I am ANTI. Do NOT give me mass!","comm5":"%currentSector%!","comm6":"Need backup at %currentSector%!","comm7":"Enemy spotted at %currentSector%!","comm8":"Tricksplit!","comm9":"[img]http://i.imgur.com/EucIfYY.gif[/img]","comm0":"Dont Ally with them!","comm10":"They are Allies!","comm11":"Left!","comm12":"Up!","comm13":"Right!","comm14":"Bottom!"},"ogarioHotkeys":{"0":"hk-comm0","1":"hk-comm1","2":"hk-comm2","3":"hk-comm3","4":"hk-comm4","5":"hk-comm5","6":"hk-comm6","7":"hk-comm7","8":"hk-comm8","9":"hk-comm9","W":"hk-feed","E":"hk-macroFeed","SPACE":"hk-split","Q":"hk-doubleSplit","ALT+Q":"hk-popSplit","SHIFT":"hk-split16","R":"hk-pause","T":"hk-showTop5","ALT+T":"hk-showTime","U":"hk-showSplitRange","I":"hk-showSplitInd","ALT+I":"hk-showTeammatesInd","O":"hk-showOppColors","A":"hk-toggleSkins","S":"hk-showSkins","ALT+S":"hk-showStats","D":"hk-toggleCells","F":"hk-showFood","G":"hk-showGrid","ALT+G":"hk-showMiniMapGuides","H":"hk-hideChat","ALT+H":"hk-showHUD","L":"hk-copyLb","ALT+L":"hk-showLb","":"hk-privateMiniMap","Z":"hk-resetZoom","X":"hk-toggleDeath","C":"hk-clearChat","B":"hk-showBgSectors","ALT+B":"hk-hideBots","N":"hk-showNames","M":"hk-showMass","ALT+M":"hk-showMiniMap","ENTER":"hk-chatMessage","TILDE":"hk-quickResp","ALT+1":"hk-zoom1","ALT+2":"hk-zoom2","ALT+3":"hk-zoom3","ALT+4":"hk-zoom4","ALT+5":"hk-zoom5","=":"hk-switchServerMode","MOUSE WHEEL":"hk-comm10","LEFT":"hk-comm11","UP":"hk-comm12","RIGHT":"hk-comm13","DOWN":"hk-comm14","spec-messageKey":"ENTER"},"ogarioPlayerProfiles":[{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/itbCL0A.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"https://i.imgur.com/qcgMD45.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/mLZ4lDZ.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/ujeKpeV.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/AlX80bX.png","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"http://i.imgur.com/tyAhouV.jpg","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"},{"nick":"","clanTag":"","skinURL":"","color":"#01d9cc"}],"ogarioSettings":{"quickResp":true,"autoResp":false,"autoZoom":false,"autoHideNames":true,"autoHideMass":false,"autoHideFood":false,"autoHideFoodOnZoom":false,"noNames":false,"optimizedNames":true,"hideMyName":false,"showMass":true,"optimizedMass":true,"shortMass":true,"virMassShots":true,"hideMyMass":false,"hideEnemiesMass":false,"vanillaSkins":true,"customSkins":true,"myTransparentSkin":false,"myCustomColor":false,"transparentCells":false,"transparentViruses":true,"transparentSkins":false,"showGrid":true,"showBgSectors":false,"showMapBorders":true,"showMiniMap":true,"showMiniMapGrid":false,"showMiniMapGuides":true,"oneColoredTeammates":false,"optimizedFood":true,"rainbowFood":true,"oppColors":true,"oppRings":true,"virColors":false,"splitRange":true,"virusesRange":false,"textStroke":true,"namesStroke":false,"massStroke":false,"cursorTracking":false,"teammatesInd":false,"mouseSplit":false,"mouseFeed":false,"mouseInvert":false,"disableChat":false,"hideChat":false,"showChatBox":false,"showChatImages":true,"showChatVideos":true,"showTop5":true,"showTargeting":true,"showTime":true,"normalLb":true,"centeredLb":true,"fpsAtTop":true,"showStats":true,"showStatsMass":true,"showStatsSTE":true,"showStatsN16":true,"showStatsFPS":true,"blockPopups":false,"streamMode":false,"hideSkinUrl":false,"showQuickMenu":true,"showSkinsPanel":true,"zoomSpeedValue":0.9},"ogarioThemeSettings":{"preset":"ogario-v3","darkTheme":true,"mainColor":"#01d9cc","bgColor":"#757575","gridColor":"#1c1e1f","bordersColor":"#6e0909","foodColor":"#0038ff","virusColor":"#00523e","virusStrokeColor":"#178a5a","cursorTrackingColor":"#ffffff","splitRangeColor":"#ffffff","teammatesIndColor":"#ffffff","namesFont":"roboto","namesFontFamily":"Roboto","namesFontWeight":400,"sectorsFont":"ubuntu","sectorsFontFamily":"Ubuntu","sectorsFontWeight":400,"sectorsX":5,"sectorsY":5,"animation":140,"nameScale":1,"massScale":3,"massScaleMargin":1.25,"foodSize":5,"bordersWidth":14,"sectorsWidth":40,"sectorsFontSize":200,"cellsAlpha":0.9,"skinsAlpha":0.7,"virusAlpha":0.6,"virusStrokeSize":14,"menuPreset":"ogario-v3","menuMainColor":"#fafafa","menuBtnTextColor":"#ffffff","menuPanelColor":"#373838","menuPanelColor2":"#4d4c4c","menuTextColor":"#ffffff","menuTextColor2":"#000000","btn1Color":"#018cf6","btn1Color2":"#151a1f","btn2Color":"#00b9e8","btn2Color2":"#0099c0","btn3Color":"#8d5fe6","btn3Color2":"#814ee3","btn4Color":"#960000","btn4Color2":"#19233b","menuBg":"https://www.legendmod.ml/LMexpress/assets/icons/grey-08.jpg","menuOpacity":0.95,"hudMainColor":"#ababab","hudColor":"rgba(189,189,189,0.4)","hudTextColor":"#210000","statsHudColor":"#202026","timeHudColor":"#0b2120","top5MassColor":"#bf00aa","lbMeColor":"#f2f0f2","lbTeammateColor":"#1f5431","hudFont":"oswald-bold","hudFontFamily":"Oswald","hudFontWeight":700,"hudScale":1,"messageColor":"rgba(0,0,0,0.4)","messageTextColor":"#ffffff","messageTimeColor":"#018cf6","messageNickColor":"#01d9cc","commandsColor":"rgba(191,0,170,0.9)","commandsTextColor":"#ffffff","commandsTimeColor":"#bf00aa","commandsNickColor":"#ffffff","chatBoxColor":"rgba(0,0,0,0.4)","chatScale":1,"miniMapSectorsColor":"#ffffff","miniMapSectorColor":"#ffffff","miniMapGuidesColor":"#bf00aa","miniMapNickColor":"#163ec9","miniMapNickStrokeColor":"#000000","miniMapMyCellColor":"#ffffff","miniMapMyCellStrokeColor":"#bf00aa","miniMapTeammatesColor":"#01d9cc","miniMapDeathLocationColor":"#bf00aa","miniMapFont":"ubuntu","miniMapFontFamily":"Ubuntu","miniMapFontWeight":400,"miniMapNickFont":"roboto-bold","miniMapNickFontFamily":"Roboto","miniMapNickFontWeight":700,"miniMapWidth":226,"miniMapTop":23,"miniMapSectorsOpacity":0.66,"miniMapNickSize":11,"miniMapNickStrokeSize":2,"miniMapMyCellSize":7.5,"miniMapMyCellStrokeSize":4,"miniMapTeammatesSize":5.5,"customBackground":"https://www.legendmod.ml/LMexpress/assets/icons/darkrift.jpg","customCursor":"https://www.legendmod.ml/LMexpress/assets/cursors/cursor_14.cur"}}'
	window.history.pushState(null, '', window.location.pathname); /* (the title argument is unused) */
	_lmTemplateKeepPersonal();
	$('#import-settings-btn').click();
}

/* openbleedmod / openrotatingmod (the nick easter eggs) live in LMexpress.js only: copies here
 * replaced them once this window was opened (extras/bleedmod.js is not there, and the load-once
 * guard was lost) */
window.LMLegendHelper = {
    _open: false,
    open: openLegendHelper,
    close: closeLegendHelper,
    templates: templatesIframe
};
