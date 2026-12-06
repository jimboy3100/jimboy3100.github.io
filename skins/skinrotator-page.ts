/* Native owner of the public Skin Rotator's page controller.
 * Keep the existing generated export strings, including whitespace and escaping.
 * This migration does not add new skin capabilities or alter game protocol. */
(function (): void {
    type VersionMap = Record<number, string>;
    type RemoteRecord = Record<string, unknown>;
    interface SkinRotatorWindow extends Window {
        agarversionDestinations?: VersionMap;
        populated?: boolean;
        started?: boolean;
        srListeners?: boolean;
        urlVersion?: string;
        test?: string;
        AgarVersionDestinations?: () => void;
        AgarVersionDestinations2?: (custom?: number | null) => void;
        startProject?: () => void;
        changeFunction?: () => void;
        populateLibConfig?: () => void;
        sA?: (id: string) => void;
        c?: (id: string) => void;
        showCode?: () => void;
        loadPage?: (start: number, page: number) => void;
        getCode?: (index: number) => void;
        imgLoaded?: (image: HTMLImageElement) => boolean;
        imgLoadedEvent?: (index: number) => void;
        lmSkinName?: (value: unknown) => string;
        isObject?: (value: unknown) => boolean;
        _verId?: (value: unknown) => number;
        _verMerge?: (force?: boolean) => void;
    }
    const runtime = window as SkinRotatorWindow;
    function element<T extends HTMLElement>(id: string | number, ctor: {new(): T}): T {
        const node = document.getElementById(String(id));
        if (!(node instanceof ctor)) throw Error('Skin Rotator: invalid element ' + id);
        return node;
    }
    function html(id: string | number): HTMLElement { return element(id, HTMLElement); }
    function image(id: string | number): HTMLImageElement { return element(id, HTMLImageElement); }
    function input(id: string): HTMLInputElement { return element(id, HTMLInputElement); }
    function area(id: string): HTMLTextAreaElement { return element(id, HTMLTextAreaElement); }
    function select(id: string): HTMLSelectElement { return element(id, HTMLSelectElement); }
    function classElement(name: string, index: number): HTMLElement {
        const node = document.getElementsByClassName(name)[index];
        if (!(node instanceof HTMLElement)) throw Error('Skin Rotator: missing ' + name + '[' + index + ']');
        return node;
    }
    function record(value: unknown): RemoteRecord | null {
        return typeof value === 'object' && value !== null ? value as RemoteRecord : null;
    }
    function parseJson(text: string): unknown { return JSON.parse(text) as unknown; }
    /* The version list helpers of LMexpress/modules/server/agar-versions.js (LM.server; its requests go
     * through snez-api.js's getSNEZ), both loaded by the page before this script */
    type VersionLists = (repoUrl: string, onServer: (record: RemoteRecord | null, status: number) => void,
        onRepo: (list: unknown[] | null) => void) => void;
    interface AgarVersions {
        verId: (v: unknown) => number;
        mergeVersions: (lists: readonly (readonly unknown[])[]) => string[];
        requestVersionLists: VersionLists;
    }
    function isVerId(f: unknown): f is AgarVersions['verId'] { return typeof f === 'function'; }
    function isMergeVersions(f: unknown): f is AgarVersions['mergeVersions'] { return typeof f === 'function'; }
    function isVersionLists(f: unknown): f is VersionLists { return typeof f === 'function'; }
    function agarVersions(): AgarVersions {
        const server = runtime.LM && runtime.LM.server;
        const verId = server && server.verId, merge = server && server.mergeVersions, lists = server && server.requestVersionLists;
        if (!isVerId(verId) || !isMergeVersions(merge) || !isVersionLists(lists)) {
            throw Error('Skin Rotator: LMexpress/modules/server/agar-versions.js is not loaded');
        }
        return { verId: verId, mergeVersions: merge, requestVersionLists: lists };
    }
    const shared = agarVersions();
    var loading = image('preview').src;
    var cookies = document.cookie.split(";");
    for (var i = 0; i < cookies.length; i++) {
        var cookie = cookies[i];
        var eqPos = cookie.indexOf("=");
        var name = eqPos > -1 ? cookie.substr(0, eqPos) : cookie;
        document.cookie = name + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
    var sid: Record<string, string> = {};
    var simg: Record<string, string> = {};
    /* Keep the original name filter used by HTML attributes and exported code. */
    function lmSkinName(v: unknown): string {
        return String(v == null ? '' : v).replace(/[^A-Za-z0-9_.\/-]/g, '');
    }
    var skin_arr: string[] = [];
    var sanim: number | undefined;
    var s = 0;
    var sa = "", si = "", ss = "";
    var version: string;
    var str = '', str2 = '';
    var mid: string[] = [], mimg: string[] = [];
    var tmp1: RegExpMatchArray | null, tmp1mg: RegExpMatchArray | null;
    var nbPage = 0;
    var sc = "", ec = "";
    var xmlhttp = new XMLHttpRequest();
    var nc = 6;
    var _verServer: RemoteRecord | null = null;
    var _verRepo: unknown[] = [];
    var _verPending = 2, _verMerged = false;

    // Keep the baseline XHR/version merge semantics; lifecycle changes are
    // listed separately in the issue, not bundled silently into migration.

/*
 * Version list = shared LMConfigVersion record on api.legendmod.ml
 * + agario/live/versions.json in this repo, sorted, newest last (agar-versions.js).
 */
function _verMerge(force?: boolean): void {
    if (!force && --_verPending > 0) return;
    if (_verMerged) return;
    _verMerged = true;
    const server = _verServer, serverList: unknown[] = [];
    if (server) Object.keys(server).forEach(function (k) { serverList.push(server[k]); });
    const dests: VersionMap = {};
    shared.mergeVersions([serverList, _verRepo]).forEach(function (v, i) { dests[i] = v; });
    runtime.agarversionDestinations = dests;
    AgarVersionDestinations2();
}
function AgarVersionDestinations() {

    runtime.agarversionDestinations = {};
    shared.requestVersionLists("agario/live/versions.json", function (stored, status) {
        if (stored) _verServer = stored;
        _verMerge();
        if (status === 0) console.log("** An error occurred during the transaction");
    }, function (list) {
        if (list) _verRepo = list;
        _verMerge();
    });
}

function AgarVersionDestinations2(custom?: number | null): void {
    const dests = runtime.agarversionDestinations;
    if (!dests || Object.keys(dests).length === 0) return;
    try {
		if (!runtime.populated){
			populateLibConfig()
			runtime.populated=true
		}
		if (custom!=null){
		localStorage.setItem('si','null');
		localStorage.setItem('sa','null');
		localStorage.setItem('ss','null');
		localStorage.setItem('speed','null');
		skin_arr=[];
		clearInterval(sanim);
		version=dests[custom];
		
		}
		else{
		select('ss-select-agarVersionDestinations').selectedIndex=Object.keys(dests).length-1
		
		version=dests[Object.keys(dests).length-1];
		}
		version=version.slice(0, -1)		
		runtime.urlVersion = "https://configs-web.agario.miniclippt.com/live/"+version+"/GameConfiguration.json";
		
		startProject()   
		runtime.started = true
		html('knownIssues2').outerHTML='<div id="knownIssues2"> - <a href='+runtime.urlVersion+' target="_blank" rel="noopener" data-i18n="site.skinrotator.destination">' + lmT('site.skinrotator.destination') + '</a> -<br></div>'
    } catch (e) { }
}
		
function isObject(val: unknown): boolean {
    if (val === null) {
        return false;
    }
    return ((typeof val === 'function') || (typeof val === 'object'));
}
//

setTimeout(function() {
   if (!runtime.started) _verMerge(true);
   if (!runtime.started){
		version='v15/3032';
		runtime.urlVersion = "https://configs-web.agario.miniclippt.com/live/"+version+"/GameConfiguration.json";

		startProject()    
		html('knownIssues2').outerHTML='<div id="knownIssues2"> - <a href='+runtime.urlVersion+' target="_blank" rel="noopener" data-i18n="site.skinrotator.destination">' + lmT('site.skinrotator.destination') + '</a> -<br></div>'
   }
}, 5000);

            function startProject() {
                if (typeof (Storage) !== "undefined" && localStorage.getItem("ss") !== null && localStorage.getItem("ss") !== "null") {
                    skin_arr = (localStorage.getItem('ss') || '').split(",");
                    if (skin_arr[0].length == 0) {
                        skin_arr = [];
                    }
                    input("speed").value = String(parseInt(String(localStorage.getItem('speed'))));
                }
                xmlhttp.onreadystatechange = function() {
                    if (this.readyState == 4 && this.status == 200) {
                        //str = this.responseText.match(/\[(.*?)\]/gi)[27];
                        /* the two skin lists by their names; the old bracket index when the file has another shape */
                        var lmCfg: RemoteRecord | null = null;
                        try {
                            var parsed = record(parseJson(this.responseText));
                            lmCfg = parsed ? record(parsed.gameConfig) : null;
                        } catch (e) { lmCfg = null; }
                        var lmEquip = lmCfg && lmCfg["Gameplay - Equippable Skins"];
                        var lmFree = lmCfg && lmCfg["Gameplay - Free Skins"];
                        var brackets = this.responseText.match(/\[(.*?)\]/gi);
                        str = Array.isArray(lmEquip) ? JSON.stringify(lmEquip) : (brackets?.[25] || '');
                        runtime.test = this.responseText;
                        var ids = str.match(/productId\":\"(.*?)\"/g) || str.match(/productId\": \"(.*?)\"/g);
                        var images = str.match(/image\":\"(.*?)\"/g) || str.match(/image\": \"(.*?)\"/g);
                        // Baseline would throw on missing arrays. Reject malformed payload
                        // before publishing new catalogue state, retaining prior visible page.
                        if (!ids || !images || ids.length !== images.length) return;
                        mid = ids;
                        mimg = images;
                        str2 = Array.isArray(lmFree) ? JSON.stringify(lmFree) : (brackets?.[26] || '');
                        tmp1 = str2.match(/id\":\"(.*?)\"/g);
                        tmp1mg = str2.match(/image\":\"(.*?)\"/g);

                        //mid = tmp1.concat(mid);
                        //mimg = tmp1mg.concat(mimg);

                        //console.log(mimg);
                        for (var i = mimg.length - 1; i > 0; i--) {
                            if (mimg[i].match(/uses\_spine/)) {								
                                mimg.splice(i, 1);
                                mid.splice(i, 1);
                            }

                        }
                        for (var i = mid.length - 1; i > 0; i--) {
                            sid[i] = lmSkinName(mid[i].replace(/\"/g, "").replace(/productId:/, "").replace(/skin\_/, "").replace(/id:/, "").replace(" ", ""));
							mimg[i]= mimg[i].replace(" ", ""); 
                        }
                        //var j=0;	
                        //for (var i = mid.length ; i < mid.length + tmp1.length -1; i++) {	

                        //sid[i]=tmp1mg[j].replace(/\"/g, "").replace(/productId:/, "").replace(/skin\_/, "");	
                        //j++
                        //}		
                        loadPage(mimg.length, 0);
                        //loadPage(sid.length,0);
                    }
                }
                ;
xmlhttp.open("GET", runtime.urlVersion || '', true);
xmlhttp.send();

if (runtime.srListeners) return;
runtime.srListeners = true;
  input('speed').addEventListener("input", function() {
    clearInterval(sanim);
    s = 0;
    sanim = setInterval(function() {
      if (s > skin_arr.length - 1) {
        s = 0;
      }
      image('preview').src = 'https://configs-web.agario.miniclippt.com/live/'+version+'/' + simg[skin_arr[s]];
      s++;
    }, parseInt(input('speed').value));
    showCode();
  });



  html('copy').addEventListener("click", function() {
    c('textarea');
  });
   html('clear').addEventListener("click", function() {
    clearInterval(sanim);skin_arr=[];input('speed').style.display='none';image('preview').src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";showCode();classElement('pagenumActive',0).click();
  });  
html('wc').addEventListener("click", function(){
if(this.className="tab"){sc="";ec="";this.className="tabActive";html('tm').className="tab";showCode();}
});
html('tm').addEventListener("click", function(){
if(this.className="tab"){this.className="tabActive";html('wc').className="tab";
sc="// ==UserScript==\n // @name AgarSkin\n // @namespace https://jimboy3100.github.io // @version 0.1\n // @description Get all skins for free!\n // @author Jimboy3100\n // @match https://agar.io/*\n // @run-at document-end\n // @grant none\n // ==/UserScript==\n var tamp=setInterval(function(){ if(document.getElementsByClassName('circle bordered skinWrapper').length>0){ clearInterval(tamp); var elem = document.body; var script = document.createElement('script'); script.innerHTML =`";
ec="`; elem.appendChild(script); } }, 100)";showCode();
}
});
}

  function sA(id: string): void {
    area(id).focus();
    area(id).select();
  }
  function c(id: string): void {
    var copyElement = document.createElement('textarea');
    copyElement.value = area(id).value;
    copyElement = document.body.appendChild(copyElement);
    copyElement.select();
    document.execCommand('copy');
    copyElement.remove();
    html('copy').style.background = "#00FF00";
    area(id).style.color = "#000000";
    area(id).style.background = "#CACACA";
    setTimeout(function() {
      area(id).style.color = "#000000";
      html('copy').style.background = "#CACACA";
      area(id).style.background = "#ffffff";
      sA('textarea');
    }, 500);
  }
  function showCode() {
    var t = new Date().getTime();
	/* shown by the generated code on agar.io when it is outdated: in the language chosen here
	 * (it goes inside a "..." string of that code, so quotes and backslashes are taken out) */
	var em=lmT('site.skinrotator.codeOutdated').replace(/["\\\n]/g, ' ');
    area('textarea').innerHTML = "";
		sa = "";
        si = "";
		ss = "";
    if (skin_arr.length > 1) {
      for (var i = 0; i < skin_arr.length; i++) {
        sa += '"' + sid[skin_arr[i]] + '",';
        si += '"' + simg[skin_arr[i]] + '",';
		ss += skin_arr[i] + ',';
      }	  	  
	  area('textarea').innerHTML = `
var exp = 0;
var d = (new Date).getTime();
if (typeof al == "undefined" && parseInt(t) + parseInt("43200000") < d) {
  var al = document.createElement("font");
  al.innerHTML = errorMsg;
  al.color = "#FF0000";
  
  exp = 1;
}

var init = setInterval(function() {
  if (typeof window.core !== "undefined" && exp == 0) {
    clearInterval(init);
    if (typeof interval !== "undefined") {
      clearInterval(interval);
    }  
    var i = 0;
    var tempName5;
    document.getElementById("play").addEventListener("click", function() {
      tempName5 = document.getElementById("nick").value;
    });  
    var interval = setInterval(function() {
      if (i >= skins.length) {       
        i = 0;
      }
      window.core.loadSkin("%" + skins[i]);
      document.getElementsByClassName("circle bordered skinWrapper")[0].innerHTML = "<img src='https://configs-web.agario.miniclippt.com/live/" + version + "/" + images[i].replace(/\.png/gi, "_low.png") + "' crossorigin='anonymous' style='width: 46px; height: 46px;'>";
	  document.getElementsByClassName("circle bordered skinWrapper")[0].children[0].style.width
      i++;
    }, speed);
  }
}, 100);`


      area('textarea').innerHTML = sc+'var version="'+version.toString()+'";var speed=' + parseInt(input('speed').value) + ';var images=[' + si.substr(0, si.length - 1) + ']; var skins=[' + sa.substr(0, sa.length - 1) + '];var t="'+t+'";var errorMsg="'+em+'";'+area('textarea').innerHTML.replace(/'/gi,"\\'")+ec;
    }
    if (skin_arr.length == 1) {
	    sa = '"' + sid[skin_arr[0]] + '",';
        si = '"' + simg[skin_arr[0]] + '",';
		ss = skin_arr[0] + ',';				
	  area('textarea').innerHTML = `
var exp = 0;
var d = (new Date).getTime();
if (typeof al == "undefined" && parseInt(t) + parseInt("43200000") < d) {
  var al = document.createElement("font");
  al.innerHTML = errorMsg;
  al.color = "#FF0000";

  exp = 1;
}

var init = setInterval(function() {
  if (typeof window.core !== "undefined" && exp == 0) {
    clearInterval(init);
    if (typeof sint !== "undefined") {
      clearInterval(sint);
    }
    document.getElementsByClassName("btn btn-play btn-primary")[0];
    addEventListener("click", function() {
      clearInterval(chat_retry);
      window.core.loadSkin("%" + skin);
    });
    document.getElementsByClassName("btn btn-play-guest btn-success")[0];
    addEventListener("click", function() {
      clearInterval(chat_retry);
      window.core.loadSkin("%" + skin);
    });
    var chat_retry = setInterval(function() {
      document.getElementsByClassName("circle bordered skinWrapper")[0].innerHTML = "<img src='https://configs-web.agario.miniclippt.com/live/" + version + "/" + image.replace(/\.png/gi, "_low.png") + "' crossorigin='anonymous' style='width: 46px; height: 46px;'>";
    }, 100);
  }
}, 100);
`;


      area('textarea').innerHTML = sc+'var version="'+version.toString()+'";var skin="' + sid[skin_arr[0]] + '";var image="' + simg[skin_arr[0]] + '";var t="'+t+'";var errorMsg="'+em+'";'+area('textarea').innerHTML.replace(/'/gi,"\\'")+ec;
	  }
	  if (typeof(Storage) !== "undefined") {
	  localStorage.setItem('si',si.substr(0, si.length - 1));
	  localStorage.setItem('sa',sa.substr(0, sa.length - 1));
	  localStorage.setItem('ss',ss.substr(0, ss.length - 1));
	  localStorage.setItem('speed',input('speed').value);
	  }
  }  
function loadPage(s: number,p: number): void{
classElement('page',0).innerHTML="<a href=''><img height='45' src=''></a>";
nbPage=Math.floor((mimg.length-1)/100)+1;
for(var i=0;i<nbPage;i++){
var st=(mimg.length)-(100*i);
var cn="pagenum";
if(i==p){cn="pagenumActive";}
classElement('page',0).innerHTML+="<a class='"+cn+"' href='javascript:void(0)' onclick='loadPage("+st+","+i+")'>"+parseInt(String(i+1))+"</a>";
}
classElement('page',0).innerHTML+="<a href='https://jimboy3100.github.io'><img height='45' src=''></a>";
classElement('page',1).innerHTML=classElement('page',0).innerHTML;
html('result').innerHTML="";
  for (var i = s-1; i >= s-100 && i>0; i--) {
    simg[i]=lmSkinName(mimg[i].replace(/\"/g, "").replace(/image:/, ""));
    html('result').innerHTML += "<div onclick='getCode(" + i + ");' class='div' id='div"+i+"'><img onerror='imgLoadedEvent(" + i + ");' alt='"+sid[i].replace(/\_/gi," ")+"' title='"+sid[i].replace(/\_/gi," ")+"' class='img' id='" + i + "' width='100' src='https://configs-web.agario.miniclippt.com/live/"+version+"/" + simg[i] + "'><span style='margin-top: 20px;display: inline-block;'>"+sid[i].replace(/\_/gi,' ')+"</span></div>";
if(skin_arr.length>0 && skin_arr.indexOf(i.toString())!=-1){
image(i).setAttribute("style","-webkit-filter:grayscale(100%)");
html('div'+i).style.background = "rgb(0, 255, 0)";
}
	}
var ns="var newSkins=[";
for(var m=mimg.length-1;m>=mimg.length-nc && p==0;m--){
var div = document.createElement("div");
div.className="nl";
html('div'+m).appendChild(div);
ns+='"'+simg[m]+'",';
}
getCode(0);
if(p==0){console.log(ns.substr(0,ns.length-1)+'];var version="'+version+'";');}
}
  function getCode(a: number): void {
    clearInterval(sanim);
    image('preview').innerHTML = "";
	if(a>0){
    if (html('div'+a).style.background != "rgb(0, 255, 0)") {
    image(a).setAttribute("style","-webkit-filter:grayscale(100%)");
	html('div'+a).style.background = "rgb(0, 255, 0)";
      skin_arr.push(a.toString());
    } else {
      image(a).setAttribute("style","-webkit-filter:grayscale(0%)");
	  html('div'+a).style.background = "#000000";
      if (skin_arr.indexOf(a.toString()) >= 0) {
        skin_arr.splice(skin_arr.indexOf(a.toString()), 1);
      };
    }
	}
    if (skin_arr.length > 1) {
      input('speed').style.display = "block";
      s = 0;
      sanim = setInterval(function() {
        if (s > skin_arr.length - 1) {
          s = 0;
        }
        image('preview').src = 'https://configs-web.agario.miniclippt.com/live/'+version+'/' + simg[skin_arr[s]];
        s++;
      }, parseInt(input('speed').value));
      showCode();
    } else {
      input('speed').style.display = "none";
	  if(skin_arr.length == 1){
      image('preview').src = 'https://configs-web.agario.miniclippt.com/live/'+version+'/' + simg[skin_arr[0]];
      }
	  else{image('preview').src = loading;
}
	  showCode();
    }
  }
function imgLoaded(imgElement: HTMLImageElement): boolean {
  return imgElement.complete && imgElement.naturalHeight !== 0;
}
function imgLoadedEvent(i: number): void {
setTimeout(function() {
image(i).src= 'https://www.legendmod.ml/LMexpress/skins/vanilla/iconImageNotFound.png'
//console.log(imgLoaded(image(i)),i);
}, 10);
}
 function populateLibConfig() {
     var versionsSelect = select("ss-select-agarVersionDestinations");
     const dests = runtime.agarversionDestinations || {};
     for (var i = 0; i < Object.keys(dests).length; i++) {
         versionsSelect.options[versionsSelect.options.length] = new Option(dests[i])
     }
 }
 function changeFunction(){
	AgarVersionDestinations2(select('ss-select-agarVersionDestinations').selectedIndex)
 }

    // Keep callable globals used by existing static and dynamically generated
    // HTML handlers. Other mutable working variables are now private to this owner.
    // Review external consumers of historical implicit globals before merging.
    runtime.AgarVersionDestinations = AgarVersionDestinations;
    runtime.AgarVersionDestinations2 = AgarVersionDestinations2;
    runtime.startProject = startProject;
    runtime.changeFunction = changeFunction;
    runtime.populateLibConfig = populateLibConfig;
    runtime.sA = sA;
    runtime.c = c;
    runtime.showCode = showCode;
    runtime.loadPage = loadPage;
    runtime.getCode = getCode;
    runtime.imgLoaded = imgLoaded;
    runtime.imgLoadedEvent = imgLoadedEvent;
    runtime.lmSkinName = lmSkinName;
    runtime.isObject = isObject;
    runtime._verId = shared.verId;
    runtime._verMerge = _verMerge;

    // Original version requests start once during inline execution.
    AgarVersionDestinations();
})();
