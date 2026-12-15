// ==UserScript==
// @name         Expanding Land - IO Games Mod | Free Bots, Macros, Auto-Respawn
// @namespace    https://expanding.land/
// @version      2.4
// @description  The ultimate IO games toolkit. Auto-fill nicknames, rapid eject, quad split, freeze cell, auto-respawn, FPS counter — works on Agar.io, MooMoo.io, Diep.io, Surviv.io, and more. Includes FREE 50 bots for Expanding Land (1024 real players limit per area). Custom skin uploader & auto coin collector for Agar.io. Best agario mod alternative.
// @author       Jimboy3100
// @icon         https://www.legendmod.ml/LMexpress/assets/icons/icon48.png
// @match        https://expanding.land/*
// @match        https://www.expanding.land/*
// @match        *://agar.io/*
// @match        *://moomoo.io/*
// @match        *://*.moomoo.io/*
// @match        *://surviv.io/*
// @match        *://diep.io/*
// @match        *://zombs.io/*
// @match        *://agma.io/*
// @match        *://agar.pro/*
// @match        *://germs.io/*
// @match        *://senpa.io/*
// @connect      expanding.land
// @connect      legendmod.ml
// @connect      discord.com
// @connect      discordapp.com
// @connect      agar.io
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM.setValue
// @grant        GM.getValue
// @grant        GM_xmlhttpRequest
// @license      MIT
// @supportURL   https://discord.com/invite/JUfpR9k
// @homepageURL  https://expanding.land/
// @run-at       document-start
//
// @tag          agario
// @tag          agar.io
// @tag          bots
// @tag          agario bots
// @tag          agario mod
// @tag          agario extension
// @tag          io game
// @tag          multiplayer
// @tag          agario hack
// @tag          agario skins
// @tag          agario macro
// @tag          agario private server
// @tag          legend mod
// @tag          expanding land
// @tag          free bots
// @tag          tricksplit
// @tag          doublesplit
// @tag          popsplit
// @tag          zoom hack
// @tag          auto respawn
// @tag          agario cheat
// @tag          mass overlay
// @tag          moomoo.io
// @tag          diep.io
// @tag          surviv.io
// @tag          custom skin
// @tag          coin collector
// ==/UserScript==

(function() {
    'use strict';

    // ═══════════════════════════════════════════════════════
    //  IO GAMES TOOLKIT v2.2 — by Expanding Land
    //  Works on: Agar.io, MooMoo.io, Diep.io, Surviv.io,
    //  Zombs.io, Agma.io, Agar.pro, Germs.io, Senpa.io
    //
    //  FEATURES (all IO games):
    //  [E]  Rapid Eject / Feed
    //  [T]  Quad Split (4x split)
    //  [R]  Auto-Respawn
    //  [S]  Freeze Cell / Stop Movement
    //  [F]  FPS Counter
    //  [Ctrl+`]       Auto-fill saved nickname
    //  [Ctrl+Shift+`] Set new nickname
    //  [H]  Hide/Show Panel
    //
    //  AGAR.IO EXTRAS:
    //  🎨  Custom Skin Image Uploader
    //  🪙  Auto Free Coin Collector
    //  💬  Discord Server IP Poster
    //
    //  EXPANDING LAND FEATURES:
    //  [X]  Freeze Cell (EL specific)
    //  [Z]  Extended Zoom
    //  🤖  FREE 50 Bots download
    //
    //  Play: https://expanding.land/
    //  Bots: https://www.legendmod.ml/
    //  Discord: https://discord.com/invite/JUfpR9k
    // ═══════════════════════════════════════════════════════

    const host = window.location.hostname;

    function safeLsGet(key: string): string {
        try { return localStorage.getItem(key) || ''; } catch (_e) { return ''; }
    }
    function safeLsSet(key: string, value: string): boolean {
        try { localStorage.setItem(key, value); return true; } catch (_e) { return false; }
    }

    // ── Saved Nickname (works across all IO games) ──
    let savedName = '';
    let nameRevision = 0;
    (async function loadName(): Promise<void> {
        const startRev = nameRevision;
        let loaded = '';
        try {
            if (typeof GM_getValue !== 'undefined') {
                loaded = String(GM_getValue('io_nickname', '') || '');
            } else if (typeof GM !== 'undefined' && GM.getValue) {
                loaded = String((await GM.getValue('io_nickname', '')) || '');
            } else {
                loaded = safeLsGet('io_nickname');
            }
        } catch(e) {
            loaded = safeLsGet('io_nickname');
        }
        if (nameRevision === startRev) savedName = loaded;
    })();

    async function saveName(name: string): Promise<void> {
        nameRevision++;
        savedName = name;
        try {
            if (typeof GM_setValue !== 'undefined') GM_setValue('io_nickname', name);
            else if (typeof GM !== 'undefined' && GM.setValue) await GM.setValue('io_nickname', name);
            else safeLsSet('io_nickname', name);
        } catch(e) {
            safeLsSet('io_nickname', name);
        }
    }

    // ── Auto-fill nickname for each game ──
    function fillNickname(): void {
        if (!savedName) return;
        const selectors: Record<string, string> = {
            'agar.io':          '#nick',
            'moomoo.io':        '#nameInput',
            'sandbox.moomoo.io':'#nameInput',
            'dev.moomoo.io':    '#nameInput',
            'surviv.io':        '#player-name-input-solo',
            'diep.io':          '#textInput',
            'zombs.io':         '.hud-intro-name',
        };
        // Try exact host match
        let sel = selectors[host];
        if (!sel) {
            // Try partial match
            for (const [h, s] of Object.entries(selectors)) {
                if (host.includes(h.replace('www.', ''))) { sel = s; break; }
            }
        }
        if (sel) {
            const el = document.querySelector(sel) as HTMLInputElement | null;
            if (el) {
                el.value = savedName;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
    }

    // ── Canvas detection ──
    function getCanvas(): Element | null {
        return document.querySelector('canvas') || document.getElementById('canvas');
    }

    // ── Rapid Eject (key E) ──

    /* One configurable owner for standalone toolkit shortcuts. No gameplay action
     * is selected by a literal key in the event handler. Target-game output keys
     * are separate, user-selectable defaults (other games may use other keys). */
    const IO_KEY_STORE = 'io_toolkit_hotkeys_v1';
    const IO_DEFAULT_KEYS: Record<string,string> = {
        rapid:'E', quad:'T', freeze:'S', respawn:'R', fps:'F', panel:'H',
        fill:'CTRL+BACKQUOTE', set:'CTRL+SHIFT+BACKQUOTE'
    };
    const IO_DEFAULT_OUTPUT: Record<string,string> = { feed:'W', split:'SPACE', spawn:'ENTER' };
    const IO_LABELS: Record<string,string> = {
        rapid:'Rapid eject', quad:'Quad split', freeze:'Freeze cell',
        respawn:'Toggle auto respawn', fps:'Toggle FPS', panel:'Toggle panel',
        fill:'Fill nickname', set:'Set nickname'
    };
    const IO_OUTPUT_LABELS: Record<string,string> = {
        feed:'Game eject input', split:'Game split input', spawn:'Game spawn input'
    };
    function ioValidKey(k: unknown, output: boolean): k is string {
        if (typeof k !== 'string' || k.length > 32) return false;
        if (k === '') return true;
        if (!/^(?:(?:CTRL|ALT|SHIFT)\+)*(?:[A-Z0-9]|BACKQUOTE|SPACE|ENTER|BACKSPACE|ESC|COMMA|PERIOD|BRACKETLEFT|BRACKETRIGHT|F(?:[1-9]|1[0-2]))$/.test(k)) return false;
        const parts = k.split('+'), mods = parts.slice(0,-1);
        if (output && mods.length) return false;
        if (new Set(mods).size !== mods.length) return false;
        return !/^(?:CTRL\+(?:W|T|N|TAB)|ALT\+F4|ALT\+TAB)$/.test(k);
    }
    function ioLoadKeys(def: Record<string,string>, bag: unknown, output: boolean): Record<string,string> {
        const input = bag && typeof bag === 'object' && !Array.isArray(bag) ? bag as Record<string,unknown> : {};
        const result: Record<string,string> = {}, used = new Set<string>();
        Object.keys(def).forEach(id => {
            const candidate = Object.prototype.hasOwnProperty.call(input,id) ? input[id] : def[id];
            let key = ioValidKey(candidate,output) ? candidate : def[id];
            if (!output && key && used.has(key)) key = !used.has(def[id]) ? def[id] : '';
            if (!output && key) used.add(key);
            result[id] = key;
        });
        return result;
    }
    const ioSaved = (() => {
        try {
            const data = JSON.parse(safeLsGet(IO_KEY_STORE));
            return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string,unknown> : {};
        } catch (_e) { return {}; }
    })();
    const ioKeys = ioLoadKeys(IO_DEFAULT_KEYS, ioSaved['keys'], false);
    const ioOutput = ioLoadKeys(IO_DEFAULT_OUTPUT, ioSaved['output'], true);
    function ioSaveKeys(): boolean {
        return safeLsSet(IO_KEY_STORE, JSON.stringify({v:1,keys:ioKeys,output:ioOutput}));
    }
    function ioEventKey(e: KeyboardEvent): string {
        if (e.isComposing || e.key === 'Process') return '';
        const code = e.code || '';
        let base = /^Key[A-Z]$/.test(code) ? code.slice(3) :
            /^Digit[0-9]$/.test(code) ? code.slice(5) : '';
        const special: Record<string,string> = {
            Backquote:'BACKQUOTE', Space:'SPACE', Enter:'ENTER', Backspace:'BACKSPACE',
            Escape:'ESC', Comma:'COMMA', Period:'PERIOD',
            BracketLeft:'BRACKETLEFT', BracketRight:'BRACKETRIGHT'
        };
        base = base || special[code] || (/^F(?:[1-9]|1[0-2])$/.test(code) ? code : '');
        if (!base && /^[a-z0-9]$/i.test(e.key)) base = e.key.toUpperCase();
        if (!base) return '';
        return [e.ctrlKey?'CTRL':'',e.altKey?'ALT':'',e.shiftKey?'SHIFT':'',base].filter(Boolean).join('+');
    }
    function ioEmitGameKey(kind: string): void {
        const key = ioOutput[kind] || '';
        const codes: Record<string,number> = {SPACE:32,ENTER:13,BACKSPACE:8,ESC:27,BACKQUOTE:192,COMMA:188,PERIOD:190};
        const code = /^[A-Z0-9]$/.test(key) ? key.charCodeAt(0) : codes[key];
        if (!code) return;
        const label = key === 'SPACE' ? ' ' : key === 'ENTER' ? 'Enter' : key.toLowerCase();
        const down = new KeyboardEvent('keydown',{key:label,keyCode:code,which:code});
        const up = new KeyboardEvent('keyup',{key:label,keyCode:code,which:code});
        /* dispatchEvent invokes registered window.onkeydown/onkeyup handlers too.
         * Calling those properties manually would execute the same action twice. */
        window.dispatchEvent(down); window.dispatchEvent(up);
    }
    function ioFullModActive(): boolean {
        /* #272: this script runs in the userscript sandbox (GM grants), where the page's window flags are not seen:
         * Legend Mod's key handler also marks the page (data-lm-hotkeys, input-handlers.js) */
        return !!(window._lmInputHandlersBound && window.hotkeysSetup) ||
            !!(document.documentElement && document.documentElement.hasAttribute('data-lm-hotkeys'));
    }
    function ioRefreshBindings(): void {
        const el = document.getElementById('io-panel');
        if (!el) return;
        el.querySelectorAll('[data-io-action]').forEach(n => {
            const id = n.getAttribute('data-io-action') || '';
            const output = n.getAttribute('data-io-output') === '1';
            const key = (output ? ioOutput : ioKeys)[id] || '';
            if (n instanceof HTMLInputElement) n.value = key || 'Unassigned';
            else n.textContent = '['+(key || 'None')+']';
        });
    }
    function ioBindingEditor(panel: HTMLElement): void {
        const details = document.createElement('details');
        details.style.cssText = 'margin:8px 0;padding:6px;border:1px solid #475569;border-radius:6px;';
        const title = document.createElement('summary');
        title.textContent = 'Configure hotkeys'; title.style.cursor = 'pointer';
        details.appendChild(title);
        const status = document.createElement('div');
        status.style.cssText = 'font-size:10px;color:#eab308;';
        function row(id: string, output: boolean): void {
            const line = document.createElement('div');
            line.style.cssText = 'display:flex;align-items:center;gap:4px;padding-top:4px;';
            const label = document.createElement('label');
            label.textContent = (output ? IO_OUTPUT_LABELS : IO_LABELS)[id];
            label.style.cssText = 'flex:1;min-width:0;';
            const inp = document.createElement('input');
            inp.readOnly = true; inp.title = 'Press a key to assign; use Clear to unbind';
            inp.setAttribute('data-io-action',id);
            inp.setAttribute('data-io-output',output?'1':'0');
            inp.style.cssText = 'width:100px;box-sizing:border-box;font-size:11px;padding:2px;';
            inp.id = 'io-key-'+id; label.htmlFor = inp.id;
            function change(next: string): void {
                const map = output ? ioOutput : ioKeys;
                if (!ioValidKey(next,output)) { status.textContent = 'Unsupported key'; return; }
                if (!output && next) {
                    const other = Object.keys(map).find(k => k!==id && map[k]===next);
                    if (other) { status.textContent = 'Already assigned to '+IO_LABELS[other]; return; }
                }
                const prev = map[id]; map[id] = next;
                if (!ioSaveKeys()) { map[id]=prev; status.textContent='Saving failed'; return; }
                status.textContent = ''; ioRefreshBindings(); inp.blur();
            }
            inp.addEventListener('keydown',e => {
                e.preventDefault(); e.stopImmediatePropagation();
                if (!e.repeat) { const key = ioEventKey(e); if (key) change(key); }
            });
            inp.addEventListener('keyup',e => {e.preventDefault();e.stopImmediatePropagation();});
            const clear = document.createElement('button');
            clear.type = 'button'; clear.textContent = 'x'; clear.title = 'Clear binding';
            clear.addEventListener('click',() => change(''));
            line.appendChild(label);line.appendChild(inp);line.appendChild(clear);
            details.appendChild(line);
        }
        Object.keys(IO_DEFAULT_KEYS).forEach(id => row(id,false));
        Object.keys(IO_DEFAULT_OUTPUT).forEach(id => row(id,true));
        details.appendChild(status);
        const reset = document.createElement('button');
        reset.type='button';reset.textContent='Restore defaults';
        reset.addEventListener('click',() => {
            const a={...ioKeys}, b={...ioOutput};
            Object.assign(ioKeys,IO_DEFAULT_KEYS);Object.assign(ioOutput,IO_DEFAULT_OUTPUT);
            if (!ioSaveKeys()) {
                Object.assign(ioKeys,a);Object.assign(ioOutput,b);
                status.textContent='Saving failed';
            } else status.textContent='';
            ioRefreshBindings();
        });
        details.appendChild(reset);panel.appendChild(details);
        ioRefreshBindings();
    }

    let ejectorLoop: ReturnType<typeof setInterval> | null = null;
    function startRapidEject(): void {
        if (ejectorLoop) return;
        ejectorLoop = setInterval(function() {
            if (ioFullModActive()) { stopRapidEject(); return; }
            ioEmitGameKey('feed');
        }, 25);
    }
    function stopRapidEject(): void {
        if (ejectorLoop) { clearInterval(ejectorLoop); ejectorLoop = null; }
    }

    // ── Quad Split (key T) — 4 rapid splits ──
    let quadSplitTimer: ReturnType<typeof setInterval> | null = null;
    function stopQuadSplit(): void {
        if (quadSplitTimer) { clearInterval(quadSplitTimer); quadSplitTimer = null; }
    }
    function quadSplit(): void {
        stopQuadSplit();
        let count = 0;
        const id = setInterval(function() {
            if (ioFullModActive()) { stopQuadSplit(); return; }
            ioEmitGameKey('split');
            if (++count >= 4) stopQuadSplit();
        }, 50);
        quadSplitTimer = id;
    }

    // ── Freeze Cell (key S) — send mouse to center ──
    let frozen = false;
    let freezeLoop: ReturnType<typeof setInterval> | null = null;
    function toggleFreeze(): void {
        frozen = !frozen;
        if (frozen) {
            freezeLoop = setInterval(function() {
                const canvas = getCanvas();
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    canvas.dispatchEvent(new MouseEvent('mousemove', {
                        clientX: rect.left + rect.width / 2,
                        clientY: rect.top + rect.height / 2
                    }));
                }
            }, 30);
        } else {
            if (freezeLoop) clearInterval(freezeLoop);
            freezeLoop = null;
        }
        updatePanel();
    }

    // ── Auto Respawn (key R) ──
    let autoRespawn = false;
    let respawnLoop: ReturnType<typeof setInterval> | null = null;
    function toggleAutoRespawn(): void {
        autoRespawn = !autoRespawn;
        if (autoRespawn) {
            respawnLoop = setInterval(function() {
                if (ioFullModActive()) return;
                // Try clicking play buttons
                const btns = document.querySelectorAll(
                    '[data-btn="play"], .btn-play, .play-btn, #play-btn, ' +
                    '.btn-play-again, #playBtn, .startButton, #startButton, ' +
                    'button[onclick*="play"], .overlay .btn'
                );
                btns.forEach(btn => {
                    const el = btn as HTMLElement | null;
                    if (el && el.offsetParent !== null) el.click();
                });
                // Also try Enter key
                ioEmitGameKey('spawn');
            }, 1500);
        } else {
            if (respawnLoop) clearInterval(respawnLoop);
            respawnLoop = null;
        }
        updatePanel();
    }

    // ── FPS Counter ──
    let showFPS = true;
    let frames = 0, fps = 0, lastFpsTime = performance.now();
    let fpsRafId: number | null = null;
    function createFPSOverlay(): void {
        if (document.getElementById('io-fps') || !document.body) return;
        const el = document.createElement('div');
        el.id = 'io-fps';
        el.style.cssText = `
            position: fixed; top: 8px; left: 8px; z-index: 999999;
            background: rgba(0,0,0,0.65); color: #22c55e;
            font-family: Consolas, monospace; font-size: 13px; font-weight: bold;
            padding: 4px 10px; border-radius: 6px; pointer-events: none;
        `;
        document.body.appendChild(el);
    }
    function stopFPSLoop(): void {
        if (fpsRafId !== null) {
            cancelAnimationFrame(fpsRafId);
            fpsRafId = null;
        }
        frames = 0;
    }
    function startFPSLoop(): void {
        if (!showFPS || document.hidden || fpsRafId !== null) return;
        const el = document.getElementById('io-fps');
        if (!el || !el.isConnected) return;
        lastFpsTime = performance.now();
        frames = 0;
        fpsRafId = requestAnimationFrame(tickFPS);
    }
    function syncFPSDisplay(): void {
        const el = document.getElementById('io-fps');
        if (el) el.style.display = showFPS ? 'block' : 'none';
        if (showFPS && !document.hidden) startFPSLoop();
        else stopFPSLoop();
    }
    function tickFPS(): void {
        fpsRafId = null;
        const el = document.getElementById('io-fps');
        if (!showFPS || document.hidden || !el || !el.isConnected) {
            frames = 0;
            return;
        }
        frames++;
        const now = performance.now();
        const elapsed = now - lastFpsTime;
        if (elapsed >= 1000) {
            fps = Math.max(0, Math.round((frames * 1000) / elapsed));
            frames = 0;
            lastFpsTime = now;
            el.textContent = fps + ' FPS';
            el.style.display = 'block';
        }
        fpsRafId = requestAnimationFrame(tickFPS);
    }

    // ── Control Panel ──
    let panelVisible = true;

    // Find the best container for each game to dock the panel into
    function findGameContainer(): Element | null {
        const containers: Record<string, string[]> = {
            'agar.io':       ['#mainPanel', '#overlays', '#helloContainer'],
            'moomoo.io':     ['#menuCardHolder', '#gameUI', '#menuContainer'],
            'diep.io':       ['#textInputContainer'],
            'surviv.io':     ['.play-loading-outer', '#ui-game', '#start-main'],
            'zombs.io':      ['.hud-intro-form', '.hud-intro', '.hud'],
            'agma.io':       ['.panel.panel-default.bg-transparent'],
            'senpa.io':      ['.Home_content__2fqOz'],
            'germs.io':      ['.card'],
        };
        for (const [gameHost, selectors] of Object.entries(containers)) {
            if (host.includes(gameHost.replace('www.', ''))) {
                for (const sel of selectors) {
                    const el = document.querySelector(sel);
                    if (el) return el;
                }
            }
        }
        return null; // fallback to body with fixed positioning
    }

    function createPanel(): void {
        const panel = document.createElement('div');
        panel.id = 'io-panel';

        // Common panel styles (flows naturally, no absolute/fixed)
        const baseStyle = `
            z-index: 999998;
            background: rgba(10,14,23,0.92); border: 1px solid #1e293b;
            border-radius: 12px; padding: 12px 16px;
            font-family: 'Segoe UI', Arial, sans-serif; color: #94a3b8; font-size: 11px;
            line-height: 1.9; min-width: 210px; max-width: 325px; backdrop-filter: blur(8px);
            box-shadow: 0 8px 32px rgba(0,0,0,0.5); pointer-events: auto;
            box-sizing: border-box;
        `;

        const container = findGameContainer();
        if (container) {
            // Embedded mode: inserted as a natural child, flows with game UI
            panel.style.cssText = baseStyle + `
                position: relative; width: 100%; margin: 5px 0;
            `;
            // For agar.io — use white card style to match native UI
            if (host.includes('agar.io')) {
                panel.style.background = '#fff';
                panel.style.border = 'none';
                panel.style.color = '#343434';
                panel.style.boxShadow = 'none';
                panel.style.backdropFilter = 'none';
                const playCard = document.getElementById('mainui-play');
                if (playCard && playCard.parentNode) {
                    playCard.parentNode.insertBefore(panel, playCard.nextSibling);
                } else {
                    container.appendChild(panel);
                }
            } else {
                container.appendChild(panel);
            }
        } else {
            // Fallback: fixed on body
            panel.style.cssText = baseStyle + `
                position: fixed; top: 8px; right: 8px;
            `;
            if (!document.body) return;
            document.body.appendChild(panel);
        }

        panel.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <div style="color:#a855f7; font-weight:700; font-size:13px;">
                    ⚡ IO Toolkit v2.4
                    <span style="color:#475569; font-weight:400; font-size:10px;"> by Expanding Land</span>
                </div>
                <button id="io-panel-close" style="
                    background:none; border:none; color:#ef4444; font-size:16px;
                    cursor:pointer; padding:0 0 0 8px; line-height:1;
                " title="Close panel">✕</button>
            </div>
            <div style="color:#475569; margin-bottom:4px;">── Macros ──</div>
            <div><span data-io-action="rapid" style="color:#6366f1">[E]</span> Rapid Eject: <span id="io-re" style="color:#94a3b8">hold</span></div>
            <div><span data-io-action="quad" style="color:#6366f1">[T]</span> Quad Split (4×)</div>
            <div><span data-io-action="freeze" style="color:#6366f1">[S]</span> Freeze Cell: <span id="io-fc" style="color:#ef4444">OFF</span></div>
            <div><span data-io-action="respawn" style="color:#6366f1">[R]</span> Auto-Respawn: <span id="io-ar" style="color:#ef4444">OFF</span></div>
            <div><span data-io-action="fps" style="color:#6366f1">[F]</span> FPS Counter: <span id="io-fp" style="color:#22c55e">ON</span></div>
            <div style="color:#475569; margin:4px 0;">── Nickname ──</div>
            <div><span data-io-action="fill" style="color:#6366f1">[Ctrl+\`]</span> Fill name</div>
            <div><span data-io-action="set" style="color:#6366f1">[Ctrl+Shift+\`]</span> Set name</div>
            <div style="color:#475569; margin:4px 0;">── Other ──</div>
            <div><span data-io-action="panel" style="color:#6366f1">[H]</span> Hide/Show Panel</div>
            <div style="margin-top:8px; display:flex; gap:6px;">
                <a href="https://www.mediafire.com/file/gc6nuy6j6z1o8ou/ExpandingLand-Bots.exe/file" target="_blank" style="
                    display:block; text-align:center; padding:6px 0; border-radius:8px;
                    background: linear-gradient(135deg, #22c55e, #16a34a);
                    color:#fff; text-decoration:none; font-weight:700; font-size:11px;
                    width:48%;
                ">🤖 50 EL Bots</a>
                <a href="https://expanding.land/" target="_blank" style="
                    display:block; text-align:center; padding:6px 0; border-radius:8px;
                    background: linear-gradient(135deg, #6366f1, #a855f7);
                    color:#fff; text-decoration:none; font-weight:700; font-size:11px;
                    width:48%;
                ">🎮 Play EL</a>
            </div>
            <div style="display:flex; gap:6px; justify-content:center;">
                <a href="https://www.legendmod.ml/" target="_blank" style="color:#a855f7; font-size:10px;">⚙️ Legend Mod</a>
                <span style="color:#334155;">|</span>
                <a href="https://discord.com/invite/JUfpR9k" target="_blank" style="color:#6366f1; font-size:10px;">💬 Discord</a>
                <span style="color:#334155;">|</span>
                <a href="https://help.expanding.land/guide.html" target="_blank" style="color:#22c55e; font-size:10px;">📖 Guide</a>
            </div>
        `;

        ioBindingEditor(panel);
        // Keep a visible way to reopen the panel even if its key is unbound.
        if (!document.getElementById('io-panel-show') && document.body) {
            const show = document.createElement('button');
            show.type = 'button'; show.id = 'io-panel-show'; show.textContent = 'IO';
            show.title = 'Open IO Toolkit controls';
            show.style.cssText = 'display:none;position:fixed;top:8px;right:8px;z-index:999998;';
            document.body.appendChild(show);
            show.addEventListener('click',() => {
                panelVisible = true; panel.style.display = ''; show.style.display = 'none';
            });
        }
        // Close button handler
        const closeBtn = panel.querySelector('#io-panel-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', function() {
                panel.style.display = 'none';
                panelVisible = false;
                const show = document.getElementById('io-panel-show');
                if (show) show.style.display = 'block';
            });
        }
    }

    function updatePanel(): void {
        const u = (id: string, on: boolean): void => {
            const el = document.getElementById(id);
            if (el) { el.textContent = on ? 'ON' : 'OFF'; el.style.color = on ? '#22c55e' : '#ef4444'; }
        };
        u('io-fc', frozen);
        u('io-ar', autoRespawn);
        u('io-fp', showFPS);
    }

    // ── Keyboard Handler ──
    let keysHeld: Record<string,boolean> = {};
    let rapidHeld = '';
    function releaseToolkitInputs(): void {
        keysHeld = {}; rapidHeld = '';
        stopRapidEject(); stopQuadSplit();
    }
    const onElVisibilityChange = function(): void {
        if (document.hidden) {
            releaseToolkitInputs(); stopFPSLoop();
        } else {
            lastFpsTime = performance.now(); frames = 0;
            if (showFPS) startFPSLoop();
        }
    };
    const onElKeyDown = function(e: KeyboardEvent): void {
        /* Only real key presses, and never alongside the primary Legend Mod. */
        if (ioFullModActive() || e.isTrusted === false) {
            if (ioFullModActive()) releaseToolkitInputs();
            return;
        }
        const target = e.target as HTMLElement | null;
        if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
        const key = ioEventKey(e), held = e.code || key;
        if (!key || e.repeat || keysHeld[held]) return;
        const action = Object.keys(ioKeys).find(id => ioKeys[id] === key);
        if (!action) return;
        keysHeld[held] = true; e.preventDefault();
        switch(action) {
            case 'fill': fillNickname(); break;
            case 'set': {
                const name = prompt('Set IO nickname (saved across all games):');
                if (name !== null) { saveName(name); fillNickname(); }
                break;
            }
            case 'rapid': rapidHeld = held; startRapidEject(); break;
            case 'quad': quadSplit(); break;
            case 'freeze': toggleFreeze(); break;
            case 'respawn': toggleAutoRespawn(); break;
            case 'fps': showFPS = !showFPS; syncFPSDisplay(); updatePanel(); break;
            case 'panel': {
                panelVisible = !panelVisible;
                const p = document.getElementById('io-panel'), show = document.getElementById('io-panel-show');
                if (p) p.style.display = panelVisible ? '' : 'none';
                if (show) show.style.display = panelVisible ? 'none' : 'block';
                break;
            }
        }
    };
    const onElKeyUp = function(e: KeyboardEvent): void {
        const held = e.code || ioEventKey(e);
        delete keysHeld[held];
        if (rapidHeld && rapidHeld === held) { rapidHeld = ''; stopRapidEject(); }
    };
    window.addEventListener('blur', releaseToolkitInputs);
    document.addEventListener('visibilitychange', onElVisibilityChange);
    document.addEventListener('keydown', onElKeyDown);
    document.addEventListener('keyup', onElKeyUp);

    // ── Quit protection (owned listener, never overwrites window.onbeforeunload) ──
    const elBeforeUnload = function(ev: BeforeUnloadEvent): string {
        ev.preventDefault();
        ev.returnValue = 'Leave game?';
        return 'Leave game?';
    };
    window.addEventListener('beforeunload', elBeforeUnload);

    // ── Agar.io Free Coin Collector ──
    let coinCollectHandler: (() => void) | null = null;
    let coinCollectInterval: ReturnType<typeof setInterval> | null = null;
    let coinCollectInitTimer: ReturnType<typeof setTimeout> | null = null;
    function stopCoinCollector(): void {
        if (coinCollectHandler) {
            window.removeEventListener('login', coinCollectHandler);
            window.removeEventListener('free_coins_timer', coinCollectHandler);
            coinCollectHandler = null;
        }
        if (coinCollectInterval) { clearInterval(coinCollectInterval); coinCollectInterval = null; }
        if (coinCollectInitTimer) { clearTimeout(coinCollectInitTimer); coinCollectInitTimer = null; }
    }
    function startCoinCollector(): void {
        stopCoinCollector();
        const collectCoins = (): void => {
            const app = window.agarApp as { API?: LmAddonAgarAppApi } | undefined;
            if (app && app.API) {
                try {
                    app.API.getFreeCoins();
                    app.API.closeTopView();
                    console.log('[IO Toolkit] 🪙 Free coins collected');
                } catch(e) {}
            }
        };
        coinCollectHandler = collectCoins;
        window.addEventListener('login', collectCoins);
        window.addEventListener('free_coins_timer', collectCoins);
        coinCollectInterval = setInterval(collectCoins, 60000);
        // Try immediately in case already logged in
        coinCollectInitTimer = setTimeout(() => {
            coinCollectInitTimer = null;
            collectCoins();
        }, 5000);
    }

    let discordSipTimer: ReturnType<typeof setTimeout> | null = null;
    let bootPanelTimer: ReturnType<typeof setTimeout> | null = null;
    let bootNickTimer: ReturnType<typeof setTimeout> | null = null;

    // ── Agar.io Discord SIP Poster ──
    // Posts server IP link to Discord webhooks (original by σмg ι ℓσνє уσυ!, published by Jimboy3100)
    function startDiscordSIP(): void {
        let generalChannel = localStorage.getItem('discwebhook1') || '';
        let serverChannel = localStorage.getItem('discwebhook2') || '';

        /* The server token of an agar.io game socket, by the rule of Legend Mod's server token
         * (createServerToken in LMexpress/engine/core/app/app-server-session.js): official servers are
         * wss://web-arenas-live-v25-0.agario.miniclippt.com/<region>/<a-b-c-d>, older ones *.agar.io. */
        const SIP_REGIONS = ['us-east-1', 'sa-east-1', 'eu-west-2', 'eu-central-1', 'ap-northeast-1', 'ap-southeast-1',
            'us-east-2', 'us-west-1', 'us-west-2', 'af-south-1', 'ap-east-1'];
        const SIP_RANGES = [10, 255, 255, 255, 255];
        function sipToken(ws?: unknown): string {
            var wsUrl = String(ws || '');
            let m = wsUrl.match(/web-arenas-live-v25-0\.agario\.miniclippt\.com\/(.+)\/(\d+-\d+-\d+-\d+)/);
            if (m) {
                const r = SIP_REGIONS.indexOf(m[1]);
                if (r < 0) return 'wss://web-arenas-live-v25-0.agario.miniclippt.com/' + m[1] + '/' + m[2];
                const ip = [r].concat(m[2].split('-').map(function(n) { return parseInt(n, 10); }));
                let result = 0;
                for (let i = 0; i < ip.length; i++) {
                    let temp = 1;
                    for (let j = 0; j < i; j++) temp *= SIP_RANGES[j] + 2;
                    result += Math.floor((ip[i] / SIP_RANGES[i]) * (SIP_RANGES[i] + 1) + 0.5) * temp;
                }
                return result.toString(36).padStart(7, '0');
            }
            if (wsUrl.indexOf('agario.miniclippt.com') > -1) return wsUrl.split('/')[3] || '';
            m = /[^:\/]+\.agar\.io/.exec(wsUrl);
            return m ? m[0] : '';
        }

        function isGameSocketUrl(raw: unknown): boolean {
            try {
                const u = new URL(String(raw || ''));
                if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return false;
                return /(^|\.)(agar\.io|agario\.miniclippt\.com)$/i.test(u.hostname);
            } catch (_e) {
                return false;
            }
        }
        function normalizeWebhook(raw: unknown): string | null {
            const s = String(raw || '').trim();
            const m = /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)(\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+)\/?$/i.exec(s);
            return m ? ('https://' + m[1].toLowerCase() + m[2]) : null;
        }
        function safeHttpUrl(val: unknown): string | null {
            try {
                const u = new URL(String(val || '').trim());
                return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
            } catch (_e) { return null; }
        }

        // Intercept WebSocket to capture the server link idempotently while preserving native semantics
        /* one hook per page: the marker lives on window, not only on the outermost send, so a second
         * copy of the toolkit sees it even when another script wrapped send after it, and reads the
         * same captured link instead of stacking a second wrapper (#133 B4) */
        const wsWrapSym = Symbol.for('lmElToolkitWsSendWrapped');
        const winSyms = window as unknown as Record<symbol, { link: string; installed: boolean } | undefined>;
        const wsShared = winSyms[wsWrapSym] || (winSyms[wsWrapSym] = { link: '', installed: false });
        if (!wsShared.installed && !(WebSocket.prototype.send as unknown as Record<symbol, unknown>)[wsWrapSym]) {
            wsShared.installed = true;
            const origSend = WebSocket.prototype.send;
            const wrappedSend = function(this: WebSocket, _data: string | ArrayBufferLike | Blob | ArrayBufferView): unknown {
                const res = origSend.apply(this, arguments as unknown as [string | ArrayBufferLike | Blob | ArrayBufferView]);
                try {
                    if (this && isGameSocketUrl(this.url)) {
                        const token = sipToken(this.url);
                        if (token) wsShared.link = 'https://agar.io/?sip=' + encodeURIComponent(token);
                    }
                } catch (_e) {}
                return res;
            };
            (wrappedSend as unknown as Record<symbol, unknown>)[wsWrapSym] = true;
            WebSocket.prototype.send = wrappedSend as unknown as typeof WebSocket.prototype.send;
        }

        function showDiscordNotification(kind: 'ok' | 'warn' | 'err', msg: string): void {
            const prev = document.getElementById('io-discord-notif');
            if (prev) prev.remove();
            const div = document.createElement('div');
            div.id = 'io-discord-notif';
            const bg = kind === 'err' ? 'rgba(180,0,0,0.9)' : kind === 'warn' ? 'rgba(180,110,0,0.9)' : 'rgba(88,101,242,0.9)';
            Object.assign(div.style, {
                position: 'fixed', bottom: '100px', right: '20px', zIndex: '999999',
                background: bg, color: '#fff', padding: '10px 18px',
                borderRadius: '8px', fontWeight: 'bold', fontSize: '13px',
                fontFamily: 'Segoe UI, Arial, sans-serif',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
            });
            if (!document.body) return;
            div.textContent = msg;
            document.body.appendChild(div);
            setTimeout(() => div.remove(), 3000);
        }

        function deliverWebhook(webhookUrl: string, bodyStr: string, cb: (ok: boolean) => void): void {
            let settled = false;
            const done = (ok: boolean): void => {
                if (settled) return;
                settled = true;
                cb(ok);
            };
            if (typeof GM_xmlhttpRequest === 'function') {
                try {
                    GM_xmlhttpRequest({
                        method: 'POST',
                        url: webhookUrl,
                        headers: { 'Content-Type': 'application/json' },
                        data: bodyStr,
                        timeout: 10000,
                        onload: res => done(res.status === 200 || res.status === 204),
                        onerror: () => done(false),
                        ontimeout: () => done(false)
                    });
                    return;
                } catch (_e) {}
            }
            try {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', webhookUrl, true);
                xhr.setRequestHeader('Content-type', 'application/json');
                xhr.timeout = 10000;
                xhr.onload = () => done(xhr.status === 200 || xhr.status === 204);
                xhr.onerror = () => done(false);
                xhr.ontimeout = () => done(false);
                xhr.send(bodyStr);
            } catch(_e) {
                done(false);
            }
        }

        function buildPayload(): string | null {
            const lmWs = (window as unknown as { legendmod?: { ws?: string } }).legendmod?.ws;
            let activeLink = wsShared.link;
            if (!activeLink && lmWs) {
                const tok = sipToken(lmWs);
                if (tok) activeLink = 'https://agar.io/?sip=' + encodeURIComponent(tok);
            }
            if (!activeLink) return null;

            const sharePass = safeLsGet('lmDiscordSharePass') !== '0';
            const nickEl = document.getElementById('nick') as HTMLInputElement | null;
            const nick = (nickEl ? String(nickEl.value || '') : '').trim() || 'Player';
            const skinEl = document.getElementById('skin') as HTMLInputElement | null;
            const skin = safeHttpUrl(skinEl ? skinEl.value : '');
            const tagEl = document.getElementById('clantag') as HTMLInputElement | null;
            const tag = sharePass && tagEl ? String(tagEl.value || '').trim() : '';
            const link = tag ? activeLink + '&?pass=' + encodeURIComponent(tag) : activeLink;
            const regionEl = document.getElementById('region') as HTMLSelectElement | null;
            const modeEl = document.getElementById('gamemode') as HTMLSelectElement | null;
            const regVal = regionEl ? String(regionEl.value || '').trim() : '';
            const modeVal = modeEl ? String(modeEl.value || '').trim() : '';
            const regmod = (regVal && modeVal) ? (regVal + ' / ' + modeVal) : (regVal || modeVal);
            const profilePic = document.querySelector('.agario-profile-picture');
            const avatar = safeHttpUrl(profilePic ? profilePic.getAttribute('src') : '');

            const fields: Array<{ name: string; value: string; inline: boolean }> = [];
            if (tag) fields.push({ name: 'Tag / Password', value: tag.slice(0, 1024), inline: true });
            if (regmod) fields.push({ name: 'Region / Mode', value: regmod.slice(0, 1024), inline: true });

            const author: Record<string, string> = { name: nick.slice(0, 256), url: link };
            if (avatar) author['icon_url'] = avatar;

            const embed: Record<string, unknown> = {
                author,
                title: tag ? link.slice(0, 256) : 'Join my agario server',
                url: link,
                color: 15258703,
                footer: { text: '• Discord webhook by IO Toolkit / Expanding Land' }
            };
            if (fields.length) embed['fields'] = fields;
            if (skin) embed['thumbnail'] = { url: skin };

            return JSON.stringify({
                allowed_mentions: { parse: [] },
                embeds: [embed]
            });
        }

        // Inject button after game UI loads
        if (discordSipTimer) clearTimeout(discordSipTimer);
        discordSipTimer = setTimeout(function() {
            discordSipTimer = null;
            const msgOne = (window as unknown as { messageone?: unknown }).messageone;
            if (msgOne === '0' || msgOne === '1') {
                generalChannel = safeLsGet('discwebhook1') || generalChannel;
                serverChannel = safeLsGet('discwebhook2') || serverChannel;
            }
            if (document.getElementById('io-discord-btn-wrap')) return;

            const wrapper = document.createElement('div');
            wrapper.id = 'io-discord-btn-wrap';
            Object.assign(wrapper.style, {
                backgroundColor: '#fff', borderRadius: '10px',
                margin: '5px 0', padding: '12px 16px', width: '325px',
                boxSizing: 'border-box', textAlign: 'center'
            });

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = '💬 Post Server IP to Discord';
            btn.className = 'btn btn-primary';
            Object.assign(btn.style, {
                width: '100%', padding: '10px 12px',
                backgroundColor: '#5865F2', borderColor: '#5865F2',
                color: '#fff', fontWeight: '700', fontSize: '14px',
                borderRadius: '6px', cursor: 'pointer', border: 'none',
                lineHeight: '1.4'
            });
            btn.addEventListener('mouseover', () => btn.style.backgroundColor = '#4752C4');
            btn.addEventListener('mouseout', () => btn.style.backgroundColor = '#5865F2');
            btn.addEventListener('click', function() {
                let nServer = normalizeWebhook(serverChannel);
                let nGeneral = normalizeWebhook(generalChannel);
                if (!nServer && !nGeneral) {
                    const wh = prompt('Enter your HTTPS Discord webhook URL:');
                    const normWh = normalizeWebhook(wh);
                    if (normWh) {
                        generalChannel = normWh;
                        safeLsSet('discwebhook1', normWh);
                        nGeneral = normWh;
                    } else {
                        if (wh) showDiscordNotification('warn', 'Invalid Discord webhook URL (must be https://discord.com/api/webhooks/...).');
                        return;
                    }
                }
                const targets: string[] = [];
                if (nServer) targets.push(nServer);
                if (nGeneral && targets.indexOf(nGeneral) === -1) targets.push(nGeneral);
                const payload = buildPayload();
                if (!payload) {
                    showDiscordNotification('err', 'Join an Agar.io server before posting.');
                    return;
                }
                let remaining = targets.length;
                let okCount = 0;
                targets.forEach(t => {
                    deliverWebhook(t, payload, ok => {
                        if (ok) okCount++;
                        remaining--;
                        if (remaining === 0) {
                            if (okCount === targets.length) showDiscordNotification('ok', '✅ Server IP sent to Discord!');
                            else if (okCount > 0) showDiscordNotification('warn', '⚠️ Sent to ' + okCount + '/' + targets.length + ' webhooks.');
                            else showDiscordNotification('err', '❌ Failed to deliver Discord webhook.');
                        }
                    });
                });
            });

            wrapper.appendChild(btn);

            // Insert below the play card in the grid column
            const playCard = document.getElementById('mainui-play');
            if (playCard && playCard.parentNode) {
                playCard.parentNode.insertBefore(wrapper, playCard.nextSibling);
            } else if (document.body) {
                document.body.appendChild(wrapper);
            }

            console.log('[IO Toolkit] ✓ Discord SIP poster ready');
        }, 4000);
    }

    // ── Init (works whether injected before or after DOMContentLoaded) ──
    let elInitialized = false;
    function bootToolkit(): void {
        if (elInitialized || !document.body) return;
        elInitialized = true;
        createFPSOverlay();
        bootPanelTimer = setTimeout(() => { bootPanelTimer = null; createPanel(); }, 800);
        startFPSLoop();

        bootNickTimer = setTimeout(() => { bootNickTimer = null; fillNickname(); }, 2000);

        if (host.includes('agar.io')) {
            startSkinObserver();
            startCoinCollector();
            startDiscordSIP();
        }

        console.log('[IO Toolkit v2.3] Loaded — by Expanding Land');
        console.log('[IO Toolkit] Press H to toggle panel, Ctrl+` to fill name');
    }
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', bootToolkit, { once: true });
    } else {
        bootToolkit();
    }
    window.addEventListener('pagehide', function(ev: PageTransitionEvent) {
        releaseToolkitInputs();
        stopFPSLoop();
        if (freezeLoop) { clearInterval(freezeLoop); freezeLoop = null; }
        frozen = false;
        if (respawnLoop) { clearInterval(respawnLoop); respawnLoop = null; }
        autoRespawn = false;
        if (!ev.persisted) {
            if (bootPanelTimer) { clearTimeout(bootPanelTimer); bootPanelTimer = null; }
            if (bootNickTimer) { clearTimeout(bootNickTimer); bootNickTimer = null; }
            if (discordSipTimer) { clearTimeout(discordSipTimer); discordSipTimer = null; }
            stopCoinCollector();
            if (skinObserver) { skinObserver.disconnect(); skinObserver = null; }
            window.removeEventListener('blur', releaseToolkitInputs);
            document.removeEventListener('visibilitychange', onElVisibilityChange);
            document.removeEventListener('keydown', onElKeyDown);
            document.removeEventListener('keyup', onElKeyUp);
            window.removeEventListener('beforeunload', elBeforeUnload);
            removeSkinUploader();
        }
    });

    // ═══════════════════════════════════════════════════════
    //  CUSTOM SKIN IMAGE UPLOADER (agar.io only)
    //  Detects skin editor canvas, injects image upload UI.
    //  Supports: URL input, file upload, drag & drop.
    //  Original concept by New Jack 🕹️
    // ═══════════════════════════════════════════════════════

    const skinCfg = {
        containerWidth: '400px',
        maxPreviewSize: 180,
        dropZoneHeight: '120px',
        colors: {
            green: '#54c800', blue: '#0078fa',
            yellow: '#ffcc00', background: 'rgb(255,255,255)', text: '#000'
        }
    };

    let skinObserver: MutationObserver | null = null;
    let skinDragCleanup: (() => void) | null = null;
    let skinSessionGen = 0;
    let skinSelectGen = 0;
    let skinOwnerCanvas: HTMLCanvasElement | null = null;
    let skinPendingInitTimer: ReturnType<typeof setTimeout> | null = null;
    let skinPendingRemoveTimer: ReturnType<typeof setTimeout> | null = null;

    function cancelSkinTimers(): void {
        if (skinPendingInitTimer) { clearTimeout(skinPendingInitTimer); skinPendingInitTimer = null; }
        if (skinPendingRemoveTimer) { clearTimeout(skinPendingRemoveTimer); skinPendingRemoveTimer = null; }
    }
    function scheduleSkinInit(): void {
        if (skinPendingRemoveTimer) { clearTimeout(skinPendingRemoveTimer); skinPendingRemoveTimer = null; }
        if (skinPendingInitTimer) return;
        skinPendingInitTimer = setTimeout(() => {
            skinPendingInitTimer = null;
            initSkinUploader();
        }, 100);
    }

    function startSkinObserver(): void {
        if (skinObserver) {
            skinObserver.disconnect();
            skinObserver = null;
        }
        if (document.getElementById('skin-editor-canvas')) {
            initSkinUploader();
        }
        const obs = new MutationObserver(() => {
            const liveCanvas = document.getElementById('skin-editor-canvas') as HTMLCanvasElement | null;
            if (liveCanvas && liveCanvas.isConnected) {
                if (liveCanvas !== skinOwnerCanvas || !document.getElementById('lm-skin-uploader')) {
                    if (skinOwnerCanvas && liveCanvas !== skinOwnerCanvas) removeSkinUploader();
                    scheduleSkinInit();
                } else if (skinPendingRemoveTimer) {
                    clearTimeout(skinPendingRemoveTimer);
                    skinPendingRemoveTimer = null;
                }
            } else if (document.getElementById('lm-skin-uploader') || skinPendingInitTimer) {
                if (!skinPendingRemoveTimer) {
                    skinPendingRemoveTimer = setTimeout(() => {
                        skinPendingRemoveTimer = null;
                        if (!document.getElementById('skin-editor-canvas')) removeSkinUploader();
                    }, 100);
                }
            }
        });
        if (document.body) {
            skinObserver = obs;
            obs.observe(document.body, { childList: true, subtree: true });
        }
    }

    function initSkinUploader(): void {
        const canvas = document.getElementById('skin-editor-canvas') as HTMLCanvasElement | null;
        if (!canvas || !canvas.isConnected || !document.body) return;
        if (skinOwnerCanvas === canvas && document.getElementById('lm-skin-uploader')) return;
        if (document.getElementById('lm-skin-uploader')) removeSkinUploader();
        skinSessionGen++;
        skinOwnerCanvas = canvas;
        const container = buildSkinUI();
        document.body.appendChild(container);
        const rect = canvas.getBoundingClientRect();
        container.style.top = rect.top + 'px';
        container.style.right = '20px';
        container.style.left = 'auto';
        console.log('[IO Toolkit] ✓ Skin image uploader injected');
    }

    function removeSkinUploader(): void {
        skinSessionGen++;
        skinSelectGen++;
        skinOwnerCanvas = null;
        if (skinDragCleanup) { skinDragCleanup(); skinDragCleanup = null; }
        cancelSkinTimers();
        const el = document.getElementById('lm-skin-uploader');
        if (el) el.remove();
    }

    function buildSkinUI(): HTMLDivElement {
        const C = skinCfg.colors;
        const container = document.createElement('div');
        container.id = 'lm-skin-uploader';
        Object.assign(container.style, {
            position: 'absolute', right: '50px', top: '70px',
            width: skinCfg.containerWidth, padding: '15px',
            backgroundColor: C.background, color: C.text,
            borderRadius: '8px', boxSizing: 'border-box', zIndex: '9999',
            boxShadow: '0 0 15px rgba(0,0,0,0.5)',
            fontFamily: 'Ubuntu, Arial, sans-serif',
            border: '2px solid ' + C.green
        });

        // Header
        const header = document.createElement('div');
        Object.assign(header.style, {
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            marginBottom: '15px', borderBottom: '1px solid ' + C.green, paddingBottom: '8px'
        });
        const title = document.createElement('h3');
        title.textContent = '🎨 Skin Image Upload';
        Object.assign(title.style, { margin: '0', color: C.blue, fontSize: '20px', fontWeight: 'bold' });

        const toggleBtn = document.createElement('button');
        toggleBtn.textContent = '−';
        Object.assign(toggleBtn.style, {
            backgroundColor: C.green, border: 'none', color: '#fff', fontSize: '18px',
            cursor: 'pointer', width: '24px', height: '24px', display: 'flex',
            justifyContent: 'center', alignItems: 'center', borderRadius: '4px'
        });

        const content = document.createElement('div');
        content.id = 'lm-skin-content';
        toggleBtn.addEventListener('click', () => {
            const hidden = content.style.display === 'none';
            content.style.display = hidden ? 'block' : 'none';
            toggleBtn.textContent = hidden ? '−' : '+';
        });

        header.appendChild(title);
        header.appendChild(toggleBtn);
        container.appendChild(header);
        container.appendChild(content);

        // URL input row
        const urlRow = document.createElement('div');
        Object.assign(urlRow.style, { marginBottom: '12px', display: 'flex' });
        const urlInput = document.createElement('input');
        urlInput.type = 'text';
        urlInput.placeholder = 'Enter image URL... (ibb.co works best)';
        Object.assign(urlInput.style, {
            flex: '1', padding: '10px', border: '1px solid #444',
            backgroundColor: 'rgba(135,135,135,0.3)', color: '#000',
            borderRadius: '4px', marginRight: '5px', fontSize: '14px'
        });
        const urlBtn = document.createElement('button');
        urlBtn.textContent = 'Load';
        Object.assign(urlBtn.style, {
            padding: '10px', backgroundColor: C.green, color: '#000',
            border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold'
        });
        urlRow.appendChild(urlInput);
        urlRow.appendChild(urlBtn);
        content.appendChild(urlRow);

        // File upload button
        const fileInput = document.createElement('input');
        fileInput.type = 'file'; fileInput.accept = 'image/*';
        fileInput.style.display = 'none';
        const fileBtn = document.createElement('button');
        fileBtn.textContent = '📁 Upload From Computer';
        Object.assign(fileBtn.style, {
            width: '100%', padding: '10px', backgroundColor: C.blue,
            color: '#fff', border: 'none', borderRadius: '4px',
            cursor: 'pointer', fontWeight: 'bold', marginBottom: '12px'
        });
        content.appendChild(fileInput);
        content.appendChild(fileBtn);

        // Drop zone
        const dropZone = document.createElement('div');
        Object.assign(dropZone.style, {
            height: skinCfg.dropZoneHeight, border: '2px dashed ' + C.yellow,
            borderRadius: '4px', display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', color: '#999',
            marginBottom: '12px', fontSize: '14px', backgroundColor: 'rgba(255,255,255,0.5)'
        });
        dropZone.innerHTML = '<div style="font-size:24px;margin-bottom:6px;">⬇️</div>Drag & Drop Image Here';
        content.appendChild(dropZone);

        // Preview
        const previewWrap = document.createElement('div');
        Object.assign(previewWrap.style, {
            textAlign: 'center', marginTop: '12px', display: 'none',
            backgroundColor: 'rgba(255,255,255,0.1)', padding: '10px', borderRadius: '4px'
        });
        const previewLabel = document.createElement('div');
        previewLabel.textContent = 'Preview:';
        Object.assign(previewLabel.style, { marginBottom: '8px', color: C.yellow, fontSize: '14px', fontWeight: 'bold' });
        const previewImg = document.createElement('img');
        previewImg.id = 'lm-skin-preview';
        Object.assign(previewImg.style, {
            maxWidth: '100%', maxHeight: skinCfg.maxPreviewSize + 'px',
            border: '1px solid #444', borderRadius: '50%'
        });
        previewWrap.appendChild(previewLabel);
        previewWrap.appendChild(previewImg);
        content.appendChild(previewWrap);

        // Tips
        const tips = document.createElement('div');
        Object.assign(tips.style, {
            fontSize: '12px', color: '#555', marginTop: '12px', lineHeight: '1.5',
            padding: '8px', backgroundColor: 'rgba(0,0,0,0.05)', borderRadius: '4px',
            borderLeft: '3px solid ' + C.yellow
        });
        tips.innerHTML = `
            <b style="color:${C.blue}">Tips:</b><br>
            • If image doesn't appear clearly, try <a href="https://picwish.com/unblur-image-portrait" target="_blank" style="color:${C.blue};">unblurring it on PicWish</a><br>
            • Use <a href="https://crop-circle.imageonline.co/" target="_blank" style="color:${C.blue};">Crop Circle Tool</a> for best results<br>
            • Simple designs with few colors work best<br>
            • The image will be centered and scaled to fit
        `;
        content.appendChild(tips);

        // ── Events ──
        urlInput.addEventListener('keypress', e => { if (e.key === 'Enter') loadSkinUrl(urlInput.value); });
        urlBtn.addEventListener('click', () => loadSkinUrl(urlInput.value));
        fileBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
            const file = fileInput.files && fileInput.files[0];
            fileInput.value = '';
            if (file) handleSkinFile(file);
        });
        dropZone.addEventListener('dragover', e => {
            e.preventDefault();
            dropZone.style.borderColor = C.green;
            dropZone.style.backgroundColor = 'rgba(84,200,0,0.1)';
        });
        dropZone.addEventListener('dragleave', () => {
            dropZone.style.borderColor = C.yellow;
            dropZone.style.backgroundColor = 'rgba(255,255,255,0.5)';
        });
        dropZone.addEventListener('drop', e => {
            e.preventDefault();
            dropZone.style.borderColor = C.yellow;
            dropZone.style.backgroundColor = 'rgba(255,255,255,0.5)';
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleSkinFile(e.dataTransfer.files[0]);
        });

        // Hover effects
        [fileBtn, urlBtn].forEach(btn => {
            btn.addEventListener('mouseover', () => btn.style.opacity = '0.85');
            btn.addEventListener('mouseout', () => btn.style.opacity = '1');
        });

        // Draggable
        makeSkinDraggable(container, header);
        return container;
    }

    function loadSkinUrl(url: string): void {
        const trimmed = String(url || '').trim();
        if (!trimmed || !/^https?:\/\/.+\..+/i.test(trimmed)) { alert('Please enter a valid URL'); return; }
        const selGen = ++skinSelectGen;
        const sessGen = skinSessionGen;
        const targetCanvas = skinOwnerCanvas || (document.getElementById('skin-editor-canvas') as HTMLCanvasElement | null);
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
            if (!drawSkinToCanvas(img, targetCanvas, sessGen)) return;
            showSkinPreview(img.src);
        };
        img.onerror = () => {
            if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
            alert('Error loading image. URL may be invalid or CORS-blocked.');
        };
        img.src = trimmed;
    }

    function handleSkinFile(file: File): void {
        if (!file || !file.type.startsWith('image/')) { alert('Please select a valid image file'); return; }
        if (file.size > 15 * 1024 * 1024) { alert('Image file is too large (max 15 MiB).'); return; }
        const selGen = ++skinSelectGen;
        const sessGen = skinSessionGen;
        const targetCanvas = skinOwnerCanvas || (document.getElementById('skin-editor-canvas') as HTMLCanvasElement | null);
        const reader = new FileReader();
        reader.onerror = () => {
            if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
            alert('Failed to read image file.');
        };
        reader.onload = e => {
            if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
            const result = e.target ? e.target.result : null;
            if (typeof result !== 'string') return;
            const img = new Image();
            img.onerror = () => {
                if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
                alert('Image decode failed.');
            };
            img.onload = () => {
                if (selGen !== skinSelectGen || sessGen !== skinSessionGen) return;
                if (!drawSkinToCanvas(img, targetCanvas, sessGen)) return;
                showSkinPreview(result);
            };
            img.src = result;
        };
        reader.readAsDataURL(file);
    }

    function showSkinPreview(src: string): void {
        const preview = document.getElementById('lm-skin-preview') as HTMLImageElement | null;
        if (!preview || !preview.isConnected) return;
        preview.src = src;
        if (preview.parentElement) preview.parentElement.style.display = 'block';
    }

    function drawSkinToCanvas(img: HTMLImageElement, targetCanvas?: HTMLCanvasElement | null, sessGen?: number): boolean {
        if (typeof sessGen === 'number' && sessGen !== skinSessionGen) return false;
        const canvas = (targetCanvas || document.getElementById('skin-editor-canvas')) as HTMLCanvasElement | null;
        if (!canvas || !canvas.isConnected || (skinOwnerCanvas && canvas !== skinOwnerCanvas)) {
            return false;
        }
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!(Number.isFinite(iw) && iw > 0 && iw <= 4096 && Number.isFinite(ih) && ih > 0 && ih <= 4096)) {
            alert('Invalid image dimensions.');
            return false;
        }
        const cw = canvas.width, ch = canvas.height;
        if (!(Number.isFinite(cw) && cw > 0 && Number.isFinite(ch) && ch > 0)) return false;
        const stage = document.createElement('canvas');
        stage.width = cw;
        stage.height = ch;
        const stageCtx = stage.getContext('2d');
        if (!stageCtx) return false;
        const scale = Math.min(cw / iw, ch / ih);
        const w = iw * scale, h = ih * scale;
        const x = (cw - w) / 2, y = (ch - h) / 2;
        try {
            stageCtx.drawImage(img, x, y, w, h);
        } catch (_e) {
            alert('Failed to draw image to skin editor.');
            return false;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) { console.error('[IO Toolkit] Skin editor 2D context unavailable'); return false; }
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(stage, 0, 0);
        canvas.dispatchEvent(new Event('change', { bubbles: true }));
        try { if (window.drawApp && typeof window.drawApp.render === 'function') window.drawApp.render(true); } catch(e) {}
        return true;
    }

    function makeSkinDraggable(el: HTMLElement, handle: HTMLElement): void {
        let x2 = 0, y2 = 0;
        handle.style.cursor = 'move';
        handle.addEventListener('mousedown', e => {
            e.preventDefault();
            if (skinDragCleanup) skinDragCleanup();
            x2 = e.clientX; y2 = e.clientY;
            const onMove = (ev: MouseEvent): void => {
                ev.preventDefault();
                el.style.top = (el.offsetTop - (y2 - ev.clientY)) + 'px';
                el.style.left = (el.offsetLeft - (x2 - ev.clientX)) + 'px';
                el.style.right = 'auto';
                x2 = ev.clientX; y2 = ev.clientY;
            };
            const stopDrag = (): void => {
                document.removeEventListener('mouseup', stopDrag);
                document.removeEventListener('mousemove', onMove);
                window.removeEventListener('blur', stopDrag);
                if (skinDragCleanup === stopDrag) skinDragCleanup = null;
            };
            skinDragCleanup = stopDrag;
            document.addEventListener('mouseup', stopDrag);
            document.addEventListener('mousemove', onMove);
            window.addEventListener('blur', stopDrag);
        });
    }

})();
