(function () {
  'use strict';

  var SAMPLE_DELTA = "{\n\t\"version\": 1,\n\t\"deltaHotkeys\": {\n\t\t\"hk-feed\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"W\"\n\t\t},\n\t\t\"hk-macroFeed\": {\n\t\t\t\"m\": \"LEFT MOUSE\",\n\t\t\t\"k\": \"E\"\n\t\t},\n\t\t\"hk-split\": {\n\t\t\t\"m\": \"RIGHT MOUSE\",\n\t\t\t\"k\": \"SPACE\"\n\t\t},\n\t\t\"hk-doubleSplit\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"\"\n\t\t},\n\t\t\"hk-popSplit\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"D\"\n\t\t},\n\t\t\"hk-split16\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"SHIFT\"\n\t\t},\n\t\t\"hk-switchPlayer\": {\n\t\t\t\"m\": \"KEY4 MOUSE\",\n\t\t\t\"k\": \"TAB\"\n\t\t},\n\t\t\"hk-chatMessage\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"ENTER\"\n\t\t},\n\t\t\"hk-showMiniMap\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"ALT+M\"\n\t\t},\n\t\t\"hk-pause\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"R\"\n\t\t},\n\t\t\"hk-wave\": {\n\t\t\t\"m\": \"MIDDLE MOUSE\",\n\t\t\t\"k\": \"\"\n\t\t},\n\t\t\"hk-customMapTexture\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"ALT+T\"\n\t\t},\n\t\t\"hk-showNames\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"N\"\n\t\t},\n\t\t\"comm0\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"0\",\n\t\t\t\"data\": \"Placeholder command\"\n\t\t},\n\t\t\"comm1\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"1\",\n\t\t\t\"data\": \"Feed me!\"\n\t\t},\n\t\t\"comm11\": {\n\t\t\t\"m\": \"\",\n\t\t\t\"k\": \"LEFT\",\n\t\t\t\"data\": \"Left!\"\n\t\t}\n\t},\n\t\"ogarioPlayerProfiles\": [\n\t\t{\n\t\t\t\"id\": \"00000000-0000-4000-8000-000000000001\",\n\t\t\t\"nick\": \"Player One\",\n\t\t\t\"clanTag\": \"\",\n\t\t\t\"skinURL\": \"\",\n\t\t\t\"color\": \"#3633a5\"\n\t\t},\n\t\t{\n\t\t\t\"id\": \"00000000-0000-4000-8000-000000000002\",\n\t\t\t\"nick\": \"Player Two\",\n\t\t\t\"clanTag\": \"\",\n\t\t\t\"skinURL\": \"\",\n\t\t\t\"color\": \"#651fff\"\n\t\t}\n\t],\n\t\"settings\": {\n\t\t\"language\": \"en\",\n\t\t\"animation\": 100,\n\t\t\"macroFeeding\": 10,\n\t\t\"jellyPhysics\": true,\n\t\t\"showNames\": true,\n\t\t\"showMass\": true,\n\t\t\"autoHideNames\": true,\n\t\t\"mbSwitchPlayerAfterDeath\": true,\n\t\t\"oppRings\": false,\n\t\t\"splitRange\": false,\n\t\t\"showMiniMap\": true,\n\t\t\"showTime\": true,\n\t\t\"timeHudTemplate\": \"%d.%m.%Y, %H:%i:%s\",\n\t\t\"spikedViruses\": true,\n\t\t\"virusEatSound\": false,\n\t\t\"debug\": false\n\t},\n\t\"ogarioThemeSettings\": {\n\t\t\"bgColor\": \"#000000ff\",\n\t\t\"bordersColor\": \"#01d9ccff\",\n\t\t\"bordersWidth\": 20,\n\t\t\"ghostCellsColor\": \"#ffffff7c\",\n\t\t\"virusColor\": \"#002f5288\",\n\t\t\"virusStrokeColor\": \"#00b9e8ff\",\n\t\t\"bColor\": \"#ff0000ff\",\n\t\t\"sColor\": \"#00ffffff\",\n\t\t\"hudColor\": \"#00000066\",\n\t\t\"hudScale\": 1.1,\n\t\t\"namesColor\": \"#ffffffff\",\n\t\t\"namesStrokeColor\": \"#000000ff\",\n\t\t\"nickfont\": \"normal normal 500 2500px/normal Ubuntu\",\n\t\t\"massfont\": \"normal normal 500 2500px/normal Ubuntu\",\n\t\t\"messageColor\": \"#000000e7\",\n\t\t\"menuFont2\": \"normal normal 500 2500px/normal Roboto\",\n\t\t\"customMapLogo\": \"\",\n\t\t\"customBackground\": \"\"\n\t}\n}\n";
  var SAMPLE_LM = "{\n    \"ogarioCommands\": {\n        \"comm0\": \"Placeholder command\",\n        \"comm1\": \"Feed me!\",\n        \"comm11\": \"Left!\",\n        \"comm19\": \"Canonsplit\",\n        \"comm50\": \"HotKey command\"\n    },\n    \"ogarioHotkeys\": {\n        \"0\": \"hk-comm0\",\n        \"1\": \"hk-comm1\",\n        \"W\": \"hk-feed\",\n        \"E\": \"hk-macroFeed\",\n        \"SPACE\": \"hk-split\",\n        \"D\": \"hk-popSplit\",\n        \"SHIFT\": \"hk-split16\",\n        \"TAB\": \"hk-multiboxswap\",\n        \"ENTER\": \"hk-chatMessage\",\n        \"spec-messageKey\": \"ENTER\",\n        \"spec-freeSpectate\": \"Q\",\n        \"ALT+M\": \"hk-showMiniMap\",\n        \"R\": \"hk-pause\",\n        \"LEFT\": \"hk-comm11\",\n        \"CTRL+5\": \"hk-comm19\",\n        \"NUM1\": \"hk-zoom1\",\n        \"ESC\": \"hk-closeWindow\",\n        \"MOUSE LEFT\": \"hk-macroFeed\",\n        \"MOUSE RIGHT\": \"hk-split\",\n        \"MOUSE WHEEL\": \"hk-comm10\",\n        \"MOUSE 4\": \"hk-doubleSplit\"\n    },\n    \"ogarioPlayerProfiles\": [\n        {\n            \"nick\": \"Player One\",\n            \"clanTag\": \"\",\n            \"skinURL\": \"\",\n            \"color\": \"#3633a5\",\n            \"id\": \"00000000-0000-4000-8000-000000000001\"\n        },\n        {\n            \"nick\": \"Player Two\",\n            \"clanTag\": \"\",\n            \"skinURL\": \"\",\n            \"color\": \"#651fff\"\n        }\n    ],\n    \"ogarioSettings\": {\n        \"jellyPhisycs\": true,\n        \"cellPhysicsMode\": \"jelly\",\n        \"animation\": 120,\n        \"macroFeeding\": 80,\n        \"noNames\": false,\n        \"showMass\": true,\n        \"mbSwitchAfterDeath\": true,\n        \"oppRings\": true,\n        \"splitRange\": true,\n        \"virusSpikes\": true,\n        \"virusSound\": false,\n        \"chatShowId\": false,\n        \"leaderboardlimit\": 20,\n        \"leftClick\": \"hk-split\",\n        \"rightClick\": \"hk-split\",\n        \"middleClick\": \"hk-multiboxswap\",\n        \"mouse4Click\": \"\",\n        \"mouse5Click\": \"\",\n        \"mouseSplit\": false,\n        \"mouseFeed\": false,\n        \"mouseWheelClick\": false,\n        \"mouseCommand4\": false,\n        \"mouseCommand5\": false\n    },\n    \"ogarioThemeSettings\": {\n        \"bgColor\": \"#000000\",\n        \"gridColor\": \"#08151d\",\n        \"sectorsColor\": \"#00243e\",\n        \"bordersColor\": \"#999fbd\",\n        \"bordersWidth\": 30,\n        \"ghostCellsColor\": \"#ffffff\",\n        \"ghostCellsAlpha\": 0.3,\n        \"virusColor\": \"#282a33\",\n        \"virusStrokeColor\": \"#47517a\",\n        \"virusStrokeSize\": 11,\n        \"hudColor\": \"rgba(0,0,0,0.72)\",\n        \"hudScale\": 1.1,\n        \"messageColor\": \"rgba(0,0,0,0.4)\",\n        \"lbMeColor\": \"#3685c5\",\n        \"lbTeammateColor2\": \"#018cf6\",\n        \"btn1Color\": \"#505a85\",\n        \"enemyBColor\": \"#FF0A00\",\n        \"enemySColor\": \"#00C8FF\",\n        \"namesFont\": \"ubuntu-bold\",\n        \"namesFontFamily\": \"Ubuntu\",\n        \"namesFontWeight\": 700,\n        \"hudFont\": \"roboto\",\n        \"hudFontFamily\": \"Roboto\",\n        \"hudFontWeight\": 400,\n        \"sectorsFontSize\": 820,\n        \"sectorsX\": 5,\n        \"sectorsY\": 5,\n        \"massScale\": 3,\n        \"customBackground\": \"\"\n    },\n    \"prefix\": \"\",\n    \"lang\": \"en-US\"\n}\n";

  /* Converter.run's answers; a shown result is a converted one */
  type RunResult = ReturnType<typeof Converter.run>;
  type Converted = Extract<RunResult, { ok: true }>;
  type Report = Converted['report'];
  /* the page's own elements (index.html): each id is there, with this tag */
  var $ = function (id: string) { return document.getElementById(id) as HTMLElement; };
  var input = $('input') as HTMLTextAreaElement, output = $('output') as HTMLTextAreaElement, status = $('status');
  var fileInput = $('file') as HTMLInputElement, convertBtn = $('convert') as HTMLButtonElement, direction = $('direction') as HTMLSelectElement;
  var downloadBtn = $('download') as HTMLButtonElement, copyBtn = $('copy') as HTMLButtonElement;
  var reportBox = $('report'), reportBody = $('reportBody');
  var last: Converted | null = null;
  var readSeq = 0;   // the newest file read; an older one that finishes later is ignored
  var reading = false;   // CV-R16: a file read is pending: its old input is no source to convert
  var copySeq = 0;   // the newest Copy press

  function el(tag: string, cls?: string, txt?: string): HTMLElement {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  }

  var GROUP_NAMES: Record<string, string> = {
    hotkeys: 'Hotkeys', commands: 'Commands', settings: 'Settings',
    theme: 'Theme', profiles: 'Profiles', other: 'Other sections'
  };

  function groupOf<T extends { group: string }>(list: readonly T[], name: string): T[] {
    return list.filter(function (x) { return x.group === name; });
  }

  function renderReport(res: { readonly report: Report }): void {
    reportBody.textContent = '';
    var conv = res.report.converted, skipped = res.report.skipped, notes = res.report.notes || [];
    var order = ['hotkeys', 'commands', 'settings', 'theme', 'profiles', 'other'];

    if (notes.length) {
      reportBody.appendChild(el('p', 'heading-note', 'Before you import'));
      var nl = el('ul');
      notes.forEach(function (n) { nl.appendChild(el('li', '', n)); });
      reportBody.appendChild(nl);
    }

    var summary = el('p', '', 'Converted ' + conv.length + ' item(s). Not converted: ' + skipped.length + ' item(s).');
    reportBody.appendChild(summary);

    var det = el('details');
    det.appendChild(el('summary', '', 'Converted (' + conv.length + ')'));
    var ul = el('ul');
    conv.forEach(function (c) {
      var li = el('li', '', GROUP_NAMES[c.group] + ': ' + c.key);
      if (c.guess) li.appendChild(el('span', 'tag', 'guess'));
      if (c.note) li.appendChild(el('span', 'reason', ' · ' + c.note));
      ul.appendChild(li);
    });
    if (!conv.length) ul.appendChild(el('li', 'muted', 'Nothing was converted.'));
    det.appendChild(ul);
    reportBody.appendChild(det);

    var det2 = el('details') as HTMLDetailsElement;
    det2.open = skipped.length > 0 && skipped.length < 40;
    det2.appendChild(el('summary', '', 'Not converted (' + skipped.length + ')'));
    order.forEach(function (g) {
      var items = groupOf(skipped, g);
      if (!items.length) return;
      det2.appendChild(el('p', 'muted', GROUP_NAMES[g] + ' (' + items.length + ')'));
      var list = el('ul');
      items.forEach(function (s) {
        var li = el('li', '', s.key + ' ');
        li.appendChild(el('span', 'reason', '· ' + s.reason));
        list.appendChild(li);
      });
      det2.appendChild(list);
    });
    if (!skipped.length) det2.appendChild(el('p', 'muted', 'Every key in the input had an equivalent.'));
    reportBody.appendChild(det2);

    reportBox.hidden = false;
  }

  function setStatus(msg: string, isError: boolean): void {
    status.textContent = msg;
    status.className = 'status' + (isError ? ' error' : '');
  }

  // The result shown belongs to the input as it was converted: any change of the input clears it.
  function invalidate() {
    last = null;
    output.value = '';
    downloadBtn.disabled = true;
    copyBtn.disabled = true;
    reportBox.hidden = true;
    reportBody.textContent = '';
  }

  function convert() {
    // CV-R16: while a chosen file is still being read, the input is the old one: nothing is converted from it
    if (reading) { setStatus('Still reading the file. Press Convert when it is loaded.', false); return; }
    invalidate();
    var raw = input.value;
    if (!raw.trim()) {
      setStatus('Paste an export or load a .json file first.', true);
      return;
    }
    var res = Converter.run(raw, direction.value);
    if (!res.ok) {
      setStatus(res.error, true);
      if (res.report) renderReport(res);
      return;
    }
    last = res;
    output.value = res.text;
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
    var label = res.from === 'delta' ? 'Delta to LegendMod' : 'LegendMod to Delta';
    setStatus(label + ': converted ' + res.report.converted.length + ', not converted ' + res.report.skipped.length + '. Read "Before you import" below.', false);
    renderReport(res);
  }

  function download() {
    if (!last) return;
    var name = last.to === 'delta' ? 'delta-settings.json' : 'legendmod-settings.json';
    var blob = new Blob([last.text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 0);
  }

  function copy() {
    if (!last) return;
    // the copy belongs to this result and this press: a late answer after Clear, a new conversion (also of the
    // same text) or another press changes nothing on the page
    var mine = last, seq = ++copySeq, textNow = last.text;
    var current = function () { return last === mine && seq === copySeq; };
    var done = function () { if (current()) setStatus('Copied the converted export.', false); };
    var failed = function () { if (current()) setStatus('Copying failed: select the result and copy it by hand.', true); };
    var fallback = function () {
      if (!current()) return;
      output.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) done(); else failed();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textNow).then(done, fallback);
    } else {
      fallback();
    }
  }

  function loadFile(file: File | null | undefined): void {
    if (!file) return;
    var seq = ++readSeq;
    invalidate();
    setReading(true);
    setStatus('Reading ' + file.name + '…', false);
    var reader = new FileReader();
    reader.onload = function () {
      if (seq !== readSeq) return;
      setReading(false);
      input.value = String(reader.result || '');
      invalidate();
      setStatus('Loaded ' + file.name + '. Press Convert.', false);
    };
    reader.onerror = reader.onabort = function () {
      if (seq !== readSeq) return;
      setReading(false);
      input.value = '';
      invalidate();
      setStatus('Could not read that file.', true);
    };
    reader.readAsText(file);
  }

  // CV-R16: Convert waits for the newest file read; typing, a sample or Clear cancels that read
  function setReading(on: boolean): void {
    reading = on;
    convertBtn.disabled = on;
  }

  function setInput(value: string, msg: string): void {
    readSeq++;
    setReading(false);
    input.value = value;
    invalidate();
    setStatus(msg, false);
  }

  convertBtn.addEventListener('click', convert);
  fileInput.addEventListener('change', function () { loadFile(fileInput.files![0]); fileInput.value = ''; });
  downloadBtn.addEventListener('click', download);
  copyBtn.addEventListener('click', copy);
  input.addEventListener('input', function () { readSeq++; setReading(false); if (last || !reportBox.hidden) { invalidate(); setStatus('The input changed. Press Convert again.', false); } });
  direction.addEventListener('change', function () { if (last || !reportBox.hidden) { invalidate(); setStatus('The direction changed. Press Convert again.', false); } });
  $('sampleDelta').addEventListener('click', function () { setInput(SAMPLE_DELTA, 'Placeholder Delta sample loaded. Press Convert.'); });
  $('sampleLm').addEventListener('click', function () { setInput(SAMPLE_LM, 'Placeholder LegendMod sample loaded. Press Convert.'); });
  $('clear').addEventListener('click', function () { setInput('', ''); });

  input.addEventListener('dragover', function (e) { e.preventDefault(); input.classList.add('drop'); });
  input.addEventListener('dragleave', function () { input.classList.remove('drop'); });
  input.addEventListener('drop', function (e) {
    e.preventDefault();
    input.classList.remove('drop');
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    loadFile(f);
  });
})();
