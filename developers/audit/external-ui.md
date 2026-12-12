# External, optional and legacy interfaces the game shows

The inventory #200 (UI200-R05) asked for: every interface the game page shows that is loaded at run time,
optional, legacy or not drawn by Legend Mod's own window code. For each: where it opens, who owns it, the
version or source, how it takes the Legend Mod theme, what a player can customise and what cannot be themed.

The target look (owner, 2026-12-12): every LM window follows the main menu theme, meaning the menu picture
over the panel colour through the shared window variables of `LMexpress/modules/theme/ui-kit.ts`
(`--lm-w-bg`, `--lm-w-head`, `--lm-w-field`, `--lm-w-ctl`) and `modal-chrome.ts`. Dropdowns keep their fixed
readable colours except in the main menu HUD. The library versions and hashes are in
[developers/audit/vendor.json](vendor.json) and [lib/README.md](../../lib/README.md); this file does not repeat
them, it records the theme boundary.

## Third-party libraries drawn inside the page

| Interface | Entry point | Owner | Version / source | Theme contract | Customisation | Limitations |
| --- | --- | --- | --- | --- | --- | --- |
| Bootstrap modals and tooltips | play.html script; tooltips of the menu tabs and the Hotkeys headings (`hotkeys-setup.ts`) | vendor, LM CSS | `LMexpress/vendor/bootstrap-3.4.1.min.js` (3.4.1, LM security patches) | LM's CSS (`app-theme-apply.ts`, `ogario.v3.css`) | menu colours, radius | the tooltip text is set through `fixTitle` (Bootstrap reads `data-original-title`) |
| Bootstrap Colorpicker | Themes tab colour fields | vendor | `bootstrap-colorpicker.min.js` 2.3.6 | its own popup CSS | none | popup not checked against the window look (browser check) |
| Switchery, rangeslider, perfect-scrollbar | Settings and Themes rows, scroll areas | vendor | 0.8.2, 2.3.3, 0.6.12 | coloured by `app-theme-apply.ts` (switch colour from the theme) | theme colours | none known |
| toastr | `LM.ui.toast` (`ui-kit.ts`), `window.toastr` | vendor, LM CSS | 2.1.4 | success: chat colour; info: button colour 1; warning and error keep semantic colours | theme colours | the Dying Light toast is themed artwork on purpose |
| Context menu (team menus) | `gui-context-chat.ts` | vendor class, LM adapter | `LMexpress/vendor/context-menu.min.js` (unversioned 2019 CodePen class) | scoped adapter rule `menu.context-menu-default` (window look, accent icons, `--lm-radius`); labels refreshed on each open (`lmCtxFresh`) | theme colours, Rounded / Square | edge placement with long labels: browser check |
| DisMojiPicker (chat emoji picker) | `app-menu-build.ts`, chat box | vendor | `LMexpress/vendor/DisMojiPicker.js` (commit 16b62f40d6bd) | in-game HUD box: translucent black like the HUD | none | left as the HUD look on purpose |
| Twemoji | play.html CDN script (SRI), parsed by `post-boot.ts` | third party (CDN) | `@twemoji/api` 17.0.3 (jsDelivr) | none (emoji images) | none | optional: nothing waits for it |
| agar.io profile panel | Profiles tab (`agario-profile-panel` moved by `app-menu-build.ts`) | agar.io client (`agario/bundle_start.js`) | official client, not changed | the menu's own field and panel CSS | menu colours | the panel's layout is agar.io's; LM's economy card beside it uses `--lm-radius` and panel colour 2 |

## Cross-origin content (cannot be styled)

| Interface | Entry point | Owner | Version / source | Theme contract | Customisation | Limitations |
| --- | --- | --- | --- | --- | --- | --- |
| reCAPTCHA | play.html `recaptcha/api.js?render=explicit`; `LMexpress/engine/captcha.html` (the extension's captcha page) | Google | live script, no pinned version | none | none | cross-origin iframe: Google's own look |
| YouTube embeds | chat embeds (`app-chat-upload.ts`, `youtube.com/embed`) | Google | live player | the LM chat box around it | none | cross-origin iframe; an error shows the Watch on YouTube link |
| Xsolla Pay Station | Shop purchase (`shop-payment.ts` `_getTrustedXsollaPaymentUrl`) | Xsolla | live page | the LM payment beta warning before it is themed (red border and title kept: it is a warning) | none | cross-origin; only https://secure.xsolla.com Pay Station URLs with a token open |
| Facebook sign-in | play.html `connect.facebook.net/en_US/sdk.js` (`modules/boot/inline/facebook-sdk.ts`) | Meta | live SDK | none | none | cross-origin popup |
| Google sign-in | `accounts.google.com/gsi/client` (`master-oauth.ts`), `apis.google.com/js/client:platform.js` (`google-sdk.ts`) | Google | live SDK | none | none | cross-origin popup |
| Discord sign-in | `agar-auth.ts` (Discord OAuth2) | Discord | live page | the LM login state in the menu (`data-logged-in`) | none | cross-origin popup |

## Legend Mod pages and frames opened from the game

| Interface | Entry point | Owner | Version / source | Theme contract | Customisation | Limitations |
| --- | --- | --- | --- | --- | --- | --- |
| Old deals page | `LMexpress/olddeals.html`, opened by `shop-modal.ts` through `lmThemeUrl` (new tab) | LM (public site page) | this repository | `lib/lm-theme-bridge.js` (the LM theme through the URL and `postMessage`) and `lib/lm-public-site.js` (`LMPublicTheme`); language: `lib/lm-i18n.js` (`site-olddeals`) | theme colours and language handed over | it keeps the public-site look (site variables, 14px card radius), not the in-game window look. **Owner decision (final, 2026-12-12):** it stays a themed public-site page, like the other public pages; it does not take the in-game window look |
| Promo window and its frame | `modules/ui/promo.ts` (`.modal.lm-promo`, iframe `extras/legendffa.html`), `lmPromoChrome` | LM | this repository | LM wrapper themed (window look); the theme is posted to the frames inside it | theme colours | the framed page draws itself |
| Captcha page of the extension | `LMexpress/engine/captcha.html` | LM page hosting reCAPTCHA | this repository | none (only the reCAPTCHA widget) | none | see reCAPTCHA |

## Optional and legacy script interfaces

| Interface | Entry point | Owner | Version / source | Theme contract | Customisation | Limitations |
| --- | --- | --- | --- | --- | --- | --- |
| User Scripts (5 slots) | Settings, `modules/userscripts/userscripts.ts`, loaded by `modules/plugins.ts` | the script's author; the manager is LM's | any URL the player enters | the manager window uses the window look (`--lm-w-*`); the scripts' own UI is theirs | the player chooses the scripts | a script's own UI is not themed by LM |
| Add-ons and their mirrors | `LMexpress/addons/`, `ExampleScripts/` (generated compatibility mirrors) | LM | this repository, public URLs kept for installed copies | toasts through LM; own panels where they have them | per add-on | old installed copies load the same public URLs (developers/REPOSITORY.md) |
| Userscript, extension, mobile app loaders | `developers/loader/`, `LMexpress/extension/`, `LMmobile/` | LM | the `lm-loader bootstrap` block in every public loader | they load `play.html` and its scripts; no own window look | none | the loader block is kept identical in every copy (`loader-contract.js`) |

## What stays a browser check

The tables record the source contract. The visual checks the review lists (bright, dark and busy pictures,
opacity extremes, Rounded / Square, phones at 320 to 360 px, live theme and language switches) are run in a
browser; their results are reported on #200.
