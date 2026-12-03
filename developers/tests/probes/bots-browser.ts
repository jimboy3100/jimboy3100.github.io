// Browser bots: the bot core runs in a real Web Worker (blob URL) and answers the control protocol.
// A start for a game server that is not agar.io's: 13, then 2, and the worker ends (no game connection).
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  need('LMBotsWorkerSocket', typeof window.LMBotsWorkerSocket === 'function');
  need('connectionBots', !!(window.connectionBots && typeof window.connectionBots.connect === 'function' && typeof window.LMBotsWorkerSocket === 'function'));
  if (fail.length) return { fail, info };
  // the panel: Start and Stop only (no Connect, no captcha tokens, no address tip), title Bots, players row; the trophy button is hidden on every server
  need('no Connect button', !document.getElementById('connectBots'));
  need('no captcha tokens row', !document.getElementById('captchatokens'));
  const startBots = document.getElementById('startBots') as HTMLButtonElement | null;
  need('Start button', !!startBots && !startBots.disabled);
  need('players row', !!document.getElementById('botsServerPlayers'));
  need('no bot server address field', !document.getElementById('botsRemoteIP'));
  const title = document.getElementById('botsAuthor');
  info.title = title && title.textContent;
  need('title is the language pack text, no party', !!title && (title.textContent || '').trim() === lmT('game1.bots.title') && !/party/i.test(title.textContent || ''));
  const trophy = document.querySelector('.quick.quick-bots.ogicon-trophy') as HTMLElement | null;
  info.agar = !!(window.legendmod && window.legendmod.integrity);
  info.trophy = !!trophy && trophy.style.display !== 'none';
  need('trophy button hidden on every server', !!trophy && !info.trophy && getComputedStyle(trophy).display === 'none');
  const got: string[] = [];
  let t0 = Date.now();
  const Ctor = window.LMBotsWorkerSocket!;
  const s = new Ctor('https://www.legendmod.ml/LMexpress/bots/botcore.js?v=probe');
  s.onmessage = (e) => { got.push(Array.prototype.join.call(new Uint8Array(e.data), ',')); };
  while (s.readyState === 0 && Date.now() - t0 < 15000) await new Promise((r) => { setTimeout(r, 50); });
  info.openMs = Date.now() - t0;
  need('opens (readyState ' + s.readyState + ')', s.readyState === 1);
  const url = 'wss://imsolo.pro:2102', name = 'b';
  const buf = new Uint8Array(13 + url.length + name.length);
  let p = 0;
  buf[p++] = 0;
  for (let i = 0; i < url.length; i++) buf[p++] = url.charCodeAt(i);
  p++; p += 8; buf[p++] = 1;
  for (let i = 0; i < name.length; i++) buf[p++] = name.charCodeAt(i);
  p++; buf[p] = 3;
  s.send(buf.buffer);
  need('worker started', !!s._worker);
  t0 = Date.now();
  while (got.indexOf('2') < 0 && Date.now() - t0 < 5000) await new Promise((r) => { setTimeout(r, 50); });
  info.ms = Date.now() - t0;
  info.got = got.join(' ');
  need('13 then 2 from the worker', got.indexOf('13') > -1 && got.indexOf('2') > got.indexOf('13'));
  need('worker ended after 2', !s._worker);
  s.close();
  need('closed', s.readyState === 3);
  return { fail, info };
})()
