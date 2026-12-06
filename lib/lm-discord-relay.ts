/* The Discord login relay page (Lc/auth/discord/relay.html): hands the one-time OAuth code to the game
 * (agar-auth.js) and closes. Its Content-Security-Policy pins the sha256 of this generated script:
 * after a change here, put the new hash in the page's policy (developers/tests/csp.js names it). */
(function (): void {
  /* an element of this page; a missing one throws a TypeError as the old page did */
  function byId(id: string): HTMLElement {
    var el = document.getElementById(id);
    if (!el) throw new TypeError('relay page: missing #' + id);
    return el;
  }
  /* the message of a caught error (an Error or a DOMException) */
  function messageOf(e: unknown): unknown {
    return typeof e === 'object' && e !== null && 'message' in e ? e.message : undefined;
  }

    /* Close Window: a listener (the CSP runs no javascript: URL); on the document, since the
     * language pack rewrites the link (data-i18n-html) */
    document.addEventListener('click', function (ev) {
      var target = ev.target;
      var link = target instanceof Element ? target.closest('[data-lm-close-window]') : null;
      if (!link) return;
      ev.preventDefault();
      window.close();
    });

    var debugEl = byId('debug');
    function dbg(msg: string): void {
      console.log('[RELAY] ' + msg);
      debugEl.textContent += msg + '\n';
    }

    (function() {
      var urlParams = new URLSearchParams(window.location.search);
      var code = urlParams.get('code');
      /* The game sends state = "<page origin>|<nonce>" (agar-auth.js) and accepts the result only
       * with that nonce: the nonce goes with the code as data.nonce. */
      var state = urlParams.get('state') || '';
      var nonce = state.slice(state.lastIndexOf('|') + 1);

      if (!code || !nonce) {
        byId('success').style.display = 'none';
        byId('error-msg').style.display = 'block';
        /* without a state the login was not started by the game: the code is not sent anywhere */
        if (!code) byId('error-text').textContent = window.lmT ? window.lmT('site.lc.auth.noCode') : 'No authorization code received.'; // i18n-ok: English when the language file could not load
        return;
      }

      dbg('Relay page loaded on origin: ' + window.location.origin);
      dbg('Code length: ' + code.length);

      /* Build Discord user data with the code as token */
      var discordData = {
        id: 'discord_' + code.substring(0, 16),
        username: 'Discord User',
        globalName: 'Discord User',
        avatar: '',
        email: '',
        token: code,
        nonce: nonce
      };
      var msg = { type: 'legendmod_discord_login', data: discordData };

      /* Method 1: BroadcastChannel — works if play.html is accessed directly (same origin, same partition) */
      try {
        var bc = new BroadcastChannel('legendmod_discord');
        bc.postMessage(msg);
        dbg('BroadcastChannel sent!');
        bc.close();
      } catch(e) {
        dbg('BroadcastChannel failed: ' + messageOf(e));
      }

      /* Method 2: localStorage — works if same origin AND same storage partition.
       * Only without an opener: with one, postMessage delivers the code and it is not left in storage. */
      if (!window.opener) {
        try {
          localStorage.setItem('legendmod_discord', JSON.stringify(discordData));
          dbg('localStorage SET OK');
        } catch(e) {
          dbg('localStorage failed: ' + messageOf(e));
        }
      }

      /* Method 3: postMessage to opener — the popup was opened from play.html.
       * If the opener reference survived the cross-origin redirect chain
       * (discord.com → expanding.land → jimboy3100.github.io), this works.
       * The message carries the one-time OAuth code, so it is posted only to our
       * own origins (never '*'): a window or iframe of any other origin gets nothing. */
      var trustedOrigins = ['https://expanding.land', 'https://jimboy3100.github.io', 'https://legendmod.ml', 'https://www.legendmod.ml'];
      function postToTrusted(target: Window): void {
        for (var t = 0; t < trustedOrigins.length; t++) {
          try { target.postMessage(msg, trustedOrigins[t]); } catch (e3) { }
        }
      }
      var opener: Window | null = window.opener;
      if (opener) {
        try {
          postToTrusted(opener);
          dbg('postMessage sent to opener!');

          /* Method 4: The opener might be expanding.land which embeds play.html in an iframe.
           * Try to postMessage into each iframe inside the opener (trusted origins only). */
          try {
            var frames = opener.frames;
            for (var i = 0; i < frames.length; i++) {
              postToTrusted(frames[i]);
            }
            dbg('postMessage sent to ' + frames.length + ' iframe(s) in opener');
          } catch(e2) {
            dbg('Could not access opener iframes (cross-origin): ' + messageOf(e2));
          }
        } catch(e) {
          dbg('postMessage to opener failed: ' + messageOf(e));
        }
      } else {
        dbg('window.opener is null — using localStorage/BroadcastChannel fallback only');
      }

      /* Auto-close after 1.5 seconds */
      setTimeout(function() {
        dbg('Closing popup...');
        window.close();
      }, 1500);
    })();
})();
