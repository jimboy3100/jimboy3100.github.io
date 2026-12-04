/* the two existing callbacks of engine/captcha.js (window.onloadCallback, window.onloadCallbackV3) */
declare function onloadCallback(): void;
declare function onloadCallbackV3(): void;
/* Bug #32 fix: single reCAPTCHA load with a combined callback.
 * Defined before api.js so the callback always exists when reCAPTCHA calls it.
 * Preserve the combined callback for the existing single reCAPTCHA script.
 * No change to verification, challenge flow, token handling or API request. */
function onloadRecaptcha(): void {
    if (typeof onloadCallback === 'function') onloadCallback();
    if (typeof onloadCallbackV3 === 'function') onloadCallbackV3();
}
