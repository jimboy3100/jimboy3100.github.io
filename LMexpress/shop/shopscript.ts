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
 *   one shows the effect's name. Nothing is bound on window but the Esc key, taken off on close.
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
/* the marks of the selected and the used effect, "In use", the field and the buttons */
function _lmShopRender() {
    var S = _lmShopS, shop = S.shop;
    if (!shop || !shop.isConnected) return;
    var used = _lmShopEquipped(), sel = S.selected;
    var app = window.application;
    var can = app && typeof app._lmCanUseSpecialEffect === 'function' ? app._lmCanUseSpecialEffect.bind(app) : null;
    var usedTile: HTMLElement | null = null;
    _lmShopTiles(shop).forEach(function (tile) {
        var name = _lmShopTileName(tile);
        var isSel = !!sel && name === sel, isUsed = !!used && name === used;
        tile.classList.toggle('lm-shop-selected', isSel);
        tile.classList.toggle('lm-shop-equipped', isUsed);
        tile.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        tile.classList.toggle('lm-shop-locked', !!can && !!name && !can(name));
        if (isUsed && !usedTile) usedTile = tile;
    });
    var inUse = shop.querySelector('[data-lm-inuse]');
    if (inUse) {
        while (inUse.firstChild) inUse.removeChild(inUse.firstChild);
        if (usedTile) {
            var copy = (usedTile as HTMLElement).cloneNode(true) as HTMLElement;
            copy.classList.remove('lm-shop-selected', 'lm-shop-locked');
            copy.removeAttribute('tabindex');
            copy.removeAttribute('role');
            copy.removeAttribute('aria-pressed');
            inUse.appendChild(copy);
        } else if (used) {
            /* in use but not offered here (another category's day, a licence): its name */
            var box = document.createElement('div');
            box.className = 'skin-box lm-shop-equipped lm-shop-img-failed';
            box.setAttribute('data-name', used);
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
    if (useB) useB.disabled = !sel || sel === used;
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
    var app = window.application;
    if (!app || typeof app.setLocalSpecialEffect !== 'function' || typeof app._lmCanUseSpecialEffect !== 'function') {
        toastr.warning(lmT('shop.useFailed'));
        return;
    }
    /* not a known effect (an unknown or broken entry): not a Premium question */
    if (typeof app._lmIsSpfxIdValid === 'function' && !app._lmIsSpfxIdValid(pick)) { toastr.warning(lmT('shop.useFailed')); return; }
    if (!app._lmCanUseSpecialEffect(pick)) { toastr.warning(lmT('shop.notPremium')); return; }
    if (app.setLocalSpecialEffect(pick) === false) {
        toastr.warning(lmT('shop.useFailed'));
        _lmShopRender();
        return;
    }
    /* kept for the next start; a blocked or full storage keeps this session's choice */
    try { localStorage.setItem('isActualUsingSpecialEffectsSkin', pick); } catch (e) { }
    /* (pick passed _lmIsSpfxIdValid: letters, digits, _ and ; only, nothing to escape for the toast) */
    toastr.info(lmT('shop.activated', [pick]));
    /* on here at once; the relay sends it when there is one (nothing more is sent from here) */
    if (app._lmSpfxPendingSync) toastr.info(lmT('shop.pendingRelay'));
    _lmShopRender();
}
/* Stop: no effect, here and for the others */
function _lmShopStop() {
    var had = !!_lmShopEquipped();
    /* a blocked storage must never keep the local or relay state */
    try { localStorage.removeItem('isActualUsingSpecialEffectsSkin'); } catch (e) { }
    var app = window.application;
    if (app && typeof app.setLocalSpecialEffect === 'function') app.setLocalSpecialEffect(null);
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
    S.selected = _lmShopEquipped();
    var winShop = shop as HTMLElement & { _lmEsc?: boolean };
    winShop._lmEsc = true;
    /* the window's taps, wheel and typing stay out of the game (the windows' shared shield) */
    if (window.LM && window.LM.ui && typeof window.LM.ui.shield === 'function') window.LM.ui.shield(shop);
    var failText = lmT('shop.imageFailed');
    var lockText = lmT('shop.locked');
    _lmShopTiles(shop).forEach(function (tile) {
        var img = tile.querySelector('img'), name = _lmShopTileName(tile);
        tile.setAttribute('role', 'button');
        tile.setAttribute('tabindex', '0');
        tile.setAttribute('data-name', name);
        tile.title = name;
        tile.setAttribute('data-lock', lockText);
        if (img) {
            img.alt = name;
            img.setAttribute('loading', 'lazy');
            img.setAttribute('decoding', 'async');
            var src = img.getAttribute('data-original');
            if (src && !img.getAttribute('src')) img.setAttribute('src', src);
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
    /* a picture that failed: the effect's name in its place (error does not bubble: captured) */
    shop.addEventListener('error', function (e) {
        var t = e.target as HTMLElement | null;
        if (!t || t.tagName !== 'IMG') return;
        var tile = t.closest('.skin-box');
        if (tile) { tile.classList.add('lm-shop-img-failed'); (tile as HTMLElement).title = _lmShopTileName(tile) + ' - ' + failText; }
    }, true);
    var show = function (link: HTMLElement) {
        var id = String(link.getAttribute('href') || '').slice(1);
        Array.prototype.forEach.call(shop!.querySelectorAll('#nav a[href]'), function (a: HTMLElement) {
            var on = a === link;
            a.classList.toggle('active', on);
            a.setAttribute('aria-selected', on ? 'true' : 'false');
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
    /* Esc closes it when it is the window in front (winstack.js), as the other windows */
    var onKey = function (e: KeyboardEvent) {
        if (e.key !== 'Escape' && e.keyCode !== 27) return;
        if (!shop!.isConnected) return;
        var ws = window.LMWinStack;
        if (ws && typeof ws.escFor === 'function' && !ws.escFor(shop, e)) return;
        _lmShopCloseNow();
    };
    window.addEventListener('keydown', onKey);
    S.offs.push(function () { window.removeEventListener('keydown', onKey); });
    var first = shop.querySelector('#nav a[href].active') as HTMLElement | null || shop.querySelector('#nav a[href]') as HTMLElement | null;
    if (first) show(first);
    _lmShopRender();
    var focusTo = shop.querySelector('#CloseLMShop') as HTMLElement | null;
    if (focusTo && !shop.contains(document.activeElement)) { try { focusTo.focus({ preventScroll: true }); } catch (e) { } }
};
