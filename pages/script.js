(() => {
  // Redirect legacy #google-drive-setup hash links (e.g. from v1.0.0 DMG) to the FAQ page
  if (window.location.hash === '#google-drive-setup') {
    window.location.replace('./faq.html#google-drive-setup');
    return;
  }

  const THEME_KEY = 'protask-pages-theme';
  const html = document.documentElement;
  const header = document.querySelector('.site-header');
  const themeToggle = document.getElementById('theme-toggle');

  // Theme toggle
  if (themeToggle) {
    const syncAria = () => {
      const isDark = html.classList.contains('dark');
      themeToggle.setAttribute('aria-pressed', String(isDark));
      themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    };
    syncAria();

    themeToggle.addEventListener('click', () => {
      const nextDark = !html.classList.contains('dark');
      html.classList.toggle('dark', nextDark);
      try {
        localStorage.setItem(THEME_KEY, nextDark ? 'dark' : 'light');
      } catch {
        // Ignore storage errors in private browsing modes.
      }
      syncAria();
    });
  }

  // Subtle header border once scrolled
  if (header) {
    const onScroll = () => {
      header.classList.toggle('scrolled', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Hero launch video overlay
  const video = document.getElementById('tour-video');
  const overlay = document.getElementById('video-overlay');

  if (video instanceof HTMLVideoElement && overlay) {
    const startPlayback = () => {
      overlay.classList.add('is-hidden');
      video.controls = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If autoplay is blocked, native controls remain visible for the user.
        });
      }
    };

    overlay.addEventListener('click', startPlayback);
    video.addEventListener('play', () => {
      overlay.classList.add('is-hidden');
      video.controls = true;
    });
    video.addEventListener('ended', () => {
      video.controls = false;
      overlay.classList.remove('is-hidden');
    });
  }

  // Copy quick-start command & markdown prompt buttons
  const copyButtons = document.querySelectorAll('.copy-btn[data-copy], .copy-btn[data-copy-target]');
  for (const btn of copyButtons) {
    btn.addEventListener('click', async () => {
      const targetSelector = btn.getAttribute('data-copy-target');
      const targetEl = targetSelector ? document.querySelector(targetSelector) : null;
      const text = targetEl ? targetEl.textContent : btn.getAttribute('data-copy');
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text.trim());
        btn.classList.add('copied');
        const originalLabel = btn.getAttribute('aria-label') || 'Copy command';
        const originalHtml = btn.innerHTML;
        btn.setAttribute('aria-label', 'Copied to clipboard');
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        window.setTimeout(() => {
          btn.classList.remove('copied');
          btn.setAttribute('aria-label', originalLabel);
          btn.innerHTML = originalHtml;
        }, 1800);
      } catch {
        // Clipboard API may be unavailable on non-HTTPS contexts.
      }
    });
  }

  // Gentle scroll reveal respecting reduced motion
  const revealEls = document.querySelectorAll('.reveal');
  if (
    revealEls.length > 0 &&
    'IntersectionObserver' in window &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' },
    );
    for (const el of revealEls) {
      observer.observe(el);
    }
  } else {
    for (const el of revealEls) {
      el.classList.add('is-visible');
    }
  }
})();
