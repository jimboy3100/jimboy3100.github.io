# LegendMod for iOS (iPhone & iPad)

Native Swift `WKWebView` wrapper mirroring `ml.legendmod.android` (`v3.3.0`, iOS 15.0+):
- Loads genuine `https://agar.io/` in desktop content mode (`WKWebpagePreferences.ContentMode.desktop`) with a macOS Safari user-agent.
- Injects the bundled `LMexpress` userscript shim (`chrome_shim_ios.js`, `writer.js`, `texts.js`, `content.js`) over `WKScriptMessageHandler` (`lmxBridge`) with persistent `UserDefaults` storage and origin-pinned script fetches.
- Supports `LMmobile` touch controls, `/normal` vanilla mobile fallback (`vanilla_controls.js`), landscape fullscreen, idle-timer keep-awake, native **Taptic Engine haptics** & live **Low Power / thermal state telemetry** (`window.lmxNative`), **Home Screen Quick Actions** (Agar.io, Expanding Land, LMmobile Arena), Universal Links (`applinks:www.legendmod.ml`, `applinks:expanding.land`), popup OAuth routing (opening Google sign-in in Safari), and file export via `WKDownloadDelegate` + `UIDocumentPickerViewController`.

## Option A — Easy Install (AltStore / SideStore Repo or `.ipa` Release)

1. Open the easy installer page on iPhone/iPad:
   `https://www.legendmod.ml/LMexpress/mobileApp/`
   (or add the AltStore / SideStore Source URL directly: `https://www.legendmod.ml/LMexpress/mobileApp/altstore.json`)
2. Or download `LegendMod-iOS.ipa` from [Releases](https://github.com/jimboy3100/jimboy3100.github.io/releases/tag/ios-latest) / the **`LegendMod-iOS`** artifact in **Actions → Build iOS IPA** and sign/install with **AltStore**, **SideStore**, or **Sideloadly**.

## Option B — Build locally with Xcode on macOS

1. Install [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`).
2. Generate and open the Xcode project:
   ```bash
   cd apps/ios
   xcodegen generate
   open LegendMod.xcodeproj
   ```
3. In **Signing & Capabilities**, select your Team and run on your iPhone or iPad.
