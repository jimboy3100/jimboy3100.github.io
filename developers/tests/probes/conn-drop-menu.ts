// A game connection that drops while the player is in the game: the life is over (the server
// forgets the player, auto-reconnect opens a new session), so the menu comes back with Play, as
// after a death, and Play then spawns again; Play is disabled (with the reason) until the connection
// is back. Until 3.697 the menu stayed hidden over the reconnected world, the player no longer in
// the game, until Esc. The life is faked (legendmod.play, menu hidden, nothing spawned) and the
// socket is closed from here; auto-reconnect restores it.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const LM = window.legendmod, A = window.application;
  if (!LM || !A || typeof A.hideMenu !== 'function') return { skip: 'no connection object' };
  const open = (): boolean => !!(LM.socket && LM.socket.readyState === 1);
  for (let w = 0; w < 40 && !open(); w++) await sleep(250);
  if (!open()) return { skip: 'no open game connection' };
  const menu = (): boolean => Boolean($('#overlays').is(':visible'));
  const ws0 = LM.ws, menu0 = menu();
  const playBtns = (): HTMLButtonElement[] => $('.btn-play, .btn-play-guest').not('#toast-container *').get() as HTMLButtonElement[];
  try {
    A.hideMenu();
    LM.play = true;
    await sleep(200);
    if (menu()) { fail.push('the menu did not hide for the faked life'); }
    const s0 = LM.socket!;
    s0.close();
    /* a loaded machine can keep the socket closing for seconds: judge once it is closed */
    for (let w = 0; w < 40 && s0.readyState !== 3; w++) await sleep(250);
    await sleep(800);
    const afterDrop: { play: boolean; menu: boolean; rs: number | undefined; playOff?: string[] } = { play: LM.play, menu: menu(), rs: LM.socket ? LM.socket.readyState : undefined };
    info.afterDrop = afterDrop;
    /* while not reconnected, Play waits (disabled, with the reason as title; never hidden) */
    afterDrop.playOff = playBtns().map((b) => b.disabled ? b.title : '');
    if (afterDrop.rs !== 1 && !afterDrop.playOff.every((t) => !!t)) fail.push('Play stayed enabled while not connected');
    if (LM.play) fail.push('still in the game after the connection dropped');
    if (!menu()) fail.push('the menu did not come back after the connection dropped while in the game');
    /* 15 s, and on (up to 45 s) while a retry is still pending or connecting: when the live server
     * refused the first retries, the next ones come 4 and 8 s later */
    const retrying = (): boolean => !!LM._reconnTimer || !!(LM.socket && LM.socket.readyState === 0);
    let w = 0;
    for (w = 0; w < 180 && !(open() && LM.ws === ws0) && (w < 60 || retrying()); w++) await sleep(250);
    info.reconnectMs = w * 250;
    info.reconnected = open() && LM.ws === ws0;
    if (!info.reconnected) fail.push('no auto-reconnect to ' + ws0);
    else {
      await sleep(300);
      const playOffAfter = playBtns().filter((b) => b.disabled).length;
      info.playOffAfter = playOffAfter;
      if (playOffAfter) fail.push('Play still disabled after the reconnect');
    }
  } catch (e) {
    fail.push('threw ' + e);
  } finally {
    LM.play = false;
    if (menu0 && !menu()) A.showMenu();
  }
  return { fail, info };
})()
