/* Native source of index.html inline region: referral. */
(function() {
      try {
        var params = new URLSearchParams(window.location.search);
        var ref = params.get('ref');
        if (ref && /^[A-Za-z0-9_\-]{1,40}$/.test(ref)) {
          /* the invitation is not stored (#216: nothing read it); the game page removes an older visit's copy */
          /* Show a brief accessible welcome banner without stealing initial focus */
          var reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          var banner = document.createElement('div');
          banner.id = 'lm-ref-banner';
          banner.setAttribute('role', 'status');
          banner.setAttribute('aria-live', 'polite');
          banner.setAttribute('aria-atomic', 'true');
          banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:999999;' +
            'display:flex;align-items:center;justify-content:center;gap:12px;' +
            'background:linear-gradient(135deg,#01d9cc,#7c3aed);color:#fff;text-align:center;' +
            'padding:10px 44px 10px 20px;font-family:"Segoe UI",Arial,sans-serif;font-size:14px;font-weight:600;' +
            (reduced ? '' : 'animation:lmRefSlide 0.4s ease;');
          /* the name goes in as text (not HTML): the pack text has a {name} place for it */
          var textWrap = document.createElement('span');
          var name = '<strong>' + ref.replace(/[<>"'&]/g, '') + '</strong>';
          var closeBtn = document.createElement('button');
          closeBtn.type = 'button';
          closeBtn.className = 'lm-ref-close';
          closeBtn.textContent = '\u00d7';
          /* #216: the texts in the page's language, again when it is switched while the banner shows */
          var label = function () {
            textWrap.innerHTML = lmT('site.index.invitedBy', { name: name });
            var dismissLabel = lmT('site.index.clickToDismiss') || 'Dismiss';
            closeBtn.setAttribute('aria-label', dismissLabel);
            closeBtn.title = dismissLabel;
          };
          label();
          var offLang: (() => void) | null = null;
          if (window.LMi18n && typeof window.LMi18n.onChange === 'function') {
            var off = window.LMi18n.onChange(function () { if (banner.parentNode) label(); });
            offLang = typeof off === 'function' ? off : null;
          }
          closeBtn.style.cssText = 'position:absolute;right:12px;top:50%;transform:translateY(-50%);' +
            'background:rgba(0,0,0,0.22);border:1px solid rgba(255,255,255,0.45);border-radius:4px;' +
            'color:#fff;cursor:pointer;font-size:18px;line-height:1;padding:2px 8px;';
          var fadeTimer: ReturnType<typeof setTimeout> | null = null;
          var removeTimer: ReturnType<typeof setTimeout> | null = null;
          function dismissBanner() {
            if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
            if (removeTimer) { clearTimeout(removeTimer); removeTimer = null; }
            if (banner.parentNode) banner.remove();
            if (offLang) { offLang(); offLang = null; }
          }
          closeBtn.addEventListener('click', dismissBanner);
          banner.appendChild(textWrap);
          banner.appendChild(closeBtn);
          document.body.appendChild(banner);
          /* Auto-hide after 8 seconds */
          fadeTimer = setTimeout(function() {
            if (banner.parentNode) {
              if (!reduced) {
                banner.style.opacity = '0';
                banner.style.transition = 'opacity 0.5s';
              }
              removeTimer = setTimeout(dismissBanner, reduced ? 0 : 600);
            }
          }, 8000);
          /* Inject animation keyframe guarded for reduced motion */
          if (!reduced && !document.getElementById('lm-ref-kf')) {
            var s = document.createElement('style');
            s.id = 'lm-ref-kf';
            s.textContent = '@media (prefers-reduced-motion: no-preference){@keyframes lmRefSlide{from{transform:translateY(-100%)}to{transform:translateY(0)}}}';
            document.head.appendChild(s);
          }
        }
      } catch(e) {}
    })();
