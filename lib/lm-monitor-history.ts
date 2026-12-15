/* Native history page controller. Existing server authorization remains mandatory.
 * No additional endpoints, data collection, identity association or persistence.
 * Shared formatting and authentication: lib/lm-monitor-common.ts (LMMonitorCommon). */
(function (): void {
    'use strict';
    type JsonRecord = Record<string, unknown>;
    type Scalar = string | number | null;
    interface TagRow {tag: string; tagPlain: string;}
    interface HistoryPlayer extends TagRow {
        player_id: Scalar;
        nickname: string;
        first_nickname: string;
        first_name: string;
        last_name: string;
        aid: Scalar;
        agario_uid: Scalar;
        agario_level: Scalar;
        country: string;
        total_play_secs: number | null;
        total_sessions: number | null;
        first_seen: number | null;
        last_seen: number | null;
    }
    interface HistorySession extends TagRow {
        player_id: Scalar;
        session_id: Scalar;
        nickname: string;
        aid: Scalar;
        started_at: number | null;
        ended_at: number | null;
        duration_secs: number | null;
        server: string;
        region: string;
        mode: string;
        agario_level: Scalar;
        country: string;
        incomplete: boolean;
        ongoing: boolean;
    }
    type SearchResults =
        | {type:'players';data:HistoryPlayer[]}
        | {type:'sessions';data:HistorySession[]};
    interface PopupContext {ip:string;pid:string;sid:string;cc:string;hidden:boolean;}
    interface PopupAnchor {left:number;top:number;bottom:number;}
    // Existing authorized popup compatibility only; no new fields or data paths.
    interface PopupInfo {
        ip?:string;
        geo?:{country?:string;city?:string;region?:string;timezone?:string};
        ip_summary?:{sessions?:Scalar;players?:Scalar;first_seen?:number;last_seen?:number};
        player?:{player_id?:string;agario_uid?:string;aid?:string;first_seen?:number;last_seen?:number;total_sessions?:Scalar;total_play_secs?:number};
        /* Array, not ReadonlyArray: Array.isArray narrows a ReadonlyArray to any[] */
        player_ips?:Array<{ip:string;country?:string;sessions?:Scalar;last_seen?:number}>;
        ip_players?:Array<{player_id:string;nickname?:string;sessions?:Scalar}>;
    }
    function requireRecord(value:unknown):JsonRecord {
        const r=LMMonitorCommon.record(value);
        if(!r)throw Error('Invalid history response record');
        return r;
    }
    function str(v:unknown):string {return typeof v==='string'?v:'';}
    function scalar(v:unknown):Scalar {
        if(typeof v==='string')return v;
        if(typeof v==='number'&&Number.isFinite(v))return v;
        return null;
    }
    function num(v:unknown):number|null {
        if(typeof v!=='number'&&typeof v!=='string')return null;
        if(typeof v==='string'&&!v.trim())return null;
        const n=Number(v);
        return Number.isFinite(n)?n:null;
    }
    function decodePlayer(value:unknown):HistoryPlayer {
        const p=requireRecord(value);
        return {
            player_id:scalar(p['player_id']),nickname:str(p['nickname']),
            first_nickname:str(p['first_nickname']),first_name:str(p['first_name']),
            last_name:str(p['last_name']),aid:scalar(p['aid']),agario_uid:scalar(p['agario_uid']),
            agario_level:scalar(p['agario_level']),country:str(p['country']),
            tag:str(p['tag']),tagPlain:str(p['tagPlain']),total_play_secs:num(p['total_play_secs']),
            total_sessions:num(p['total_sessions']),first_seen:num(p['first_seen']),
            last_seen:num(p['last_seen'])
        };
    }
    function decodeSession(value:unknown):HistorySession {
        const p=requireRecord(value);
        return {
            player_id:scalar(p['player_id']),session_id:scalar(p['session_id']),
            nickname:str(p['nickname']),aid:scalar(p['aid']),started_at:num(p['started_at']),
            ended_at:num(p['ended_at']),duration_secs:num(p['duration_secs']),
            server:str(p['server']),region:str(p['region']),mode:str(p['mode']),
            agario_level:scalar(p['agario_level']),country:str(p['country']),
            tag:str(p['tag']),tagPlain:str(p['tagPlain']),
            incomplete:!!p['incomplete'],ongoing:!!p['ongoing']
        };
    }
    function decodeRows<T>(value:unknown,decode:(row:unknown)=>T):T[] {
        if(!Array.isArray(value))throw Error('Invalid history response list');
        return value.map((row:unknown)=>decode(row));
    }
    async function readJson(response:Response, options?: LmMonitorRequestOptions):Promise<unknown> {
        if(!response.ok)throw Error('History request failed ('+response.status+')');
        const result:unknown=await gate.readJson(response, options);
        return result;
    }
    function required(id:string):HTMLElement {
        const node=document.getElementById(id);
        if(!node)throw Error('History: missing #'+id);
        return node;
    }
    function control(id:string):HTMLInputElement|HTMLSelectElement {
        const node=required(id);
        if(node instanceof HTMLInputElement||node instanceof HTMLSelectElement)return node;
        throw Error('History: invalid input #'+id);
    }
    function searchInput():HTMLInputElement {
        const node=control('search-q');
        if(node instanceof HTMLInputElement)return node;
        throw Error('History: invalid input #search-q');
    }
    const API='https://api.legendmod.ml';
    const PAGE_SIZE=50;
    let lastSearchResults:SearchResults|null=null;
    let lastPlayerSessions:HistorySession[]|null=null;
    let resultsPage=0,detailPage=0;
    // Generation counters contain no credential or identifying information.
    // They invalidate UI publication, not authorize a request.
    let sessionEpoch=0,viewEpoch=0,statsEpoch=0;
    let viewController: AbortController | null = null;
    let populationController: AbortController | null = null;
    let statsController: AbortController | null = null;
    function invalidateView():void {
        ++viewEpoch;
        viewController?.abort();
        viewController = null;
        closeIpPop();
    }
    function clearPlayerDetail(): void {
        lastPlayerSessions = null;
        detailPage = 0;
        for (const id of ['detail-header', 'events-body', 'detail-pagination']) {
            required(id).textContent = '';
        }
    }
    function clearAuthorizedView():void {
        ++sessionEpoch;
        ++statsEpoch;
        statsController?.abort();
        statsController = null;
        clearPopulation();
        invalidateView();
        clearPlayerDetail();
        // Back to the page's idle search view: no rendered result stays after authorization changes.
        resetResults();
        for(const id of ['stat-players','stat-sessions','stat-events','stat-avgsession','stat-playtime'])
            required(id).textContent='—';
        LMMonitorView.durations(null);
        showSection('results');
    }
    const gate=LMMonitorCommon.createGate({
        kind:'history',validationUrl:API+'/history/stats',expectedUsername:'Jan',
        onAuthorized:()=>{clearAuthorizedView();init();},
        onUnauthorized:clearAuthorizedView
    });
    const apiFetch=gate.apiFetch;
    const checkAuth=gate.checkAuth;
    gate.bind();
    function _lmMonT(k:string,en:string):string{return LMMonitorCommon.translate(k,en);}
    function esc(v:unknown):string{return LMMonitorCommon.escape(v);}
    function ccOf(v:unknown):string{return LMMonitorCommon.countryCode(v);}
    function formatTime(v:number|null|undefined):string{return LMMonitorCommon.formatTime(v);}
    function formatDuration(v:number|null|undefined):string{return LMMonitorCommon.formatDuration(v);}
    function timeAgo(v:number):string{return LMMonitorCommon.timeAgo(v,'history');}
    function parseServer(v:string):Pick<LmMonitorServerParts,'id'|'region'|'mode'> {
        const {id,region,mode}=LMMonitorCommon.parseServer(v);
        return {id,region,mode};
    }
    function toLocalISOString(d:Date):string{return LMMonitorCommon.toLocalISOString(d);}
    function renderPagination(id:string,count:number,current:number,onPage:(page:number)=>void):void {
        LMMonitorCommon.renderPagination(id,count,current,onPage,'history');
    }

/* The clan tag column. Current clients send the tag itself (tagPlain) and its hash (tag:
 * "h:" + FNV-1a 32); a client without the plain tag (an older Legend Mod / Legend Express
 * build still in a browser cache) sends only the hash. Players with the same clan tag have
 * the same hash, so the plain tag is learned from every row that sent both and kept in this
 * browser (lmMonTagHashes) for later visits; a hash nobody sent with its tag stays shown as
 * the hash, marked. */
const LM_MON_TAG_KEY = 'lmMonTagHashes';
let _lmMonTags:Record<string,string>=(function(){
    const out:Record<string,string>=Object.create(null);
    try {
        const parsed=LMMonitorCommon.record(JSON.parse(localStorage.getItem(LM_MON_TAG_KEY)||'{}') as unknown);
        if(parsed)for(const [key,value] of Object.entries(parsed)){
            if(/^h:[0-9a-f]{8}$/.test(key)&&typeof value==='string')out[key]=value;
        }
    }catch(_){}
    return out;
})();
function lmMonLearnTags(rows:readonly TagRow[]):void {
    let changed = false;
    (rows || []).forEach(function (p) {
        if (p && p.tagPlain && /^h:[0-9a-f]{8}$/.test(p.tag || '') && (!Object.prototype.hasOwnProperty.call(_lmMonTags, p.tag) || _lmMonTags[p.tag] !== p.tagPlain)) { _lmMonTags[p.tag] = p.tagPlain; changed = true; }
    });
    if (changed) { try { localStorage.setItem(LM_MON_TAG_KEY, JSON.stringify(_lmMonTags)); } catch (e) { } }
}
function lmMonTagCell(p:TagRow):string {
    const learned = !p.tagPlain && p.tag && Object.prototype.hasOwnProperty.call(_lmMonTags, p.tag) ? _lmMonTags[p.tag] : '';
    const text = p.tagPlain || learned || p.tag || '';
    if (!text) return '';
    const title = p.tagPlain ? '' : learned ? ' title="This player\'s Legend Mod version sends only the hashed tag; the tag is known from another player with the same tag"' : ' title="Hashed tag: this player\'s Legend Mod version sends no plain tag, and no other player with this tag has been seen"';
    return '<span class="tag-badge"' + title + '>' + esc(text) + '</span>';
}
/* country code goes into a class name and the page: only two letters */
function flagHtml(cc:string):string {
    cc = (cc || 'un').toLowerCase();
    return cc !== 'un' ? `<span class="flag-icon flag-icon-${cc}"></span>` : '🌐';
}

/* the flag (and code) is a button: a click shows the IP and connection facts */
function flagBtn(cc:string,pid:Scalar,sid:Scalar):string {
    return '<button type="button" class="country-cell flag-btn" data-pid="' + esc(pid || '') + '" data-sid="' + esc(sid || '') + '" data-cc="' + cc + '" title="' + esc(_lmMonT('site.monitor.history.ipPop.show', 'Show IP and connection details')) + '">'
        + flagHtml(cc) + ' <span class="country-code">' + (cc !== 'un' ? cc : '') + '</span></button>';
}

// --- Flag popover: the player's IP and connection facts (monitor key only) ---
const IP_INFO_URL = API + '/history/ip-info';
let ipPop:HTMLDivElement|null=null;
let ipPopKey='',ipPopToken=0;
let ipPopController: AbortController | null = null;
function ipPopTime(ts?:number):string { return ts ? new Date(ts * 1000).toLocaleString() : '—'; }
function ipPopDur(secs?:number):string { secs = secs || 0; const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60); return h > 0 ? h + 'h ' + m + 'm' : m + 'm'; }
function ipPopCountry(cc:string):string {
    if (cc === 'un') return _lmMonT('site.monitor.history.ipPop.unknownCountry', 'Unknown country');
    try { return new Intl.DisplayNames([document.documentElement.lang || 'en', 'en'], { type: 'region' }).of(cc.toUpperCase()) || cc.toUpperCase(); }
    catch (e) { return cc.toUpperCase(); }
}
function ipPopRow(k:string,v:string):string { return '<div class="ip-pop-row"><span class="k">' + esc(k) + '</span><span class="v">' + v + '</span></div>'; }
function ipPopFlag(cc:string):string { return cc !== 'un' ? '<span class="flag-icon flag-icon-' + cc + '"></span>' : '🌐'; }
/* d: what the row knows; info: the /history/ip-info answer (null while loading or on an older server) */
function renderIpPop(d:PopupContext,info:PopupInfo|null,state:'loading'|'done'):string {
    const geo = info && info.geo;
    const cc = ccOf(geo && geo.country ? geo.country : d.cc);
    const ip = (info && info.ip) || d.ip;
    const na = '<span class="na">' + esc(_lmMonT('site.monitor.history.ipPop.notAvailable', 'not available')) + '</span>';
    let h = '<div class="ip-pop-head">' + ipPopFlag(cc) + ' <strong>' + esc(ipPopCountry(cc)) + '</strong>'
        + (cc !== 'un' ? ' <span class="country-code">' + cc + '</span>' : '')
        + '<button type="button" class="ip-pop-x" aria-label="' + esc(_lmMonT('site.monitor.history.ipPop.close', 'Close')) + '">×</button></div>';
    h += ipPopRow(_lmMonT('site.monitor.history.ipPop.ip', 'IP'), ip ? '<span class="mono">' + esc(ip) + '</span>' : na);
    if (d.hidden) h += '<div class="ip-pop-note">' + esc(_lmMonT('site.monitor.history.ipPop.hidden', 'Country hidden from other players (player setting)')) + '</div>';
    if (geo) {
        const loc = [geo.city, geo.region].filter(Boolean).join(', ');
        if (loc) h += ipPopRow(_lmMonT('site.monitor.history.ipPop.location', 'Location'), esc(loc));
        if (geo.timezone) h += ipPopRow(_lmMonT('site.monitor.history.ipPop.timezone', 'Time zone'), esc(geo.timezone));
    }
    const s = info && info.ip_summary;
    if (s && s.sessions) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.history.ipPop.thisIp', 'This IP')) + '</div>';
        h += ipPopRow(_lmMonT('site.monitor.history.ipPop.sessions', 'Sessions'), esc(s.sessions));
        h += ipPopRow(_lmMonT('site.monitor.history.ipPop.players', 'Players'), esc(s.players));
        h += ipPopRow(_lmMonT('site.monitor.history.ipPop.firstSeen', 'First seen'), esc(ipPopTime(s.first_seen)));
        h += ipPopRow(_lmMonT('site.monitor.history.ipPop.lastSeen', 'Last seen'), esc(ipPopTime(s.last_seen)));
    }
    const p = info && info.player;
    const pidVal = (p && p.player_id) || d.pid;
    const uidVal = p && p.agario_uid;
    const aidVal = p && p.aid;
    if (p || pidVal) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.history.ipPop.thisPlayer', 'This player')) + '</div>';
        if (pidVal) h += ipPopRow(_lmMonT('site.monitor.history.ipPop.playerId', 'Player ID'), '<span class="mono">' + esc(pidVal) + '</span>');
        if (aidVal) h += ipPopRow(_lmMonT('site.monitor.history.ipPop.realmId', 'Agar ID'), '<span class="mono">' + esc(aidVal) + '</span>');
        if (uidVal && uidVal !== aidVal) h += ipPopRow(_lmMonT('site.monitor.history.ipPop.agarUid', 'UID'), '<span class="mono">' + esc(uidVal) + '</span>');
        if (p) {
            h += ipPopRow(_lmMonT('site.monitor.history.ipPop.firstSeen', 'First seen'), esc(ipPopTime(p.first_seen)));
            h += ipPopRow(_lmMonT('site.monitor.history.ipPop.lastSeen', 'Last seen'), esc(ipPopTime(p.last_seen)));
            h += ipPopRow(_lmMonT('site.monitor.history.ipPop.sessions', 'Sessions'), esc(p.total_sessions || 0));
            h += ipPopRow(_lmMonT('site.monitor.history.ipPop.playTime', 'Play time'), esc(ipPopDur(p.total_play_secs)));
        }
    }
    const otherIps = Array.isArray(info?.player_ips) ? info.player_ips.filter(r => r && typeof r.ip === 'string' && r.ip !== ip) : [];
    if (otherIps.length) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.history.ipPop.otherIps', 'Other IPs of this player')) + '</div><ul class="ip-pop-list">'
            + otherIps.map(r => '<li><span>' + ipPopFlag(ccOf(r.country)) + ' <span class="mono">' + esc(r.ip) + '</span></span><span>' + esc(r.sessions) + ' × · ' + esc(ipPopTime(r.last_seen)) + '</span></li>').join('') + '</ul>';
    }
    const others = Array.isArray(info?.ip_players) ? info.ip_players.filter(r => r && typeof r.player_id === 'string' && r.player_id !== d.pid) : [];
    if (others.length) {
        h += '<div class="ip-pop-sub">' + esc(_lmMonT('site.monitor.history.ipPop.otherPlayers', 'Other players on this IP')) + '</div><ul class="ip-pop-list">'
            + others.map(r => '<li><span>' + esc(r.nickname || r.player_id) + '</span><span>' + esc(r.sessions) + ' ×</span></li>').join('') + '</ul>';
    }
    if (state === 'loading') h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.history.ipPop.loading', 'Loading...')) + '</div>';
    else if (!info) h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.history.ipPop.noDetails', 'No more details from the server.')) + '</div>';
    else if (geo) h += '<div class="ip-pop-foot">' + esc(_lmMonT('site.monitor.history.ipPop.geoNote', 'Location from the server\'s own GeoIP data, approximate.')) + '</div>';
    return h;
}
function placeIpPop(a:PopupAnchor):void {
    if (!ipPop) return;
    const w = ipPop.offsetWidth, ht = ipPop.offsetHeight, vw = document.documentElement.clientWidth;
    const left = Math.max(window.scrollX + 8, Math.min(a.left, window.scrollX + vw - w - 8));
    const below = a.bottom + 6, above = a.top - ht - 6;
    ipPop.style.left = left + 'px';
    const top = below + ht <= window.scrollY + window.innerHeight - 8 ? below : above;
    ipPop.style.top = Math.max(window.scrollY + 8, Math.min(top, window.scrollY + window.innerHeight - ht - 8)) + 'px';
}
function closeIpPop() {
    ++ipPopToken;
    ipPopController?.abort();
    ipPopController = null;
    if (ipPop) {
        ipPop.remove();
        ipPop = null;
    }
    ipPopKey = '';
}
function openIpPop(btn:HTMLElement):void {
    const d = { ip: btn.dataset['ip'] || '', pid: btn.dataset['pid'] || '', sid: btn.dataset['sid'] || '', cc: ccOf(btn.dataset['cc']), hidden: btn.dataset['hidden'] === '1' };
    const key = [d.ip, d.pid, d.sid, d.cc].join('|');
    if (ipPop && ipPopKey === key) { closeIpPop(); return; }
    closeIpPop();
    const r = btn.getBoundingClientRect();
    const anchor = { left: r.left + window.scrollX, top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
    ipPop = document.createElement('div');
    ipPop.className = 'ip-pop';
    ipPop.setAttribute('role', 'dialog');
    document.body.appendChild(ipPop);
    ipPopKey = key;
    const token = ++ipPopToken;
    const show = (info:PopupInfo|null,state:'loading'|'done'):void => { if (token !== ipPopToken || !ipPop) return; ipPop.innerHTML = renderIpPop(d, info, state); placeIpPop(anchor); };
    if (!d.ip && !d.pid && !d.sid) { show(null, 'done'); return; }
    show(null, 'loading');
    const q = new URLSearchParams();
    if (d.ip) q.set('ip', d.ip);
    if (d.pid) q.set('player', d.pid);
    if (d.sid) q.set('session', d.sid);
    /* an older server answers this path with its endpoint list: then only the row's data is shown */
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    ipPopController = controller;
    const options = controller ? { signal: controller.signal } : undefined;
    apiFetch(IP_INFO_URL + '?' + q, options).then(res => res.ok ? gate.readJson(res, options) : null)
        .then((j:unknown)=>{
            // Existing endpoint shape; assertion is not schema verification.
            const data=LMMonitorCommon.record(j);
            show(data&&'geo' in data?data as PopupInfo:null,'done');
        })
        .catch(() => show(null, 'done')).finally(() => {
        if (ipPopController === controller) {
            ipPopController = null;
        }
    });
}
document.addEventListener('click', function (e) {
    const target=e.target instanceof Element?e.target:null;
    const btn=target?.closest<HTMLElement>('.flag-btn');
    if (btn) { e.preventDefault(); e.stopPropagation(); openIpPop(btn); return; }
    if(ipPop&&(!target||!ipPop.contains(target)||target.closest('.ip-pop-x')))closeIpPop();
}, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeIpPop(); });

const modeColors:Record<string,string> = Object.assign(Object.create(null), { ffa: '#00b894', teams: '#0984e3', experimental: '#6c5ce7', party: '#e17055', battleroyale: '#d63031' });

// --- Fetch Stats ---
    interface PopulationHour { start:number; seconds:number; peak:number|null; }
    interface PopulationDay { start:number; seconds:number; unique:number|null; }
    interface PopulationHeat { seconds:number; connectionSeconds:number; }
    interface PopulationData { from:number; to:number; coverage:number; unique:number; sessions:number; peak:number|null; seconds:number; excluded:number; hours:PopulationHour[]; days:PopulationDay[]; heat:PopulationHeat[]; }
    interface PopulationPoint { label:string; value:number|null; }
    let populationEpoch = 0;
    function populationInteger(value:unknown):number|null {
        return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
    }
    function decodePopulation(value:unknown):PopulationData|null {
        const root = LMMonitorCommon.record(value);
        if (!root || root['schema'] !== 1 || !Array.isArray(root['hours']) || !Array.isArray(root['days']) || !Array.isArray(root['heat']))
            return null;
        const from = populationInteger(root['from']), to = populationInteger(root['to']), coverage = populationInteger(root['coverageFrom']);
        const unique = populationInteger(root['unique']), sessions = populationInteger(root['sessions']), peak = populationInteger(root['peak']);
        const seconds = populationInteger(root['connectionSeconds']), excluded = populationInteger(root['excludedOpen']);
        if (from === null || to === null || coverage === null || to <= from || to-from > 30*86400 ||
            coverage < from || coverage > to || to > 253402300799 || unique === null || sessions === null || seconds === null || excluded === null ||
            root['hours'].length > 721 || root['days'].length > 31 || root['heat'].length !== 168)
            return null;
        const hours:PopulationHour[] = [];
        for (const raw of root['hours']) {
            const row = LMMonitorCommon.record(raw);
            const start = populationInteger(row?.['start']), duration = populationInteger(row?.['seconds']), peak = populationInteger(row?.['peak']);
            if (start === null || duration === null || duration > 3600 || (duration > 0 && peak === null))
                return null;
            hours.push({start,seconds:duration,peak:duration ? peak : null});
        }
        const days:PopulationDay[] = [];
        for (const raw of root['days']) {
            const row = LMMonitorCommon.record(raw);
            const start = populationInteger(row?.['start']), duration = populationInteger(row?.['seconds']), unique = populationInteger(row?.['unique']);
            if (start === null || duration === null || duration > 86400 || (duration > 0 && unique === null))
                return null;
            days.push({start,seconds:duration,unique:duration ? unique : null});
        }
        const heat:PopulationHeat[] = [];
        for (const raw of root['heat']) {
            const row = LMMonitorCommon.record(raw);
            const seconds = populationInteger(row?.['seconds']), connectionSeconds = populationInteger(row?.['connectionSeconds']);
            if (seconds === null || connectionSeconds === null)
                return null;
            heat.push({seconds,connectionSeconds});
        }
        return {from,to,coverage,unique,sessions,peak,seconds,excluded,hours,days,heat};
    }
    interface RetentionSummary { eligible:number; returned:number; }
    interface RetentionDay { start:number; newIds:number; returningIds:number; partial:boolean; available:boolean; }
    interface RetentionCohort { start:number; size:number; d1:number|null; d7:number|null; }
    interface RetentionData { newIds:number; returningIds:number; excludedEphemeral:number; d1:RetentionSummary; d7:RetentionSummary; days:RetentionDay[]; cohorts:RetentionCohort[]; }
    function decodeRetention(value:unknown):RetentionData|null {
        const root=LMMonitorCommon.record(value);
        if(!root||root['schema']!==1||!Array.isArray(root['days'])||root['days'].length>31||!Array.isArray(root['cohorts'])||root['cohorts'].length>30)
            return null;
        const newIds=populationInteger(root['newIds']),returningIds=populationInteger(root['returningIds']),excludedEphemeral=populationInteger(root['excludedEphemeral']);
        if(newIds===null||returningIds===null||excludedEphemeral===null) return null;
        const summaries:RetentionSummary[]=[];
        for(const key of ['d1','d7']){
            const row=LMMonitorCommon.record(root[key]);
            const eligible=populationInteger(row?.['eligible']),returned=populationInteger(row?.['returned']);
            if(eligible===null||returned===null||returned>eligible) return null;
            summaries.push({eligible,returned});
        }
        const days:RetentionDay[]=[];
        for(const raw of root['days']){
            const row=LMMonitorCommon.record(raw),start=populationInteger(row?.['start']),fresh=populationInteger(row?.['newIds']),returning=populationInteger(row?.['returningIds']);
            if(start===null||start>253402300799||start%86400!==0||fresh===null||returning===null||typeof row?.['partial']!=='boolean'||typeof row?.['available']!=='boolean') return null;
            days.push({start,newIds:fresh,returningIds:returning,partial:row['partial'],available:row['available']});
        }
        const cohorts:RetentionCohort[]=[];
        for(const raw of root['cohorts']){
            const row=LMMonitorCommon.record(raw),start=populationInteger(row?.['start']),size=populationInteger(row?.['size']);
            const d1=populationInteger(row?.['d1']),d7=populationInteger(row?.['d7']);
            if(start===null||start>253402300799||start%86400!==0||size===null||size===0||
                (row?.['d1']!==null&&(d1===null||d1>size))||(row?.['d7']!==null&&(d7===null||d7>size))) return null;
            cohorts.push({start,size,d1,d7});
        }
        return {newIds,returningIds,excludedEphemeral,d1:summaries[0],d7:summaries[1],days,cohorts};
    }
    function retentionRate(returned:number,eligible:number):string {
        return eligible ? (100*returned/eligible).toFixed(1)+'%' : '–';
    }
    function clearRetention(message=''):void {
        required('lm-ret-status').textContent=message;
        for(const id of ['lm-ret-new','lm-ret-returning','lm-ret-d1','lm-ret-d7']) required(id).textContent='–';
        for(const id of ['lm-ret-daily','lm-ret-cohorts','lm-ret-d1-base','lm-ret-d7-base']) required(id).textContent='';
    }
    function renderRetention(value:unknown,hasCoverage:boolean):void {
        clearRetention();
        if(!hasCoverage){required('lm-ret-status').textContent=_lmMonT('site.monitor.history.ret.noCoverage','No recorded history coverage.');return;}
        if(LMMonitorCommon.record(value)?.['error']==='range_too_large'){required('lm-ret-status').textContent=_lmMonT('site.monitor.history.ret.tooManyStarts','Too many connection starts; select a shorter period.');return;}
        const data=decodeRetention(value);
        if(!data){required('lm-ret-status').textContent=_lmMonT('site.monitor.history.ret.unavailableApi','Retention analytics unavailable on this API version.');return;}
        required('lm-ret-new').textContent=String(data.newIds);
        required('lm-ret-returning').textContent=String(data.returningIds);
        required('lm-ret-d1').textContent=retentionRate(data.d1.returned,data.d1.eligible);
        required('lm-ret-d7').textContent=retentionRate(data.d7.returned,data.d7.eligible);
        required('lm-ret-d1-base').textContent=LMMonitorCommon.format(_lmMonT('site.monitor.history.ret.eligibleBase','{returned} / {eligible} eligible IDs'),{returned:data.d1.returned,eligible:data.d1.eligible});
        required('lm-ret-d7-base').textContent=LMMonitorCommon.format(_lmMonT('site.monitor.history.ret.eligibleBase','{returned} / {eligible} eligible IDs'),{returned:data.d7.returned,eligible:data.d7.eligible});
        required('lm-ret-status').textContent=LMMonitorCommon.format(_lmMonT('site.monitor.history.ret.status','Recorded connection starts · {excluded} session-scoped IDs excluded · partial UTC days marked *; hatched bars indicate unavailable coverage'),{excluded:data.excludedEphemeral});
        const maximum=Math.max(1,...data.days.map(d=>d.newIds+d.returningIds));
        required('lm-ret-daily').innerHTML=data.days.map(d=>{
            const label=populationTime(d.start,true)+(d.partial?'*':'');
            if(!d.available) return '<div class="lm-ret-row" title="'+esc(_lmMonT('site.monitor.history.ret.noRecordedCoverage','No recorded coverage'))+'"><span>'+esc(label)+'</span><span class="lm-ret-track lm-pop-missing"></span><strong>–</strong></div>';
            const desc=LMMonitorCommon.format(_lmMonT('site.monitor.history.ret.dailyRowTitle','{label} UTC: {newIds} new, {returningIds} returning'),{label,newIds:d.newIds,returningIds:d.returningIds});
            return '<div class="lm-ret-row" title="'+esc(desc)+'"><span>'+esc(label)+'</span><span class="lm-ret-track" aria-hidden="true"><i class="lm-ret-fresh" style="width:'+
                (d.newIds*100/maximum).toFixed(2)+'%"></i><i class="lm-ret-return" style="width:'+(d.returningIds*100/maximum).toFixed(2)+'%"></i></span><strong>'+d.newIds+' / '+d.returningIds+'</strong></div>';
        }).join('');
        const notMature=esc(_lmMonT('site.monitor.history.ret.notMature','Not mature'));
        required('lm-ret-cohorts').innerHTML=data.cohorts.length?data.cohorts.map(c=>'<tr><td>'+esc(populationTime(c.start,true))+'</td><td>'+c.size+
            '</td><td>'+(c.d1===null?notMature:retentionRate(c.d1,c.size)+' ('+c.d1+'/'+c.size+')')+
            '</td><td>'+(c.d7===null?notMature:retentionRate(c.d7,c.size)+' ('+c.d7+'/'+c.size+')')+'</td></tr>').join(''):
            '<tr><td colspan="4">'+esc(_lmMonT('site.monitor.history.ret.noCohorts','No complete first-connection cohorts in this period.'))+'</td></tr>';
    }
    function populationTime(start:number, daily:boolean):string {
        const d = new Date(start * 1000);
        return daily ? d.toISOString().slice(5,10) : d.toISOString().slice(11,16);
    }
    function populationBars(points:PopulationPoint[], label:string):string {
        const maximum = Math.max(1,...points.map(row => row.value || 0));
        return '<div class="lm-pop-bars" role="list" aria-label="' + esc(label) + '">' + points.map(row => {
            const description = row.label + ' UTC: ' + (row.value === null ? _lmMonT('site.monitor.history.ret.noRecordedCoverage','No recorded coverage') : row.value);
            return '<div role="listitem" class="lm-pop-bar-item" title="' + esc(description) + '"><span class="lm-pop-bar-value">' +
                (row.value === null ? '–' : row.value) + '</span><div class="lm-pop-bar-track"><i' +
                (row.value === null ? ' class="lm-pop-missing"' : '') + ' style="height:' +
                (row.value === null ? 100 : Math.round(row.value*100/maximum)) + '%"></i></div><small>' + esc(row.label) + '</small></div>';
        }).join('') + '</div>';
    }
    function renderPopulation(data:PopulationData, days:number):void {
        const popBody = document.getElementById('lm-pop-body');
        if (popBody) popBody.hidden = false;
        const hasCoverage = data.coverage < data.to;
        required('lm-pop-unique').textContent = hasCoverage ? String(data.unique) : '–';
        required('lm-pop-peak').textContent = data.peak === null ? '–' : String(data.peak);
        required('lm-pop-sessions').textContent = hasCoverage ? String(data.sessions) : '–';
        required('lm-pop-hours').textContent = hasCoverage ? (data.seconds/3600).toFixed(1) : '–';
        const daily = days !== 1;
        const points = daily ? data.days.map(day => {
            const peaks = data.hours.filter(h => h.start >= day.start && h.start < day.start+86400 && h.peak !== null).map(h => h.peak || 0);
            return {label:populationTime(day.start,true),value:peaks.length ? Math.max(...peaks) : null};
        }) : data.hours.map(h => ({label:populationTime(h.start,false),value:h.peak}));
        required('lm-pop-trend').innerHTML = populationBars(points, daily ? _lmMonT('site.monitor.history.pop.peakPerUtcDay','Peak recorded connections per UTC day') : _lmMonT('site.monitor.history.pop.peakPerUtcHour','Peak recorded connections per UTC hour'));
        required('lm-pop-daily').innerHTML = populationBars(data.days.map(day => ({label:populationTime(day.start,true),value:day.unique})), _lmMonT('site.monitor.history.pop.uniquePerUtcDay','Unique recorded IDs per UTC day'));
        const means = data.heat.map(h => h.seconds ? h.connectionSeconds/h.seconds : null);
        const max = Math.max(1,...means.map(n=>n||0));
        const weekday = [
            _lmMonT('site.monitor.history.pop.weekdayMon','Mon'),
            _lmMonT('site.monitor.history.pop.weekdayTue','Tue'),
            _lmMonT('site.monitor.history.pop.weekdayWed','Wed'),
            _lmMonT('site.monitor.history.pop.weekdayThu','Thu'),
            _lmMonT('site.monitor.history.pop.weekdayFri','Fri'),
            _lmMonT('site.monitor.history.pop.weekdaySat','Sat'),
            _lmMonT('site.monitor.history.pop.weekdaySun','Sun')
        ];
        let heat = '<span></span>'+Array.from({length:24},(_,i)=>'<small>'+ (i%3===0?String(i).padStart(2,'0'):'') +'</small>').join('');
        for (let day=0;day<7;day++) {
            heat += '<span>'+esc(weekday[day])+'</span>';
            for (let hour=0;hour<24;hour++) {
                const value=means[day*24+hour];
                const title=weekday[day]+' '+String(hour).padStart(2,'0')+':00 UTC · '+(value===null?_lmMonT('site.monitor.history.pop.noCoverage','No coverage'):LMMonitorCommon.format(_lmMonT('site.monitor.history.pop.avgRecordedConnections','{value} average recorded connections'),{value:value.toFixed(2)}));
                heat += '<span class="lm-pop-cell'+(value===null?' lm-pop-missing':'')+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" style="--level:'+(value===null?0:Math.round(15+85*value/max))+'%"></span>';
            }
        }
        required('lm-pop-heat').innerHTML=heat;
        required('lm-pop-status').textContent = LMMonitorCommon.format(_lmMonT('site.monitor.history.pop.recordedRange','Recorded range: {from} to {to} UTC'),{
            from:new Date(data.from*1000).toISOString().slice(0,16).replace('T',' '),
            to:new Date(data.to*1000).toISOString().slice(0,16).replace('T',' ')
        })+
            (data.coverage>data.from?' · '+_lmMonT('site.monitor.history.pop.earlierUnavailable','Earlier coverage unavailable'):'')+
            (data.excluded?' · '+LMMonitorCommon.format(_lmMonT('site.monitor.history.pop.unclosedExcluded','{count} unclosed records excluded'),{count:data.excluded}):'');
    }
    interface HistoricalVersionRow { version:string; count:number; }
    interface HistoricalVersionDay { start:number;samples:number;expected:number;total:number;buildKnown:number;loaderKnown:number;buildComplete:boolean;loaderComplete:boolean;build:HistoricalVersionRow[];loader:HistoricalVersionRow[]; }
    interface HistoricalVersions { from:number;to:number;days:HistoricalVersionDay[]; }
    interface HistoricalVersionWindow { samples:number;expected:number;total:number;known:number;complete:boolean;versions:Map<string,number>; }
    let historicalVersions: HistoricalVersions | null = null;
    function decodeVersionHistory(value: unknown): HistoricalVersions | null {
        const root = LMMonitorCommon.record(value);
        if (!root || root['schema'] !== 1 || root['interval'] !== 900 || !Array.isArray(root['days']) || root['days'].length > 31)
            return null;
        const from = populationInteger(root['from']), to = populationInteger(root['to']);
        if (from === null || to === null || to <= from || to - from > 30 * 86400 || to > 253402300799)
            return null;
        const days: HistoricalVersionDay[] = [];
        let last = -1;
        for (const raw of root['days']) {
            const r = LMMonitorCommon.record(raw), start = populationInteger(r?.['start']), samples = populationInteger(r?.['samples']), expected = populationInteger(r?.['expected']),
                total = populationInteger(r?.['total']), buildKnown = populationInteger(r?.['buildKnown']), loaderKnown = populationInteger(r?.['loaderKnown']);
            if (!r || start === null || start % 86400 !== 0 || start <= last || start + 86400 <= from || start >= to ||
                samples === null || expected === null || expected > 96 || samples > expected || total === null ||
                buildKnown === null || loaderKnown === null || buildKnown > total || loaderKnown > total ||
                typeof r['buildComplete'] !== 'boolean' || typeof r['loaderComplete'] !== 'boolean' || (!samples && total))
                return null;
            last = start;
            const groups: HistoricalVersionRow[][] = [];
            for (const key of ['build', 'loader']) {
                const values = r[key], known = key === 'build' ? buildKnown : loaderKnown, complete = key === 'build' ? r['buildComplete'] : r['loaderComplete'];
                if (!Array.isArray(values) || values.length > 50)
                    return null;
                const list: HistoricalVersionRow[] = [], seen = new Set<string>();
                let sum = 0;
                for (const rawRow of values) {
                    const item = LMMonitorCommon.record(rawRow), count = populationInteger(item?.['count']);
                    if (!item || typeof item['version'] !== 'string' || !/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(item['version']) || seen.has(item['version']) || count === null || count === 0)
                        return null;
                    seen.add(item['version']);
                    sum += count;
                    list.push({ version: item['version'], count });
                }
                if (sum > known || (complete && sum !== known))
                    return null;
                groups.push(list.sort((a, b) => b.count - a.count || a.version.localeCompare(b.version)));
            }
            days.push({ start, samples, expected, total, buildKnown, loaderKnown, buildComplete: r['buildComplete'], loaderComplete: r['loaderComplete'], build: groups[0], loader: groups[1] });
        }
        return { from, to, days };
    }
    function versionWindow(rows: HistoricalVersionDay[]): HistoricalVersionWindow {
        const result: HistoricalVersionWindow = { samples: 0, expected: 0, total: 0, known: 0, complete: true, versions: new Map() };
        for (const r of rows) {
            result.samples += r.samples;
            result.expected += r.expected;
            result.total += r.total;
            result.known += r.buildKnown;
            result.complete = result.complete && r.buildComplete;
            for (const v of r.build)
                result.versions.set(v.version, (result.versions.get(v.version) || 0) + v.count);
        }
        return result;
    }
    function compareVersionWindows(data: HistoricalVersions, cut: number) {
        const D = 86400;
        const first = Math.ceil(data.from / D) * D, last = Math.floor(data.to / D) * D;
        const width = Math.min(cut - first, last - cut, 7 * D);
        if (!Number.isSafeInteger(cut) || cut % D !== 0 || width < D)
            return null;
        const before = data.days.filter(r => r.start >= cut - width && r.start < cut);
        const after = data.days.filter(r => r.start >= cut && r.start < cut + width);
        if (before.length !== width / D || after.length !== width / D)
            return null;
        return { days: width / D, before: versionWindow(before), after: versionWindow(after) };
    }
    function versionPercent(count: number, denominator: number): string {
        return denominator ? (100 * count / denominator).toFixed(1) + '%' : '–';
    }
    function clearVersionHistory(): void {
        historicalVersions = null;
        for (const id of ['lm-vh-status', 'lm-vh-daily', 'lm-vh-compare', 'lm-vh-compare-status'])
            required(id).textContent = '';
        const input = control('lm-vh-cut');
        input.disabled = true;
        input.setAttribute('min', '');
        input.setAttribute('max', '');
        input.value = '';
    }
    function renderVersionComparison(): void {
        const data = historicalVersions, status = required('lm-vh-compare-status'), body = required('lm-vh-compare');
        body.textContent = '';
        if (!data)
            return;
        const date = control('lm-vh-cut').value;
        const cut = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') / 1000 : NaN;
        const c = compareVersionWindows(data, cut);
        if (!c) {
            status.textContent = _lmMonT('site.monitor.history.vh.selectCutDate','Select a UTC date with complete calendar days on both sides within the selected period.');
            return;
        }
        const a = c.before, b = c.after;
        status.textContent = LMMonitorCommon.format(_lmMonT('site.monitor.history.vh.compareStatus','{days} equal UTC days on each side · samples {beforeSamples}/{beforeExpected} before, {afterSamples}/{afterExpected} after'),{
            days:c.days,beforeSamples:a.samples,beforeExpected:a.expected,afterSamples:b.samples,afterExpected:b.expected
        });
        const mean = (w: HistoricalVersionWindow) => w.samples ? (w.total / w.samples).toFixed(2) : '–';
        let markup = '<tr><th>'+esc(_lmMonT('site.monitor.history.vh.avgSampledConnections','Average sampled connections'))+'</th><td>' + mean(a) + '</td><td>' + mean(b) + '</td></tr>' +
            '<tr><th>'+esc(_lmMonT('site.monitor.history.vh.buildReportingCoverage','Game build reporting coverage'))+'</th><td>' + versionPercent(a.known, a.total) + '</td><td>' + versionPercent(b.known, b.total) + '</td></tr>';
        if (a.samples && b.samples && a.complete && b.complete) {
            const versions = [...new Set([...a.versions.keys(), ...b.versions.keys()])].sort((x, y) =>
                ((b.versions.get(y) || 0) + (a.versions.get(y) || 0)) - ((b.versions.get(x) || 0) + (a.versions.get(x) || 0)) || x.localeCompare(y)).slice(0, 20);
            for (const v of versions)
                markup += '<tr><th>' + esc(LMMonitorCommon.format(_lmMonT('site.monitor.history.vh.versionShareOfBuilds','{version} share of reported builds'),{version:v})) + '</th><td>' + versionPercent(a.versions.get(v) || 0, a.known) + '</td><td>' + versionPercent(b.versions.get(v) || 0, b.known) + '</td></tr>';
        }
        else
            markup += '<tr><td colspan="3">'+esc(_lmMonT('site.monitor.history.vh.shareCompareUnavailable','Version-share comparison unavailable: missing samples or truncated version breakdown.'))+'</td></tr>';
        body.innerHTML = markup;
    }
    function renderVersionHistory(value: unknown): void {
        clearVersionHistory();
        const data = decodeVersionHistory(value);
        if (!data) {
            required('lm-vh-status').textContent = _lmMonT('site.monitor.history.vh.unavailableApi','Historical version samples unavailable on this API version.');
            return;
        }
        historicalVersions = data;
        const samples = data.days.reduce((n, r) => n + r.samples, 0), expected = data.days.reduce((n, r) => n + r.expected, 0);
        required('lm-vh-status').textContent = LMMonitorCommon.format(_lmMonT('site.monitor.history.vh.statusSamples','{samples} / {expected} possible 15-minute samples in range. No observations are backfilled.'),{samples,expected});
        const daily = data.days.map(r => {
            const date = new Date(r.start * 1000).toISOString().slice(0, 10);
            const share = (known: number) => r.samples ? versionPercent(known, r.total) : '–';
            const leading = (list: HistoricalVersionRow[], complete: boolean) => !r.samples || !list.length ? '–' : esc(list[0].version) + (complete ? '' : ' ' + esc(_lmMonT('site.monitor.history.vh.partialParen','(partial)')));
            return '<tr><td>' + esc(date) + '</td><td>' + r.samples + '/' + r.expected + '</td><td>' + (r.samples ? (r.total / r.samples).toFixed(2) : '–') +
                '</td><td>' + share(r.buildKnown) + '</td><td>' + leading(r.build, r.buildComplete) + '</td><td>' + share(r.loaderKnown) + '</td><td>' + leading(r.loader, r.loaderComplete) + '</td></tr>';
        }).join('');
        required('lm-vh-daily').innerHTML = daily;
        const first = Math.ceil(data.from / 86400) * 86400 + 86400, last = Math.floor(data.to / 86400) * 86400 - 86400;
        const input = control('lm-vh-cut');
        if (last >= first) {
            const min = new Date(first * 1000).toISOString().slice(0, 10), max = new Date(last * 1000).toISOString().slice(0, 10);
            input.setAttribute('min', min);
            input.setAttribute('max', max);
            input.disabled = false;
        }
        renderVersionComparison();
    }

    interface OperationalDay { start:number;samples:number;expected:number;socketSum:number;peakSockets:number|null;intervals:number;observedSeconds:number;statsOk:number;statsFailed:number;processingMicros:number;heartbeatTimeouts:number;dbWriteErrors:number;pressureRejects:number;restarts:number; }
    interface OperationalHistory { from:number;to:number;days:OperationalDay[]; }
    function decodeOperationalHistory(value: unknown): OperationalHistory | null {
        const root = LMMonitorCommon.record(value);
        if (!root || root['schema'] !== 1 || root['interval'] !== 900 || !Array.isArray(root['days']) || root['days'].length > 31)
            return null;
        const from = populationInteger(root['from']), to = populationInteger(root['to']);
        if (from === null || to === null || to <= from || to - from > 30 * 86400 || to > 253402300799)
            return null;
        const days: OperationalDay[] = [];
        const fields = ['start','samples','expected','socketSum','intervals','observedSeconds','statsOk','statsFailed','processingMicros','heartbeatTimeouts','dbWriteErrors','pressureRejects','restarts'];
        let next = Math.floor(from / 86400) * 86400;
        for (const raw of root['days']) {
            const r = LMMonitorCommon.record(raw);
            if (!r)
                return null;
            const parsed = fields.map(k => populationInteger(r[k]));
            const values = parsed.filter((n): n is number => n !== null);
            if (values.length !== fields.length)
                return null;
            const [start,samples,expected,socketSum,intervals,observedSeconds,statsOk,statsFailed,processingMicros,heartbeatTimeouts,dbWriteErrors,pressureRejects,restarts] = values;
            const peakSockets = populationInteger(r['peakSockets']);
            if (start !== next || start >= to || expected > 96 || samples > expected || intervals > Math.max(0,samples-1) ||
                observedSeconds > 86400 || (!intervals && (observedSeconds || statsOk || statsFailed || processingMicros || heartbeatTimeouts || dbWriteErrors || pressureRejects)) ||
                (samples ? peakSockets === null || socketSum < peakSockets || socketSum > peakSockets*samples : r['peakSockets'] !== null || socketSum !== 0))
                return null;
            next += 86400;
            days.push({start,samples,expected,socketSum,peakSockets,intervals,observedSeconds,statsOk,statsFailed,processingMicros,heartbeatTimeouts,dbWriteErrors,pressureRejects,restarts});
        }
        if (next < to)
            return null;
        return {from,to,days};
    }
    function clearOperationalHistory(): void {
        for (const id of ['lm-oh-status','lm-oh-daily'])
            required(id).textContent = '';
        for (const id of ['lm-oh-latency','lm-oh-sockets','lm-oh-errors','lm-oh-coverage'])
            required(id).textContent = '–';
    }
    function renderOperationalHistory(value: unknown): void {
        clearOperationalHistory();
        const data = decodeOperationalHistory(value);
        if (!data) {
            required('lm-oh-status').textContent = _lmMonT('site.monitor.history.oh.unavailableApi','Historical infrastructure measurements unavailable on this API version.');
            return;
        }
        const totals = data.days.reduce((a,r)=>({
            samples:a.samples+r.samples,expected:a.expected+r.expected,socketSum:a.socketSum+r.socketSum,
            statsOk:a.statsOk+r.statsOk,statsFailed:a.statsFailed+r.statsFailed,processingMicros:a.processingMicros+r.processingMicros,
            observedSeconds:a.observedSeconds+r.observedSeconds,intervals:a.intervals+r.intervals
        }),{samples:0,expected:0,socketSum:0,statsOk:0,statsFailed:0,processingMicros:0,observedSeconds:0,intervals:0});
        const meanMs = (micro: number, count: number) => count ? (micro/count/1000).toFixed(2)+' ms' : '–';
        const meanSockets = (sum: number,count: number) => count ? (sum/count).toFixed(2) : '–';
        required('lm-oh-latency').textContent = meanMs(totals.processingMicros,totals.statsOk);
        required('lm-oh-sockets').textContent = meanSockets(totals.socketSum,totals.samples);
        required('lm-oh-errors').textContent = totals.intervals ? totals.statsFailed+' / '+(totals.statsFailed+totals.statsOk) : '–';
        required('lm-oh-coverage').textContent = totals.samples+' / '+totals.expected;
        required('lm-oh-status').textContent = totals.samples ?
            LMMonitorCommon.format(_lmMonT('site.monitor.history.oh.statusIntervals','{intervals} valid counter intervals · {hours} hours covered by same-day intervals.'),{intervals:totals.intervals,hours:(totals.observedSeconds/3600).toFixed(1)}) :
            _lmMonT('site.monitor.history.oh.noSnapshots','No operational snapshots recorded in this period.');
        required('lm-oh-daily').innerHTML = data.days.map(r=>{
            const date=new Date(r.start*1000).toISOString().slice(0,10);
            const delta=(n: number)=>r.intervals ? String(n) : '–';
            return '<tr><td>'+esc(date)+'</td><td>'+r.samples+'/'+r.expected+'</td><td>'+meanSockets(r.socketSum,r.samples)+'</td><td>'+
                (r.peakSockets===null?'–':r.peakSockets)+'</td><td>'+meanMs(r.processingMicros,r.statsOk)+'</td><td>'+delta(r.statsFailed)+
                '</td><td>'+delta(r.heartbeatTimeouts)+'</td><td>'+delta(r.dbWriteErrors)+'</td><td>'+delta(r.pressureRejects)+'</td><td>'+
                (r.samples?String(r.restarts):'–')+'</td><td>'+(r.intervals?(r.observedSeconds/3600).toFixed(1):'–')+'</td></tr>';
        }).join('');
    }

    // Only decoded, explicitly selected aggregate data may reach the export.
    // Never serialize the raw response, live rows, search results or credentials.
    interface AggregateExport {
        schema:number; timezone:string; range:{from:number;to:number;coverageFrom:number};
        population:{uniqueRecordedIds:number|null;sessions:number|null;peakConnections:number|null;connectionSeconds:number|null;excludedOpen:number;
            hours:Array<{start:number;coveredSeconds:number;peakConnections:number|null}>;
            days:Array<{start:number;coveredSeconds:number;uniqueRecordedIds:number|null}>;
            heat:Array<{weekday:number;hour:number;coveredSeconds:number;connectionSeconds:number|null}>};
        retention:RetentionData|null;versions:HistoricalVersions|null;operations:OperationalHistory|null;
    }
    type AggregateCell = string|number|null;
    let aggregateExport:AggregateExport|null = null;
    function buildAggregateExport(data:PopulationData, raw:unknown):AggregateExport {
        const root = LMMonitorCommon.record(raw);
        const versions = decodeVersionHistory(root?.['versionHistory']);
        const operations = decodeOperationalHistory(LMMonitorCommon.record(root?.['versionHistory'])?.['operations']);
        const retention = decodeRetention(root?.['retention']);
        const aligned = <T extends {from:number;to:number}>(value:T|null):T|null => value && value.from === data.from && value.to === data.to ? value : null;
        const covered = data.coverage < data.to;
        return {schema:1,timezone:'UTC',range:{from:data.from,to:data.to,coverageFrom:data.coverage},
            population:{uniqueRecordedIds:covered?data.unique:null,sessions:covered?data.sessions:null,peakConnections:data.peak,
                connectionSeconds:covered?data.seconds:null,excludedOpen:data.excluded,
                hours:data.hours.map(r=>({start:r.start,coveredSeconds:r.seconds,peakConnections:r.peak})),
                days:data.days.map(r=>({start:r.start,coveredSeconds:r.seconds,uniqueRecordedIds:r.unique})),
                heat:data.heat.map((r,i)=>({weekday:i/24|0,hour:i%24,coveredSeconds:r.seconds,connectionSeconds:r.seconds?r.connectionSeconds:null}))},
            retention:covered?retention:null,versions:aligned(versions),operations:aligned(operations)};
    }
    function aggregateCsv(data:AggregateExport):string {
        // A fixed long-format schema can represent every aggregate, including
        // coverage, units, version labels and unavailable values.
        const rows:AggregateCell[][] = [['dataset','period_utc','dimension','metric','value','unit']];
        const add = (dataset:string,period:string,dimension:string,metric:string,value:AggregateCell,unit:string) => rows.push([dataset,period,dimension,metric,value,unit]);
        const instant = (seconds:number) => String(seconds);
        const range = instant(data.range.from)+'/'+instant(data.range.to);
        add('metadata',range,'','coverage_from',data.range.coverageFrom,'unix_seconds');
        const p=data.population;
        add('population',range,'','unique_recorded_ids',p.uniqueRecordedIds,'ids');
        add('population',range,'','sessions',p.sessions,'sessions');
        add('population',range,'','peak_connections',p.peakConnections,'connections');
        add('population',range,'','connection_seconds',p.connectionSeconds,'seconds');
        add('population',range,'','excluded_open',p.excludedOpen,'sessions');
        for(const r of p.hours){
            add('population_hour',instant(r.start),'','covered_seconds',r.coveredSeconds,'seconds');
            add('population_hour',instant(r.start),'','peak_connections',r.peakConnections,'connections');
        }
        for(const r of p.days){
            add('population_day',instant(r.start),'','covered_seconds',r.coveredSeconds,'seconds');
            add('population_day',instant(r.start),'','unique_recorded_ids',r.uniqueRecordedIds,'ids');
        }
        for(const r of p.heat){
            const dimension='weekday_'+r.weekday+'_hour_'+r.hour;
            add('population_heat',range,dimension,'covered_seconds',r.coveredSeconds,'seconds');
            add('population_heat',range,dimension,'connection_seconds',r.connectionSeconds,'seconds');
        }
        for(const [name,value] of [['retention',data.retention],['versions',data.versions],['operations',data.operations]] as const)
            add('metadata',range,name,'available',value?1:0,'boolean');
        if(data.retention){
            const r=data.retention;
            add('retention',range,'','new_ids',r.newIds,'ids');
            add('retention',range,'','returning_ids',r.returningIds,'ids');
            add('retention',range,'','excluded_ephemeral',r.excludedEphemeral,'ids');
            for(const [name,summary] of [['d1',r.d1],['d7',r.d7]] as const){
                add('retention',range,name,'eligible',summary.eligible,'ids');
                add('retention',range,name,'returned',summary.returned,'ids');
            }
            for(const d of r.days){
                add('retention_day',instant(d.start),'','available',d.available?1:0,'boolean');
                add('retention_day',instant(d.start),'','partial',d.partial?1:0,'boolean');
                add('retention_day',instant(d.start),'','new_ids',d.available?d.newIds:null,'ids');
                add('retention_day',instant(d.start),'','returning_ids',d.available?d.returningIds:null,'ids');
            }
            for(const c of r.cohorts){
                add('retention_cohort',instant(c.start),'','size',c.size,'ids');
                add('retention_cohort',instant(c.start),'d1','returned',c.d1,'ids');
                add('retention_cohort',instant(c.start),'d7','returned',c.d7,'ids');
            }
        }
        if(data.versions)for(const d of data.versions.days){
            const period=instant(d.start);
            add('versions_day',period,'','samples',d.samples,'samples');
            add('versions_day',period,'','expected',d.expected,'samples');
            add('versions_day',period,'','total_connections_sampled',d.samples?d.total:null,'connection_observations');
            for(const group of ['build','loader'] as const){
                const known=group==='build'?d.buildKnown:d.loaderKnown;
                const complete=group==='build'?d.buildComplete:d.loaderComplete;
                add('versions_day',period,group,'known',d.samples?known:null,'connection_observations');
                add('versions_day',period,group,'complete',d.samples?(complete?1:0):null,'boolean');
                for(const v of d[group])add('version',period,group+':'+v.version,'count',v.count,'connection_observations');
            }
        }
        if(data.operations)for(const d of data.operations.days){
            const period=instant(d.start);
            add('operations_day',period,'','samples',d.samples,'samples');
            add('operations_day',period,'','expected',d.expected,'samples');
            add('operations_day',period,'','socket_sum',d.samples?d.socketSum:null,'socket_observations');
            add('operations_day',period,'','peak_sampled_sockets',d.peakSockets,'sockets');
            add('operations_day',period,'','intervals',d.intervals,'intervals');
            add('operations_day',period,'','observed_seconds',d.observedSeconds,'seconds');
            add('operations_day',period,'','observed_process_changes',d.samples?d.restarts:null,'events');
            for(const metric of ['statsOk','statsFailed','processingMicros','heartbeatTimeouts','dbWriteErrors','pressureRejects'] as const)
                add('operations_day',period,'',metric,d.intervals?d[metric]:null,metric==='processingMicros'?'microseconds':'events');
        }
        // Defensive even for fixed labels and validated numeric version names.
        return rows.map(row=>row.map(LMMonitorCommon.csvCell).join(',')).join('\r\n')+'\r\n';
    }

    interface HistoryChartPoint { start: number; value: number | null; coverage: string; }
    // The chart uses only the validated aggregate export snapshot.
    let chartPoints: HistoryChartPoint[] = [];
    let chartStep = 3600;
    let chartUnit = '';
    let chartMaximum = 1;
    function chartControl(id: string): HTMLInputElement | HTMLSelectElement {
        return required(id) as HTMLInputElement | HTMLSelectElement;
    }
    function chartPoint(start: number, value: number | null, coverage: string): HistoryChartPoint {
        return { start, value: value !== null && Number.isFinite(value) && value >= 0 ? value : null, coverage };
    }
    function chartSelectVersion(data: AggregateExport | null): void {
        const metric = chartControl('lm-chart-metric').value;
        const select = chartControl('lm-chart-version');
        const previous = select.value;
        select.textContent = '';
        const group = metric === 'build' || metric === 'loader' ? metric : null;
        const totals = new Map<string, number>();
        if (group) {
            for (const day of data?.versions?.days ?? []) {
                for (const row of day[group]) {
                    totals.set(row.version, (totals.get(row.version) ?? 0) + row.count);
                }
            }
        }
        const versions = [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(row => row[0]);
        select.disabled = !versions.length;
        required('lm-chart-version-wrap').hidden = !group;
        for (const version of versions) {
            const option = document.createElement('option');
            option.value = version;
            option.textContent = version;
            select.appendChild(option);
        }
        select.value = versions.includes(previous) ? previous : versions[0] ?? '';
    }
    function chartSeries(data: AggregateExport, metric: string, version: string): HistoryChartPoint[] {
        chartStep = metric === 'peak' ? 3600 : 86400;
        chartUnit = _lmMonT('site.monitor.history.chart.unitIds', 'IDs');
        if (metric === 'peak') {
            chartUnit = _lmMonT('site.monitor.history.chart.unitConnections', 'connections');
            return data.population.hours.map(r => chartPoint(r.start, r.coveredSeconds ? r.peakConnections : null, LMMonitorCommon.format(_lmMonT('site.monitor.history.chart.covSeconds3600', '{sec}/3600 covered seconds'), { sec: r.coveredSeconds })));
        }
        if (metric === 'daily')
            return data.population.days.map(r => chartPoint(r.start, r.coveredSeconds ? r.uniqueRecordedIds : null, LMMonitorCommon.format(_lmMonT('site.monitor.history.chart.covSeconds86400', '{sec}/86400 covered seconds'), { sec: r.coveredSeconds })));
        if (metric === 'new' || metric === 'returning')
            return (data.retention?.days ?? []).map(r => chartPoint(r.start, r.available ? (metric === 'new' ? r.newIds : r.returningIds) : null, r.available ? (r.partial ? _lmMonT('site.monitor.history.chart.partialUtcDay', 'Partial UTC day') : _lmMonT('site.monitor.history.chart.completeUtcDay', 'Complete UTC day')) : _lmMonT('site.monitor.history.chart.unavailable', 'Unavailable')));
        if (metric === 'build' || metric === 'loader') {
            chartUnit = _lmMonT('site.monitor.history.chart.unitKnownVersionPct', '% of known-version observations');
            if (!version)
                return [];
            return (data.versions?.days ?? []).map(r => {
                const known = metric === 'build' ? r.buildKnown : r.loaderKnown;
                const complete = metric === 'build' ? r.buildComplete : r.loaderComplete;
                const row = r[metric].find(v => v.version === version);
                // Absent version means zero only for a complete version list.
                const value = r.samples && known && (row || complete) ? 100 * (row?.count ?? 0) / known : null;
                return chartPoint(r.start, value, LMMonitorCommon.format(_lmMonT('site.monitor.history.chart.versionPointCov', '{samples}/{expected} samples; {known}/{total} known; {listKind}'), {
                    samples: r.samples, expected: r.expected, known, total: r.total,
                    listKind: complete ? _lmMonT('site.monitor.history.chart.completeVersionList', 'complete version list') : _lmMonT('site.monitor.history.chart.truncatedVersionList', 'truncated version list')
                }));
            });
        }
        chartUnit = metric === 'latency' ? 'ms'
            : metric === 'errors' ? _lmMonT('site.monitor.history.chart.unitFailedPct', '% failed requests')
            : metric === 'coverage' ? '%'
            : metric === 'sockets' || metric === 'socketPeak' ? _lmMonT('site.monitor.history.chart.unitSockets', 'sockets')
            : _lmMonT('site.monitor.history.chart.unitEvents', 'events');
        return (data.operations?.days ?? []).map(r => {
            const requests = r.statsOk + r.statsFailed;
            let value: number | null = null;
            switch (metric) {
                case 'latency':
                    value = r.intervals && r.statsOk ? r.processingMicros / r.statsOk / 1000 : null;
                    break;
                case 'errors':
                    value = r.intervals && requests ? 100 * r.statsFailed / requests : null;
                    break;
                case 'coverage':
                    value = r.expected ? 100 * r.samples / r.expected : null;
                    break;
                case 'sockets':
                    value = r.samples ? r.socketSum / r.samples : null;
                    break;
                case 'socketPeak':
                    value = r.samples ? r.peakSockets : null;
                    break;
                case 'heartbeat':
                    value = r.intervals ? r.heartbeatTimeouts : null;
                    break;
                case 'database':
                    value = r.intervals ? r.dbWriteErrors : null;
                    break;
                case 'pressure':
                    value = r.intervals ? r.pressureRejects : null;
                    break;
            }
            return chartPoint(r.start, value, LMMonitorCommon.format(_lmMonT('site.monitor.history.chart.opsPointCov', '{samples}/{expected} samples; {sec} observed interval seconds'), { samples: r.samples, expected: r.expected, sec: r.observedSeconds }));
        });
    }
    function chartX(point: HistoryChartPoint): number {
        const first = chartPoints[0].start, last = chartPoints[chartPoints.length - 1].start;
        return first === last ? 415 : 60 + 710 * (point.start - first) / (last - first);
    }
    function chartY(value: number): number {
        return 200 - 170 * value / chartMaximum;
    }
    function chartSelection(): void {
        if (!chartPoints.length || !gate.monitorKey())
            return;
        const input = chartControl('lm-chart-index');
        const index = Math.max(0, Math.min(chartPoints.length - 1, Math.round(Number(input.value)) || 0));
        const point = chartPoints[index];
        const stamp = new Date(point.start * 1000).toISOString().slice(0, chartStep === 3600 ? 16 : 10).replace('T', ' ');
        const value = point.value === null ? _lmMonT('site.monitor.history.chart.unavailable', 'Unavailable') : Number(point.value.toFixed(3)) + ' ' + chartUnit;
        const message = stamp + ' UTC: ' + value + ' · ' + point.coverage;
        required('lm-chart-value').textContent = message;
        input.setAttribute('aria-valuetext', message);
        const cursor = required('lm-chart-cursor');
        cursor.setAttribute('x1', String(chartX(point)));
        cursor.setAttribute('x2', String(chartX(point)));
        const dot = required('lm-chart-dot');
        dot.setAttribute('cx', String(chartX(point)));
        dot.setAttribute('cy', String(point.value === null ? 200 : chartY(point.value)));
        dot.setAttribute('visibility', point.value === null ? 'hidden' : 'visible');
    }
    function chartPointer(event: MouseEvent): void {
        if (chartPoints.length < 2 || !gate.monitorKey())
            return;
        const rect = required('lm-chart-svg').getBoundingClientRect();
        if (!rect.width || event.clientX < rect.left || event.clientX > rect.right)
            return;
        const x = (event.clientX - rect.left) * 800 / rect.width;
        let lo = 0, hi = chartPoints.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (chartX(chartPoints[mid]) < x)
                lo = mid + 1;
            else
                hi = mid;
        }
        const index = lo > 0 && Math.abs(chartX(chartPoints[lo - 1]) - x) <= Math.abs(chartX(chartPoints[lo]) - x) ? lo - 1 : lo;
        const input = chartControl('lm-chart-index');
        if (input.value !== String(index)) {
            input.value = String(index);
            chartSelection();
        }
    }
    function renderHistoryChart(data: AggregateExport | null): void {
        chartPoints = [];
        const plot = required('lm-chart-plot');
        const slider = chartControl('lm-chart-index');
        plot.textContent = '';
        slider.disabled = true;
        slider.value = '0';
        slider.setAttribute('max', '0');
        slider.setAttribute('aria-valuetext', '');
        chartControl('lm-chart-metric').disabled = !data;
        required('lm-chart-value').textContent = '';
        required('lm-chart-status').textContent = data ? _lmMonT('site.monitor.history.chart.noMeasurements', 'No measurements for this metric.') : _lmMonT('site.monitor.history.chart.loadPrompt', 'Load aggregate history to explore charts.');
        if (!data || !gate.monitorKey())
            return;
        const metric = chartControl('lm-chart-metric').value || 'peak';
        chartPoints = chartSeries(data, metric, chartControl('lm-chart-version').value);
        if (!chartPoints.length)
            return;
        chartMaximum = Math.max(1, ...chartPoints.map(p => p.value ?? 0));
        if (metric === 'build' || metric === 'loader' || metric === 'errors' || metric === 'coverage')
            chartMaximum = 100;
        let path = '', markers = '', previous: HistoryChartPoint | null = null;
        for (const point of chartPoints) {
            if (point.value === null) {
                previous = null;
                continue;
            }
            const x = chartX(point).toFixed(2), y = chartY(point.value).toFixed(2);
            path += (previous && point.start - previous.start === chartStep ? 'L' : 'M') + x + ' ' + y + ' ';
            markers += '<circle cx="' + x + '" cy="' + y + '" r="2" fill="currentColor"/>';
            previous = point;
        }
        const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => {
            const y = chartY(f * chartMaximum);
            return '<line x1="60" x2="770" y1="' + y + '" y2="' + y + '" stroke="currentColor" opacity=".16"/><text x="54" y="' + (y + 4) + '" text-anchor="end">' + Number((f * chartMaximum).toPrecision(3)) + '</text>';
        }).join('');
        const tickIndexes = [...new Set([0, Math.floor((chartPoints.length - 1) / 2), chartPoints.length - 1])];
        const dates = tickIndexes.map(i => {
            const point = chartPoints[i];
            const stamp = new Date(point.start * 1000).toISOString().slice(5, chartStep === 3600 ? 16 : 10).replace('T', ' ');
            const anchor = tickIndexes.length === 1 ? 'middle' : i === 0 ? 'start' : i === chartPoints.length - 1 ? 'end' : 'middle';
            return '<text x="' + chartX(point) + '" y="216" text-anchor="' + anchor + '">' + stamp + '</text>';
        }).join('');
        // SVG markup contains only fixed literals, ISO date slices and numeric coordinates.
        plot.innerHTML = '<svg id="lm-chart-svg" viewBox="0 0 800 220" role="img" aria-label="' + esc(_lmMonT('site.monitor.history.chart.svgAriaLabel', 'Historical metric. Use the range control for exact UTC values.')) + '"><g fill="currentColor" font-size="12">' + ticks + dates + '</g><g class="lm-chart-series"><path d="' + path + '" fill="none" stroke="currentColor" stroke-width="2"/>' + markers + '</g><line id="lm-chart-cursor" y1="30" y2="200" stroke="currentColor" stroke-dasharray="4 4"/><circle id="lm-chart-dot" r="5" fill="currentColor"/></svg>';
        slider.setAttribute('max', String(chartPoints.length - 1));
        slider.value = String(chartPoints.length - 1);
        slider.disabled = chartPoints.length < 2;
        required('lm-chart-status').textContent = LMMonitorCommon.format(_lmMonT('site.monitor.history.chart.statusBuckets', '{measured}/{total} measured buckets · {unit} · UTC'), {
            measured: chartPoints.filter(p => p.value !== null).length, total: chartPoints.length, unit: chartUnit
        });
        chartSelection();
    }
    function resetHistoryChart(data: AggregateExport | null): void {
        chartSelectVersion(data);
        renderHistoryChart(data);
    }

    function setAggregateExport(data:AggregateExport|null):void {
        aggregateExport=data;
        for(const id of ['lm-pop-csv','lm-pop-json']){
            const button=required(id) as HTMLButtonElement;
            button.disabled=!data;
        }
        required('lm-pop-export-status').textContent='';
        resetHistoryChart(data);
    }
    function downloadAggregate(format:'csv'|'json'):void {
        const data=aggregateExport;
        if(!gate.monitorKey()||!data)return;
        let url:string|null=null;
        try{
            const csv=format==='csv';
            const blob=new Blob([csv?'\uFEFF'+aggregateCsv(data):JSON.stringify(data,null,2)+'\n'],
                {type:csv?'text/csv;charset=utf-8':'application/json;charset=utf-8'});
            url=URL.createObjectURL(blob);
            const link=document.createElement('a');
            link.href=url;
            link.download='legendmod-aggregate-'+data.range.from+'-'+data.range.to+'.'+format;
            document.body.appendChild(link);
            try{link.click();}finally{link.remove();}
            required('lm-pop-export-status').textContent=_lmMonT('site.monitor.history.pop.exportPrepared','Export prepared for the loaded UTC range.');
        }catch(_){
            required('lm-pop-export-status').textContent=_lmMonT('site.monitor.history.pop.exportFailed','Export could not be prepared in this browser.');
        }finally{
            if(url!==null){
                const release=url;
                setTimeout(()=>URL.revokeObjectURL(release),30000);
            }
        }
    }

    function clearPopulation():void {
        ++populationEpoch;
        populationController?.abort();
        populationController = null;
        const popBody = document.getElementById('lm-pop-body');
        if (popBody) popBody.hidden = true;
        setAggregateExport(null);
        clearRetention();
        clearVersionHistory();
        clearOperationalHistory();
        for(const id of ['lm-pop-trend','lm-pop-daily','lm-pop-heat','lm-pop-status'])
            required(id).textContent='';
        for(const id of ['lm-pop-unique','lm-pop-peak','lm-pop-sessions','lm-pop-hours'])
            required(id).textContent='–';
    }
    async function loadPopulation():Promise<void> {
        if (!gate.monitorKey())
            return;
        clearPopulation();
        const epoch=populationEpoch, session=sessionEpoch;
        const days=Number(control('lm-pop-window').value);
        const current=()=>epoch===populationEpoch&&session===sessionEpoch&&!!gate.monitorKey();
        if (![1,7,30].includes(days)) return;
        required('lm-pop-status').textContent=_lmMonT('site.monitor.history.pop.loading','Loading aggregate history…');
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        populationController = controller;
        const options = controller ? { signal: controller.signal } : undefined;
        try {
            const response=await apiFetch(API+'/history/population?days='+days, options);
            const raw=await readJson(response, options);
            if (!current()) return;
            if (LMMonitorCommon.record(raw)?.['error']==='range_too_large') {
                required('lm-pop-status').textContent=_lmMonT('site.monitor.history.pop.tooManySessions','Too many recorded sessions for this range. Select a shorter period.');
                return;
            }
            const data=decodePopulation(raw);
            if (!data) {
                required('lm-pop-status').textContent=_lmMonT('site.monitor.history.pop.unavailableApi','Historical analytics unavailable on this API version. The existing history search is unaffected.');
                return;
            }
            renderPopulation(data,days);
            renderRetention(LMMonitorCommon.record(raw)?.['retention'],data.coverage<data.to);
            renderVersionHistory(LMMonitorCommon.record(raw)?.['versionHistory']);
            renderOperationalHistory(LMMonitorCommon.record(LMMonitorCommon.record(raw)?.['versionHistory'])?.['operations']);
            setAggregateExport(buildAggregateExport(data,raw));
        } catch (_) {
            if (current()) required('lm-pop-status').textContent=_lmMonT('site.monitor.history.pop.loadFailed','Aggregate history could not be loaded.');
        }
        finally {
            controller?.abort();
            if (populationController === controller) {
                populationController = null;
            }
        }
    }

async function loadStats():Promise<void> {
    const session=sessionEpoch,request=++statsEpoch;
    const current=()=>session===sessionEpoch&&request===statsEpoch;
    statsController?.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    statsController = controller;
    const options = controller ? { signal: controller.signal } : undefined;
    try {
        const resp = await apiFetch(API + '/history/stats', options);
        const data=requireRecord(await readJson(resp, options));
        if(!current())return;
        const sessions=num(data['total_sessions'])||0;
        const total=num(data['total_play_secs'])||0;
        required('stat-players').textContent=String(num(data['total_players'])||0);
        required('stat-sessions').textContent=String(sessions);
        required('stat-events').textContent=String(num(data['total_events'])||0);
        const avgSecs=sessions>0?Math.round(total/sessions):0;
        required('stat-avgsession').textContent = formatDuration(avgSecs);
        required('stat-playtime').textContent = formatDuration(total);
    } catch (e) {
        if(current())console.error('Stats load failed:',e);
    }
    finally {
        controller?.abort();
        if (statsController === controller) {
            statsController = null;
        }
    }
}

// --- Search ---
function parseSessionDateInput(raw:string):{valid:boolean;ts:number|null} {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: true, ts: null };
    const ms = new Date(trimmed).getTime();
    if (!Number.isFinite(ms)) return { valid: false, ts: null };
    return { valid: true, ts: Math.floor(ms / 1000) };
}
function setSearchModeNote(text:string, isError = false):void {
    const note = document.getElementById('search-mode-note');
    if (!note) return;
    note.className = 'search-mode-note' + (isError ? ' error' : '');
    note.textContent = text;
}
function syncSearchMode():void {
    const hasQuery = control('search-q').value.trim().length > 0;
    for (const id of ['search-from', 'search-to', 'search-region']) {
        const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
        if (el) el.disabled = hasQuery;
    }
    setSearchModeNote(hasQuery
        ? _lmMonT('site.monitor.history.playerSearchFiltersNote', 'Searching players by text. Date range and region filters apply only when the search box is empty (recent play sessions).')
        : '');
}
required('btn-search').addEventListener('click', doSearch);
searchInput().addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
searchInput().addEventListener('input', syncSearchMode);
for (const id of ['search-from', 'search-to', 'search-region']) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', syncSearchMode);
}
required('btn-clear').addEventListener('click', () => {
    invalidateView();
    clearPlayerDetail();
    control('search-q').value = '';
    control('search-from').value = '';
    control('search-to').value = '';
    control('search-region').value = '';
    syncSearchMode();
    resetResults();
});

/* the idle results view (also the page's initial markup): player columns and the search hint */
function resetResults():void {
    LMMonitorView.durations(null);
    lastSearchResults = null;
    resultsPage = 0;
    required('results-header').innerHTML =
        '<th>#</th><th>' + _lmMonT('site.monitor.history.nick', 'Nick') + '</th><th>' + _lmMonT('site.monitor.history.tag', 'Tag') + '</th><th>' + _lmMonT('site.monitor.history.name', 'Name') + '</th><th>' + _lmMonT('site.monitor.history.agarId', 'Agar ID') + '</th><th>' + _lmMonT('site.monitor.history.level', 'Level') + '</th><th>' + _lmMonT('site.monitor.history.country', 'Country') + '</th><th>' + _lmMonT('site.monitor.history.playTime', 'Play Time') + '</th><th>' + _lmMonT('site.monitor.history.sessions', 'Sessions') + '</th><th>' + _lmMonT('site.monitor.history.lastActive', 'Last Active') + '</th>';
    required('results-body').innerHTML =
        '<tr><td colspan="20" class="no-results"><div class="emoji">🔍</div>' + _lmMonT('site.monitor.history.searchByNicknameName', 'Search by nickname, name, or Agar ID — or click Search with empty box to see recent play sessions') + '</td></tr>';
    required('results-pagination').innerHTML = '';
    showSection('results');
}

required('btn-back').addEventListener('click', () => { invalidateView(); clearPlayerDetail(); showSection('results'); });

function showSection(section:'results'|'detail'):void {
    required('results-section').style.display = section === 'results' ? '' : 'none';
    required('player-detail').className = 'player-detail' + (section === 'detail' ? ' active' : '');
    const searchPanel = document.getElementById('search-panel');
    if (searchPanel) searchPanel.hidden = section === 'detail';
    const popPanel = document.getElementById('lm-pop-panel');
    if (popPanel) popPanel.hidden = section === 'detail';
}

async function doSearch():Promise<void> {
    const q = control('search-q').value.trim();
    const fromRaw = control('search-from').value;
    const toRaw = control('search-to').value;
    const region = control('search-region').value;
    let fromTs = 0, toTs = 0;
    if (!q) {
        const fromParsed = parseSessionDateInput(fromRaw);
        const toParsed = parseSessionDateInput(toRaw);
        if (!fromParsed.valid || !toParsed.valid) {
            const msg = _lmMonT('site.monitor.history.invalidDateInput', 'Enter valid start and end dates before searching play sessions.');
            setSearchModeNote(msg, true);
            const focusEl = !fromParsed.valid ? document.getElementById('search-from') : document.getElementById('search-to');
            if (focusEl && typeof (focusEl as HTMLElement).focus === 'function') (focusEl as HTMLElement).focus();
            return;
        }
        const nowSec = Math.floor(Date.now() / 1000);
        fromTs = fromParsed.ts !== null ? fromParsed.ts : nowSec - 86400;
        toTs = toParsed.ts !== null ? toParsed.ts : nowSec + 3600;
        if (fromTs > toTs) {
            const msg = _lmMonT('site.monitor.history.invertedDateRange', 'Start time must be before or equal to end time.');
            setSearchModeNote(msg, true);
            const toInput = document.getElementById('search-to');
            if (toInput && typeof toInput.focus === 'function') toInput.focus();
            return;
        }
    }
    syncSearchMode();
    invalidateView();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    viewController = controller;
    const options = controller ? { signal: controller.signal } : undefined;
    lastSearchResults = null;
    clearPlayerDetail();
    const session=sessionEpoch,request=viewEpoch;
    const current=()=>session===sessionEpoch&&request===viewEpoch;
    LMMonitorView.durations(null);

    const tbody = required('results-body');
    tbody.innerHTML = '<tr><td colspan="20" class="no-results">' + _lmMonT('site.monitor.history.searching', 'Searching...') + '</td></tr>';
    required('results-pagination').innerHTML = '';
    showSection('results');

    try {
        if (q) {
            const [nickResp, profResp] = await Promise.all([
                apiFetch(API + '/history/search?q=' + encodeURIComponent(q), options),
                apiFetch(API + '/history/profiles?q=' + encodeURIComponent(q), options)
            ]);
            const [nickRaw, profRaw] = await Promise.all([readJson(nickResp, options), readJson(profResp, options)]);
            if (!current()) return;
            const nickResults = decodeRows(nickRaw, decodePlayer);
            const profResults = decodeRows(profRaw, decodePlayer);

            const seen=new Set<Scalar>();
            const merged:HistoryPlayer[]=[];
            for (const r of [...nickResults, ...profResults]) {
                if (!seen.has(r.player_id)) {
                    seen.add(r.player_id);
                    merged.push(r);
                }
            }

            publishSearchResults({ type: 'players', data: merged });

        } else {
            const params = new URLSearchParams({from:String(fromTs),to:String(toTs)});
            if (region) params.set('region', region);
            const resp = await apiFetch(API + '/history/play-sessions?' + params, options);
            if(!resp.ok) {
                let errCode = '';
                try { const errBody = LMMonitorCommon.record(await gate.readJson(resp, options)); errCode = typeof errBody?.['error'] === 'string' ? errBody['error'] : ''; } catch (_) {}
                if (errCode === 'range_too_large') {
                    if(!current())return;
                    const msg = _lmMonT('site.monitor.history.rangeTooLarge', 'Time range is too large for play-session search. Narrow From and To dates and try again.');
                    setSearchModeNote(msg, true);
                    tbody.innerHTML = '<tr><td colspan="20" class="no-results"><div class="emoji">❌</div>' + esc(msg) + '</td></tr>';
                    return;
                }
                throw Error('History request failed (' + resp.status + ')');
            }
            const raw = await gate.readJson(resp, options);
            if(!current())return;
            if(LMMonitorCommon.record(raw)?.['error']==='range_too_large') {
                const msg = _lmMonT('site.monitor.history.rangeTooLarge', 'Time range is too large for play-session search. Narrow From and To dates and try again.');
                setSearchModeNote(msg, true);
                tbody.innerHTML = '<tr><td colspan="20" class="no-results"><div class="emoji">❌</div>' + esc(msg) + '</td></tr>';
                return;
            }
            const results=decodeRows(raw,decodeSession);

            publishSearchResults({ type: 'sessions', data: results });
        }
    } catch (e) {
        if(!current())return;
        console.error('Search error:', e);
        tbody.innerHTML = '<tr><td colspan="20" class="no-results"><div class="emoji">❌</div>' + _lmMonT('site.monitor.history.errorLabel', 'Error:') + ' ' + esc(e instanceof Error?e.message:String(e)) + '</td></tr>';
    }
    finally {
        controller?.abort();
        if (viewController === controller) {
            viewController = null;
        }
    }
}

function publishSearchResults(result: SearchResults): void {
    lastSearchResults = result;
    resultsPage = 0;
    LMMonitorView.durations(result.type === 'sessions' ? result.data : null);
    lmMonLearnTags(result.data);
    renderResultsPage();
}

function renderResultsPage() {
    if (!lastSearchResults) return;
    const { type, data } = lastSearchResults;
    const tbody = required('results-body');
    const start = resultsPage * PAGE_SIZE;
    if (type === 'players') {
        const pageItems=data.slice(start,start+PAGE_SIZE);
        required('results-header').innerHTML =
            '<th>#</th><th>' + _lmMonT('site.monitor.history.nick', 'Nick') + '</th><th>' + _lmMonT('site.monitor.history.tag', 'Tag') + '</th><th>' + _lmMonT('site.monitor.history.name', 'Name') + '</th><th>' + _lmMonT('site.monitor.history.agarId', 'Agar ID') + '</th><th>' + _lmMonT('site.monitor.history.level', 'Level') + '</th><th>' + _lmMonT('site.monitor.history.country', 'Country') + '</th><th>' + _lmMonT('site.monitor.history.playTime', 'Play Time') + '</th><th>' + _lmMonT('site.monitor.history.sessions', 'Sessions') + '</th><th>' + _lmMonT('site.monitor.history.lastActive', 'Last Active') + '</th>';

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="20" class="no-results"><div class="emoji">😐</div>' + _lmMonT('site.monitor.history.noPlayersFound', 'No players found') + '</td></tr>';
            required('results-pagination').innerHTML = '';
            return;
        }

        tbody.innerHTML = pageItems.map((p, idx) => {
            const globalIdx = start + idx + 1;
            const cc = ccOf(p.country);
            const name = p.first_name ? [p.first_name, p.last_name].filter(Boolean).join(' ') : '';
            const uid = p.aid || '';
            const playTimeSecs = p.total_play_secs || 0;
            const totalSessions = p.total_sessions || 0;
            return `<tr class="clickable" data-pid="${esc(p.player_id)}">
                <td style="color:#b2bec3;font-size:11px">${globalIdx}</td>
                <td class="nick">${esc(p.nickname || p.first_nickname || '—')}</td>
                <td>${lmMonTagCell(p)}</td>
                <td class="name-text">${esc(name)}</td>
                <td><span style="font-size:11px; font-family:monospace; color:#636e72;">${esc(uid)}</span></td>
                <td>${p.agario_level ? '<span class="level-badge">⭐ ' + esc(p.agario_level) + '</span>' : ''}</td>
                <td>${flagBtn(cc, p.player_id, '')}</td>
                <td style="font-size:12px;font-weight:600;color:#e17055">${formatDuration(playTimeSecs)}</td>
                <td style="font-size:12px;color:#636e72">${totalSessions}</td>
                <td class="time-text">${p.last_seen ? timeAgo(p.last_seen) : '—'}</td>
            </tr>`;
        }).join('');

    } else {
        const pageItems=data.slice(start,start+PAGE_SIZE);
        required('results-header').innerHTML =
            '<th>#</th><th>' + _lmMonT('site.monitor.history.nick', 'Nick') + '</th><th>' + _lmMonT('site.monitor.history.agarId', 'Agar ID') + '</th><th>' + _lmMonT('site.monitor.history.started', 'Started') + '</th><th>' + _lmMonT('site.monitor.history.ended', 'Ended') + '</th><th>' + _lmMonT('site.monitor.history.duration', 'Duration') + '</th><th>' + _lmMonT('site.monitor.history.server', 'Server') + '</th><th>' + _lmMonT('site.monitor.history.region', 'Region') + '</th><th>' + _lmMonT('site.monitor.history.mode', 'Mode') + '</th><th>' + _lmMonT('site.monitor.history.level', 'Level') + '</th><th>' + _lmMonT('site.monitor.history.country', 'Country') + '</th>';

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="20" class="no-results"><div class="emoji">😐</div>' + _lmMonT('site.monitor.history.noSessionsInRange', 'No play sessions found for this time range') + '</td></tr>';
            required('results-pagination').innerHTML = '';
            return;
        }

        tbody.innerHTML = pageItems.map((s, idx) => {
            const globalIdx = start + idx + 1;
            const cc = ccOf(s.country);
            const srv = parseServer(s.server);
            /* the server string's own reading (a private server: its host, "Private"), else the stored columns */
            const region = srv.region || s.region || '', mode = srv.mode || s.mode || '';
            const mc = Object.prototype.hasOwnProperty.call(modeColors, mode) ? modeColors[mode] : '#636e72';
            const durText = s.incomplete ? esc(_lmMonT('site.monitor.history.unknown', 'Unknown')) : s.ongoing
                ? '<span style="color:#00b894;font-weight:600">▶ ' + formatDuration(s.duration_secs) + '</span>'
                : formatDuration(s.duration_secs);
            return `<tr class="clickable" data-pid="${esc(s.player_id)}">
                <td style="color:#b2bec3;font-size:11px">${globalIdx}</td>
                <td class="nick">${esc(s.nickname || '—')}</td>
                <td><span style="font-size:11px; font-family:monospace; color:#636e72;">${esc(s.aid || '')}</span></td>
                <td class="time-text">${formatTime(s.started_at)}</td>
                <td class="time-text">${s.ended_at ? formatTime(s.ended_at) : s.incomplete ? esc(_lmMonT('site.monitor.history.unknown', 'Unknown')) : '<span style="color:#00b894;font-weight:600">' + esc(_lmMonT('site.monitor.history.now', 'Now')) + '</span>'}</td>
                <td>${durText}</td>
                <td>${srv.id ? '<span class="server-link">' + esc(srv.id) + '</span>' : '<span style="color:#dfe6e9">—</span>'}</td>
                <td class="name-text">${esc(region)}</td>
                <td>${mode ? '<span class="mode-badge" style="background:' + mc + '15;color:' + mc + '">' + esc(mode.toUpperCase()) + '</span>' : ''}</td>
                <td>${s.agario_level ? '<span class="level-badge">⭐ ' + esc(s.agario_level) + '</span>' : ''}</td>
                <td>${flagBtn(cc, s.player_id, s.session_id)}</td>
            </tr>`;
        }).join('');
    }

    // Bind only the currently rendered result snapshot and page.
    const renderedResults = lastSearchResults, renderedPage = resultsPage;
    document.querySelectorAll<HTMLElement>('tr.clickable').forEach(tr => {
        tr.addEventListener('click', () => {
            const id = tr.dataset['pid'];
            if (id && renderedResults === lastSearchResults && renderedPage === resultsPage) {
                void loadPlayer(id);
            }
        });
    });

    // Render pagination
    renderPagination('results-pagination', data.length, resultsPage, page => {
        resultsPage = page;
        renderResultsPage();
    });
}

// --- Player Detail ---
async function loadPlayer(playerId:string):Promise<void> {
    invalidateView();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    viewController = controller;
    const options = controller ? { signal: controller.signal } : undefined;
    lastPlayerSessions = null;
    const session=sessionEpoch,request=viewEpoch;
    const current=()=>session===sessionEpoch&&request===viewEpoch;
    showSection('detail');
    const detailHeader = required('detail-header');
    const eventsBody = required('events-body');
    detailHeader.innerHTML = '<p>' + _lmMonT('site.monitor.history.loading', 'Loading...') + '</p>';
    eventsBody.innerHTML = '';
    required('detail-pagination').innerHTML = '';

    try {
        const [profResp, sessResp] = await Promise.all([
            apiFetch(API + '/history/player?id=' + encodeURIComponent(playerId), options),
            apiFetch(API + '/history/play-sessions?player=' + encodeURIComponent(playerId), options)
        ]);
        const [rawProfile, rawSessions] = await Promise.all([readJson(profResp, options), readJson(sessResp, options)]);
        if (!current()) return;
        const data = requireRecord(rawProfile);

        if (!data['profile']) {
            detailHeader.innerHTML = '<p>' + _lmMonT('site.monitor.history.playerNotFound', 'Player not found') + '</p>';
            return;
        }

        const p=decodePlayer(data['profile']);
        const nicknames=Array.isArray(data['nicknames'])?data['nicknames'].filter((n:unknown):n is string=>typeof n==='string'):[];
        const playSessions=rawSessions==null?[]:decodeRows(rawSessions,decodeSession);
        const name = [p.first_name, p.last_name].filter(Boolean).join(' ');

        const uid = p.aid || '';
        detailHeader.innerHTML = `
            <h2>${esc(p.first_nickname || '—')} ${name ? '— <span>' + esc(name) + '</span>' : ''}</h2>
            <div class="detail-meta">
                ${uid ? '<span><strong>' + _lmMonT('site.monitor.history.agarIdLabel', 'Agar ID:') + '</strong> ' + esc(uid) + '</span>' : ''}
                <span><strong>${_lmMonT('site.monitor.history.firstSeen', 'First Seen:')}</strong> ${formatTime(p.first_seen)}</span>
                <span><strong>${_lmMonT('site.monitor.history.lastSeen', 'Last Seen:')}</strong> ${formatTime(p.last_seen)}</span>
                <span><strong>${_lmMonT('site.monitor.history.totalPlayTime', 'Total Play Time:')}</strong> ${formatDuration(p.total_play_secs)}</span>
                <span><strong>${_lmMonT('site.monitor.history.sessionsLabel', 'Sessions:')}</strong> ${p.total_sessions}</span>
            </div>
            ${nicknames.length > 0 ? `
                <div style="margin-top:12px;">
                    <span style="font-size:11px;color:#999;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">${_lmMonT('site.monitor.history.allNicknamesUsed', 'All Nicknames Used')}</span>
                    <div class="nicknames-list">
                        ${nicknames.map(n => '<span class="nickname-tag">' + esc(n) + '</span>').join('')}
                    </div>
                </div>
            ` : ''}
        `;

        // Store and paginate play sessions
        lastPlayerSessions=playSessions;
        detailPage = 0;
        renderDetailPage();

    } catch (e) {
        if(!current())return;
        console.error('Player load error:', e);
        detailHeader.innerHTML = '<p style="color:#d63031">' + _lmMonT('site.monitor.history.errorLoadingPlayer', 'Error loading player data') + '</p>';
    }
    finally {
        controller?.abort();
        if (viewController === controller) {
            viewController = null;
        }
    }
}

function renderDetailPage() {
    const eventsBody = required('events-body');
    if (!lastPlayerSessions || lastPlayerSessions.length === 0) {
        eventsBody.innerHTML = '<tr><td colspan="20" class="no-results">' + _lmMonT('site.monitor.history.noSessionsYet', 'No play sessions recorded yet') + '</td></tr>';
        required('detail-pagination').innerHTML = '';
        return;
    }

    const start = detailPage * PAGE_SIZE;
    const pageItems = lastPlayerSessions.slice(start, start + PAGE_SIZE);

    eventsBody.innerHTML = pageItems.map((s, idx) => {
        const globalIdx = start + idx + 1;
        const cc = ccOf(s.country);
        const srv = parseServer(s.server);
        /* the server string's own reading (a private server: its host, "Private"), else the stored columns */
        const region = srv.region || s.region || '', mode = srv.mode || s.mode || '';
        const mc = Object.prototype.hasOwnProperty.call(modeColors, mode) ? modeColors[mode] : '#636e72';
        const durText = s.incomplete ? esc(_lmMonT('site.monitor.history.unknown', 'Unknown')) : s.ongoing
            ? '<span style="color:#00b894;font-weight:600">▶ ' + formatDuration(s.duration_secs) + '</span>'
            : formatDuration(s.duration_secs);
        return `<tr>
            <td style="color:#b2bec3;font-size:11px">${globalIdx}</td>
            <td class="time-text">${formatTime(s.started_at)}</td>
            <td class="time-text">${s.ended_at ? formatTime(s.ended_at) : s.incomplete ? esc(_lmMonT('site.monitor.history.unknown', 'Unknown')) : '<span style="color:#00b894;font-weight:600">' + esc(_lmMonT('site.monitor.history.playingNow', 'Playing now')) + '</span>'}</td>
            <td>${durText}</td>
            <td class="nick">${esc(s.nickname || '—')}</td>
            <td>${srv.id ? '<a href="https://agar.io/?sip=' + encodeURI(s.server) + '" target="_blank" class="server-link" rel="noopener">' + esc(srv.id) + '</a>' : '<span style="color:#dfe6e9">—</span>'}</td>
            <td class="name-text">${esc(region)}</td>
            <td>${mode ? '<span class="mode-badge" style="background:' + mc + '15;color:' + mc + '">' + esc(mode.toUpperCase()) + '</span>' : ''}</td>
            <td>${s.agario_level ? '<span class="level-badge">⭐ ' + esc(s.agario_level) + '</span>' : ''}</td>
            <td>${flagBtn(cc, s.player_id, s.session_id)}</td>
        </tr>`;
    }).join('');

    renderPagination('detail-pagination', lastPlayerSessions.length, detailPage, page => {
        detailPage = page;
        renderDetailPage();
    });
}

// --- Init ---
function init():void {
    loadStats();
    // Set default "from" to 24h ago, "to" to 1h from now
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    const later = new Date(now.getTime() + 3600000);
    control('search-from').value = toLocalISOString(yesterday);
    control('search-to').value = toLocalISOString(later);
    const initialPlayer = typeof location !== 'undefined' && typeof location.search === 'string'
        ? (new URLSearchParams(location.search).get('player') || '').trim()
        : '';
    if (initialPlayer) {
        control('search-q').value = initialPlayer;
        syncSearchMode();
        void loadPlayer(initialPlayer);
    } else {
        syncSearchMode();
    }
}

    chartControl('lm-chart-metric').addEventListener('change', () => resetHistoryChart(aggregateExport));
    chartControl('lm-chart-version').addEventListener('change', () => renderHistoryChart(aggregateExport));
    chartControl('lm-chart-index').addEventListener('input', chartSelection);
    required('lm-chart-plot').addEventListener('click', chartPointer);
    required('lm-chart-plot').addEventListener('pointermove', event => {
        if (event.pointerType === 'mouse')
            chartPointer(event);
    });
    required('lm-pop-load').addEventListener('click', () => void loadPopulation());
    control('lm-pop-window').addEventListener('change', () => void loadPopulation());
    control('lm-vh-cut').addEventListener('change', renderVersionComparison);
    required('lm-pop-csv').addEventListener('click',()=>downloadAggregate('csv'));
    required('lm-pop-json').addEventListener('click',()=>downloadAggregate('json'));
if (checkAuth()) init();
})();
