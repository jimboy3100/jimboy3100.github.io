// @ts-check
//v1.4
var RECAPTCHA_V2_KEY = "6LfjUBcUAAAAAF6y2yIZHgHIOO5Y3cU5osS2gbMl";
var RECAPTCHA_V3_KEY = "6LcEt74UAAAAAIc_T6dWpsRufGCvvau5Fd7_G1tY";

/** @param {unknown} [arg] passed on to Recaptcha (which does not use it); called without one */
function CaptchaRouter(arg?: unknown) {
    function load() {
        //var t = document.createElement("script");
        //t.setAttribute("src", "https://www.google.com/recaptcha/api.js?onload=onloadCallbackV3&render=explicit"),
        //document.head.appendChild(t)
    }

    /* reCAPTCHA v2 (opcode 85) not loaded: wait for it ~15 s, then say so and give the menu back, as the
     * v3 path does (the request was dropped silently: the server waited for a token that could not come) */
    var _captchaV2Waiting = false;
    var _captchaV2Gen = 0;
    var _captchaV2Active: LmRecaptchaV2Ticket | null = null;
    /** @param {(() => void) | boolean} [onFail] @param {(token: string) => void} [onToken] @param {() => boolean} [alive] */
    function requestCaptcha(onFail?: (() => void) | boolean, onToken?: (token: string) => void, alive?: () => boolean) {
        if (_captchaV2Active && !_captchaV2Active.settled) _captchaV2Active.settled = true;
        var ticket: LmRecaptchaV2Ticket = {
            gen: ++_captchaV2Gen,
            settled: false,
            alive: typeof alive === 'function' ? alive : undefined,
            onFail: typeof onFail === 'function' ? onFail : undefined,
            onToken: typeof onToken === 'function' ? onToken : undefined
        };
        _captchaV2Active = ticket;
        l._lmV2Ticket = ticket;
        if (l.ready) return l.render();
        if (_captchaV2Waiting) return false;
        _captchaV2Waiting = true;
        var tries = 0;
        /* the one wait serves the newest request (#146 LM-B18 / RA-02-05): an alive() false request
         * was superseded/closed and stops silently without toasting or opening a replacement menu */
        (function wait() {
            var cur = _captchaV2Active;
            if (!cur || cur.settled || (cur.alive && !cur.alive())) {
                if (cur) cur.settled = true;
                _captchaV2Waiting = false;
                return;
            }
            if (l.ready) { _captchaV2Waiting = false; l.render(); return; }
            if (++tries > 15) {
                _captchaV2Waiting = false;
                cur.settled = true;
                console.warn("[Captcha] reCAPTCHA v2 did not load; request dropped");
                if (cur.alive && !cur.alive()) return;
                if (cur.onFail) cur.onFail();
                if (window.toastr) toastr.error(lmT('game2.captchaLoadFailed'));
                lmReopenMenu();
                return;
            }
            setTimeout(wait, 1000);
        })();
        return false;
    }

    /*
     * One v3 request at a time: the single shared widget was reset while an
     * earlier execute() was still pending, so earlier callbacks never fired.
     * Also handle a missing/failed reCAPTCHA instead of hanging silently.
     */
    var _captchaV3Busy = false;
    /* the waiting requests, oldest first: action, callback, owner, retried (a retry keeps that state
     * while it waits) and passed (how often a more urgent request went before it) */
    var _captchaV3Queue: { t: string; e: LmCaptchaCallback; owner: LmCaptchaOwner | undefined; retried: boolean; passed: number; at: number }[] = [];
    /* #136 DEP-01 (LM-R01): the one widget still runs one request at a time, but the next one is the
     * most urgent waiting request (owner.prio(): 0 the player you control, 1 another playing
     * connection, 2 a passive Full Map tile or spectator; no prio: 1), oldest first within a class, so
     * queued passive tiles no longer hold the controlled player's spawn check. Bounded fairness: a
     * request passed over CAPTCHA_V3_MAX_PASSED times goes next. CAPTCHA_V3_MAX_QUEUE bounds the
     * queue: past it the newest most passive request is dropped (its failed() told, never toasted). */
    var CAPTCHA_V3_MAX_PASSED = 4, CAPTCHA_V3_MAX_QUEUE = 32;
    /* the requests waiting for reCAPTCHA v3 to load (requestCaptchaV3's poll; onloadCallbackV3 wakes them) */
    var _captchaLoadWait: Array<() => void> = [];
    function _captchaCount(name: LmCounterName) {
        if (window.lmCounters) window.lmCounters.inc(name);
    }
    /* #136 DEP-01: the role timing (clientProfiler.net: captchaWait, captchaFgWait, captchaExec) while a
     * capture is on, else null (no clock is read) */
    function _captchaNet(): LmClientNet | null {
        var P = window.clientProfiler;
        return P && P.netOn ? P.net : null;
    }
    /** @param {LmCaptchaOwner | undefined} owner @returns {number} */
    function _captchaPrio(owner: LmCaptchaOwner | undefined): number {
        if (!owner || typeof owner.prio !== 'function') return 1;
        try {
            var p = owner.prio();
            return p === 0 || p === 1 ? p : 2;
        } catch (err) { return 2; }
    }
    /* the requests of sockets that are gone are skipped, never executed */
    function _captchaPurge() {
        for (var i = 0; i < _captchaV3Queue.length; i++) {
            var o = _captchaV3Queue[i]!.owner;
            if (o && !o.alive()) { _captchaV3Queue.splice(i--, 1); _captchaCount('captchaStaleSkip'); }
        }
    }
    /* the next request to run (removed from the queue), null: none waits */
    function _captchaTake() {
        _captchaPurge();
        var best = -1, bestP = 3;
        for (var i = 0; i < _captchaV3Queue.length; i++) {
            var w = _captchaV3Queue[i]!;
            if (w.passed >= CAPTCHA_V3_MAX_PASSED) { best = i; break; }
            var p = _captchaPrio(w.owner);
            if (p < bestP) { best = i; bestP = p; }
        }
        if (best < 0) return null;
        for (var j = 0; j < best; j++) _captchaV3Queue[j]!.passed++;
        if (best > 0) _captchaCount('captchaAhead');
        return _captchaV3Queue.splice(best, 1)[0]!;
    }
    /** @param {string} t @param {LmCaptchaCallback} e @param {LmCaptchaOwner | undefined} owner @param {boolean} retried @param {number} at its request's time (-1: none) */
    function _captchaWait(t: string, e: LmCaptchaCallback, owner: LmCaptchaOwner | undefined, retried: boolean, at: number) {
        _captchaPurge();
        _captchaV3Queue.push({ t: t, e: e, owner: owner, retried: retried, passed: 0, at: at });
        if (_captchaV3Queue.length <= CAPTCHA_V3_MAX_QUEUE) return;
        var drop = 0, dropP = -1;
        for (var i = 0; i < _captchaV3Queue.length; i++) {
            var p = _captchaPrio(_captchaV3Queue[i]!.owner);
            if (p >= dropP) { drop = i; dropP = p; }
        }
        var gone = _captchaV3Queue.splice(drop, 1)[0]!;
        _captchaCount('captchaShed');
        if (gone.owner && gone.owner.failed) { try { gone.owner.failed(); } catch (err) { } }
    }

    /* _retried: a failed or timed-out check is tried once more, then the player is told
     * (the spawn request just never came back, so the player could not spawn and saw nothing) */
    /* Play hid the menu before the captcha: "press Play again" needs the menu back (not over the
     * living multibox unit you control: the toast says it, Esc opens the menu) */
    function lmReopenMenu() {
        try {
            if (window.application && window.legendmod && !window.legendmod.play && !(typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving())) window.application.showMenu(300);
        } catch (err) { }
    }
    /* owner (a Spect's request, spect.js opcode 87, or the main connection's, packet-dispatcher.js
     * _lmOp87): alive() false once the socket that asked is gone: the request is dropped before it
     * runs (a dropped Full Map tile held the queue for the next one); quiet: a spectator's failure
     * neither toasts nor reopens the main menu; prio(): its class in the queue (above) */
    /**
     * @param {string} t the reCAPTCHA action ("play")
     * @param {LmCaptchaCallback} e gets the token
     * @param {number} [_tries] the waits for reCAPTCHA to load so far
     * @param {boolean} [_retried]
     * @param {LmCaptchaOwner} [owner]
     * @param {number} [_at] the time it was asked (its load wait and queue keep it; -1: not timed)
     */
    function requestCaptchaV3(t: string, e: LmCaptchaCallback, _tries?: number, _retried?: boolean, owner?: LmCaptchaOwner, _at?: number) {
        if (owner && !owner.alive()) { _captchaCount('captchaStaleSkip'); return; }
        var quiet = !!(owner && owner.quiet);
        var at = _at !== undefined ? _at : _captchaNet() ? performance.now() : -1;
        if (!window.grecaptchaV3 || typeof window.grecaptchaV3.execute !== "function") {
            /* Not loaded yet: retry for ~15 s instead of dropping the request. */
            _tries = (_tries || 0) + 1;
            if (_tries > 15) {
                console.warn("[Captcha] reCAPTCHA v3 did not load; request dropped");
                if (owner && owner.failed) owner.failed();
                if (window.toastr && !quiet) toastr.error(lmT('game2.captchaLoadFailed'));
                if (!quiet) lmReopenMenu();
                return;
            }
            /* reCAPTCHA's load (onloadCallbackV3) runs it at once; the 1 s poll stays the bounded
             * fallback; either one, once (#136 DEP-01) */
            var woke = false, tries = _tries;
            var go = function () {
                if (woke) return;
                woke = true;
                clearTimeout(pollTimer);
                var k = _captchaLoadWait.indexOf(go);
                if (k >= 0) _captchaLoadWait.splice(k, 1);
                requestCaptchaV3(t, e, tries, _retried, owner, at);
            };
            var pollTimer = setTimeout(go, 1000);
            _captchaLoadWait.push(go);
            return;
        }
        if (_captchaV3Busy) {
            _captchaWait(t, e, owner, !!_retried, at);
            return;
        }
        _captchaV3Busy = true;
        var net = _captchaNet(), x0 = -1;
        if (net) {
            if (at >= 0) net.captchaWait(_captchaPrio(owner), at);
            x0 = performance.now();
        }

        var settled = false;
        function next() {
            if (settled) return;
            settled = true;
            clearTimeout(hangTimer);
            _captchaV3Busy = false;
            var xn = x0 >= 0 ? _captchaNet() : null;
            if (xn) xn.captchaExec(x0);
            var queued = _captchaTake();
            if (queued) requestCaptchaV3(queued.t, queued.e, 0, queued.retried, queued.owner, queued.at);
        }
        function fail() {
            /* #146 LM-CAP-LIFE-02: success, rejection, timeout and a thrown request end it once: a late
             * rejection after the timeout (or a token) armed a second retry and a second callback */
            if (settled) return;
            next();
            /* #136 DEP-01: the socket that asked is gone (a reconnect or server change while this check
             * ran, up to its 15 s timeout): no retry, no failed(), toast or menu for a request nobody
             * waits for (the new connection asks for its own check) */
            if (owner && !owner.alive()) { _captchaCount('captchaStaleSkip'); return; }
            if (!_retried) {
                setTimeout(function () { requestCaptchaV3(t, e, 0, true, owner); }, 500);
                return;
            }
            if (owner && owner.failed) owner.failed();
            if (window.toastr && !quiet) {
                toastr.error(lmT('game2.captchaFailed'));
            }
            if (_retried && !quiet) lmReopenMenu();
        }
        /* execute() can stay pending forever (blocked iframe): do not wedge the queue. */
        var hangTimer = setTimeout(function () {
            console.warn("[Captcha] reCAPTCHA v3 execute timed out");
            _captchaCount('captchaTimeout');
            fail();
        }, 15000);

        try {
            null === window.recaptchaClientId && (window.recaptchaClientId = window.grecaptchaV3.render("captchaWindowV3", {
                sitekey: RECAPTCHA_V3_KEY,
                badge: "inline",
                size: "invisible"
            }))
            window.grecaptchaV3.reset(window.recaptchaClientId)
            window.grecaptchaV3.execute(window.recaptchaClientId, {
                action: t
            }).then(/** @param {string} t the token */ function(t: string) {
                if (settled) return; /* timed out; a newer request owns the widget */
                next();
                e(t)
            }, /** @param {unknown} err */ function(err: unknown) {
                console.warn("[Captcha] reCAPTCHA v3 execute failed:", err);
                fail();
            })
        } catch (err) {
            console.warn("[Captcha] reCAPTCHA v3 request failed:", err);
            fail();
        }
    }

    function onloadCallback() {
        l.init()
        window.cookieCaptchaOK = true
    }

    function onloadCallbackV3() {
        Object.defineProperty(window, "grecaptchaV3", {
            value: window.grecaptcha,
            writable: !1,
            configurable: !1,
            enumerable: !1
        });
        window.cookieCaptchaOK = true
        /* the requests that waited for this load go now, not at their next 1 s poll: with the widget
         * held while they are woken, they all wait in the queue by class, so the most urgent one runs
         * first (in their wait order a passive tile's check ran before the controlled player's) */
        var waiting = _captchaLoadWait.splice(0);
        if (!waiting.length) return;
        var wasBusy = _captchaV3Busy;
        _captchaV3Busy = true;
        for (var i = 0; i < waiting.length; i++) {
            try { waiting[i]!(); } catch (err) { console.warn("[Captcha] a waiting request failed:", err); }
        }
        _captchaV3Busy = wasBusy;
        if (wasBusy) return;
        var first = _captchaTake();
        if (first) requestCaptchaV3(first.t, first.e, 0, first.retried, first.owner, first.at);
        //var t = document.createElement("script");
        //t.setAttribute("src", "https://www.google.com/recaptcha/api.js?onload=onloadCallback&render=explicit"),
        //document.head.appendChild(t)
    }
    var l = window.myCaptcha = new (Recaptcha as typeof Recaptcha & { new(curtin: string, e: string, n?: unknown): Recaptcha })("captchaWindow", "verifyUser", arg);
    window.onloadCallbackV3 = onloadCallbackV3
    window.onloadCallback = onloadCallback
    load()
    return {
        load: load,
        validateExpire: l.validateExpire.bind(l),
        requestCaptcha: requestCaptcha,
        requestCaptchaV3: requestCaptchaV3,
        onloadCallback: onloadCallback,
        onloadCallbackV3: onloadCallbackV3
    }
}

/**
 * @constructor
 * @param {string} curtin the id of the captcha window element
 * @param {string} e the id of the element the v2 widget is rendered in
 * @param {unknown} [n] not used
 */
interface Recaptcha { id: string; curtin: string; widget: number | null; ready: boolean; sessionExpired?: boolean; _lmV2Ticket?: LmRecaptchaV2Ticket | null; _renderedGen?: number; init(): void; show(): void; hide(): void; reset(): void; onRender(token: string, ticket?: LmRecaptchaV2Ticket | null): void; validateExpire(): void; onExpire(): void; render(): boolean; }
function Recaptcha(this: Recaptcha, curtin: string, e: string, _n?: unknown) {
    /** @type {Recaptcha & { sessionExpired?: boolean }} show() / validateExpire() keep the v2 session state on it */
    var i: Recaptcha & { sessionExpired?: boolean } = this;
    this.init = function(this: Recaptcha) {
        this.ready = true
    }
    this.show = function(this: Recaptcha) {
        i.sessionExpired = !1,
            /** @type {HTMLElement} #captchaWindow is in the page (play.html) */ ((document.getElementById(this.curtin)) as HTMLElement).style.display = "block"
    }
    this.hide = function(this: Recaptcha) {
        /** @type {HTMLElement} as in show() */ ((document.getElementById(this.curtin)) as HTMLElement).style.display = "none"
    }
    this.reset = function(this: Recaptcha) {
		//if (window.captchawidget){
			//grecaptcha.reset(window.captchawidget);
			//window.captchawidget=null;
		//}
        console.log('grecaptcha.reset()')
        //grecaptcha.reset()
    }
    /** @param {string} t the v2 token @param {LmRecaptchaV2Ticket | null} [boundTicket] */
    this.onRender = function(this: Recaptcha, t: string, boundTicket?: LmRecaptchaV2Ticket | null) {
        var v2Ticket = boundTicket !== undefined ? boundTicket : (i._lmV2Ticket || null);
        if (v2Ticket) {
            if (v2Ticket !== i._lmV2Ticket || v2Ticket.settled || (v2Ticket.alive && !v2Ticket.alive())) return;
            v2Ticket.settled = true;
        }
        window.cookieCaptchaOK = true;
        if (legendmod.botscaptcha) {
            legendmod.botscaptcha = null;
            window.tempol = $("#captchaSpeed").val()
            if ($("#captchaSpeed").val() == null || $("#captchaSpeed").val() == "") {
                window.tempol = 0;
            }
            window.tempo2 = t;
            //window.tempo2 = grecaptcha.getResponse()
            if (window.tempol > 0) {
                setTimeout(function() {
                    legendmod.sendSpawn2(window.tempo2);
                }, window.tempol * 1000);
            } else {
                legendmod.sendSpawn2(window.tempo2);
            }
        }
        console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " requestCaptcha bypass v2, v3 loaded");
        window.sendTimeOutTokenBots = true;
        if (v2Ticket && v2Ticket.onToken) v2Ticket.onToken(t);
        else window.core.recaptchaResponse(t);
        i.hide();
        i.reset();

    }
    this.validateExpire = function(this: Recaptcha) {
        console.log('i.sessionExpired && i.show()')
        i.sessionExpired && i.show()
    }
    this.onExpire = function(this: Recaptcha) {
        console.log('EXPIRE')
        //i.ready && i.widget && (window.core.playerHasCells() ? i.sessionExpired = !0 : i.show())
    }
    /** @this {Recaptcha} */
    this.render = function(this: Recaptcha) {
        if (this.ready) {
            this.show()
            var renderTicket = this._lmV2Ticket || null;
            var host = typeof document !== 'undefined' ? document.getElementById(this.id) : null;
            var canMountChild = !!(host && typeof host.appendChild === 'function' && typeof document.createElement === 'function');
            var needFreshSlot = null == this.widget || (!!renderTicket && this._renderedGen !== renderTicket.gen && canMountChild);
            if (needFreshSlot) {
                var target: string | HTMLElement = this.id;
                if (canMountChild && host) {
                    host.textContent = '';
                    var slot = document.createElement('div');
                    host.appendChild(slot);
                    target = slot;
                }
                this._renderedGen = renderTicket ? renderTicket.gen : 0;
                window.captchawidget = this.widget = grecaptcha.render(target as string, {
                    sitekey: RECAPTCHA_V2_KEY,
                    callback: function (tok: string) { i.onRender(tok, renderTicket); },
                    "data-theme": 'dark',
                    "expired-callback": this.onExpire.bind(this)
                })
            }
        } else this.reset()
        return this.ready
    }
    this.id = e,
        this.curtin = curtin,
        this.widget = /** @type {number | null} the v2 widget id (grecaptcha.render) */ ((null) as number | null),
        this.ready = !1,
        window.recaptchaClientId = null,
        this.hide()
}

window.agarCaptcha = CaptchaRouter()

/*Object.defineProperty(window, "agarCaptcha", {
    value: CaptchaRouter()
})*/
/*
			window.requestCaptchaV2 = function(aa) {
					grecaptcha.v2mode = true;
					grecaptcha.render('recaptcha-screen', {
							'sitekey': '6LfjUBcUAAAAAF6y2yIZHgHIOO5Y3cU5osS2gbMl',
							'callback': SAO
					});
					//window.cookieCaptchaOK=true;
			}
			window.requestCaptchaV3 = function(bb) {
				grecaptcha.v2mode = false;
				grecaptcha.render('captchaWindowV3', {
						'sitekey': '6LcEt74UAAAAAIc_T6dWpsRufGCvvau5Fd7_G1tY',
						'badge': "inline",
						'size': "invisible",
						'callback': SAO
				});
				//window.cookieCaptchaOK=true;
			}
			window.SAO = function() {
					window.cookieCaptchaOK=true;
					if (legendmod.botscaptcha){
						legendmod.botscaptcha=null;
						window.tempol = $("#captchaSpeed").val()
						if($("#captchaSpeed").val()==null || $("#captchaSpeed").val()==""){
							window.tempol=0;
					}
					window.tempo2 = grecaptcha.getResponse()
					setTimeout(function() {
						legendmod.sendSpawn2(window.tempo2);
						}, window.tempol*1000);
					}
					console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " requestCaptcha bypass v2, v3 loaded");
					window.sendTimeOutTokenBots = true;
			}
			*/



/* original
  function Recaptcha(curtinId, elemId) {
    var self = this;
    this.init = function() {
        this.ready = true;
    }
    this.show = function() {
        document.getElementById(this.curtin).style.display = 'block';
    }
    this.hide = function() {
        document.getElementById(this.curtin).style.display = 'none';
    }
    this.reset = function() {
        grecaptcha.reset();
    }
    this.onRender = function(response) {
        master.notifyToken(response);
        self.hide();
        self.reset();
    }
    this.render = function() {
       if (this.ready) {
            this.show();
            if (this.widget == null)
                this.widget = grecaptcha.render(this.id, {
                    'sitekey' : '6LfjUBcUAAAAAF6y2yIZHgHIOO5Y3cU5osS2gbMl',
                    'callback' : this.onRender,
                });
            else
                this.reset();
       }
       return this.ready;
    }
    this.id = elemId;
    this.curtin = curtinId;
    this.widget = null;
    this.ready = false;
    this.hide();
  }
  function requestCaptcha() {
    return myCaptcha.render();
  }
  var myCaptcha = new Recaptcha('captchaWindow','verifyUser');
  var onloadCallback = function() {
        myCaptcha.init();
  };
  */
