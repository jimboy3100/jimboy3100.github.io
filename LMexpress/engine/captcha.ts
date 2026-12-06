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
    /** @param {() => void} [onFail] the asker (a pending Quick Respawn) is told the captcha could not load */
    function requestCaptcha(onFail?: () => void) {
        if (l.ready) return l.render();
        if (_captchaV2Waiting) return false;
        _captchaV2Waiting = true;
        var tries = 0;
        (function wait() {
            if (l.ready) { _captchaV2Waiting = false; l.render(); return; }
            if (++tries > 15) {
                _captchaV2Waiting = false;
                console.warn("[Captcha] reCAPTCHA v2 did not load; request dropped");
                if (typeof onFail === 'function') onFail();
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
    /** @type {[string, LmCaptchaCallback, LmCaptchaOwner | undefined, boolean | undefined][]} the waiting requests: action, callback, owner, retried (a retry keeps that state while it waits) */
    var _captchaV3Queue: [string, LmCaptchaCallback, LmCaptchaOwner | undefined, boolean | undefined][] = [];

    /* _retried: a failed or timed-out check is tried once more, then the player is told
     * (the spawn request just never came back, so the player could not spawn and saw nothing) */
    /* Play hid the menu before the captcha: "press Play again" needs the menu back (not over the
     * living multibox unit you control: the toast says it, Esc opens the menu) */
    function lmReopenMenu() {
        try {
            if (window.application && window.legendmod && !window.legendmod.play && !(typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving())) window.application.showMenu(300);
        } catch (err) { }
    }
    /* owner (optional, a Spect's request, spect.js opcode 87): alive() false once the socket that
     * asked is gone: the request is dropped before it runs (a dropped Full Map tile held the queue
     * for the next one); quiet: a spectator's failure neither toasts nor reopens the main menu */
    /**
     * @param {string} t the reCAPTCHA action ("play")
     * @param {LmCaptchaCallback} e gets the token
     * @param {number} [_tries] the waits for reCAPTCHA to load so far
     * @param {boolean} [_retried]
     * @param {LmCaptchaOwner} [owner]
     */
    function requestCaptchaV3(t: string, e: LmCaptchaCallback, _tries?: number, _retried?: boolean, owner?: LmCaptchaOwner) {
        if (owner && !owner.alive()) return;
        var quiet = !!(owner && owner.quiet);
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
            setTimeout(function () { requestCaptchaV3(t, e, _tries, _retried, owner); }, 1000);
            return;
        }
        if (_captchaV3Busy) {
            _captchaV3Queue.push([t, e, owner, _retried]);
            return;
        }
        _captchaV3Busy = true;

        var settled = false;
        function next() {
            if (settled) return;
            settled = true;
            clearTimeout(hangTimer);
            _captchaV3Busy = false;
            /* the queued requests of sockets that are gone are skipped, not executed */
            var queued = _captchaV3Queue.shift();
            while (queued && queued[2] && !queued[2].alive()) queued = _captchaV3Queue.shift();
            if (queued) requestCaptchaV3(queued[0], queued[1], 0, !!queued[3], queued[2]);
        }
        function fail() {
            next();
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
interface Recaptcha { id: string; curtin: string; widget: number | null; ready: boolean; sessionExpired?: boolean; init(): void; show(): void; hide(): void; reset(): void; onRender(token: string): void; validateExpire(): void; onExpire(): void; render(): boolean; }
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
    /** @param {string} t the v2 token */
    this.onRender = function(this: Recaptcha, t: string) {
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
        /*if(window.core) {
				window.core.recaptchaResponse(_0x196a5a);
			}*/
        /*t ? (window.core.recaptchaResponse(t),
        setTimeout(function() {
            //grecaptcha.reset(myCaptcha.widget)
            i.reset()
            i.hide()
        }, 100)) : i.show()*/
        window.core.recaptchaResponse(t)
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
            if (null == this.widget) {
                window.captchawidget = this.widget = grecaptcha.render(this.id, {
                    sitekey: RECAPTCHA_V2_KEY,
                    callback: this.onRender.bind(this),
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
