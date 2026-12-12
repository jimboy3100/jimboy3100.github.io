/* Candidate input normalizer for the existing Legend Mod trophy adapter.
 * Caller passes committed official P1 facts only. Not installed or a capability offer. */
(function(){
'use strict';
function createCompetitionEvidence() {
    let source=null, pie=null, round=null, lastStart=-1, nextRound=0, lastPacket=-1;
    const validTime=n=>Number.isFinite(n)&&n>=0;
    const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
    function rgb(value) {
        if(typeof value!=='string')return null;
        const m=/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(value);
        if(m&&m.slice(1).every(v=>Number(v)<=255))return m.slice(1).map(Number).join(',');
        const h=/^#([0-9a-f]{6})$/i.exec(value);
        return h?[0,2,4].map(i=>parseInt(h[1].slice(i,i+2),16)).join(','):null;
    }
    function reset(){source=null;pie=null;round=null;lastStart=-1;lastPacket=-1;}
    function bind(s){
        const eligible=s&&s.official===true&&s.primary===true&&s.unassisted===true&&s.multibox===false&&
            typeof s.generation==='string'&&s.generation.length>0&&s.generation.length<=80&&
            (s.mode==='agario.teams'||s.mode==='agario.battleroyale');
        if(!eligible){reset();return false;}
        if(!source||source.generation!==s.generation||source.mode!==s.mode){reset();source={generation:s.generation,mode:s.mode};}
        return true;
    }
    function teamPie(at,shares,colors){
        if(!source||source.mode!=='agario.teams')return false;
        if(!validTime(at)||!Array.isArray(shares)||!Array.isArray(colors)||shares.length!==3||colors.length!==3||
            shares.some(x=>!Number.isFinite(x)||x<0||x>1)){pie=null;return false;}
        const ids=colors.map(rgb);
        if(ids.some(x=>x===null)||new Set(ids).size!==3||Math.abs(shares.reduce((a,b)=>a+b,0)-1)>.02||
            (pie&&at<pie.at)){pie=null;return false;}
        pie={at,ids,shares:shares.slice()};return true;
    }
    function teamWorld(at,packet,ownColors,eats){
        if(!source||source.mode!=='agario.teams'||!validTime(at)||!integer(packet,0,Number.MAX_SAFE_INTEGER)||packet<=lastPacket)return null;
        lastPacket=packet;
        if(!pie||at<pie.at||at-pie.at>3000||!Array.isArray(ownColors)||ownColors.length<1||ownColors.length>16||
            !Array.isArray(eats)||eats.length>256)return null;
        const team=rgb(ownColors[0]);
        if(team===null||!pie.ids.includes(team)||ownColors.some(c=>rgb(c)!==team))return null;
        const captures=[],seen=new Set();
        for(const e of eats){
            if(!e||!integer(e.victim,1,Number.MAX_SAFE_INTEGER)||seen.has(e.victim)||
                !Number.isFinite(e.mass)||e.mass<=0||e.mass>1e9)return null;
            seen.add(e.victim);
            const victim=rgb(e.serverColor);
            if(victim===null||!pie.ids.includes(victim)||victim===team)return null;
            captures.push(e.mass);
        }
        return {complete:true,mode:'agario.teams',team:'rgb:'+team,share:pie.shares[pie.ids.indexOf(team)],captures};
    }
    function battleStart(at,serverStart,playing){
        if(!source||source.mode!=='agario.battleroyale'||!validTime(at)||!integer(serverStart,1,0xffffffff)||
            playing!==true||serverStart<=lastStart||round)return false;
        lastStart=serverStart;
        round={id:'round'+(++nextRound),at,serverStart,players:0,announced:false};
        return true;
    }
    function battleState(at,players,active){
        // Active count is a lower bound, not a proven exact starting population.
        if(!round||!validTime(at)||at<round.at||active!==true||!integer(players,1,10000)||round.announced||players<20)return null;
        round.players=players;round.announced=true;
        return {complete:true,mode:'agario.battleroyale',round:round.id,phase:'start',startPlayers:players,place:0};
    }
    function battleResult(at,place){
        if(!round||!validTime(at)||at<round.at)return null;
        const old=round;round=null;
        if(!old.announced||!integer(place,1,old.players))return null;
        return {complete:true,mode:'agario.battleroyale',round:old.id,phase:'result',startPlayers:old.players,place};
    }
    function battleAbort(){
        const old=round;round=null;
        return old&&old.announced?{complete:true,mode:'agario.battleroyale',round:old.id,phase:'abort',startPlayers:old.players,place:0}:null;
    }
    return Object.freeze({bind,reset,teamPie,teamWorld,battleStart,battleState,battleResult,battleAbort});
}
if(typeof module!=='undefined')module.exports=createCompetitionEvidence;
})();
