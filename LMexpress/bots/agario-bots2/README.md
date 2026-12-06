# free-agario-bots
Free open source agar.io bots for Legend mod Express

## About
℄🔥𝙻𝚎𝚐𝚎𝚗𝚍 𝙲𝚕𝚊𝚗 Discord Community for questions about bots: https://discord.gg/CbMkY77

Legend mod: https://jimboy3100.github.io/

Repl.it repository: https://repl.it/@legendmod/party-bots

Node.js library: https://github.com/jimboy3100/jimboy3100.github.io/tree/master/LMexpress/bots/agario-bots2

## Usage

Security release 1.0.11: use the current ZIP below to replace older standalone installations. The historical old archive is not patched. The update check uses native HTTP/HTTPS and does not emulate the previous automatic proxy handling; if your network requires a proxy, the update notification may be unavailable, but the server still starts.

[Video tutorial for Windows](https://www.youtube.com/watch?v=xIupgFR7ZTY)

Browser bots (no Node.js)
-------
Legend Mod runs these bots in your browser: leave the bots address empty or set it to `browser` (the default). There is no Connect button: "Fill Lobby" in the Battle Royale HUD (and "Start Bots") connects by itself. Legend Mod loads `botcore.js` (the same bot code `server.js` uses) into a Web Worker, so no `install.bat`, `start.bat` or local network permission is needed. Type the address of a bot server (e.g. `ws://localhost:1337`) to use the Node.js server below instead.

Node.js run server from PC
-------
Chrome asks whether agar.io may "look for and connect to any device on your local network" the first time Legend mod connects to your bot server (`ws://localhost:1337`): click "Allow". If you blocked it, click the icon left of the address bar on agar.io and turn "Local network access" on, otherwise Chrome blocks the connection and the bots stay disconnected.

1. Install [Node.js 22 or newer](https://nodejs.org)
2. Install [Tampermonkey](https://chrome.google.com/webstore/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) extension on your browser
3. Download the bots files from this repository in a ZIP and extract it on a folder (click [here](https://www.legendmod.ml/LMexpress/bots/agario-bots2/agario-bots.zip))
4. Run `install.bat` and wait for it to close
5. Run `start.bat` and leave it open. Otherwise open Node.js command prompt, use DOS commands:
- (For e.g Hard disk X:) `X:` 
- (For folder agario-bots2) `cd agario-bots2`
- `install.bat`
- `start.bat`
6. Install and use Legend mod Express https://jimboy3100.github.io and visit agar.io. The Bots panel has no button in the main menu for now; on agar.io Battle Royale the Battle Royale HUD opens by itself, and its "Fill Lobby" button starts the bots with the Bots panel's settings.
7. Write your bot server's address (ws://localhost:1337) in the address field (the default "browser" runs the bots in the browser, with no bot server) and click "Start Bots": it connects and starts, the status says "Connected"
8. To stop bots click the "Stop Bots" button
9. To run the bots again just run `start.bat` and click "Start Bots"

VPS
-------
1. Use a supported Linux distribution with Node.js 22 or newer and npm installed. The installer does not install system packages or change firewall settings.
2. Run `sudo apt install git` command
3. Download and extract the ZIP linked in the Windows instructions above.
4. Open a terminal in the extracted folder.
5. Run `sudo chmod +x install.sh` command
6. Run `./install.sh` to install the locked dependencies.
7. In `config.json` set `"host": "0.0.0.0"` (the server listens only on its own computer by default), then run `node start` command and leave the process running
8. Follow the same steps explained on `Windows` section for installing userscript and put your VPS IP on `window.SERVER_HOST` at the start of userscript settings
9. Go to [agar.io](https://agar.io) and click "Connect" button
10. On top right of your browser you will see a shield with a red mark, click there and then click "Allow unsafe scripts"
11. After agar.io loads click "Connect" button again, the status should say "Connected"
12. Create party and make sure that you are logged in on your account agar.io account then click "Start Bots" button
13. To stop bots click the "Stop Bots" button and wait 30 seconds for CMD to close you will see a countdown there
14. To run the bots again just run `node start`, make sure you "Allowed unsafe scripts", click "Connect" button and then click "Start Bots" button
15. On Vanilla userscript you can modify keys/settings at the start of [it](https://www.legendmod.ml/LMexpress/bots/agario-bots2/free-agario-bots.vanilla.user.js#L11) you will have to refresh to save them
16. On Legend mod userscript you can modify keys when you are in agar.io on the top of the hotkeys TAB
17. Always make sure you wait the 30 seconds for process to close or you are gonna get captcha on the VPS ip
18. If you wanna run it 24/7 on the VPS run `sudo npm i -g pm2` command and then run `sudo pm2 start process.js` command

## Author
[Nel](https://github.com/nelthedev/free-agario-bots)
[Jimboy3100](https://jimboy3100.github.io)

## Repl.it VPS FAQ
https://repl.it/@legendmod/party-bots (watch video tutorial from above)

#### My repl.it seems loading for long time after I clicked INSTALL or after I START, what should i do?

Wait for 5-10 minutes, if nothing happens refresh your repo repl.it webpage. Do the same process until (3-4 if needed), it is installed and until you are able to start the websocket.
If issue remains, fork another repository and do the same. YOU WILL FINALLY NOTICE THAT IT WORKS.

#### I did everything correct but Legend mod notifies me that I have captcha, when I start the bots, what should I do?

Disable ad-blockers, antiviruses, firewalls. There was one (rare) case refered that captcha blocked bots, maybe rebooting router to change ip, or using a VPN could solve the issue, but I am not sure.

#### Are these bots working?

These bots are considered fully working, free, legit and finished project. They work only by using Legend mod for agar.io

#### Do you use proxies, facebook tokens for bots?

These bots don't need proxies or captcha tokens: they spawn like the player, and when agar.io asks them for a captcha they wait and try again a few minutes later. Furthermore, bots do NOT use any facebook UID that could result on real player disconnection or facebook / google tokens, at all.

#### My websocket is not correct. What is the correct?

If your repo url is e.g: https://repl.it/@testeruser/bottester , then the websocket should be wss://bottester--testeruser.repl.co

#### How can I ask for extra help?

Enter https://discord.gg/CbMkY77 , share your issues with others users. Please do not directly PM me, although I will be glad to help on an unsolved issue on room "Chat". 

#### How can I donate?

Please visit https://www.paypal.com/donate/?token=cV-ycVkH9p76i7ZE7SeznzU4Am16MmP7tVpn_oBc5260qPUxEGAMGFoxaNqmZ3UTh_4Vy0 , donations for Legend mod are been used to support the servers fees, services, and my beers with my friends.

Thank you for supporting the Legend mod project.

## Donate
buymeacoffee: [click here](https://www.buymeacoffee.com/legendmod)
