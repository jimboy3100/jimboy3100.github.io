// ==UserScript==
// @name         Free Agar.io Bots (Vanilla Version) - THESE BOTS ARE REAL
// @namespace    Free and Real agario bots
// @version      1.0.7
// @description  Free and Real open source agario bots (tags: ogario, legend mod, vanilla, free bots, unlimited, hacks, infinity, agar.io, cheat, miniclip, agar)
// @author       Nel, Jimboy3100
// @grant        none
// @run-at       document-start
// @match        *://agar.io/*
// ==/UserScript==

(function () {
    interface VanillaHotkey {
        text: string;
        key: string;
        keycode: number;
    }
    interface VanillaSetting {
        text: string;
        type: string;
        value: boolean;
    }
    interface VanillaOptions {
        settings: Record<string, VanillaSetting>;
        hotkeys: Record<string, VanillaHotkey>;
    }
    /* the page window as this script uses it (agar.io's own window.core, not Legend Mod's LmCore) */
    interface VanillaBotWindow {
        options: VanillaOptions;
        changeKey(name: string, event: KeyboardEvent): void;
        checkboxChange(name: string): void;
        checkDuplicates(keyname: string, keycode: number): void;
        setUpHotkeys(): void;
        getOption(name: string): boolean;
        setUpOptions(): void;
        SERVER_HOST: string;
        ZOOM_SPEED: number;
        EXTENDED_ZOOM: boolean;
        DRAW_MAP_GRID: boolean;
        SHOW_ALL_PLAYERS_MASS: boolean;
        buffers: {
            startBots(url: string, protocolVersion: number, clientVersion: number, userStatus: boolean, botsName: string, botsAmount: number): ArrayBuffer;
            mousePosition(x: number, y: number): ArrayBuffer;
        };
        connection: {
            ws: WebSocket | null;
            connect(): void;
            send(buffer: ArrayBuffer): void;
            onopen(): void;
            onmessage(message: MessageEvent<ArrayBuffer>): void;
            onclose(): void;
        };
        game: {
            url: string;
            protocolVersion: number;
            clientVersion: number;
        };
        user: {
            startedBots: boolean;
            isAlive: boolean;
            mouseX: number;
            mouseY: number;
            offsetX: number;
            offsetY: number;
            macroFeedInterval: ReturnType<typeof setInterval> | null;
        };
        bots: {
            name: string;
            amount: number;
            ai: boolean;
            remoteIP?: string;
        };
        core?: { eject(): void; split(): void };
        MC?: { getPartyToken(): string | null };
        partytoken?: string | null;
        unescape(s: string): string;
        encodeURIComponent(s: string): string;
    }
    type VanillaWsProto = WebSocket;

    const win = window as unknown as VanillaBotWindow;
    const byId = (id: string): HTMLElement | null => document.getElementById(id);
    const inputById = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
    const buttonById = (id: string): HTMLButtonElement | null => document.getElementById(id) as HTMLButtonElement | null;

/* START OF USER SETTINGS */
win.options = {
    settings: {
        "EXTENDED_ZOOM": {
           "text": "Extended Zoom",
          "type": "checkbox",
          "value": true
        },
        "DRAW_MAP_GRID": {
           "text": "Grid",
          "type": "checkbox",
          "value": false
        },
        "SHOW_ALL_PLAYERS_MASS": {
           "text": "Show Mass (All players)",
          "type": "checkbox",
          "value": true
        }
    },
    hotkeys: {
        "BOTS_SPLIT_KEY": {
            "text": "Bot Split Key",
            "key": "T",
            "keycode": 84
        },
        "BOTS_FEED_KEY": {
            "text": "Bot Feed Key",
            "key": "A",
            "keycode": 65
        },
        "BOTS_AI_KEY": {
            "text": "Bot AI Key",
            "key": "F",
            "keycode": 70
        },
        "MACRO_FEED_KEY": {
            "text": "Macro Feed Key",
            "key": "E",
            "keycode": 69
        },
        "DOUBLE_SPLIT_KEY": {
            "text": "Double Split Key",
            "key": "Q",
            "keycode": 81
        },
        "SIXTEEN_SPLIT_KEY": {
            "text": "Sixteen Split Key",
            "key": "R",
            "keycode": 82
        }
    }
};
try {
    const storedHotkeys = localStorage.getItem('nebula-hotkeys');
    if (storedHotkeys) {
        const parsedHotkeys = JSON.parse(storedHotkeys) as Record<string, unknown>;
        if (parsedHotkeys && typeof parsedHotkeys === 'object') {
            for (const name of Object.keys(win.options.hotkeys)) {
                const candidate = parsedHotkeys[name] as Partial<VanillaHotkey> | undefined;
                if (candidate && typeof candidate === 'object') {
                    const target = win.options.hotkeys[name];
                    if (typeof candidate.key === 'string') target.key = candidate.key.slice(0, 16);
                    if (typeof candidate.keycode === 'number' && isFinite(candidate.keycode)) target.keycode = candidate.keycode;
                }
            }
        }
    }
} catch (_) { }
try {
    const storedSettings = localStorage.getItem('nebula-settings');
    if (storedSettings) {
        const parsedSettings = JSON.parse(storedSettings) as Record<string, unknown>;
        if (parsedSettings && typeof parsedSettings === 'object') {
            for (const name of Object.keys(win.options.settings)) {
                const candidate = parsedSettings[name] as Partial<VanillaSetting> | undefined;
                if (candidate && typeof candidate === 'object' && typeof candidate.value === 'boolean') {
                    win.options.settings[name].value = candidate.value;
                }
            }
        }
    }
} catch (_) { }
win.changeKey = (name: string, event: KeyboardEvent): void => {
    event.preventDefault();
    if (!Object.prototype.hasOwnProperty.call(win.options.hotkeys, name)) return;
    const keyLabel = typeof event.key === 'string' ? event.key.toLocaleUpperCase() : '';
    const keyInput = inputById(name);
    if (keyInput) keyInput.value = keyLabel;
    const key = win.options.hotkeys[name];
    key["key"] = keyLabel;
    key["keycode"] = event.keyCode;
    win.checkDuplicates(name, event.keyCode);
    localStorage.setItem('nebula-hotkeys', JSON.stringify(win.options.hotkeys));
};
win.checkboxChange = (name: string): void => {
    if (!Object.prototype.hasOwnProperty.call(win.options.settings, name)) return;
    const el = inputById(name);
    if (!el) return;
    win.options.settings[name]["value"] = el.checked;
    localStorage.setItem('nebula-settings', JSON.stringify(win.options.settings));
};
win.checkDuplicates = (keyname: string, keycode: number): void => {
    for (const name of Object.keys(win.options.hotkeys)) {
        const key = win.options.hotkeys[name];
        if (name == keyname) continue;
        if (keycode == key.keycode) {
            key.keycode = 0;
            key.key = "";
            const keyInput = inputById(name);
            if (keyInput) keyInput.value = "";
        }
    }
};
win.setUpHotkeys = (): void => {
    const hotkeysEl = byId('hotkeys');
    if (!hotkeysEl) return;
    for (const name of Object.keys(win.options.hotkeys)) {
        const key = win.options.hotkeys[name];
        const row = document.createElement('div');
        row.className = 'row';
        row.setAttribute('name', name);
        const titleSpan = document.createElement('span');
        titleSpan.className = 'title';
        titleSpan.textContent = String(key.text || '');
        const input = document.createElement('input');
        input.id = name;
        input.className = 'key';
        input.value = String(key.key || '').toLocaleUpperCase();
        input.addEventListener('keydown', (e: KeyboardEvent) => win.changeKey(name, e));
        row.appendChild(titleSpan);
        row.appendChild(input);
        hotkeysEl.appendChild(row);
    }
};
win.getOption = (name: string): boolean => {
    const el = inputById(name);
    if (el) return el.checked;
    else return false;
};
win.setUpOptions = (): void => {
    const settingsEl = byId('settings');
    if (!settingsEl) return;
    for (const name of Object.keys(win.options.settings)) {
        const option = win.options.settings[name];
        const row = document.createElement('div');
        row.className = 'row';
        row.setAttribute('name', name);
        const titleSpan = document.createElement('span');
        titleSpan.className = 'title';
        titleSpan.textContent = String(option.text || '');
        const checkbox = document.createElement('input');
        checkbox.id = name;
        checkbox.className = 'checkbox';
        checkbox.type = 'checkbox';
        checkbox.addEventListener('change', () => win.checkboxChange(name));
        row.appendChild(titleSpan);
        row.appendChild(checkbox);
        settingsEl.appendChild(row);
        if (option["value"] == true) checkbox.click();
    }
};

win.SERVER_HOST = 'ws://localhost:1337'; // Hostname/IP of the server where the bots are running [Default = localhost (your own pc)]

win.ZOOM_SPEED = 0.85; // Numerical value that indicates the speed of the mouse wheel when zooming, value must be between 0.01-0.99 [Default = 0.85]

win.EXTENDED_ZOOM = true; // Boolean value that indicates whether to extend the zoom or not, possible values are true and false [Default = true]

win.DRAW_MAP_GRID = false; // Boolean value that indicates whether to draw the map grid or not, possible values are true and false [Default = false]

win.SHOW_ALL_PLAYERS_MASS = true; // Boolean value that indicates whether to show all players mass or not, possible values are true and false [Default = true]

/* END OF USER SETTINGS */

class Writer {
    dataView: DataView;
    byteOffset: number;
    constructor(size: number) {
        this.dataView = new DataView(new ArrayBuffer(size));
        this.byteOffset = 0;
    }
    writeUint8(value: number): void {
        this.dataView.setUint8(this.byteOffset++, value);
    }
    writeInt32(value: number): void {
        this.dataView.setInt32(this.byteOffset, value, true);
        this.byteOffset += 4;
    }
    writeUint32(value: number): void {
        this.dataView.setUint32(this.byteOffset, value, true);
        this.byteOffset += 4;
    }
    writeString(string: string): void {
        for (let i = 0; i < string.length; i++) this.writeUint8(string.charCodeAt(i));
        this.writeUint8(0);
    }
}

win.buffers = {
    startBots(url: string, protocolVersion: number, clientVersion: number, userStatus: boolean, botsName: string, botsAmount: number): ArrayBuffer {
        const writer = new Writer(13 + url.length + botsName.length);
        writer.writeUint8(0);
        writer.writeString(url);
        writer.writeUint32(protocolVersion);
        writer.writeUint32(clientVersion);
        writer.writeUint8(Number(userStatus));
        writer.writeString(botsName);
        writer.writeUint8(botsAmount);
        return writer.dataView.buffer;
    },
    mousePosition(x: number, y: number): ArrayBuffer {
        const writer = new Writer(9);
        writer.writeUint8(6);
        writer.writeInt32(x);
        writer.writeInt32(y);
        return writer.dataView.buffer;
    }
};

win.connection = {
    ws: null,
    connect(): void {
        /* one bots socket: keep a connecting or open one; detach and close any other before replacing it */
        const old = this.ws;
        if (old && (old.readyState === WebSocket.CONNECTING || old.readyState === WebSocket.OPEN)) return;
        if (old) {
            old.onopen = null; old.onmessage = null; old.onclose = null;
            try { old.close(); } catch (e) { }
        }
        this.ws = new WebSocket(`${win.SERVER_HOST}`);
        this.ws.binaryType = 'arraybuffer';
        this.ws.onopen = this.onopen.bind(this);
        this.ws.onmessage = this.onmessage.bind(this);
        this.ws.onclose = this.onclose.bind(this);
    },
    send(buffer: ArrayBuffer): void {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(buffer);
    },
    onopen(): void {
        byId('userStatus')!.style.color = '#00C02E';
        byId('userStatus')!.innerText = 'Connected';
        buttonById('connect')!.disabled = true;
        buttonById('startBots')!.disabled = false;
        buttonById('stopBots')!.disabled = false;
    },
    onmessage(message: MessageEvent<ArrayBuffer>): void {
        if (!(message.data instanceof ArrayBuffer) || message.data.byteLength < 1) return;
        const dataView = new DataView(message.data);
        switch (dataView.getUint8(0)) {
            case 0:
                buttonById('startBots')!.disabled = true;
                buttonById('stopBots')!.disabled = false;
                byId('startBots')!.style.display = 'none';
                byId('stopBots')!.style.display = 'inline';
                byId('stopBots')!.innerText = 'Stop Bots';
                win.user.startedBots = true;
                break;
            case 1:
                buttonById('stopBots')!.disabled = true;
                byId('stopBots')!.innerText = 'Stopping Bots...';
                break;
            case 2:
                byId('botsAI')!.style.color = '#DA0A00';
                byId('botsAI')!.innerText = 'Disabled';
                buttonById('startBots')!.disabled = false;
                buttonById('stopBots')!.disabled = true;
                byId('startBots')!.style.display = 'inline';
                byId('stopBots')!.style.display = 'none';
                byId('stopBots')!.innerText = 'Stop Bots';
                win.user.startedBots = false;
                win.bots.ai = false;
                break;
            case 3:
                alert('Your IP has captcha and bots are unable to spawn, change your ip with a VPN or something to one that doesn\'t has captcha in order to use the bots');
                break;
            case 4:
                //Connected Bot count = getUint8(1)
                //Spawned Bot count = getUint8(2)
                //Server player amount = getUint8(3)
                $('#botCount').html(`${dataView.getUint8(1)}/${dataView.getUint8(2)}/${win.bots.amount}`);
                // $('#slots').html(dataView.getUint8(3) + "/200")
                break;
            case 5:
                $('#slots').html(dataView.getUint8(1) + "/200");
                break;
        }
    },
    onclose(): void {
        byId('userStatus')!.style.color = '#DA0A00';
        byId('userStatus')!.innerText = 'Disconnected';
        byId('botsAI')!.style.color = '#DA0A00';
        byId('botsAI')!.innerText = 'Disabled';
        buttonById('connect')!.disabled = false;
        buttonById('startBots')!.disabled = true;
        buttonById('stopBots')!.disabled = true;
        byId('startBots')!.style.display = 'inline';
        byId('stopBots')!.style.display = 'none';
        win.user.startedBots = false;
        win.bots.ai = false;
    }
};

win.game = {
    url: '',
    protocolVersion: 0,
    clientVersion: 0
};

win.user = {
    startedBots: false,
    isAlive: false,
    mouseX: 0,
    mouseY: 0,
    offsetX: 0,
    offsetY: 0,
    macroFeedInterval: null
};

win.bots = {
    name: '',
    amount: 0,
    ai: false
};

function modifyCore(core: string): string {
    return core
        .replace(/if\(\w+\.MC&&\w+\.MC\.onPlayerSpawn\)/, `
            $&
            window.user.isAlive = true
            if(window.user.startedBots) window.connection.send(new Uint8Array([5, Number(window.user.isAlive)]).buffer)
        `)
        .replace(/if\(\w+\.MC&&\w+\.MC\.onPlayerDeath\)/, `
            $&
            window.user.isAlive = false
            if(window.user.startedBots) window.connection.send(new Uint8Array([5, Number(window.user.isAlive)]).buffer)
        `)
        .replace(/new\s+WebSocket\((\w+\(\w+\))\)/, `
            $&
            if(window.user.startedBots) window.connection.send(new Uint8Array([1]).buffer)
            window.game.url = $1
            window.user.isAlive = false
            if(window.user.macroFeedInterval){clearInterval(window.user.macroFeedInterval);window.user.macroFeedInterval=null;}
        `).replace(/(\w+)=~~\(\+\w+\[\w+\+\d+>>3]\+\s+\+\(\(\w+\[\w+\+\d+>>2]\|0\)-\(\(\w+\[\d+]\|0\)\/2\|0\)\|0\)\/\w+\);(\w+)=~~\(\+\w+\[\w+\+\d+>>3]\+\s+\+\(\(\w+\[\w+\+\d+>>2]\|0\)-\(\(\w+\[\d+]\|0\)\/2\|0\)\|0\)\/\w+\)/, `
            $&
            window.user.mouseX = $1 - window.user.offsetX
            window.user.mouseY = $2 - window.user.offsetY
            if(window.user.startedBots && window.user.isAlive) window.connection.send(window.buffers.mousePosition(window.user.mouseX, window.user.mouseY))
        `)
        .replace(/\w+\[\w+\+272>>3]=(\w+);\w+\[\w+\+280>>3]=(\w+);\w+\[\w+\+288>>3]=(\w+);\w+\[\w+\+296>>3]=(\w+)/, `
            $&
            if(~~($3 - $1) === 14142 && ~~($4 - $2) === 14142){
                window.user.offsetX = ($1 + $3) / 2
                window.user.offsetY = ($2 + $4) / 2
            }
        `)
        .replace(/\(\.9,/, '(window.ZOOM_SPEED,')
        .replace(/;if\((\w+)<1\.0\)/, ';if($1 < (!getOption("EXTENDED_ZOOM")))')
        .replace(/(\w+\(\d+,\w+\|0,\.5,\.5\)\|0);(\w+\(\d+,\w+\|0,\.5,50\.5\)\|0);(\w+\(\d+,\w+\|0,\.5,\.5\)\|0);(\w+\(\d+,\w+\|0,50\.5,\.5\)\|0)/, `
            $1
            if(window.getOption("DRAW_MAP_GRID")) $2
            $3
            if(window.getOption("DRAW_MAP_GRID")) $4
        `)
        .replace(/while\(0\);(\w+)=\(\w+\|0\)!=\(\w+\|0\);/, `
            $&
            if(window.getOption("SHOW_ALL_PLAYERS_MASS")) $1 = true
        `);
}

function setKeysEvents(): void {
    document.addEventListener('keydown', (e: KeyboardEvent) => {
        if (!byId('overlays')) {
            switch (e.keyCode) {
                case win.options.hotkeys["BOTS_SPLIT_KEY"]?.keycode:
                    if (win.user.startedBots && win.user.isAlive) win.connection.send(new Uint8Array([2]).buffer);
                    break;
                case win.options.hotkeys["BOTS_FEED_KEY"]?.keycode:
                    if (win.user.startedBots && win.user.isAlive) win.connection.send(new Uint8Array([3]).buffer);
                    break;
                case win.options.hotkeys["BOTS_AI_KEY"]?.keycode:
                    if (win.user.startedBots && win.user.isAlive) {
                        const aiEl = byId('botsAI');
                        if (!win.bots.ai) {
                            if (aiEl) { aiEl.style.color = '#00C02E'; aiEl.innerText = 'Enabled'; }
                            win.bots.ai = true;
                            win.connection.send(new Uint8Array([4, Number(win.bots.ai)]).buffer);
                        } else {
                            if (aiEl) { aiEl.style.color = '#DA0A00'; aiEl.innerText = 'Disabled'; }
                            win.bots.ai = false;
                            win.connection.send(new Uint8Array([4, Number(win.bots.ai)]).buffer);
                        }
                    }
                    break;
                case win.options.hotkeys["MACRO_FEED_KEY"]?.keycode:
                    if (!win.user.macroFeedInterval && win.core) {
                        win.core.eject();
                        win.user.macroFeedInterval = setInterval(() => { if (win.core) win.core.eject(); }, 80);
                    }
                    break;
                case win.options.hotkeys["DOUBLE_SPLIT_KEY"]?.keycode:
                    if (win.core) {
                        win.core.split();
                        setTimeout(() => { if (win.core) win.core.split(); }, 40);
                    }
                    break;
                case win.options.hotkeys["SIXTEEN_SPLIT_KEY"]?.keycode:
                    if (win.core) {
                        win.core.split();
                        setTimeout(() => { if (win.core) win.core.split(); }, 40);
                        setTimeout(() => { if (win.core) win.core.split(); }, 80);
                        setTimeout(() => { if (win.core) win.core.split(); }, 120);
                    }
                    break;
            }
        }
    });
    document.addEventListener('keyup', (e: KeyboardEvent) => {
        if (e.keyCode === win.options.hotkeys["MACRO_FEED_KEY"]?.keycode && win.user.macroFeedInterval) {
            clearInterval(win.user.macroFeedInterval);
            win.user.macroFeedInterval = null;
        }
    });
    window.addEventListener('blur', () => {
        if (win.user.macroFeedInterval) {
            clearInterval(win.user.macroFeedInterval);
            win.user.macroFeedInterval = null;
        }
    });
}

function setGUI(): void {
    const menuhtml = `<div id="inputs" class="menu-panel" >
            <div class="inputs-tab-bar">
<span  id="settingsbutton"class="inputs-tab active" target="#settings"><i class="fa fa-keyboard-o"></i> <span>Settings</span></span>
                <span id="hotkeysbutton" class="inputs-tab" target="#hotkeys"><i class="fa fa-keyboard-o"></i> <span>Hotkeys</span></span>
                <span class="inputs-tab close" target="#close">X</span>
            </div>
            <div class="inputs-menu-container">
<div id="settings" class="inputs-menu active"></div>
                <div id="hotkeys" style="display:none;" class="inputs-menu ps ps--theme_default">
                          </div>
        </div>`;
    $("#mainui-play").append(menuhtml);
    const adEl = byId('advertisement');
    if (adEl) adEl.innerHTML = `
<button id="botsPanel">Options</button>
        <h3 id="botsInfo">
            <a href="https://discord.gg/JUfpR9k" target="_blank">Free Agar.io Bots</a>
        </h3>
        <h5 id="botsAuthor">
            Developed by <a href="https://www.youtube.com/channel/UCZo9WmnFPWw38q65Llu5Lug" target="_blank">Nel, </a><a href="http://jimboy3100.github.io/" target="_blank">Jimboy3100</a>
			<br><a href="https://www.youtube.com/watch?v=DhiBxedrnKY" target="_blank">VPS Bots</a>
        </h5>
        <span id="statusText">Status: <b id="userStatus">Disconnected</b></span>
        <br>
        <br>
        <span id="aiText">Bots AI: <b id="botsAI">Disabled</b></span>
        <br>
        <input type="text" id="botsName" placeholder="Bots Name" maxlength="15" spellcheck="false">
        <input type="number" id="botsAmount" placeholder="Bots Amount" min="10" max="199" spellcheck="false">
		<input type="text" id="botsRemoteIP" placeholder="ws://localhost:1337" maxlength="100" spellcheck="false">
        <button id="connect">Connect</button>
        <br>
        <button id="startBots" disabled>Start Bots</button>
        <button id="stopBots">Stop Bots</button>
    `;
    const storedName = localStorage.getItem('localStoredBotsName');
    if (storedName !== null) {
        win.bots.name = storedName;
        const nameEl = inputById('botsName');
        if (nameEl) nameEl.value = win.bots.name;
    }
    const storedAmount = localStorage.getItem('localStoredBotsAmount');
    if (storedAmount !== null) {
        try {
            const parsedAmount = JSON.parse(storedAmount) as number;
            if (typeof parsedAmount === 'number' && isFinite(parsedAmount)) {
                win.bots.amount = parsedAmount;
                const amtEl = inputById('botsAmount');
                if (amtEl) amtEl.value = String(win.bots.amount);
            }
        } catch (_) { }
    }
    let storedbotsRemoteIP = localStorage.getItem("localstoredBotsRemoteIP");
    if (storedbotsRemoteIP == null || storedbotsRemoteIP == "") {
        storedbotsRemoteIP = "ws://localhost:1337";
    }
    win.bots.remoteIP = storedbotsRemoteIP;
    win.SERVER_HOST = storedbotsRemoteIP;
    $('#botsRemoteIP').val(storedbotsRemoteIP);
    win.setUpHotkeys();
    win.setUpOptions();
}

function setGUIStyle(): void {
    const head = document.head || document.getElementsByTagName('head')[0];
    if (!head) return;
    const styleEl = document.createElement('style');
    styleEl.type = 'text/css';
    styleEl.textContent = `
.menu-panel {
	z-index: 1;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.95);
}
#hotkeys .row, #settings .row{
    padding: 10px;
    background: #f8f8f8;
    border-bottom: 1px solid #000;
}
#hotkeys .row .title,  #settings .row .title{
    font-family: Arial;
    text-transform: uppercase;
    font-weight: 600;
    font-size: 13px;
}
#hotkeys .row .key, #settings .row .key {
    float: right;
    margin-right: 6px;
    font-family: Arial;
    background: #111;
    padding: 2px 5px;
    border: 2px solid #444;
    box-shadow: 0px 0px 2px #000;
    color: #8e8e8e;
    transform: translateY(-3px);
    text-align: center;
    width: 55px;
    font-weight: 700;
    cursor: pointer;
}
#settings .row .checkbox {
    float: right;
    margin-right: 6px;
    font-family: Arial;
    padding: 2px 5px;
    color: #8e8e8e;
    transform: translateY(3px);
    text-align: center;
    width: 55px;
    font-weight: 700;
    cursor: pointer;
}
#inputs {
    display: none;
    width: 400px;
    height: 500px;
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
}
.input-hidden {
    color: transparent !important;
}
.input-hidden::selection {
    background: #777 !important;
    color: transparent !important;
}
.inputs-tab {
    cursor: pointer;
    background: #fff;
    padding: 6px 10px;
    border-radius: 4px 4px 0px 0px;
}
.inputs-tab.active {
    background: #fff;
}
.inputs-tab-bar {
    color: #000;
    font-size: 14px;
    font-family: Arial;
    height: 22px;
}
.inputs-menu-container {
    width: 100%;
    height: 478px;
    background: rgba(51, 51, 51, 0.5);
    border-radius: 0px 0px 4px 4px;
}
.inputs-menu {
    width: 100%;
    position: absolute;
    height: 478px;
    display: none;
    color: #000;
}
.inputs-menu.active {
    display: block;
}
.inputs-tab.close {
    float: right;
    margin-right: 5px;
    margin-top: -5px;
    border-radius: 50%;
}
            #mainui-ads {
                height: 400px !important;
            }
            #botsInfo > a, #botsAuthor > a {
                color: #3894F8;
                text-decoration: none;
            }
            #botsAuthor {
                margin-top: -15px;
                letter-spacing: 1px;
            }
            #statusText, #aiText {
                font-weight: bold;
            }
            #userStatus, #botsAI {
                color: #DA0A00;
            }
            #botsName, #botsAmount, #botsRemoteIP {
                margin-top: 5px;
                width: 144px;
                border: 1px solid black;
                border-radius: 5px;
                padding: 8px;
                font-size: 14.5px;
                outline: none;
            }
            #botsName:focus, #botsAmount:focus {
                border-color: #7D7D7D;
            }
            #connect, #startBots, #stopBots, #botsPanel {
                color: white;
                border: none;
                border-radius: 5px;
                padding: 7px;
                width: 160px;
                font-size: 18px;
                outline: none;
                margin-top: 5px;
                letter-spacing: 1px;
            }
            #connect {
                display: inline;
                margin-left: 5px;
                background-color: #0074C0;
            }
            #startBots {
                display: inline;
                background-color: #00C02E;
            }
#botsPanel {
                display: inline;
                background-color: #222;
            }
            #stopBots {
                display: none;
                background-color: #DA0A00;
            }
            #connect:active {
                background-color: #004E82;
            }
            #startBots:active {
                background-color: #009A25;
            }
            #stopBots:active {
                background-color: #9A1B00;
            }
    `;
    head.appendChild(styleEl);
}

function setGUIEvents(): void {
    $("#botsPanel").click(() => {
        $("#inputs").show();
    });
    $(".close").click(() => {
        $("#inputs").hide();
    });
    $("#hotkeysbutton").click(() => {
        $("#settings").hide();
        $("#hotkeys").show();
    });
    $("#settingsbutton").click(() => {
        $("#hotkeys").hide();
        $("#settings").show();
    });
    const botsAmtEl = inputById('botsAmount');
    if (botsAmtEl) {
        botsAmtEl.addEventListener('keypress', (e: KeyboardEvent) => {
            e.preventDefault();
        });
        botsAmtEl.addEventListener('change', function(this: HTMLInputElement) {
            win.bots.amount = Number(this.value);
            localStorage.setItem('localStoredBotsAmount', String(win.bots.amount));
        });
    }
    const botsNameEl = inputById('botsName');
    if (botsNameEl) {
        botsNameEl.addEventListener('change', function(this: HTMLInputElement) {
            win.bots.name = this.value;
            localStorage.setItem('localStoredBotsName', win.bots.name);
        });
    }
    const connectBtn = byId('connect');
    if (connectBtn) {
        connectBtn.addEventListener('click', () => {
            if (!win.connection.ws || win.connection.ws.readyState !== WebSocket.OPEN) win.connection.connect();
        });
    }
    const startBtn = byId('startBots');
    if (startBtn) {
        startBtn.addEventListener('click', () => {
            if (win.game.url && win.game.protocolVersion && win.game.clientVersion && !win.user.startedBots) {
                win.partytoken = win.MC && typeof win.MC.getPartyToken === 'function' ? win.MC.getPartyToken() : '';
                if (win.partytoken != "" && win.partytoken != null) {
                    if (win.bots.name && win.bots.amount && !byId('socialLoginContainer')) win.connection.send(win.buffers.startBots(win.game.url.split('?')[0], win.game.protocolVersion, win.game.clientVersion, win.user.isAlive, win.unescape(win.encodeURIComponent(win.bots.name)), win.bots.amount));
                    else alert('Bots name and amount are required before starting the bots, also you need to be logged in to your agar.io account in order to start the bots');
                }
                else {
                    alert('Bots are designed for party');
                }
            }
        });
    }
    const stopBtn = byId('stopBots');
    if (stopBtn) {
        stopBtn.addEventListener('click', () => {
            if (win.user.startedBots) win.connection.send(new Uint8Array([1]).buffer);
        });
    }
    const botsRemoteIpEl = inputById('botsRemoteIP');
    if (botsRemoteIpEl) {
        botsRemoteIpEl.addEventListener('change', function(this: HTMLInputElement) {
            win.bots.remoteIP = this.value;
            localStorage.setItem('localstoredBotsRemoteIP', win.bots.remoteIP);
            win.SERVER_HOST = win.bots.remoteIP;
        });
    }
}

function loadUI(): void {
    $('body').append(`
<div id="botClient" style="position: absolute; top: 92%; left: 85%; padding: 0px 8px; font-family: Tahoma; color: rgb(255, 255, 255); z-index: 9999; border-radius: 5px; min-height: 16px; min-width: 200px; background-color: rgba(2, 0, 0, 0.4);">
<div><b>Bot Count</b>: <span id="botCount" class="label label-info pull-right">Waiting</span></div>
<b><div><b>ServerSlots</b>: <span id="slots" class="label label-info pull-right">Waiting</span></div>
</div>`);
}

const vanillaSendSym = Symbol.for('lmVanillaBotsSendWrapped');
/* page-level marker too: a second copy sees the hook under another script's newer wrapper and does
 * not stack its own (it writes the shared win.game fields anyway) (#133 B4) */
const vanillaWin = window as unknown as Record<symbol, boolean | undefined>;
if (!vanillaWin[vanillaSendSym] && !(WebSocket.prototype.send as unknown as Record<symbol, unknown>)[vanillaSendSym]) {
    vanillaWin[vanillaSendSym] = true;
    const origSend = WebSocket.prototype.send;
    const wrappedSend = function(this: VanillaWsProto, buffer: string | ArrayBufferLike | Blob | ArrayBufferView): unknown {
        const sendRet = origSend.apply(this, arguments as unknown as [string | ArrayBufferLike | Blob | ArrayBufferView]);
        try {
            if (typeof buffer !== 'string' && !(typeof Blob !== 'undefined' && buffer instanceof Blob)) {
                let raw: Uint8Array | null = null;
                if (ArrayBuffer.isView(buffer)) raw = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
                else if (buffer instanceof ArrayBuffer) raw = new Uint8Array(buffer);
                if (raw && raw.byteLength >= 5 && this && typeof this.url === 'string' && /agar\.io|miniclip/i.test(this.url)) {
                    const dataView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
                    const op = dataView.getUint8(0);
                    if (!win.game.protocolVersion && op === 254) win.game.protocolVersion = dataView.getUint32(1, true);
                    else if (!win.game.clientVersion && op === 255) win.game.clientVersion = dataView.getUint32(1, true);
                }
            }
        } catch (_e) { }
        return sendRet;
    };
    (wrappedSend as unknown as Record<symbol, unknown>)[vanillaSendSym] = true;
    /* no shared WebSocket.prototype.storedSend any more: nothing read it and another script's copy
     * collided with it (#133 B3) */
    WebSocket.prototype.send = wrappedSend as unknown as typeof WebSocket.prototype.send;
}

const coreObserver = new MutationObserver(mutations => {
    for (const { addedNodes } of mutations) {
        for (const node of addedNodes) {
            if (node.nodeType === 1 && (node as Element).tagName === 'SCRIPT' && (node as HTMLScriptElement).src && (node as HTMLScriptElement).src.includes('agario.core.js')) {
                const scriptNode = node as HTMLScriptElement;
                coreObserver.disconnect();
                scriptNode.type = 'javascript/blocked';
                if (scriptNode.parentElement) scriptNode.parentElement.removeChild(scriptNode);
                const coreSrc = scriptNode.src;
                let coreRan = false;
                fetch(coreSrc)
                    .then(res => {
                        if (!res.ok) throw new Error('HTTP ' + res.status);
                        return res.text();
                    })
                    .then(core => {
                        coreRan = true;
                        new Function(modifyCore(core))();
                        setKeysEvents();
                        setTimeout(() => {
                            setGUI();
                            setGUIStyle();
                            setGUIEvents();
                            loadUI();
                        }, 3500);
                    })
                    .catch(err => {
                        console.warn('[VanillaBots] core script load failed:', err);
                        /* the game's own core was taken out: when it could not be fetched (nothing of it
                         * ran), it is put back unmodified so the page still plays, without the bots (#133 B3) */
                        if (coreRan) return;
                        const again = document.createElement('script');
                        again.src = coreSrc;
                        (document.head || document.documentElement).appendChild(again);
                    });
                return;
            }
        }
    }
});
coreObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
});
})();
