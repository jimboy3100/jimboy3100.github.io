/* Presentation only: no API, authentication or polling ownership. */
(function () {
    'use strict';
    function init() {
        const button = document.getElementById('lm-monitor-theme');
        if (button && window.LMPublicTheme) {
            function label() {
                const dark = LMPublicTheme.isDark();
                button!.textContent = dark ? '\u2600' : '\u263e';
                button!.setAttribute('aria-pressed',String(dark));
                const translated = window.lmT && lmT('site.toggleTheme');
                button!.setAttribute('aria-label',translated && translated !== 'site.toggleTheme' ? translated : 'Toggle theme');
            }
            LMPublicTheme.subscribe(label);
            button.addEventListener('click',LMPublicTheme.toggle);
            if(window.LMi18n) { LMi18n.ready(label); LMi18n.onChange(label); }
        }
        document.querySelectorAll<HTMLElement>('.table-container').forEach(el => {el.tabIndex=0;});
        document.querySelectorAll<HTMLElement>('th[data-col]').forEach(th => {
            th.tabIndex=0;
            th.addEventListener('keydown',e => { if(e.key==='Enter'||e.key===' '){e.preventDefault();th.click();} });
        });
        function sortLabels() {
            document.querySelectorAll('th[data-col]').forEach(th => {
                th.setAttribute('aria-sort',th.classList.contains('sorted') ? (window.sortAsc ? 'ascending' : 'descending') : 'none');
            });
        }
        document.addEventListener('click',e=>{if(e.target&&typeof (e.target as Element).closest==='function'&&(e.target as Element).closest('th[data-col]'))sortLabels();});
        sortLabels();
    }
    function activity(total: number, playing: number) {
        const panel = document.getElementById('lm-monitor-activity');
        if (!panel) return;
        if (!Number.isInteger(total) || total<0 || !Number.isInteger(playing) || playing<0 || playing>total) { panel.hidden=true; return; }
        panel.hidden=false;
        const percent = total ? 100*playing/total : 0;
        const ring = panel.querySelector<HTMLElement>('.lm-activity-ring')!;
        ring.style.setProperty('--lm-playing-share', percent + '%');
        ring.classList.toggle('lm-empty', total === 0);
        document.getElementById('lm-playing-percent')!.textContent = total ? Math.round(percent) + '%' : '\u2014';
        document.getElementById('lm-playing-count')!.textContent=playing as unknown as string;
        document.getElementById('lm-idle-count')!.textContent=(total-playing) as unknown as string;
        document.getElementById('lm-playing-bar')!.style.width=(total?100*playing/total:0)+'%';
        document.getElementById('lm-idle-bar')!.style.width=(total?100*(total-playing)/total:0)+'%';
    }
    // Distribution of the returned session records, never a lifetime estimate.
    function durations(rows: ReadonlyArray<LmMonitorDurationRow> | null | undefined) {
        const panel = document.getElementById('lm-history-durations');
        if (!panel) return;
        panel.hidden = !Array.isArray(rows) || !rows.length;
        if (panel.hidden) return;
        const counts = [0,0,0,0];
        let valid = 0;
        rows!.forEach(row => {
            if (!row || (typeof row.duration_secs !== 'number' && typeof row.duration_secs !== 'string')) return;
            if (typeof row.duration_secs === 'string' && !row.duration_secs.trim()) return;
            const n = Number(row.duration_secs);
            if (!Number.isFinite(n) || n < 0) return;
            counts[n < 300 ? 0 : n < 900 ? 1 : n < 3600 ? 2 : 3]++;
            valid++;
        });
        if (!valid) { panel.hidden = true; return; }
        panel.querySelector('.lm-duration-total')!.textContent = valid + ' / ' + rows!.length;
        panel.querySelectorAll('.lm-duration-row').forEach((row,i) => {
            row.querySelector('strong')!.textContent = counts[i] as unknown as string;
            const percent = 100 * counts[i] / valid;
            row.querySelector<HTMLElement>('.lm-duration-bar')!.style.width = percent + '%';
            row.querySelector('.lm-duration-percent')!.textContent = Math.round(percent) + '%';
        });
    }
    function refreshError(failed: boolean) {
        const warning = document.getElementById('lm-refresh-error');
        if (warning) warning.hidden = !failed;
        const panel = document.getElementById('lm-monitor-activity');
        if (panel) panel.classList.toggle('lm-data-stale', !!failed);
    }
    window.LMMonitorView=Object.freeze({activity,durations,refreshError});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
