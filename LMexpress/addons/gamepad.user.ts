// ==UserScript==
// @name         gamepad by ɴᴇᴏ
// @version      2.2
// @description  touch mobile extension
// @author       ɴᴇᴏ
// @match		*://*.agar.io/*
// @icon         http://place.lark.ru/favicon.ico
// @grant        none
// @run-at		 document-start
// ==/UserScript==

// © 2019 neosoft


/* Wrapped so it defines no globals: a global init() here replaced LMexpress's init(modVersion) when sniff3 loaded this file. */
(function () {
/* Two loaders run this file: modules/boot/post-boot.js (opt-in, page script) and the agar.io/mobile
 * mode of LMexpress.user.js (inside the userscript sandbox, so window flags are not shared).
 * Both share the page's DOM, so the checks below use it:
 * - LMmobile.js (play.html adds its tag on touch-only devices) has the newer touch controls;
 *   with both, the phone got two sets of buttons.
 * - run once, whichever loader comes first. */
if (document.querySelector('script[src*="/LMmobile/LMmobile.js"]')) return;
if (document.documentElement.hasAttribute('data-lm-neo-gamepad')) return;
/* claimed at once, so a second loader's copy returns above while this one waits; given back when this
 * copy's init() fails or its wait runs out (#133 D2: no claim stays behind after a failure) */
document.documentElement.setAttribute('data-lm-neo-gamepad', '1');
var initDone = false;
setTimeout(function() {
	if (document.querySelector('script[src*="/LMmobile/LMmobile.js"]')) return;
	if (typeof legendmod !== 'undefined' && legendmod) legendmod.autoZoom = true;
}, 5000);

/* isMobile is the page global from ogario.v4.js (a local "var isMobile" would shadow it as undefined). */
function init(): void {
if ((window as unknown as { isMobile?: unknown }).isMobile){
	defaultSettings.hudScale=0.70
	$(".ogicon-home").click()
	defaultSettings.miniMapWidth=90
	/* the Theme tab has no Save button any more: save the theme directly */
	if (window.Settings && typeof window.Settings.saveThemeSettings === "function") window.Settings.saveThemeSettings()
}
	
function addStyleString(str: string): void {
    var node = document.createElement('style');
    node.innerHTML = str;
    document.body.appendChild(node);
}


addStyleString(`@import "https://jimboy3100.github.io/css/styles.css" all;


#leaderboard-data{font-size:70%;text-align:right;left:-5px;transform:translate(-100%,0)}
#leaderboard-hud,#minimap-hud,#time-hud{width:200px;right:10px}
#leaderboard-hud h4,#top5-hud h5,.hud-text-center,.team-top-menu{text-align:center}
#leaderboard-info{white-space:nowrap;padding:0 15px}
.leaderboard-panel{overflow:hidden}.leaderboard-panel span{display:block}


#zone {
  position: absolute;
  left: 0px;
  right: 0px;
  top: 0px;
  bottom: 0px;
  //z-index: 150;
  z-index: 1;
  -border: 1px solid blue
}
#cur{
  position:absolute;
  display:inline-block;
  transform: translate(0%, 0%);
}

.wpk-container-buttons, .wpk-btn{
   //z-index: 156;
   z-index: 999;
  
  opacity:0.7;
}





* {
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0);
}

.wpk-btn {
    background: #607d8b;
    color:white;
    position: absolute;
    left: 20px;
    outline: none;
    user-select: none;
    cursor: pointer;
    width: 40px;
    height: 40px;
    line-height:43px;
    text-align:center;
    border-radius: 50%;
    transition: all 0.1s;
    box-shadow: 0px 0px 5px rgba(0,0,0,0.6);
}

.wpk-fullscreen {
  top: 20px;
  left: 86px;
}
.wpk-fullscreen2 {
    top: 20px;
    left: 280px;
}
.menu-ag {
  top: 20px;
}
.ovh-chat {
  bottom: 20px;
}
.wpk-zoomin{
    top: 20px;
    left: 150px;
}
.wpk-zoomout{
    top: 20px;
    left: 85px;
}

.wpk-btn:active {
  box-shadow: inset 0 4px 5px 0 rgba(0, 0, 0, 0.14), inset 0 1px 10px 0 rgba(0, 0, 0, 0.12), inset 0 2px 4px -1px rgba(0, 0, 0, 0.2);
}

.wpk-container-buttons {
  position: fixed;
  bottom: 0;
  right: 0;
  width: 240px;
  height: 200px;
  
}
.wpk-button {
  position: absolute;
  background-color: #fff;
  width: 50px;
  height: 50px;
  border-radius: 50%;
  box-shadow: 0px 0px 5px rgba(0,0,0,0.6);
  text-align: center;
  font-weight:bold
}
.wpk-button.w-feed-auto {
  background-color: #607d8b;

  width: 50px;
  height: 50px;
  bottom: 30px;
  left: -80px;
}
.wpk-button.split {
  background-color: #607d8b;

  width: 50px;
  height: 50px;
  bottom: 75px;
  left: -30px;
}
.wpk-button.double-split {
  background-color: #8bc34a;
  line-height:60px;
  width: 55px;
  height: 55px;
  bottom: 85px;
  left: 40px;
}
.wpk-button.infinity-cursor {
  background-color: #9c27b0;
  line-height:55px;
  width: 55px;
  height: 55px;
  bottom: 145px;
  left: 40px;
}
.wpk-button.sixteen-split {
  background-color: #F44336;
  line-height:50px;
  width: 55px;
  height: 55px;
  bottom: 25px;
  left: 40px;
}`)



var canvas: HTMLElement | null = document.getElementById('canvas');
var ciTries = 0;
var ci: ReturnType<typeof setInterval> | null = setInterval(function(){
    ciTries++;
    if ((canvas && canvas.isConnected) || ciTries >= 40) {
        if (ci) { clearInterval(ci); ci = null; }
        return;
    }
    canvas = document.getElementById('canvas');
}, 500);
var cur = document.createElement('div')
cur.id="cur"
/* cdn.ogario.ovh no longer exists (and http is blocked on an https page): the same cursor from this site */
cur.innerHTML='<img src="https://jimboy3100.github.io/LMexpress/assets/cursors/cursor_02.cur">'
cur.style.cssText=''
document.body.appendChild(cur)


var zone = document.createElement('div')
zone.id='zone'
document.body.appendChild(zone)

var buttons = document.createElement('div')
document.body.appendChild(buttons)
buttons.innerHTML=`<div key="27" class="menu-ag wpk-btn">
  <span class="fa fa-sign-out"></span>
</div>
<div class="ovh-chat wpk-btn" key="13">
<span class="fa fa-comment-o"></span>
</div>

<div class="wpk-zoomin wpk-btn" id="zoomIn" style="display:block;" >
<span class="fa fa-plus"></span>
</div>

<div class="wpk-zoomout wpk-btn" id="zoomOut" style="display:block;" >
<span class="fa fa-minus"></span>
</div>

<div class="wpk-container-buttons">
  <div class="wpk-button w-feed-auto" key="69"><img src="https://jimboy3100.github.io/LMexpress/assets/icons/iconMobileFeed.png" height="50px"></img></div>
  <div class="wpk-button split" key="32"><img src="https://jimboy3100.github.io/LMexpress/assets/icons/iconMobileSplit.png" height="50px"></img></div>
  <div class="wpk-button double-split" key="81">Q</div>
  <div class="wpk-button infinity-cursor" key="82">R</img></div>
  <div class="wpk-button sixteen-split" key="16">Shift</div>`
/*
<div key="75" class="menu-ag wpk-fullscreen wpk-btn">
  <span class="fa fa-gamepad"></span>
</div>
<div class="menu-ag wpk-fullscreen2 wpk-btn" id="fullscrn">
  <span class="fa fa-tv"></span>
</div>
*/


var options = {
    zone: zone,                  // active zone
    color: '#5000B4'
};

var cw = 100, ch = 100, zLeft = 0, zTop = 0;
function resizes(): void {
  var cs = getComputedStyle(zone);
  var wMatch = cs.width ? cs.width.match(/[-0-9.]+/) : null;
  var hMatch = cs.height ? cs.height.match(/[-0-9.]+/) : null;
  var rect = zone.getBoundingClientRect();
  var nw = rect.width > 0 ? rect.width : (wMatch ? Number(wMatch[0]) : 100);
  var nh = rect.height > 0 ? rect.height : (hMatch ? Number(hMatch[0]) : 100);
  cw = (Number.isFinite(nw) && nw > 0) ? nw : 100;
  ch = (Number.isFinite(nh) && nh > 0) ? nh : 100;
  zLeft = Number.isFinite(rect.left) ? rect.left : 0;
  zTop = Number.isFinite(rect.top) ? rect.top : 0;
}
resizes();
window.addEventListener('resize', resizes);
window.addEventListener('orientationchange', resizes);
var manager = nipplejs!.create(options);
gpManager = manager;

var start={x:0,y:0}
manager.on('start', function (_evt, data) {
    resizes();
    start.x=data.position.x
    start.y=data.position.y
});

manager.on('move', function (_evt, data) {
    var relY = (ch / 2) + (data.position.y - start.y) * (ch / 100) * (data.force < 1 ? 0.5 : data.force / 2);
    var relX = (cw / 2) + (data.position.x - start.x) * (ch / 100) * (data.force < 1 ? 0.5 : data.force / 2);
    var clampedX = Math.max(0, Math.min(cw, relX));
    var clampedY = Math.max(0, Math.min(ch, relY));
    cur.style.top = clampedY + 'px';
    cur.style.left = clampedX + 'px';
    if (!canvas || !canvas.isConnected) canvas = document.getElementById('canvas');
    if (canvas) {
        var cRect = canvas.getBoundingClientRect();
        var clientX = (cRect.width > 0)
            ? (cRect.left + (clampedX / cw) * cRect.width)
            : (zLeft + clampedX);
        var clientY = (cRect.height > 0)
            ? (cRect.top + (clampedY / ch) * cRect.height)
            : (zTop + clampedY);
        mouseto(canvas, clientX, clientY);
    }
});

function mouseto(context: HTMLElement, X: number, Y: number): void {
  if (!Number.isFinite(X) || !Number.isFinite(Y)) return;
  context.dispatchEvent(
		new MouseEvent( 'mousemove', {
    	clientX: X,
    	clientY: Y
  }))
}



var activeKeys: Record<number, boolean> = Object.create(null);
function dispatchKey(type: 'keydown' | 'keyup', code: number): void {
  if (!Number.isFinite(code) || code <= 0) return;
  if (type === 'keydown') activeKeys[code] = true;
  else delete activeKeys[code];
  document.dispatchEvent(
    new KeyboardEvent(type, {
      bubbles: true, cancelable: true, keyCode: ~~code
    })
  );
}
function releaseAllGamepadKeys(): void {
  var codes = Object.keys(activeKeys);
  for (var i = 0; i < codes.length; i++) {
    dispatchKey('keyup', Number(codes[i]));
  }
  Object.keys(activeCmds).forEach(function (id) { sendCommand(id, 'up'); });
}

/* #272: with Legend Mod's Hotkeys on the page (data-lm-hotkeys) a button is its action, not a physical key: it runs
 * the Hotkeys command of that action through the page's command event (a string crosses the userscript sandbox),
 * so a rebound key changes nothing here and the key's new command does not run. On agar.io alone the buttons press
 * agar.io's own keys (Esc, Enter, E, Space, Q, R, Shift, K). */
var LM_BUTTON_CMDS: Record<number, string> = { 27: 'hk-closeWindow', 13: 'hk-chatMessage', 69: 'hk-macroFeed', 32: 'hk-split', 81: 'hk-doubleSplit', 82: 'hk-pause', 16: 'hk-split16', 75: 'hk-GhostCellsInfo' };
var activeCmds: Record<string, boolean> = Object.create(null);
function lmOwnsKeys(): boolean { return document.documentElement.hasAttribute('data-lm-hotkeys'); }
function sendCommand(id: string, phase: 'down' | 'up'): void {
  if (phase === 'down') activeCmds[id] = true; else delete activeCmds[id];
  document.dispatchEvent(new CustomEvent('lm-command', { detail: id + ':' + phase }));
}
/* the buttons' own handlers, not window.keyDown / window.keyUp any more: page globals another
 * script could replace or call (#133 D2) */
function keyDown(this: string | number | null): void {
  var code = ~~(this as unknown as number), cmd = LM_BUTTON_CMDS[code];
  if (cmd && lmOwnsKeys()) { if (!activeCmds[cmd]) sendCommand(cmd, 'down'); return; }
  dispatchKey('keydown', code);
}
function keyUp(this: string | number | null): void {
  var code = ~~(this as unknown as number), cmd = LM_BUTTON_CMDS[code];
  if (cmd && activeCmds[cmd]) { sendCommand(cmd, 'up'); return; }
  /* #272 HK-272-R04: a release whose press this add-on no longer holds (a late or second touchend / touchcancel after
   * blur, a hidden tab or pagehide released it) sends nothing: it would end another hold of that key */
  if (!activeKeys[code]) return;
  dispatchKey('keyup', code);
}

var ownedButtons = buttons.querySelectorAll('[key]');
for(var i=0;ownedButtons.length>i;i++){
    var kAttr = ownedButtons[i].getAttribute('key');
    if (!kAttr) continue;
    var downFn = keyDown.bind(kAttr);
    var upFn = keyUp.bind(kAttr);
    ownedButtons[i].addEventListener("touchstart", downFn, false);
    ownedButtons[i].addEventListener("touchend", upFn, false);
    ownedButtons[i].addEventListener("touchcancel", upFn, false);
}
function onGamepadVisibilityChange() {
  if (document.hidden) releaseAllGamepadKeys();
}
window.addEventListener('blur', releaseAllGamepadKeys);
document.addEventListener('visibilitychange', onGamepadVisibilityChange);
window.addEventListener('pagehide', function(ev: PageTransitionEvent) {
  releaseAllGamepadKeys();
  if (!ev.persisted) {
    if (ci) { clearInterval(ci); ci = null; }
    window.removeEventListener('resize', resizes);
    window.removeEventListener('orientationchange', resizes);
    window.removeEventListener('blur', releaseAllGamepadKeys);
    document.removeEventListener('visibilitychange', onGamepadVisibilityChange);
    destroyJoystick();
  }
});


/*
var wheelZoom = function(){
  var evt = document.createEvent('MouseEvents');
  evt.initEvent('mousewheel', true, true);
  evt.wheelDelta = this;
  document.body.dispatchEvent(evt);
}

document.getElementById('zoomOut').ontouchstart=wheelZoom.bind(-120)
document.getElementById('zoomIn').ontouchstart=wheelZoom.bind(120)
*/
document.getElementById('zoomOut')!.addEventListener("touchstart", function(){var z = Number(legendmod.zoomValue); legendmod.zoomValue = Math.min(40, Math.max(0.01, (Number.isFinite(z) && z > 0 ? z : 1) / 1.5));}, false)
document.getElementById('zoomIn')!.addEventListener("touchstart", function(){var z = Number(legendmod.zoomValue); legendmod.zoomValue = Math.min(40, Math.max(0.01, (Number.isFinite(z) && z > 0 ? z : 1) * 1.5));}, false)
/* The #fullscrn button (and toggleFullScreen) are commented out above: its listener threw here
 * on every start. A second pair of jQuery zoom handlers followed (only that throw kept them from
 * running): with both, each tap zoomed twice (1.5 x 1.5). */


/*
function toggleFullScreen() {
	
  if ((document.fullScreenElement && document.fullScreenElement !== null) ||
   (!document.mozFullScreen && !document.webkitIsFullScreen)) {
    if (document.documentElement.requestFullScreen) {
      document.documentElement.requestFullScreen();
    } else if (document.documentElement.mozRequestFullScreen) {
      document.documentElement.mozRequestFullScreen();
    } else if (document.documentElement.webkitRequestFullScreen) {
      document.documentElement.webkitRequestFullScreen(Element.ALLOW_KEYBOARD_INPUT);
    }
  } else {
    if (document.cancelFullScreen) {
      document.cancelFullScreen();
    } else if (document.mozCancelFullScreen) {
      document.mozCancelFullScreen();
    } else if (document.webkitCancelFullScreen) {
      document.webkitCancelFullScreen();
    }
  }
};
*/
//document.getElementById('toggleFullScreen').onclick=toggleFullScreen
//document.getElementById('toggleFullScreen').ontouchstart=function(){toggleFullScreen(fullornot);}

document.documentElement.setAttribute('data-lm-neo-gamepad', '1');
initDone = true;
}

/* the nipplejs joystick of init(): destroyed when init fails half way or the page goes away (#133 D2) */
var gpManager: LmNippleManager | null = null;
function destroyJoystick(): void {
    var m = gpManager;
    gpManager = null;
    if (m && typeof m.destroy === 'function') { try { m.destroy(); } catch (e) { } }
}

//* LOADER *///
/* 60 s bounded poll at 50 ms: a phone may take longer than 15 s to start the Legend page (its boot screen
 * waits 30 s before it calls the start stalled), and a shorter wait ended in an alert with no gamepad */
var TIME_STEPS = 1200;
var timeStep = TIME_STEPS;
var t123: ReturnType<typeof setInterval> | null = setInterval(function() {
    if (document.querySelector('script[src*="/LMmobile/LMmobile.js"]') || initDone) {
        if (t123) { clearInterval(t123); t123 = null; }
        if (!initDone) document.documentElement.removeAttribute('data-lm-neo-gamepad');
        return;
    }
    timeStep == TIME_STEPS &&!document.querySelector('script[src*="nipplejs"]') && ((document.head.appendChild(document.createElement('script')) as HTMLScriptElement).src = 'https://cdn.jsdelivr.net/npm/nipplejs@0.10.2/dist/nipplejs.min.js')
    if(!!window.master && document.getElementById('animation-slider') && !!window.nipplejs) {
        if (t123) { clearInterval(t123); t123 = null; }
        try {
            init();
        } catch (err) {
            console.warn('[Gamepad] Init failed, cleaning up partial DOM:', err);
            destroyJoystick();
            ['cur', 'zone'].forEach(function(id) { var n = document.getElementById(id); if (n) n.remove(); });
            document.documentElement.removeAttribute('data-lm-neo-gamepad');
        }
    } else {
        if(!--timeStep) {
            if (t123) { clearInterval(t123); t123 = null; }
            document.documentElement.removeAttribute('data-lm-neo-gamepad');
            /* say what is missing (these tests were inverted: each alert named the part that had loaded) */
            if (!window.master || !document.getElementById('animation-slider')) alert('Legend mod not responding')
            if (!window.nipplejs) alert('nipplejs not responding')
        }
    }
}, 50);
window.addEventListener('pagehide', function(ev: PageTransitionEvent) {
    if (!ev.persisted && t123) { clearInterval(t123); t123 = null; }
});
})();
