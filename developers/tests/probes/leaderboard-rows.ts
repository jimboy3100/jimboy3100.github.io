// Leaderboard rows with decorative names (stacked accents, Javanese ornaments, emoji, right-to-left
// text and a direction override): the real row builder (legendmod.handleLeaderboard) and the real
// stylesheet. Each row clips its text at its own top and bottom (it drew into the next rows), keeps
// the row height of a plain name, keeps long names running out at the sides as before, and holds the
// name in a <bdi> so its direction cannot move the rank. The real leaderboard is put back at the end.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const LM = window.legendmod, pos = document.getElementById('leaderboard-positions');
  if (!LM || typeof LM.handleLeaderboard !== 'function' || !pos) return { skip: 'no leaderboard' };
  const nicks = ['plain', 'G̈̈̈̈O̶̶D͒͒͒', '꧁ꦿ NPulsar ꦿ꧂', '🔥 Fury 💀',
    'مرحبا 7', '‮evil', 'a fairly long plain name for the box'];
  const saved = LM.leaderboard, savedPos = LM.playerPosition;
  const rows: Array<{ h: number; oy: string; ox: string }> = [];
  try {
    LM.leaderboard = nicks.map((n, i) => ({ nick: n, id: 9000 + i, isFriend: false })) as unknown as typeof LM.leaderboard;
    LM.playerPosition = 0;
    LM.handleLeaderboard();
    const spans = Array.prototype.filter.call(pos.children, (c: Element) => c.tagName === 'SPAN') as HTMLElement[];
    nicks.forEach((n, i) => {
      const row = spans[i];
      if (!row) { fail.push('row ' + (i + 1) + ' missing'); return; }
      const cs = getComputedStyle(row), b = row.querySelector('bdi');
      rows.push({ h: row.offsetHeight, oy: cs.overflowY, ox: cs.overflowX });
      if (!b || b.textContent !== n) fail.push('row ' + (i + 1) + ': name not in its own <bdi> (' + JSON.stringify(row.innerHTML.slice(0, 60)) + ')');
      if ((row.textContent || '').indexOf((i + 1) + '. ') !== 0 || (row.textContent || '').indexOf(n) < 0) fail.push('row ' + (i + 1) + ': text changed (' + JSON.stringify(row.textContent) + ')');
      if (cs.overflowY !== 'clip' && cs.overflowY !== 'hidden') fail.push('row ' + (i + 1) + ': text not clipped at the row (overflow-y ' + cs.overflowY + ')');
      if (cs.overflowX !== 'visible') fail.push('row ' + (i + 1) + ': long names cut at the sides (overflow-x ' + cs.overflowX + ')');
      if (rows[0] && row.offsetHeight !== rows[0].h) fail.push('row ' + (i + 1) + ': ' + row.offsetHeight + ' px high, a plain name ' + rows[0].h);
    });
  } finally {
    LM.leaderboard = saved;
    LM.playerPosition = savedPos;
    try { LM.handleLeaderboard(); } catch (e) { }
  }
  info.rows = rows;
  return { fail, info };
})()
