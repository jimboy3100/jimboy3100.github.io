<p align="center">
  <img src="https://jimboy3100.github.io/LMexpress/assets/icons/icon512.png" alt="Legend Mod" width="128" height="128">
</p>

<h1 align="center">Legend Mod — The Best Agar.io Extension</h1>

<p align="center">
  <strong>60+ macros · Custom skins · Anti-lag FPS boost · Team chat · Replays · Gamepad · Mobile</strong>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/legend-express-agario-ext/nmkhchnpjlcnicfchpkhckidmmmondja"><img src="https://img.shields.io/badge/Chrome_Web_Store-Install_Free-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store"></a>
  <a href="https://www.legendmod.ml/"><img src="https://img.shields.io/badge/Website-legendmod.ml-7c3aed?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website"></a>
  <a href="https://discord.com/invite/JUfpR9k"><img src="https://img.shields.io/badge/Discord-Join_Us-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord"></a>
</p>

<p align="center">
  <a href="https://github.com/jimboy3100/jimboy3100.github.io/stargazers"><img src="https://img.shields.io/github/stars/jimboy3100/jimboy3100.github.io?style=flat-square&color=yellow" alt="Stars"></a>
  <a href="https://github.com/jimboy3100/jimboy3100.github.io/network/members"><img src="https://img.shields.io/github/forks/jimboy3100/jimboy3100.github.io?style=flat-square&color=blue" alt="Forks"></a>
  <a href="https://github.com/jimboy3100/jimboy3100.github.io/blob/master/MITlicence.txt"><img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License"></a>
  <img src="https://img.shields.io/badge/version-3.709-purple?style=flat-square" alt="Version">
</p>

---

## ⚡ Quick Install

**Option 1 — Chrome Extension (recommended):**

[![Install from Chrome Web Store](https://img.shields.io/badge/Install_Legend_Express-Chrome_Web_Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/legend-express-agario-ext/nmkhchnpjlcnicfchpkhckidmmmondja)

For manual development testing, the repository also provides the [Chromium ZIP](LMexpress/LegendExpressExtension.zip) and [Firefox ZIP](LMexpress/LegendExpressExtension-firefox.zip). These packages and the Chrome Web Store release have separate publication schedules. Prefer the store for normal Chrome installations; an unpacked ZIP does not receive store updates. See the [extension release procedure](developers/EXTENSION-RELEASE.md) for developer verification and publication.

**Option 2 — Userscript:**
1. Install [Tampermonkey](https://www.tampermonkey.net/) for your browser
2. Click **[Install Legend Express Script](https://jimboy3100.github.io/LMexpress/LMexpress.user.js)**

**Option 3 — Play directly (no install):**

👉 **[Play now at legendmod.ml](https://www.legendmod.ml/play.html)**

---

## 🎮 Features

### Macros & Hotkeys (60+)
| Macro | Key | Description |
|---|---|---|
| Tricksplit | `T` | 3 rapid splits — the signature competitive move |
| Doublesplit | `D` | 2 precise splits |
| Popsplit | `P` | Split + feed to pop enemies |
| Quick Feed | `E` (hold) | Machine-gun mass ejection |
| Quad Split | `Q` | 4 splits in one keypress |
| Freeze Cell | `S` | Stop movement instantly |
| Line split | *(no default key)* | Locks the aim on a straight line and splits 2-4 times |
| *+ 50 more* | *Fully customizable* | *All keys remappable* |

### Custom Skins & Themes
- 🎨 Upload any image as your skin
- 🎬 Animated & video skins
- 🔄 Skin rotator — auto-switch while playing
- 🖌️ Full theme customization (colors, HUD, minimap, backgrounds)
- 📦 Import/export themes — [browse free themes](https://www.legendmod.ml/themes/)
- 🧟 Dying Light expansion (optional, off by default) — see [Dying Light 3.0](#-dying-light-30) below

### 🧟 Dying Light 3.0
An optional night-of-the-infected look for the game. It changes only how the game looks and sounds while it is on: gameplay, physics, the server and your own theme, settings, profiles, hotkeys and chat commands stay as they are.
- **Turn on / off**: the Dying Light banner in the Tools tab (Expansions row) or in the Mod Info templates. Turning it on asks first (with the intensity to start with); the same banner turns it off at any time, also while it loads. No reload, no reconnect. A page load with it saved on turns it on again without asking.
- **What you see**: the cells of other named players without a skin of their own get one of six zombie designs (a player keeps its design; your own cells, multibox players, food, viruses and ejected mass never get one; a player's own skin always wins; none in Teams or with skins hidden). A night map scene, an infected virus picture inside viruses, death particles, spawn burst and Game Over card in its colours, and its colours over the menu and HUD (your theme comes back when it is off).
- **Intensity**: *Competitive* — a fixed night scene, no scares, only the death and lost-connection signals. *Immersive* — a 10 minute day / dusk / night / deep night / dawn scene cycle (scenery only), rare radio calls, figures at the edge of the screen, an ambience and a heartbeat, and a dark red screen edge while a bigger player is close. *Nightmare* — the same with more kinds of events, fuller and more often.
- **Controls under the banner** (while on): Intensity, Sound level, Day and night, Scares. They are ordinary settings (`dyingLight`, `dyingLightIntensity`, `dyingLightVolume`, `dyingLightCycle`, `dyingLightScares`): saved, exported and reset by Restore defaults like the others.
- **Sounds**: the radio calls and signals are short files; the ambience, heartbeat, screams, growls, footsteps, static, breathing and impacts are generated in the browser (Web Audio), no extra downloads. All of them play through the Legend sound mixer (Gameplay channel x master volume x the Dying Light sound level), at most two at a time.
- **Calm when it should be**: nothing happens while the tab is hidden, in the menu, spectating, typing, on the Game Over window or just after a spawn; no figures in Stream mode; only a slow faint figure with Reduced motion; no scares or generated sounds with the system's reduced motion or on a struggling page.
- **Replays**: a recording keeps the Dying Light look it was played with. Replay Studio shows it with that look (turned on for the replay only, never saved, silent: no sounds or scares) and back to normal after; recordings made without it play as before.
- **Off means off**: its script is not even loaded until you first turn it on, and once off it leaves nothing behind (no pictures, styles, sounds, timers or listeners); Legend Mod looks and plays exactly as without it.

### Performance & Anti-Lag
- ⚡ Smooth PixiJS rendering (WebGL2, with a canvas backend for devices without WebGL2)
- 🚀 Unlimited FPS unlock
- 💡 One-click Battery saver preset for low-end PCs and phones

### Team & Social
- 💬 In-game team chat (per server or password rooms)
- 📍 Team pings — Help, Danger, Go here, Virus here
- 🗺️ Minimap with teammate positions
- 📋 Enhanced leaderboard

### Competitive Tools
- 🔄 Replays with pause, speed & seek
- ☠️ Death recap — what happened in your last 20 seconds
- 📈 Game stats in the Replays window — match history, mass/min, top-10 rate, heatmaps

### More
- 👾 Multibox — 2 to 6 players from one tab, added, picked and removed in the stats HUD; Full Map can stay on while you play, also with multibox
- 🎮 Full gamepad/controller support (PS, Xbox, generic)
- 📱 Mobile touch controls
- 🌐 16 language packs (English, Greek, Spanish, Bulgarian, French, Arabic, Traditional Chinese, Russian, German, Turkish, Polish, Dutch, Brazilian Portuguese, Indonesian, Japanese, Italian)

---

## Expanding Land

[Expanding Land](https://expanding.land/) is a free multiplayer browser cell game with a dynamic circular arena that expands and contracts. Human and server-controlled bot populations vary by arena. The game uses a C-based server.

[Play](https://expanding.land/) · [Help](https://help.expanding.land/) · [Dynamic map](https://help.expanding.land/guide.html#el-tips)

---

## 📸 Screenshots

<p align="center">
  <img src="https://jimboy3100.github.io/LMexpress/assets/icons/dyinglightback12.jpg" alt="Welcome Screen" width="600">
  <br><em>Welcome screen with token, leaderboard & server info</em>
</p>

<p align="center">
  <img src="https://jimboy3100.github.io/LMexpress/assets/icons/dyinglightad6.jpg" alt="Features" width="600">
  <br><em>Feature-rich HUD with minimap, mass display & team tools</em>
</p>

---

## 🔗 Links

| Platform | Link |
|---|---|
| 🌐 **Website** | [www.legendmod.ml](https://www.legendmod.ml/) |
| 🛒 **Chrome Extension** | [Chrome Web Store](https://chromewebstore.google.com/detail/legend-express-agario-ext/nmkhchnpjlcnicfchpkhckidmmmondja) |
| 💬 **Community Discord** | [discord.com/invite/JUfpR9k](https://discord.com/invite/JUfpR9k) |
| 📺 **YouTube** | [Legend Mod Playlist](https://www.youtube.com/watch?v=CN5-RFGsqcY&list=PL5ieCNyP97uduCS_zVmr9BWiwm48zxg0Y) |
| 🐛 **Support, bug reports and feature requests** | [GitHub Issues](https://github.com/jimboy3100/jimboy3100.github.io/issues) |
| 👨‍💻 **Developer API** | [LMEvents Documentation](developers/LMEvents.md) |
| 📄 **Changelog** | [changelog.html](https://www.legendmod.ml/changelog.html) |

---

Use [GitHub Issues](https://github.com/jimboy3100/jimboy3100.github.io/issues) as the official channel for Legend Mod support and development requests. Check existing issues before [opening a new one](https://github.com/jimboy3100/jimboy3100.github.io/issues/new/choose). Accepted fixes and improvements are tracked there until completion. Discord is for community communication. Do not post passwords or session tokens in public issues.

## 🛠️ For Developers

Legend Mod is open source. Want to build your own agar.io mod?

- 🧭 [Developer hub](developers/README.md) — Prerequisites, the ten-minute path, the command cheat sheet and every developer document
- 📐 [AGENTS.md](AGENTS.md) — Working rules, verification and architecture checks for every change
- 🏗️ [ARCHITECTURE.md](ARCHITECTURE.md) — Layers, load order and who owns which state
- 📖 [Developer Guide](https://www.legendmod.ml/developers/) — Build your own OGario mod
- 🎬 [Video Skins Guide](https://www.legendmod.ml/developers/videoskins.html) — Create animated skins
- 🔌 [LMEvents API](developers/LMEvents.md) — React to game events (spawn, death, chat, mass, leaderboard)
- 🧩 Based on [OGario](http://ogario.ovh/), with contributions from the community

---

## 📜 Credits

Legend Mod is built on [OGario](http://ogario.ovh/) and [Kitty](https://kittymod.github.io/), with community contributions from [Greasy Fork](https://greasyfork.org/en/users/128990-iamlegend) modders.

**Made with ❤️ by [Jimboy3100](https://github.com/jimboy3100) and the [℄ Legend Clan](https://www.legendmod.ml/Lc/Lc.html) since 2016.**

---

<p align="center">
  <a href="https://www.legendmod.ml/play.html"><img src="https://img.shields.io/badge/🎮_Play_Now-legendmod.ml-7c3aed?style=for-the-badge" alt="Play Now"></a>
</p>

## Public machine-readable documentation

[Project facts](https://www.legendmod.ml/knowledge/) · [LLM documentation](https://www.legendmod.ml/llms-full.txt) · [Knowledge API](https://www.legendmod.ml/knowledge/api.json)
