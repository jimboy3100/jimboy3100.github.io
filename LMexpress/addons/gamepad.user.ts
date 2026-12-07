// ==UserScript==
// @name         gamepad by ɴᴇᴏ
// @version      2.0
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
/* Two loaders run this file: LMexpress.sniff3.js (opt-in, page script) and the agar.io/mobile
 * mode of LMexpress.user.js (inside the userscript sandbox, so window flags are not shared).
 * Both share the page's DOM, so the checks below use it:
 * - LMmobile.js (play.html adds its tag on touch-only devices) has the newer touch controls;
 *   with both, the phone got two sets of buttons.
 * - run once, whichever loader comes first. */
if (document.querySelector('script[src*="/LMmobile/LMmobile.js"]')) return;
if (document.documentElement.hasAttribute('data-lm-neo-gamepad')) return;
document.documentElement.setAttribute('data-lm-neo-gamepad', '1');
setTimeout(function() {
legendmod.autoZoom=true;	
if ($("#legendhelper")){
	//closecustomskinsIframe2020()
}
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



var canvas = document.getElementById('canvas');
    var ci = setInterval(function(){
    if(canvas) return clearInterval(ci)
        //document.getElementById('overlays').style.zIndex='100'
        canvas = document.getElementById('canvas');
    },500)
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

var cs = getComputedStyle(zone)
var cw: number, ch: number
function resizes(): void {
  cw = Number(cs.width.match(/[-0-9.]+/)![0])
  ch = Number(cs.height.match(/[-0-9.]+/)![0])
}
resizes()
window.addEventListener('resize',resizes)
var manager = nipplejs!.create(options);

var start={x:0,y:0}
manager.on('start', function (_evt, data) {
    start.x=data.position.x
    start.y=data.position.y
    //console.log(evt,data)
});

manager.on('move', function (_evt, data) {
    //console.log(evt,data)
    //var x=(ch/2)+(data.position.y-start.y)*(ch/70)*data.force
    //var y=(cw/2)+(data.position.x-start.x)*(ch/70)*data.force
    var x=(ch/2)+(data.position.y-start.y)*(ch/100)*(data.force<1?0.5:data.force/2)
    var y=(cw/2)+(data.position.x-start.x)*(ch/100)*(data.force<1?0.5:data.force/2)
    //console.log(data.force)
    cur.style.top= x+'px'
    cur.style.left=y+'px'
    mouseto(canvas!,y,x)

});

function mouseto(context: HTMLElement, X: number, Y: number): void {
  context.dispatchEvent(
		new MouseEvent( 'mousemove', {
    	clientX:X,
    	clientY:Y
  }))
}



window.keyDown = function(this: string | number | null): void {
//console.log(document.onkeydown,this,'keydown')
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true, cancelable: true, keyCode: ~~(this as unknown as number)
    })
  )
}
window.keyUp = function(this: string | number | null): void {
//console.log(document.onkeyup,this,'keyup')
  document.dispatchEvent(
    new KeyboardEvent("keyup", {
      bubbles: true, cancelable: true, keyCode: ~~(this as unknown as number)
    })
  )
}


var Buttons = document.querySelectorAll('[key]')
for(var i=0;Buttons.length>i;i++){
    Buttons[i].addEventListener("touchstart", window.keyDown.bind(Buttons[i].getAttribute('key')), false)
    Buttons[i].addEventListener("touchend", window.keyUp.bind(Buttons[i].getAttribute('key')), false)
}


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

}

//window.master=true
//* LOADER *///
var timeStep = 2000; //  = n * 1000 ms
var t123 = setInterval(function() {
    timeStep == 2000 && ((document.head.appendChild(document.createElement('script')) as HTMLScriptElement).src = 'https://cdn.jsdelivr.net/npm/nipplejs@0.10.2/dist/nipplejs.min.js')
    if(!!window.master && document.getElementById('animation-slider') && !!window.nipplejs) {
        clearInterval(t123)
        init()
    } else {
        if(!--timeStep) {
            clearInterval(t123);
            /* say what is missing (these tests were inverted: each alert named the part that had loaded) */
            if (!window.master || !document.getElementById('animation-slider')) alert('Legend mod not responding')
            if (!window.nipplejs) alert('nipplejs not responding')
        }
    }
}, 50)
})();
