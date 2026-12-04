/* Native source of index.html inline region: status. */
/* Shared Expanding Land status; preserve existing advertisement DOM. */
    (function(){
        const badge=document.getElementById('el-status-badge');
        if(!badge||!(window as Window & {LMServerStatus?: LmServerStatusApi}).LMServerStatus)return;
        const el=(id: string): HTMLElement | null=>document.getElementById(id);
        const keys: Record<LmServerStatusKind,string>={checking:'site.index.elChecking',online:'site.index.live',offline:'site.index.offline',unavailable:'site.index.elUnavailable'};
        const fallback: Record<LmServerStatusKind,string>={checking:'Checking',online:'LIVE',offline:'OFFLINE',unavailable:'Status unavailable'};
        function put(id: string,value: unknown): void{
            const node=el(id),next=String(value??'—');
            if(node&&node.textContent!==next)node.textContent=next;
        }
        const statusBadge=badge;
        function render(s: LmServerStatusState): void {
            statusBadge.dataset.state=s.state;
            const key=keys[s.state],value=window.lmT?.(key);
            el('el-status-text')?.setAttribute('data-i18n',key);
            put('el-status-text',value&&value!==key?value:fallback[s.state]);
            put('el-alive',s.alive);
            put('el-spectators',s.spectators);
            put('el-uptime',LMServerStatus.formatUptime(s.uptime));
            put('el-map',LMServerStatus.formatScale(s.mapScale));
        }
        const poller=LMServerStatus.createPoller({render});
        window.LMi18n?.ready(poller.repaint);
        window.LMi18n?.onChange(poller.repaint);
        // The advertisement is only shown on the installation tab. Stop polling
        // while another homepage panel is selected, and refresh when it returns.
        const panel=document.getElementById('Scripts');
        function syncStatus(){
            if(panel && panel.getClientRects().length) poller.start();
            else poller.stop();
        }
        if(panel) new MutationObserver(syncStatus).observe(panel,{
            attributes:true,attributeFilter:['style','class','hidden']
        });
        // Navigation resolves the initial hash/query before this listener.
        if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',syncStatus,{once:true});
        else syncStatus();
    })();
