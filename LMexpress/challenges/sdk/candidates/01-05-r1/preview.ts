/* Metadata-only, unpublished candidate preview. No gameplay or external resources. */
(function () {
    'use strict';
    function need(id: string): HTMLElement {
        const element = document.getElementById(id);
        if (!element) throw Error('Missing preview element: ' + id);
        return element;
    }
    const title = need('title'), intro = need('intro'), list = need('trials');
    interface CandidateTrial { title: string; instructions: string; trophies: number; slot: number }
    interface CandidateDescription { date: string; revision: number; title: string; introduction: string; trials: CandidateTrial[] }
    function valid(data: unknown): data is CandidateDescription {
        if (!data || typeof data !== 'object') return false;
        const d = data as Partial<CandidateDescription>;
        return d.date === '01-05' && d.revision === 1 && typeof d.title === 'string' &&
            typeof d.introduction === 'string' && Array.isArray(d.trials) && d.trials.length === 5 &&
            d.trials.every((t, i) => !!t && typeof t.title === 'string' && typeof t.instructions === 'string' && t.slot === i + 1 && t.trophies === i + 1);
    }
    void fetch('description.json').then(r => {
        if (!r.ok) throw Error('Missing description');
        return r.json() as Promise<unknown>;
    }).then(d => {
        if (!valid(d)) throw Error('Invalid candidate');
        title.textContent = d.title;
        intro.textContent = d.introduction;
        for (const t of d.trials) {
            const li = document.createElement('li'), body = document.createElement('div'), h = document.createElement('h2'),
                p = document.createElement('p'), reward = document.createElement('span');
            h.textContent = t.title;
            p.textContent = t.instructions;
            reward.className = 'reward';
            reward.textContent = t.trophies + (t.trophies === 1 ? ' trophy' : ' trophies');
            body.append(h, p);
            li.append(body, reward);
            list.append(li);
        }
    }).catch(() => { intro.textContent = 'Candidate description unavailable. Serve this directory over HTTP to review.'; });
})();
