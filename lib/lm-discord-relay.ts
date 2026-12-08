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

    function tMsg(key: string, english: string): string {
      var s = window.lmT ? window.lmT(key) : '';
      return s && s !== key ? s : english;
    }
    function showRelayError(key: string, english: string): void {
      byId('success').style.display = 'none';
      byId('error-msg').style.display = 'block';
      byId('error-text').textContent = tMsg(key, english);
    }
    function setRelayStatus(key: string, english: string): void {
      var statusEl = document.getElementById('relay-status');
      if (statusEl) statusEl.textContent = tMsg(key, english);
    }

    (function() {
      var urlParams = new URLSearchParams(window.location.search);
      var oauthError = urlParams.get('error');
      if (oauthError) {
        showRelayError('site.lc.auth.oauthDenied', 'Discord authorization was cancelled or denied. Return to the game and try again.'); // i18n-ok: English fallback
        return;
      }

      var code = urlParams.get('code');
      if (!code || !code.trim()) {
        /* without an authorization code, nothing can be forwarded */
        showRelayError('site.lc.auth.noCode', 'No authorization code received.'); // i18n-ok: English when the language file could not load
        return;
      }

      /* The game sends state = "<page origin>|<nonce>" (agar-auth.js) and accepts the result only
       * with that nonce: validate exact structure and trusted origin before delivery. */
      var trustedOrigins = ['https://expanding.land', 'https://jimboy3100.github.io', 'https://legendmod.ml', 'https://www.legendmod.ml'];
      var rawState = urlParams.get('state') || '';
      if (!rawState) {
        showRelayError('site.lc.auth.missingState', 'Missing login state parameter. Start Discord sign-in from the game again.'); // i18n-ok: English fallback
        return;
      }
      var firstSep = rawState.indexOf('|');
      var lastSep = rawState.lastIndexOf('|');
      if (firstSep <= 0 || firstSep !== lastSep || firstSep === rawState.length - 1) {
        showRelayError('site.lc.auth.malformedState', 'Invalid login state parameter. Start Discord sign-in from the game again.'); // i18n-ok: English fallback
        return;
      }
      var returnOriginPart = rawState.slice(0, firstSep);
      var nonce = rawState.slice(firstSep + 1);
      if (!nonce || /\s/.test(nonce)) {
        showRelayError('site.lc.auth.malformedState', 'Invalid login state parameter. Start Discord sign-in from the game again.'); // i18n-ok: English fallback
        return;
      }
      var parsedOrigin = '';
      try {
        var u = new URL(returnOriginPart);
        if (u.origin === returnOriginPart && trustedOrigins.indexOf(u.origin) !== -1) {
          parsedOrigin = u.origin;
        }
      } catch (_) {}
      if (!parsedOrigin) {
        showRelayError('site.lc.auth.untrustedOrigin', 'Unsupported login return origin. Start Discord sign-in from the game again.'); // i18n-ok: English fallback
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
      var sentBc = false;
      var sentStorage = false;
      var sentPost = false;
      var acked = false;
      var ackTimer: ReturnType<typeof setTimeout> | null = null;
      var bc: BroadcastChannel | null = null;

      function isAckMessage(data: unknown): boolean {
        if (!data || typeof data !== 'object') return false;
        var rec = data as { type?: unknown; nonce?: unknown; accepted?: unknown };
        return rec.type === 'legendmod_discord_ack' && rec.accepted === true && rec.nonce === nonce;
      }

      function cleanupAckListeners(): void {
        if (ackTimer !== null) { try { clearTimeout(ackTimer); } catch (_) {} ackTimer = null; }
        window.removeEventListener('message', onWindowAck);
        window.removeEventListener('storage', onStorageAck);
        if (bc) { try { bc.onmessage = null; bc.close(); } catch (_) {} bc = null; }
      }

      function markAcknowledged(via: string): void {
        if (acked) return;
        acked = true;
        cleanupAckListeners();
        dbg('Delivery acknowledged via ' + via);
        setRelayStatus('site.lc.auth.handoffSent', 'Authorization sent to the game window. Return to the game tab to finish signing in.'); // i18n-ok: English fallback
        setTimeout(function() {
          dbg('Closing popup...');
          window.close();
        }, 800);
      }

      function onWindowAck(ev: MessageEvent): void {
        if (trustedOrigins.indexOf(ev.origin) === -1) return;
        if (!isAckMessage(ev.data)) return;
        if (opener && ev.source !== opener) {
          var fromChildFrame = false;
          try {
            var opFrames = opener.frames;
            for (var fi = 0; fi < opFrames.length; fi++) {
              if (ev.source === opFrames[fi]) { fromChildFrame = true; break; }
            }
          } catch (_) {}
          if (!fromChildFrame) return;
        }
        markAcknowledged('postMessage');
      }
      function onStorageAck(ev: StorageEvent): void {
        if (!window.opener && sentStorage && ev && ev.key === 'legendmod_discord' && !ev.newValue) {
          markAcknowledged('localStorage');
        }
      }
      window.addEventListener('message', onWindowAck);
      window.addEventListener('storage', onStorageAck);

      /* Method 1: BroadcastChannel — works if play.html is accessed directly (same origin, same partition) */
      try {
        bc = new BroadcastChannel('legendmod_discord');
        bc.onmessage = function (ev: MessageEvent): void {
          if (isAckMessage(ev.data)) markAcknowledged('BroadcastChannel');
        };
        bc.postMessage(msg);
        sentBc = true;
        dbg('BroadcastChannel sent!');
      } catch(e) {
        bc = null;
        dbg('BroadcastChannel failed: ' + messageOf(e));
      }

      /* Method 2: localStorage — works if same origin AND same storage partition.
       * Only without an opener: with one, postMessage delivers the code and it is not left in storage. */
      if (!window.opener) {
        try {
          localStorage.setItem('legendmod_discord', JSON.stringify(discordData));
          sentStorage = true;
          dbg('localStorage SET OK');
        } catch(e) {
          dbg('localStorage failed: ' + messageOf(e));
        }
      }

      /* Method 3: postMessage to opener — the popup was opened from play.html.
       * Only send to the validated origin (and nested frames targeting trusted origins). */
      function postToTrusted(target: Window): boolean {
        var dispatched = false;
        try { target.postMessage(msg, parsedOrigin); dispatched = true; } catch (_) {}
        for (var t = 0; t < trustedOrigins.length; t++) {
          if (trustedOrigins[t] === parsedOrigin) continue;
          try { target.postMessage(msg, trustedOrigins[t]); dispatched = true; } catch (_) {}
        }
        return dispatched;
      }
      var opener: Window | null = window.opener;
      if (opener) {
        try {
          if (postToTrusted(opener)) {
            sentPost = true;
            dbg('postMessage sent to opener!');
          }

          /* Method 4: The opener might be expanding.land which embeds play.html in an iframe. */
          try {
            var frames = opener.frames;
            for (var i = 0; i < frames.length; i++) {
              if (postToTrusted(frames[i])) sentPost = true;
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

      if (!sentBc && !sentStorage && !sentPost) {
        cleanupAckListeners();
        showRelayError('site.lc.auth.deliveryFailed', 'Could not reach the game window. Return to Legend Mod and try signing in again.'); // i18n-ok: English fallback
        return;
      }

      setRelayStatus('site.lc.auth.handoffSent', 'Authorization sent to the game window. Return to the game tab to finish signing in.'); // i18n-ok: English fallback
      /* Do not auto-close unless receiver acknowledges; otherwise offer bounded guidance and manual close. */
      ackTimer = setTimeout(function() {
        ackTimer = null;
        if (acked) return;
        cleanupAckListeners();
        setRelayStatus('site.lc.auth.handoffUnconfirmed', 'Authorization was sent, but the game window did not confirm receipt yet. Return to the game tab, or close this window and try again.'); // i18n-ok: English fallback
      }, 4000);
    })();
})();
