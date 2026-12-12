# Legend mod

## Legend mod mobile

Files for this script Legend mod mobile

- LMmobile.js: the touch controls (loaded automatically by play.html on touch-only devices: a coarse pointer and
  nothing that hovers, `(pointer: coarse) and not (any-hover: hover)`, so a phone with its stylus (Galaxy S Pen) is a
  phone while a Windows pen tablet, whose pen hovers, is hybrid; and on hybrid devices
  with both a mouse/trackpad and a touchscreen (`_lmTouchHybrid`), where controls appear at the first touch
  while desktop HUD/mouse/keyboard/gamepad inputs stay active simultaneously and phone-only parts stay off:
  forced fullscreen landscape, the portrait overlay, the phone menu and HUD layout (`phoneCss`: the desktop
  stats line, minimap, leaderboard and chat stay as they are) and `LM_IS_MOBILE`)
- LMmobile-mb.js: the multibox switcher and direct selector, loaded and installed by LMmobile.js
- LMmobile-editor.js: the control editor, loaded by LMmobile.js when it is opened or a saved layout exists

### Browser phone and tablet options

The mobile gear panel offers the following browser features. The experimental controls are off
by default and do not require an installed application. Existing desktop inputs and vibration
settings are independent.

The Android and iOS apps load this same code and get the same options, vibration settings and events
(#202, owner 2026-12-12): their WebViews are treated as phone browsers. Vibration goes through
`navigator.vibrate` (the Android app's WebView has it); only a WebView without it (iOS WebKit) uses the
app's `lmxNative.haptic` bridge. The apps keep their own back button, battery and thermal state (Power
saver), deep links and storage bridge.

| Option | Behaviour |
| --- | --- |
| Swipe Multibox button | Swipe left/right to select the next/previous attached player; tap and hold remain available. |
| Tilt aiming | Enable during the current page session, then hold a neutral joystick grip to calibrate. Manual thumb movement takes precedence; re-grip after changing player. |
| Shake to reset zoom | Two distinct motion peaks reset zoom; no split/feed action, and a cooldown prevents repeats. |
| Stylus aiming | Supported pen pointers aim at the contact point; pressure changes aim distance, not cell speed. A finger on a separate action button remains usable. Also offered on hybrid pen devices (Surface and other touchscreen laptops or tablets with a mouse/trackpad); there a pen contact starts the touch controls once the option is on (a Windows pen fires no touch events). The pen's barrel button reaches the page as the right mouse button and runs the existing MOUSE RIGHT binding of the Hotkeys window; no separate pen binding exists. Limits: the barrel button counts only while the tip is up (hovering, or barrel and tap together): with the tip down the browser suppresses the compatibility mouse events (Pointer Events) and reports the button only in pointer moves. On a hybrid device the option is in Settings > Mobile / Touch, which appears after the first finger touch; a pen device without a touchscreen (`maxTouchPoints` 0) gets no touch controls and keeps its pen as a mouse. A real mouse used while the pen is down still moves, presses and releases; the pointer that moved last aims. |
| Tactical ping wheel | Separate from ordinary pings. Hold/slide up for Attack, left for Fight, right for Run; lift without a selection to cancel. The existing typed ping protocol and captured player/session guard are used. |
| Voice tactical button | Tap to listen for one English command (Attack, Fight, Run); tap again to cancel. The same recognizer as voice chat is used, with a six-second timeout and no automatic restart. Browser speech recognition may use the browser provider's service. |
| Read team messages | Enable for the current page. Reads accepted, non-repeated incoming team lines with a matching local system voice only; no cloud synthesis, links or queued flood. |
| Touch ripple effects | Theme-coloured press rings, disabled for reduced-motion preference. |
| Left-handed layout | Shortcut to the existing control editor's left-handed preset. Preview and Save/Cancel use the existing per-orientation layout store. |
| Share settings | Opens the system share sheet where supported; the existing Export Code / Import Code remain unchanged. |

Fullscreen and screen orientation depend on browser permissions. Tablets can retain portrait
orientation. The forced fullscreen landscape and the portrait overlay apply only while no mouse or trackpad
is connected (`any-hover: hover`, read live): a phone moved to Samsung DeX or given a Bluetooth mouse plays in
a window of any shape. The rest of phone mode (`LM_IS_MOBILE`, phone menu layout) is chosen when the page loads;
reload after switching a running page between phone and DeX. Safe-area insets, dynamic screen sizing and the existing keyboard handling remain
active. On browsers exposing segmented viewports, mobile popups and editable controls are
constrained to a visible pane; a continuous foldable display uses ordinary responsive layout.
A device without a suitable sensor, pointer, speech or sharing API falls back to existing controls.

The existing network recovery owners also receive hints from the Network Information API on
supported mobile browsers. Healthy sockets are not disconnected; browsers without that API
continue to use ordinary online recovery. Existing wake lock, positional audio, gamepad support
and battery-saving behaviour remain in place. There is no FPS-based automatic graphics adaptation.

Real Android/iOS/iPadOS devices, pens and segmented screens must still be checked in gameplay.

###### [Legend mod GitHub Library](https://github.com/jimboy3100/jimboy3100.github.io)
