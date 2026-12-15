// @ts-check
//v0.5
/* shopscript.js: what the special-effects Shop window (#LMShop, built by shop.js) does (#209).
 * shop.js loads this file once through the feature loader and calls window._lmShopInit(openId) when
 * its window is in the page; an older open (closed or opened again meanwhile) is ignored.
 * - The catalogue tiles (the categories' .skin-box) never move: "In use" shows a copy of the effect in
 *   use, made again from the application's state (application._lmLocalSpfx, setLocalSpecialEffect),
 *   not from what the window shows. The selected tile and the effect in use are marked separately.
 * - Use / Stop go through application.setLocalSpecialEffect (its entitlement check, relay sync and
 *   storage-independent local state); a refused effect is told as such and changes nothing.
 * - Pictures load with the browser's lazy loading (a hidden category loads when it is shown); a failed
 *   one shows the effect's name. Nothing is bound on window here: the keys, the shield and Esc are shop.js's,
 *   per open, from the moment the window is in the page. The marks follow the effect in use however it
 *   changes (the hook localSpfxChange of application.setLocalSpecialEffect) while the window is open.
 * - One close path (window._lmShopClose): it removes only this window and what it added. */
type LmShopState = { openId: number, shop: HTMLElement | null, selected: string, offs: Array<() => void>, back: HTMLElement | null };
var _lmShopS: LmShopState = { openId: 0, shop: null, selected: '', offs: [], back: null };
/* the effect in use: the application's own state once it holds one (the stored choice is only
 * read back by team-panels.js after the page starts) */
function _lmShopEquipped(): string {
    var app = window.application;
    if (app && app._lmSpfxInitialized) return app._lmLocalSpfx || '';
    var s = window.lmUtil && typeof window.lmUtil.lsGet === 'function' ? window.lmUtil.lsGet('isActualUsingSpecialEffectsSkin') : null;
    return s && s !== 'null' ? s : '';
}
/* the catalogue tiles: every category but "In use" */
function _lmShopTiles(shop: HTMLElement): HTMLElement[] {
    return Array.prototype.slice.call(shop.querySelectorAll('[data-lm-cat] .skin-box'));
}
function _lmShopTileName(tile: Element): string {
    var img = tile.querySelector('img');
    return img ? String(img.getAttribute('name') || '') : '';
}
/* the effect is a tile of this Shop's catalogue */
function _lmShopOffered(shop: HTMLElement, name: string): boolean {
    return !!name && _lmShopTiles(shop).some(function (t) { return _lmShopTileName(t) === name; });
}
/* a tile whose picture failed (or an effect in use that is not offered here): its name as text in it */
function _lmShopNameIn(tile: Element, name: string) {
    tile.classList.add('lm-shop-img-failed');
    if (tile.querySelector('.lm-shop-name')) return;
    var span = document.createElement('span');
    span.className = 'lm-shop-name';
    span.textContent = name;
    tile.appendChild(span);
}
/* the marks of the selected and the used effect, "In use", the field and the buttons */
function _lmShopRender() {
    var S = _lmShopS, shop = S.shop;
    if (!shop || !shop.isConnected) return;
    var used = _lmShopEquipped(), sel = S.selected;
    var app = window.application;
    var can = app && typeof app._lmCanUseSpecialEffect === 'function' ? app._lmCanUseSpecialEffect.bind(app) : null;
    var valid = app && typeof app._lmIsSpfxIdValid === 'function' ? app._lmIsSpfxIdValid.bind(app) : null;
    var usedTile: HTMLElement | null = null;
    _lmShopTiles(shop).forEach(function (tile) {
        var name = _lmShopTileName(tile);
        var isSel = !!sel && name === sel, isUsed = !!used && name === used;
        tile.classList.toggle('lm-shop-selected', isSel);
        tile.classList.toggle('lm-shop-equipped', isUsed);
        tile.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        /* review R5: not a known effect (invalid) and Premium only are told apart, in the tooltip and the
         * accessible name, also on a tile whose picture failed */
        var invalid = !!valid && !!name && !valid(name);
        var locked = !invalid && !!can && !!name && !can(name);
        tile.classList.toggle('lm-shop-locked', locked);
        tile.classList.toggle('lm-shop-invalid', invalid);
        var label = name + (invalid ? ' - ' + lmT('shop.useFailed') : locked ? ' - ' + lmT('shop.locked') : '') +
            (tile.classList.contains('lm-shop-img-failed') ? ' - ' + lmT('shop.imageFailed') : '');
        tile.title = label;
        tile.setAttribute('aria-label', label);
        if (isUsed && !usedTile) usedTile = tile;
    });
    var inUse = shop.querySelector('[data-lm-inuse]');
    /* review 7650841371 SHOP-F04: "In use" is made again only when what it shows changed (the effect, its
     * tile's marks and label), not on every redraw */
    var ut = usedTile as HTMLElement | null;
    var inUseKey = used ? used + '|' + (ut ? ut.className + '|' + ut.title : '-') : '|' + lmT('shop.noneInUse');
    if (inUse && (inUse.getAttribute('data-lm-key') !== inUseKey || !inUse.firstChild)) {
        inUse.setAttribute('data-lm-key', inUseKey);
        while (inUse.firstChild) inUse.removeChild(inUse.firstChild);
        if (ut) {
            var copy = ut.cloneNode(true) as HTMLElement;
            copy.classList.remove('lm-shop-selected', 'lm-shop-locked');
            copy.removeAttribute('tabindex');
            copy.removeAttribute('role');
            copy.removeAttribute('aria-pressed');
            /* a tile whose picture failed is copied without it (its name is in it): not asked for again */
            if (ut.classList.contains('lm-shop-img-failed')) {
                var ci = copy.querySelector('img');
                if (ci && ci.parentNode) ci.parentNode.removeChild(ci);
            }
            inUse.appendChild(copy);
        } else if (used) {
            /* in use but not offered here (another category's day, a licence): its name */
            var box = document.createElement('div');
            box.className = 'skin-box lm-shop-equipped';
            box.setAttribute('data-name', used);
            _lmShopNameIn(box, used);
            box.title = used + ' - ' + lmT('shop.notInCatalogue');
            inUse.appendChild(box);
        } else {
            var p = document.createElement('p');
            p.className = 'lm-shop-empty';
            p.textContent = lmT('shop.noneInUse');
            inUse.appendChild(p);
        }
    }
    var field = shop.querySelector('#skin-url') as HTMLInputElement | null;
    if (field && field.value !== sel) field.value = sel;
    var useB = shop.querySelector('#UseEffect') as HTMLButtonElement | null, stopB = shop.querySelector('#UseEffect2') as HTMLButtonElement | null;
    if (useB) {
        /* review 7650841371 SHOP-F05: Use is off for a selection the application would refuse (not a known
         * effect, or Premium only), with the reason as its tooltip; the tile's label tells it too. The
         * application still checks every Use (no change to who may use what) */
        var selBad = !!sel && !!valid && !valid(sel), selLocked = !!sel && !selBad && !!can && !can(sel);
        useB.disabled = !sel || sel === used || !_lmShopOffered(shop, sel) || selBad || selLocked;
        var why = selBad ? lmT('shop.useFailed') : selLocked ? lmT('shop.locked') : '';
        if (why) useB.title = why;
        else useB.removeAttribute('title');
    }
    if (stopB) stopB.disabled = !used;
}
function _lmShopSelect(name: string) {
    _lmShopS.selected = name;
    _lmShopRender();
}
/* Use: the selected effect through the application; a success is told only once it is in use */
function loadSpecialEffectSkin(_e?: unknown) {
    var S = _lmShopS;
    var field = S.shop ? S.shop.querySelector('#skin-url') as HTMLInputElement | null : null;
    var pick = String(S.selected || (field && field.value) || '').trim();
    if (!pick) { toastr.warning(lmT('shop.noEffect')); return; }
    /* only an effect this Shop offers (review R3) */
    if (!S.shop || !_lmShopOffered(S.shop, pick)) { toastr.warning(lmT('shop.useFailed')); return; }
    var app = window.application;
    if (!app || typeof app.setLocalSpecialEffect !== 'function' || typeof app._lmCanUseSpecialEffect !== 'function') {
        toastr.warning(lmT('shop.useFailed'));
        return;
    }
    /* not a known effect (an unknown or broken entry): not a Premium question */
    if (typeof app._lmIsSpfxIdValid === 'function' && !app._lmIsSpfxIdValid(pick)) { toastr.warning(lmT('shop.useFailed')); return; }
    if (!app._lmCanUseSpecialEffect(pick)) { toastr.warning(lmT('shop.notPremium')); return; }
    if (app.setLocalSpecialEffect(pick) !== true) {
        toastr.warning(lmT('shop.useFailed'));
        _lmShopRender();
        return;
    }
    /* kept for the next start; a blocked or full storage keeps this session's choice */
    try { (window.lmStore || window.localStorage).setItem('isActualUsingSpecialEffectsSkin', pick); } catch (e) { }
    /* (pick passed _lmIsSpfxIdValid: letters, digits, _ and ; only, nothing to escape for the toast) */
    toastr.info(lmT('shop.activated', [pick]));
    /* on here at once; the relay sends it when there is one (nothing more is sent from here) */
    if (app._lmSpfxPendingSync) toastr.info(lmT('shop.pendingRelay'));
    _lmShopRender();
}
/* Stop: no effect, here and for the others */
function _lmShopStop() {
    var had = !!_lmShopEquipped();
    var app = window.application;
    /* review R3: removed only once the application took it (no application or a refusal: told, nothing changed);
     * then the stored choice (a blocked storage keeps no local or relay state: the application's is the one in use) */
    if (!app || typeof app.setLocalSpecialEffect !== 'function' || app.setLocalSpecialEffect(null) !== true) {
        toastr.warning(lmT('shop.useFailed'));
        _lmShopRender();
        return;
    }
    try { (window.lmStore || window.localStorage).removeItem('isActualUsingSpecialEffectsSkin'); } catch (e) { }
    if (had) toastr.info(lmT('shop.erased'));
    _lmShopRender();
}
/* (older callers) the marks again from the state */
function startSpecialEffectSkin() { _lmShopRender(); }
/* the one way the window closes: only this window, its Esc listener and nothing else (other
 * windows' backdrops and the body's classes are theirs) */
function _lmShopCloseNow() {
    var S = _lmShopS, shop = S.shop || document.getElementById('LMShop');
    var offs = S.offs;
    S.offs = [];
    offs.forEach(function (f) { try { f(); } catch (e) { console.warn('[LM SHOP] cleanup failed:', e); } });
    /* shop.js's own listeners of this open (Esc on window) */
    if (shop) { try { shop.dispatchEvent(new Event('lm-shop-close')); } catch (e) { } }
    var back = S.back;
    S.shop = null;
    S.back = null;
    S.selected = '';
    if (shop && shop.parentNode) shop.parentNode.removeChild(shop);
    if (back && back.isConnected && typeof back.focus === 'function') { try { back.focus(); } catch (e) { } }
}
window._lmShopClose = _lmShopCloseNow;
window._lmShopInit = function (openId: number) {
    var shop = document.getElementById('LMShop');
    if (openId !== window._lmShopOpenId || !shop || shop.getAttribute('data-lm-open') !== String(openId)) return;
    var S = _lmShopS;
    if (S.shop === shop) return;
    S.openId = openId;
    S.shop = shop;
    var act = document.activeElement as HTMLElement | null;
    S.back = act && act !== document.body && !shop.contains(act) ? act : null;
    /* the effect in use is selected only when this Shop offers it (else it is shown in In use only, review R3) */
    var eq = _lmShopEquipped();
    S.selected = _lmShopOffered(shop, eq) ? eq : '';
    var winShop = shop as HTMLElement & { _lmEsc?: boolean };
    winShop._lmEsc = true;
    /* the shield, the keys and Esc: shop.js, from the window's insertion */
    /* a picture that failed: the effect's name in its place (error does not bubble: captured). Listened to before
     * any picture gets its address; one that failed before (a cached failure) is marked below (review R5) */
    var markFailed = function (img: HTMLImageElement) {
        var tile = img.closest('.skin-box');
        if (!tile || tile.classList.contains('lm-shop-img-failed')) return;
        var name = _lmShopTileName(tile);
        _lmShopNameIn(tile, name);
        /* review 7650841371 SHOP-F04: a failed picture of the "In use" copy marks its catalogue tile too; the
         * copy made from it then has no picture, so no copy asks for it again (one redraw, no loop) */
        if (tile.closest('[data-lm-inuse]')) {
            var src = _lmShopTiles(shop!).filter(function (t) { return _lmShopTileName(t) === name; })[0];
            if (src && !src.classList.contains('lm-shop-img-failed')) _lmShopNameIn(src, name);
        }
        _lmShopRender();
    };
    shop.addEventListener('error', function (e) {
        var t = e.target as HTMLElement | null;
        if (t && t.tagName === 'IMG') markFailed(t as HTMLImageElement);
    }, true);
    _lmShopTiles(shop).forEach(function (tile) {
        var img = tile.querySelector('img'), name = _lmShopTileName(tile);
        tile.setAttribute('role', 'button');
        tile.setAttribute('tabindex', '0');
        tile.setAttribute('data-name', name);
        tile.title = name;
        if (img) {
            img.alt = name;
            img.setAttribute('loading', 'lazy');
            img.setAttribute('decoding', 'async');
            var src = img.getAttribute('data-original');
            if (src && !img.getAttribute('src')) img.setAttribute('src', src);
            else if (img.getAttribute('src') && img.complete && !img.naturalWidth) markFailed(img);
        }
    });
    var emptyText = lmT('shop.emptyCategory');
    Array.prototype.forEach.call(shop.querySelectorAll('[data-lm-cat]'), function (w: HTMLElement) {
        if (w.querySelector('.skin-box')) return;
        var p = document.createElement('p');
        p.className = 'lm-shop-empty';
        p.textContent = emptyText;
        w.appendChild(p);
    });
    var show = function (link: HTMLElement) {
        var id = String(link.getAttribute('href') || '').slice(1);
        /* review 7650841371 SHOP-F03: plain links to the category they show (aria-controls), the shown one
         * aria-current; no tab roles without the tab list's keys (links keep their native Tab and Enter) */
        Array.prototype.forEach.call(shop!.querySelectorAll('#nav a[href]'), function (a: HTMLElement) {
            var on = a === link;
            a.classList.toggle('active', on);
            if (on) a.setAttribute('aria-current', 'true');
            else a.removeAttribute('aria-current');
        });
        Array.prototype.forEach.call(shop!.querySelectorAll('.skins-wrapper'), function (w: HTMLElement) { w.style.display = w.id === id ? '' : 'none'; });
        var sc = shop!.querySelector('#LMShop3') as HTMLElement | null;
        if (sc) sc.scrollTop = 0;
    };
    shop.addEventListener('click', function (e) {
        var t = e.target as HTMLElement | null;
        if (!t || !t.closest) return;
        var link = t.closest('#nav a[href]') as HTMLElement | null;
        if (link) { e.preventDefault(); show(link); return; }
        if (t.closest('#UseEffect')) { e.preventDefault(); loadSpecialEffectSkin(e); return; }
        if (t.closest('#UseEffect2')) { e.preventDefault(); _lmShopStop(); return; }
        var tile = t.closest('[data-lm-cat] .skin-box');
        if (tile) { e.preventDefault(); _lmShopSelect(_lmShopTileName(tile)); }
    });
    /* a tile chosen with the keyboard; the keys stay in the window */
    shop.addEventListener('keydown', function (e) {
        var t = e.target as HTMLElement | null;
        if (!t || !t.closest || (e.key !== 'Enter' && e.key !== ' ')) return;
        var tile = t.closest('[data-lm-cat] .skin-box');
        if (!tile) return;
        e.preventDefault();
        e.stopPropagation();
        _lmShopSelect(_lmShopTileName(tile));
    });
    /* the effect in use changed elsewhere (team-panels.js: an entitlement lost, the start's restore; a script):
     * the marks and the buttons follow while the window is open (review R3) */
    if (window._lmHooks) {
        var onSpfx = function () { _lmShopRender(); };
        window._lmHooks.on('localSpfxChange', onSpfx);
        S.offs.push(function () { window._lmHooks.off('localSpfxChange', onSpfx); });
    }
    var first = shop.querySelector('#nav a[href].active') as HTMLElement | null || shop.querySelector('#nav a[href]') as HTMLElement | null;
    if (first) show(first);
    _lmShopRender();
    var focusTo = shop.querySelector('#CloseLMShop') as HTMLElement | null;
    if (focusTo && !shop.contains(document.activeElement)) { try { focusTo.focus({ preventScroll: true }); } catch (e) { } }
};
