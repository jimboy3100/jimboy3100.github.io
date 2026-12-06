/* The bots' captcha helper page (LMexpress/engine/captcha.html: the extension and the bots open it on
 * agar.io/captcha): reCAPTCHA v2 / v3 tokens for Legend Express v1.8 or newer bots. Its old top-level
 * declarations stay window properties (ProcessParentMessage, init, RECAPTCHA_V2_KEY, RECAPTCHA_V3_KEY,
 * CaptchaRouter, Recaptcha), as do agarCaptcha, myCaptcha and the reCAPTCHA onload callbacks.
 * It is not the game's captcha (LMexpress/engine/captcha.ts): keep its own behaviour. */
(function (): void {
    interface CaptchaApi {
        render(container: string, params: Record<string, unknown>): number;
        reset(id?: number | null): void;
        execute(id: number | null | undefined, params: { action: string }): PromiseLike<string>;
    }
    interface CaptchaRouterApi {
        load(): void;
        validateExpire(): void;
        requestCaptcha(): boolean;
        requestCaptchaV3(t: string, e: (token: string) => void): void;
        onloadCallback(): void;
        onloadCallbackV3(): void;
    }
    /* the page globals this script reads and writes */
    interface CaptchaPageWindow {
        agarCaptcha?: CaptchaRouterApi;
        lasttoken?: string;
        grecaptchaV3?: CaptchaApi;
        recaptchaClientId?: number | null;
        myCaptcha?: Recaptcha;
        cookieCaptchaOK?: boolean;
        onloadCallback?: () => void;
        onloadCallbackV3?: () => void;
        tempol?: number;
        tempo2?: string;
        sendTimeOutTokenBots?: boolean;
        captchawidget?: number | null;
    }
    const page: CaptchaPageWindow = window;
    /* a value the old page used without a check: a missing one still throws a TypeError there */
    function present<T>(value: T | null | undefined): T {
        if (value === null || value === undefined) throw new TypeError('captcha page: missing ' + String(value));
        return value;
    }

function ProcessParentMessage(message: unknown): void {
	if (message=="doCaptcha"){
        present(page.agarCaptcha).requestCaptchaV3("play", function(token) {
            page.lasttoken=token
			console.log("captcha-"+token)
			present<Window>(window.opener).postMessage(token, "https://agar.io");
            //window.opener.postMessage("captcha-"+token, "*"); //
        })
	}
}
//v1.8
function init(): void {}
var RECAPTCHA_V2_KEY = "6LfjUBcUAAAAAF6y2yIZHgHIOO5Y3cU5osS2gbMl";
var RECAPTCHA_V3_KEY = "6LcEt74UAAAAAIc_T6dWpsRufGCvvau5Fd7_G1tY";

function CaptchaRouter(arg?: unknown): CaptchaRouterApi {
    function load() {
    }

    function requestCaptcha() {
        return l.render()
    }

    function requestCaptchaV3(t: string, e: (token: string) => void) {
        null === page.recaptchaClientId && (page.recaptchaClientId = present(page.grecaptchaV3).render("captchaWindowV3", {
            sitekey: RECAPTCHA_V3_KEY,
            badge: "inline",
            size: "invisible"
        }))
        present<CaptchaApi>(grecaptcha).reset(page.recaptchaClientId)
        present(page.grecaptchaV3).execute(page.recaptchaClientId, {
            action: t
        }).then(function(t) {
            e(t)
        })
    }

    function onloadCallback() {
        l.init()
        page.cookieCaptchaOK = true
		//window.opener.postMessage("cookieCaptchaOK-true", "*");
		console.log("cookieCaptchaOK-true")
    }

    function onloadCallbackV3() {
        Object.defineProperty(window, "grecaptchaV3", {
            value: window.grecaptcha,
            writable: !1,
            configurable: !1,
            enumerable: !1
        });
        page.cookieCaptchaOK = true
		//window.opener.postMessage("cookieCaptchaOK-true", "*");
		console.log("cookieCaptchaOK-true")
    }
    var l = page.myCaptcha = new Recaptcha("captchaWindow", "verifyUser", arg);
    page.onloadCallbackV3 = onloadCallbackV3
    page.onloadCallback = onloadCallback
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

class Recaptcha {
    id: string;
    curtin: string;
    widget: number | null;
    ready: boolean;
    sessionExpired?: boolean;
    init: () => void;
    show: () => void;
    hide: () => void;
    reset: () => void;
    onRender: (t: string) => void;
    validateExpire: () => void;
    onExpire: () => void;
    render: () => boolean;
    constructor(curtin: string, e: string, _n?: unknown) {
    var i = this;
    this.init = function(this: Recaptcha) {
        this.ready = true
    }
    this.show = function(this: Recaptcha) {
        i.sessionExpired = !1,
            present(document.getElementById(this.curtin)).style.display = "block"
    }
    this.hide = function(this: Recaptcha) {
        present(document.getElementById(this.curtin)).style.display = "none"
    }
    this.reset = function() {

        console.log('grecaptcha.reset()')

    }
    this.onRender = function(t: string) {
        page.cookieCaptchaOK = true;
		//window.opener.postMessage("cookieCaptchaOK-true", "*");
		console.log("cookieCaptchaOK-true")
        if (legendmod.botscaptcha) {
            legendmod.botscaptcha = null;
            page.tempol = $("#captchaSpeed").val()
            if ($("#captchaSpeed").val() == null || $("#captchaSpeed").val() == "") {
                page.tempol = 0;
            }
            page.tempo2 = t;

            setTimeout(function() {
                legendmod.sendSpawn2(page.tempo2);
            }, Number(page.tempol) * 1000);
        }
        console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " requestCaptcha bypass v2, v3 loaded");
        page.sendTimeOutTokenBots = true;
		//window.opener.postMessage("sendTimeOutTokenBots-true", "*");
		console.log("sendTimeOutTokenBots-true")
        window.core.recaptchaResponse(t)
        i.hide();
        i.reset();

    }
    this.validateExpire = function() {
        console.log('i.sessionExpired && i.show()')
        i.sessionExpired && i.show()
    }
    this.onExpire = function() {
        console.log('EXPIRE')

    }
    this.render = function(this: Recaptcha) {
        if (this.ready) {
            this.show()
            if (null == this.widget) {
                page.captchawidget = this.widget = present<CaptchaApi>(grecaptcha).render(this.id, {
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
        this.widget = null,
        this.ready = !1,
        page.recaptchaClientId = null,
        this.hide()
    }
}

    Object.assign(window, { ProcessParentMessage, init, RECAPTCHA_V2_KEY, RECAPTCHA_V3_KEY, CaptchaRouter, Recaptcha });
page.agarCaptcha = CaptchaRouter()
})();
