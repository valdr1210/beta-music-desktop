(function () {
  if (window.__YTMR_PRELOAD_DONE__) return;
  window.__YTMR_PRELOAD_DONE__ = true;

  // 1. Block YouTube's legacy custom-elements-es5-adapter.js (auto-disconnect after 15s)
  const es5Obs = new MutationObserver((mutations, obs) => {
    for (const m of mutations) {
      for (const n of m.addedNodes) {
        if (
          n.nodeType === 1 &&
          n.tagName === 'SCRIPT' &&
          (n.getAttribute('src') || '').endsWith('custom-elements-es5-adapter.js')
        ) {
          n.remove();
          obs.disconnect();
          return;
        }
      }
    }
  });
  es5Obs.observe(document, { subtree: true, childList: true });
  setTimeout(() => es5Obs.disconnect(), 15000);

  const SAFE_HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const safeHex = (val, fallback) =>
    typeof val === 'string' && SAFE_HEX_RE.test(val.trim()) ? val.trim() : fallback;

  // 2. Inject minimal page layout CSS + early theme CSS before first paint (no FOUC)
  const buildEarlyThemeCss = () => {
    const cfg = window.__YTMR_CONFIG__ || {};
    const cssCfg = cfg.plugins?.newDesign?.enabled
      ? cfg.plugins.newDesign
      : cfg.plugins?.customCss;
    if (!cssCfg?.enabled) return '';
    const preset = cssCfg.preset === 'glass' ? 'md3' : cssCfg.preset;
    const accentRaw = safeHex(cfg.system?.accentColor, '#EADDFF');
    const accent = accentRaw.toLowerCase();
    const gruvboxAccent = safeHex(cfg.system?.gruvboxAccent, '#fabd2f');
    const md3Surfaces = {
      '#eaddff': { s: '#1D1B20', l: '#25222D', c: '#2D2937', b: '#49454F', t: '#E6E1E5', tv: '#CAC4D0' },
      '#9fe870': { s: '#101712', l: '#141b16', c: '#18221b', b: '#223126', t: '#e2ece3', tv: '#7d9484' },
      '#60cdff': { s: '#0f1824', l: '#131f2e', c: '#172637', b: '#1f3248', t: '#e2efff', tv: '#8ea3bd' },
      '#cfbcff': { s: '#181124', l: '#1e162d', c: '#251c37', b: '#2b1f40', t: '#f2e8ff', tv: '#a493be' },
      '#ffb77c': { s: '#1a130e', l: '#201811', c: '#291f16', b: '#36281b', t: '#fff1e6', tv: '#b59e8b' },
      '#ffb0cd': { s: '#1a1015', l: '#21141b', c: '#2a1923', b: '#38202c', t: '#ffeaf2', tv: '#b58fa0' },
    };
    const baseTransparent = `
      html { background: transparent !important; }
      body { background: #0f0f12; border-radius: 12px; min-height: 100vh; }
      html.ytmr-maximized body { border-radius: 0 !important; }
      ytmusic-app-layout,
      #content.ytmusic-app-layout,
      ytmusic-browse-response,
      ytmusic-browse-response > #background,
      .background-gradient.ytmusic-browse-response,
      ytmusic-player-page {
        background: transparent !important;
        background-image: none !important;
      }
      ytmusic-browse-response ytmusic-fullbleed-thumbnail-renderer {
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `;
    let presetCss = '';
    if (preset === 'oled') {
      presetCss = `
        body, ytmusic-app, #nav-bar-background.ytmusic-app-layout, #guide-wrapper.ytmusic-app,
        #mini-guide-background.ytmusic-app-layout, ytmusic-guide-renderer,
        ytmusic-player-bar, #player-bar-background.ytmusic-app-layout {
          background: #000000 !important; background-image: none !important;
        }`;
    } else if (preset === 'gruvbox') {
      presetCss = `
        body, ytmusic-app, #nav-bar-background.ytmusic-app-layout, #guide-wrapper.ytmusic-app,
        #mini-guide-background.ytmusic-app-layout, ytmusic-guide-renderer,
        ytmusic-player-bar, #player-bar-background.ytmusic-app-layout {
          --ytmr-accent: ${gruvboxAccent} !important;
          background: #1d2021 !important; background-image: none !important; color: #ebdbb2 !important;
        }
        ytmusic-search-box .search-box.ytmusic-search-box {
          background: #282828 !important; border: 1px solid #3c3836 !important;
        }`;
    } else if (preset === 'md3') {
      const m = md3Surfaces[accent] || { s: '#1D1B20', l: '#25222D', c: '#2D2937', b: '#49454F', t: '#E6E1E5', tv: '#CAC4D0' };
      presetCss = `
        :root {
          --ytmr-accent: ${accentRaw};
          --ml-surface: ${m.s};
          --ml-surface-low: ${m.l};
          --ml-surface-container: ${m.c};
          --ml-outline-variant: ${m.b};
          --ml-on-surface: ${m.t};
          --ml-on-surface-variant: ${m.tv};
        }
        body, ytmusic-app, #nav-bar-background.ytmusic-app-layout, #guide-wrapper.ytmusic-app,
        #mini-guide-background.ytmusic-app-layout, ytmusic-guide-renderer,
        ytmusic-player-bar, #player-bar-background.ytmusic-app-layout {
          background: ${m.s} !important; background-image: none !important; color: ${m.t} !important;
        }
        ytmusic-search-box .search-box.ytmusic-search-box {
          background: ${m.l} !important; border: 1px solid ${m.b} !important; border-radius: 9999px !important;
        }
        ytmusic-chip-cloud-chip-renderer a {
          background: ${m.l} !important; border: 1px solid ${m.b} !important; color: ${m.tv} !important; border-radius: 8px !important;
        }
        ytmusic-guide-entry-renderer[active] {
          background: transparent !important; border: none !important;
        }
        ytmusic-guide-entry-renderer[active] tp-yt-paper-item.ytmusic-guide-entry-renderer,
        ytmusic-guide-entry-renderer[active] #endpoint.ytmusic-guide-entry-renderer {
          background: color-mix(in srgb, ${accentRaw} 16%, transparent) !important;
          border-radius: 9999px !important;
        }`;
    }
    return `${baseTransparent}\n${presetCss}\n${cssCfg.css || ''}`;
  };

  const injectPageCss = () => {
    const root = document.head || document.documentElement;
    if (!root) return false;
    if (!document.getElementById('ytmr-page-css')) {
      const style = document.createElement('style');
      style.id = 'ytmr-page-css';
      style.textContent = window.__YTMR_PAGE_CSS__ || '';
      root.appendChild(style);
    }
    if (!document.getElementById('ytmr-early-theme')) {
      const early = buildEarlyThemeCss();
      if (early) {
        const ts = document.createElement('style');
        ts.id = 'ytmr-early-theme';
        ts.textContent = early;
        root.appendChild(ts);
      }
    }
    return true;
  };
  if (!injectPageCss()) {
    const earlyObs = new MutationObserver(() => {
      if (injectPageCss()) earlyObs.disconnect();
    });
    earlyObs.observe(document, { childList: true });
    document.addEventListener('DOMContentLoaded', injectPageCss, { once: true });
  }

  // 4. Early Adblocker (prunes playerAds / adPlacements / adSlots from API responses & blocks ad requests)
  const isAdblockEnabled = () =>
    window.__YTMR_CONFIG__?.plugins?.adblocker?.enabled !== false;

  const AD_PATTERNS = [
    'doubleclick.net',
    'googlesyndication.com',
    'googleadservices.com',
    '/pagead/',
    '/api/stats/ads',
    '/ptracking',
    'get_midroll_',
  ];

  const isAdUrl = (u) =>
    typeof u === 'string' && AD_PATTERNS.some((p) => u.includes(p));

  const prune = (obj) => {
    if (!obj || typeof obj !== 'object' || !isAdblockEnabled()) return obj;
    delete obj.playerAds;
    delete obj.adPlacements;
    delete obj.adSlots;
    if (obj.playerResponse && typeof obj.playerResponse === 'object') {
      delete obj.playerResponse.playerAds;
      delete obj.playerResponse.adPlacements;
      delete obj.playerResponse.adSlots;
    }
    if (
      obj.ytInitialPlayerResponse &&
      typeof obj.ytInitialPlayerResponse === 'object'
    ) {
      delete obj.ytInitialPlayerResponse.playerAds;
      delete obj.ytInitialPlayerResponse.adPlacements;
      delete obj.ytInitialPlayerResponse.adSlots;
    }
    return obj;
  };

  JSON.parse = new Proxy(JSON.parse, {
    apply(target, thisArg, args) {
      return prune(Reflect.apply(target, thisArg, args));
    },
  });

  Response.prototype.json = new Proxy(Response.prototype.json, {
    apply(target, thisArg, args) {
      return Reflect.apply(target, thisArg, args).then((d) => prune(d));
    },
  });

  for (const prop of ['ytInitialPlayerResponse', 'playerResponse']) {
    try {
      let val = window[prop];
      Object.defineProperty(window, prop, {
        configurable: true,
        get: () => val,
        set: (v) => {
          val = prune(v);
        },
      });
    } catch (_) {}
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = new Proxy(origFetch, {
    apply(target, thisArg, args) {
      if (isAdblockEnabled()) {
        const req = args[0];
        const url = typeof req === 'string' ? req : req?.url || '';
        if (isAdUrl(url)) {
          return Promise.resolve(new Response('', { status: 200 }));
        }
      }
      return Reflect.apply(target, thisArg, args);
    },
  });

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ytmrBlocked = isAdblockEnabled() && isAdUrl(String(url));
    return origOpen.call(this, method, url, ...rest);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    if (this.__ytmrBlocked) {
      try { this.abort(); } catch (_) {}
      return;
    }
    return origSend.call(this, body);
  };

  // Prevent "Are you still listening?" pause popup
  setInterval(() => {
    window._lact = Date.now();
  }, 600000);
})();
