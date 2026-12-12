// @ts-check
/* Legend Mod — GameConfiguration-Aware Popup Queue (extracted from lm_extended_ui.js L6776-7870).
 *
 * VERY IMPORTANT:
 *
 * This is NOT Agar.io's native Haxe popup queue.
 *
 * It does NOT:
 *   - intercept Core.ui popup creation
 *   - suppress native Agar.io popups
 *   - fabricate popup IDs
 *   - fabricate Haxe state IDs
 *   - infer a popup's meaning from its numeric ID
 *
 * It exists only for LM-owned popups that explicitly opt in by calling:
 *   enqueueAgarConfigPopup(...)
 *
 * If the caller knows BOTH the official popupId and official stateId,
 * then "Visual - Popup Priorities" can order those LM popup requests.
 *
 * Exposes on LM.ui:
 *   _lmDispatchConfigPopupEvent, _lmResolveConfigPopupPriority,
 *   _lmSortConfigPopupQueue, _lmEnsureConfigPopupObserver,
 *   _lmStopConfigPopupObserverIfIdle, _lmFindConfigPopupByDedupeKey,
 *   _lmPumpConfigPopupQueue, enqueueAgarConfigPopup,
 *   closeActiveAgarConfigPopup, getAgarConfigPopupQueueStatus
 *
 * Backward-compat window globals:
 *   _lmConfigPopupQueue, _lmConfigPopupActive, _lmConfigPopupSequence,
 *   _lmConfigPopupObserver, _lmConfigPopupMutationScheduled, plus all
 *   functions listed above.
 *
 * Depends on: LM namespace (_namespace.js),
 *             optional window.getAgarPopupPriority (for configured priority lookup)
 */
(function () {
    'use strict';
    if (window._lmPopupQueueLoaded) return;
    window._lmPopupQueueLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- queue state --------------------------------------------------- */

    /**
     * A queued popup (built by enqueueAgarConfigPopup; the queue lives on window, so it reads back as any).
     * @typedef {{ id: string, sequence: number, popupId: unknown, stateId: unknown, priority: number,
     *     showImmediately: boolean, dedupeKey: string }} LmConfigPopupEntry
     */
    /**
     * enqueueAgarConfigPopup's options (see its comment).
     * @typedef {{ popupId?: unknown, stateId?: unknown, priority?: unknown, showImmediately?: unknown,
     *     dedupeKey?: unknown, metadata?: unknown, open?: (done: (reason?: string, payload?: unknown) => boolean, entry: LmConfigPopupEntry) => unknown, onClose?: (reason: string, payload: unknown, entry: LmConfigPopupEntry) => unknown }} LmConfigPopupOptions
     */

    type LmConfigPopupEntry = { id: string, sequence: number, popupId: unknown, stateId: unknown, priority: number,
    showImmediately: boolean, dedupeKey: string };
    type LmConfigPopupOptions = { popupId?: unknown, stateId?: unknown, priority?: unknown, showImmediately?: unknown,
    dedupeKey?: unknown, metadata?: unknown, open?: (done: (reason?: string, payload?: unknown) => boolean, entry: LmConfigPopupEntry) => unknown, onClose?: (reason: string, payload: unknown, entry: LmConfigPopupEntry) => unknown };
    window._lmConfigPopupQueue = window._lmConfigPopupQueue || [];
    window._lmConfigPopupActive = window._lmConfigPopupActive || null;
    window._lmConfigPopupSequence = Number(window._lmConfigPopupSequence) || 0;
    window._lmConfigPopupObserver = window._lmConfigPopupObserver || null;
    window._lmConfigPopupMutationScheduled = false;

    /* ---- event dispatch helper ----------------------------------------- */

    /** @param {string} eventName @param {unknown} detail */
    function _lmDispatchConfigPopupEvent(eventName: string, detail: unknown) {
        try {
            document.dispatchEvent(
                new CustomEvent(eventName, {
                    detail: detail
                })
            );
        } catch (eventError) {
            /*
             * Popup functionality must never depend on CustomEvent support.
             */
        }
    }

    /* ---- resolve configured priority ----------------------------------- */

    /**
     * State is mandatory for configured lookup because popupId alone is not
     * globally unique in the GameConfiguration priority table.
     * @param {unknown} popupId
     * @param {unknown} stateId
     * @param {unknown} explicitPriority
     * @param {unknown} explicitShowImmediately
     */
    function _lmResolveConfigPopupPriority(popupId: unknown, stateId: unknown, explicitPriority: unknown, explicitShowImmediately: unknown) {
        var hasPopupId =
            popupId !== undefined &&
            popupId !== null &&
            String(popupId) !== '';

        var hasStateId =
            stateId !== undefined &&
            stateId !== null &&
            String(stateId) !== '';

        var configured: LmAgarConfigRow | null = null;

        if (
            hasPopupId &&
            hasStateId &&
            typeof window.getAgarPopupPriority === 'function'
        ) {
            try {
                configured = window.getAgarPopupPriority(popupId, stateId);
            } catch (priorityLookupError) {
                console.warn(
                    '[LM POPUP QUEUE] Config priority lookup failed:',
                    priorityLookupError
                );
            }
        }

        var priority = configured
            ? Number(configured['priority'])
            : Number(explicitPriority);

        if (!Number.isFinite(priority)) {
            priority = 0;
        }

        var showImmediately;

        if (typeof explicitShowImmediately === 'boolean') {
            showImmediately = explicitShowImmediately;
        } else {
            showImmediately = !!(configured && configured['showImmediately']);
        }

        return {
            priority: priority,
            showImmediately: showImmediately,
            configured: !!configured,
            popupId: hasPopupId ? popupId : null,
            stateId: hasStateId ? stateId : null,
            raw: configured
        };
    }

    /* ---- sort queue ---------------------------------------------------- */

    /**
     * 1. configured/explicit showImmediately requests first
     * 2. larger priority first
     * 3. FIFO for identical priority
     *
     * "showImmediately" does NOT interrupt an already-visible modal.
     * Preempting an active modal could destroy user interaction/state.
     */
    function _lmSortConfigPopupQueue() {
        window._lmConfigPopupQueue.sort(/** @param {LmConfigPopupEntry} a @param {LmConfigPopupEntry} b */ function (a: LmConfigPopupEntry, b: LmConfigPopupEntry) {
            var immediateDelta =
                (b.showImmediately ? 1 : 0) -
                (a.showImmediately ? 1 : 0);

            if (immediateDelta !== 0) {
                return immediateDelta;
            }

            var priorityDelta =
                (Number(b.priority) || 0) -
                (Number(a.priority) || 0);

            if (priorityDelta !== 0) {
                return priorityDelta;
            }

            return (Number(a.sequence) || 0) - (Number(b.sequence) || 0);
        });
    }

    /* ---- observe ordinary LM modal removal ----------------------------- */

    /**
     * A configured popup should not suddenly appear over an unrelated LM
     * dialog the user is already using.
     *
     * Rather than continuously polling, observe DOM changes only while a
     * configured popup is waiting.
     */
    function _lmEnsureConfigPopupObserver() {
        if (
            window._lmConfigPopupObserver ||
            typeof MutationObserver === 'undefined' ||
            !document.body
        ) {
            return;
        }

        var observer = new MutationObserver(function () {
            if (window._lmConfigPopupObserver !== observer || window._lmConfigPopupMutationScheduled) {
                return;
            }

            window._lmConfigPopupMutationScheduled = true;

            Promise.resolve().then(function () {
                if (window._lmConfigPopupObserver !== observer) return;
                window._lmConfigPopupMutationScheduled = false;

                if (typeof window._lmPumpConfigPopupQueue === 'function') {
                    window._lmPumpConfigPopupQueue();
                }
            });
        });

        /* an overlay hidden (style, class or the hidden attribute) and not removed frees the queue too */
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'hidden']
        });
        window._lmConfigPopupObserver = observer;
    }

    function _lmStopConfigPopupObserverIfIdle() {
        if (
            window._lmConfigPopupActive ||
            window._lmConfigPopupQueue.length > 0
        ) {
            return;
        }

        var observer = window._lmConfigPopupObserver;

        if (observer) {
            try {
                observer.disconnect();
            } catch (observerDisconnectError) {
            }
        }

        window._lmConfigPopupObserver = null;
        window._lmConfigPopupMutationScheduled = false;
    }

    /* ---- find existing entry by dedupe key ----------------------------- */

    /** @param {unknown} dedupeKey */
    function _lmFindConfigPopupByDedupeKey(dedupeKey: unknown) {
        if (
            dedupeKey === undefined ||
            dedupeKey === null ||
            String(dedupeKey) === ''
        ) {
            return null;
        }

        var normalized = String(dedupeKey);

        if (
            window._lmConfigPopupActive &&
            window._lmConfigPopupActive.dedupeKey === normalized
        ) {
            return window._lmConfigPopupActive;
        }

        var queue = window._lmConfigPopupQueue;

        for (var i = 0; i < queue.length; i++) {
            if (queue[i] && queue[i].dedupeKey === normalized) {
                return queue[i];
            }
        }

        return null;
    }

    /* ---- pump ---------------------------------------------------------- */

    /* An LM modal the user can see. One left in the page but hidden (the hidden attribute, no box:
     * display none on it or a parent, or visibility hidden) is in nobody's way: it held every queued
     * popup back for as long as it stayed (#146 LM-SOFT-POPUP-01). */
    function _lmVisibleModalOverlay(): Element | null {
        var list = document.querySelectorAll('.lm-modal-overlay');
        for (var i = 0; i < list.length; i++) {
            var el = list[i] as HTMLElement;
            if (el.hidden) continue;
            if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) continue;
            var cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
            if (cs && cs.visibility === 'hidden') continue;
            return el;
        }
        return null;
    }

    function _lmPumpConfigPopupQueue() {
        if (window._lmConfigPopupActive) {
            return false;
        }

        var queue = window._lmConfigPopupQueue;

        if (!queue.length) {
            window._lmStopConfigPopupObserverIfIdle();
            return false;
        }

        /*
         * Do not cover another unrelated LM modal.
         */
        var existingOverlay = _lmVisibleModalOverlay();

        if (existingOverlay) {
            window._lmEnsureConfigPopupObserver();
            return false;
        }

        window._lmSortConfigPopupQueue();

        /* const: the closures below keep the check */
        const entry = queue.shift();

        if (!entry) {
            return false;
        }

        window._lmConfigPopupActive = entry;
        entry._finished = false;

        /*
         * One and only one completion path.
         */
        entry.finish = /** @param {string} [reason] @param {unknown} [payload] */ function (reason?: string, payload?: unknown) {
            if (entry._finished) {
                return false;
            }

            entry._finished = true;

            if (window._lmConfigPopupActive === entry) {
                window._lmConfigPopupActive = null;
            }

            if (typeof entry.onClose === 'function') {
                try {
                    entry.onClose(reason || 'closed', payload, entry);
                } catch (onCloseError) {
                    console.error(
                        '[LM POPUP QUEUE] onClose failed:',
                        onCloseError
                    );
                }
            }

            window._lmDispatchConfigPopupEvent('lm-config-popup-closed', {
                id: entry.id,
                popupId: entry.popupId,
                stateId: entry.stateId,
                priority: entry.priority,
                showImmediately: entry.showImmediately,
                reason: reason || 'closed',
                payload: payload,
                entry: entry
            });

            /*
             * Wait until DOM removal has completed before creating the
             * next overlay.
             */
            window.setTimeout(function () {
                window._lmPumpConfigPopupQueue();
            }, 0);

            window._lmStopConfigPopupObserverIfIdle();

            return true;
        };

        try {
            var opened = entry.open(entry.finish, entry);

            if (opened === false) {
                entry.finish('open-failed');
                return false;
            }

            /* open() called done() itself (a popup that completes at once): it is closed, its
             * closed event went out, no opened event after it (#146 LM-B70) */
            if (entry._finished) {
                return false;
            }

            window._lmDispatchConfigPopupEvent('lm-config-popup-opened', {
                id: entry.id,
                popupId: entry.popupId,
                stateId: entry.stateId,
                priority: entry.priority,
                showImmediately: entry.showImmediately,
                configuredPriority: entry.configuredPriority,
                entry: entry
            });

            return true;
        } catch (popupOpenError) {
            console.error(
                '[LM POPUP QUEUE] Popup open failed:',
                popupOpenError
            );

            entry.finish('open-error', popupOpenError);

            return false;
        }
    }

    /* ---- public enqueue ------------------------------------------------ */

    /**
     * Enqueue a GameConfiguration-aware LM popup request.
     *
     * options:
     *   popupId
     *   stateId
     *   priority
     *   showImmediately
     *   dedupeKey
     *   metadata
     *   open(done, entry)
     *   onClose(reason, payload, entry)
     * @param {LmConfigPopupOptions} [options]
     */
    function enqueueAgarConfigPopup(options?: LmConfigPopupOptions) {
        options = options || {};

        if (typeof options.open !== 'function') {
            console.warn(
                '[LM POPUP QUEUE] Rejected popup without open() callback.'
            );
            return null;
        }

        var dedupeKey =
            options.dedupeKey !== undefined && options.dedupeKey !== null
                ? String(options.dedupeKey)
                : '';

        if (dedupeKey) {
            var existing = window._lmFindConfigPopupByDedupeKey(dedupeKey);

            if (existing) {
                return existing.id;
            }
        }

        var resolved = window._lmResolveConfigPopupPriority(
            options.popupId,
            options.stateId,
            options.priority,
            options.showImmediately
        );

        window._lmConfigPopupSequence++;

        var sequence = window._lmConfigPopupSequence;

        var entry = {
            id: 'lm-config-popup-' + sequence,
            sequence: sequence,
            popupId: resolved.popupId,
            stateId: resolved.stateId,
            priority: resolved.priority,
            showImmediately: resolved.showImmediately,
            configuredPriority: resolved.configured,
            rawPriority: resolved.raw,
            dedupeKey: dedupeKey,
            metadata: options.metadata || null,
            open: options.open,
            onClose: typeof options.onClose === 'function'
                ? options.onClose
                : null,
            finish: null,
            requestClose: null,
            _finished: false
        };

        window._lmConfigPopupQueue.push(entry);

        window._lmSortConfigPopupQueue();

        window._lmEnsureConfigPopupObserver();

        window._lmDispatchConfigPopupEvent('lm-config-popup-enqueued', {
            id: entry.id,
            popupId: entry.popupId,
            stateId: entry.stateId,
            priority: entry.priority,
            showImmediately: entry.showImmediately,
            configuredPriority: entry.configuredPriority,
            entry: entry
        });

        window._lmPumpConfigPopupQueue();

        return entry.id;
    }

    /* ---- public close active ------------------------------------------- */

    /** @param {string} [reason] */
    function closeActiveAgarConfigPopup(reason?: string) {
        var active = window._lmConfigPopupActive;

        if (!active) {
            return false;
        }

        if (typeof active.requestClose === 'function') {
            try {
                active.requestClose(reason || 'api-close');
                return true;
            } catch (requestCloseError) {
                console.error(
                    '[LM POPUP QUEUE] requestClose failed:',
                    requestCloseError
                );
            }
        }

        if (typeof active.finish === 'function') {
            active.finish(reason || 'api-close');
        }

        return true;
    }

    /* ---- public queue status ------------------------------------------- */

    function getAgarConfigPopupQueueStatus() {
        return {
            active: window._lmConfigPopupActive
                ? {
                    id: window._lmConfigPopupActive.id,
                    popupId: window._lmConfigPopupActive.popupId,
                    stateId: window._lmConfigPopupActive.stateId,
                    priority: window._lmConfigPopupActive.priority
                }
                : null,
            queueLength: window._lmConfigPopupQueue.length,
            queue: window._lmConfigPopupQueue.map(/** @param {LmConfigPopupEntry} entry */ function (entry: LmConfigPopupEntry) {
                return {
                    id: entry.id,
                    popupId: entry.popupId,
                    stateId: entry.stateId,
                    priority: entry.priority,
                    showImmediately: entry.showImmediately,
                    dedupeKey: entry.dedupeKey
                };
            })
        };
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui._lmDispatchConfigPopupEvent     = _lmDispatchConfigPopupEvent;
    LM.ui._lmResolveConfigPopupPriority  = _lmResolveConfigPopupPriority;
    LM.ui._lmSortConfigPopupQueue        = _lmSortConfigPopupQueue;
    LM.ui._lmEnsureConfigPopupObserver   = _lmEnsureConfigPopupObserver;
    LM.ui._lmStopConfigPopupObserverIfIdle = _lmStopConfigPopupObserverIfIdle;
    LM.ui._lmFindConfigPopupByDedupeKey  = _lmFindConfigPopupByDedupeKey;
    LM.ui._lmPumpConfigPopupQueue        = _lmPumpConfigPopupQueue;
    LM.ui.enqueueAgarConfigPopup         = enqueueAgarConfigPopup;
    LM.ui.closeActiveAgarConfigPopup     = closeActiveAgarConfigPopup;
    LM.ui.getAgarConfigPopupQueueStatus  = getAgarConfigPopupQueueStatus;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} */
    var globals: Record<string, (...args: never[]) => unknown> = {
        _lmDispatchConfigPopupEvent:      _lmDispatchConfigPopupEvent,
        _lmResolveConfigPopupPriority:   _lmResolveConfigPopupPriority,
        _lmSortConfigPopupQueue:         _lmSortConfigPopupQueue,
        _lmEnsureConfigPopupObserver:    _lmEnsureConfigPopupObserver,
        _lmStopConfigPopupObserverIfIdle: _lmStopConfigPopupObserverIfIdle,
        _lmFindConfigPopupByDedupeKey:   _lmFindConfigPopupByDedupeKey,
        _lmPumpConfigPopupQueue:         _lmPumpConfigPopupQueue,
        enqueueAgarConfigPopup:          enqueueAgarConfigPopup,
        closeActiveAgarConfigPopup:      closeActiveAgarConfigPopup,
        getAgarConfigPopupQueueStatus:   getAgarConfigPopupQueueStatus
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
