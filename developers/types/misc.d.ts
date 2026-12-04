/* Smaller files outside the core areas for the type check: the shop window (shop/shop.js), the
 * reCAPTCHA router (engine/captcha.js), the vendor jQuery plugin utils/foggy.js. The globals they
 * use by their bare name are declared here with the file that defines them. */

/* ---- shop/shop.js ---- */
/* ProLicenceUsersTable.ProLicenceUsers (utils/ProLicenceUsersTableJS.js; modules.d.ts declares the table):
 * that file always fills it (its first `ProLicenceUsersTable = {}` is replaced by the next statement),
 * so shop.js reads it once the table exists (typeof check) */
type LmProLicenceUsers = NonNullable<NonNullable<typeof ProLicenceUsersTable>['ProLicenceUsers']>;

/* ---- utils/foggy.js (the vendor jQuery plugin $.fn.foggy) ---- */
/* its settings (the defaults merged with the options) */
interface LmFoggySettings { opacity: number; blurRadius: number; quality: number; cssFilterSupport: boolean; }

/* ---- engine/captcha.js ---- */
/* requestCaptchaV3's callback: the reCAPTCHA v3 token */
type LmCaptchaCallback = (token: string) => void;
/* requestCaptchaV3's owner (spect.js opcode 87): alive() false once the socket that asked is gone;
 * quiet: a failure neither toasts nor reopens the menu */
interface LmCaptchaOwner { alive(): boolean; quiet?: boolean; failed?(): void; }
/* Google reCAPTCHA (www.google.com/recaptcha/api.js): untyped vendor API (compatibility boundary) */
declare var grecaptcha: any;
