(function () {
  let styleEl = null;
  let glowEl = null;
  let unsubTrack = null;
  let currentColor = { r: 255, g: 78, b: 107 };

  const extractColor = (imgUrl) =>
    new Promise((resolve) => {
      if (!imgUrl) return resolve({ r: 255, g: 78, b: 107 });
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 24;
          canvas.height = 24;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, 24, 24);
          const data = ctx.getImageData(0, 0, 24, 24).data;
          let rSum = 0,
            gSum = 0,
            bSum = 0,
            weightSum = 0;

          for (let i = 0; i < data.length; i += 4) {
            const r = data[i],
              g = data[i + 1],
              b = data[i + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (max + min) / 510;
            // Favor vibrant mid-luminance pixels
            const w = lum > 0.12 && lum < 0.88 ? 0.2 + sat * 2.5 : 0.05;
            rSum += r * w;
            gSum += g * w;
            bSum += b * w;
            weightSum += w;
          }

          if (weightSum > 0) {
            let r = Math.round(rSum / weightSum);
            let g = Math.round(gSum / weightSum);
            let b = Math.round(bSum / weightSum);
            // Boost dim colors slightly so UI accent stays legible
            const peak = Math.max(r, g, b, 1);
            if (peak < 130) {
              const boost = 145 / peak;
              r = Math.min(255, Math.round(r * boost));
              g = Math.min(255, Math.round(g * boost));
              b = Math.min(255, Math.round(b * boost));
            }
            return resolve({ r, g, b });
          }
        } catch (_) {}
        resolve({ r: 255, g: 78, b: 107 });
      };
      img.onerror = () => resolve({ r: 255, g: 78, b: 107 });
      img.src = imgUrl;
    });

  const parseHexRgb = (hex) => {
    let clean = String(hex || '').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b };
      }
    }
    return { r: 234, g: 221, b: 255 };
  };

  const applyVisuals = (cfg) => {
    const nd = window.YTMR.config.plugins?.newDesign;
    const isGruvbox = Boolean(nd?.enabled && nd?.preset === 'gruvbox');
    const rawAccent = String(
      isGruvbox
        ? (window.YTMR.config.system?.gruvboxAccent || '#fabd2f')
        : (window.YTMR.config.system?.accentColor || ''),
    ).trim();
    const baseHex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawAccent)
      ? rawAccent
      : (isGruvbox ? '#fabd2f' : '#eaddff');
    const { r, g, b } = cfg.dynamicAccent ? currentColor : parseHexRgb(baseHex);
    const hex = cfg.dynamicAccent ? `rgb(${r}, ${g}, ${b})` : baseHex;
    document.documentElement.style.setProperty('--ytmr-accent', hex);

    const shadowHost = document.getElementById('ytmr-host');
    if (shadowHost) {
      shadowHost.style.setProperty('--ytmr-accent', hex);
    }

    const root = document.head || document.documentElement;
    if (!root) return;
    if (!styleEl || !styleEl.isConnected) {
      styleEl =
        styleEl ||
        document.getElementById('ytmr-plg-themes') ||
        document.createElement('style');
      styleEl.id = 'ytmr-plg-themes';
      if (!styleEl.isConnected) root.appendChild(styleEl);
    }

    const nextCss = `
      ${
        cfg.ambientGlow
          ? `body {
               background-color: #0f0f12 !important;
             }
             ytmusic-app {
               position: relative;
               isolation: isolate;
               background-color: #0a0a0d !important;
               background-image: none !important;
             }
             ytmusic-app-layout {
               position: relative;
               z-index: 1;
               background: transparent !important;
               background-image: none !important;
             }
             #content.ytmusic-app-layout,
             ytmusic-browse-response,
             ytmusic-browse-response > #background,
             .background-gradient.ytmusic-browse-response {
               background: transparent !important;
               background-image: none !important;
             }
             ytmusic-browse-response ytmusic-fullbleed-thumbnail-renderer {
               opacity: 0 !important;
               pointer-events: none !important;
             }`
          : ''
      }
      ${
        cfg.blurNav
          ? `#nav-bar-background.ytmusic-app-layout {
               background: rgba(12, 12, 16, 0.84) !important;
               backdrop-filter: blur(20px) saturate(140%) !important;
               -webkit-backdrop-filter: blur(20px) saturate(140%) !important;
             }`
          : ''
      }
      ${
        cfg.dynamicAccent
          ? `:root,
             ytmusic-app,
             ytmusic-player-bar,
             #progress-bar.ytmusic-player-bar,
             #volume-slider.ytmusic-player-bar,
             tp-yt-paper-slider,
             tp-yt-paper-progress {
               --paper-slider-active-color: ${hex} !important;
               --paper-slider-knob-color: ${hex} !important;
               --paper-progress-active-color: ${hex} !important;
             }
             #primaryProgress.tp-yt-paper-progress,
             #progress-bar #primaryProgress,
             tp-yt-paper-progress #primaryProgress {
               background: ${hex} !important;
               background-color: ${hex} !important;
               background-image: none !important;
             }
             .slider-knob-inner.tp-yt-paper-slider {
               background-color: ${hex} !important;
               border-color: ${hex} !important;
             }`
          : ''
      }
    `;
    if (styleEl.textContent !== nextCss) {
      styleEl.textContent = nextCss;
    }

    if (cfg.ambientGlow) {
      const mount = document.querySelector('ytmusic-app') || document.body;
      if (!glowEl) {
        glowEl = document.createElement('div');
        glowEl.id = 'ytmr-ambient-glow';
        Object.assign(glowEl.style, {
          position: 'fixed',
          inset: '0',
          pointerEvents: 'none',
          zIndex: '0',
          transition: 'background 1.2s ease, opacity 0.5s ease',
        });
      }
      if (glowEl.parentElement !== mount) {
        mount.prepend(glowEl);
      }
      const alpha = ((cfg.glowOpacity ?? 35) / 100) * 0.45;
      const nextBg = `radial-gradient(circle at 22% 28%, rgba(${r},${g},${b},${alpha.toFixed(
        3,
      )}), transparent 62%), radial-gradient(circle at 80% 78%, rgba(${r},${g},${b},${(
        alpha * 0.75
      ).toFixed(3)}), transparent 60%)`;
      if (glowEl.style.background !== nextBg) {
        glowEl.style.background = nextBg;
      }
      if (glowEl.style.opacity !== '1') {
        glowEl.style.opacity = '1';
      }
    } else if (glowEl && glowEl.style.opacity !== '0') {
      glowEl.style.opacity = '0';
    }
  };

  let colorToken = 0;

  window.YTMR.registerPlugin({
    id: 'themes',
    category: 'theme',
    name: 'Адаптивная тема и Ambient',
    description:
      'Подстраивает акцент под обложку трека, добавляет фоновое свечение и размытие верхней панели.',
    defaultConfig: {
      enabled: false,
      ambientGlow: false,
      dynamicAccent: false,
      blurNav: false,
      glowOpacity: 35,
    },
    settings: [
      { key: 'ambientGlow', type: 'chip', label: 'Фоновое свечение Ambient' },
      { key: 'dynamicAccent', type: 'chip', label: 'Цвет акцента под обложку' },
      { key: 'blurNav', type: 'chip', label: 'Матовая панель (Glass Blur)' },
      {
        key: 'glowOpacity',
        type: 'range',
        label: 'Яркость свечения',
        min: 10,
        max: 85,
        step: 5,
        unit: '%',
      },
    ],
    start(cfg) {
      applyVisuals(cfg);
      unsubTrack = window.YTMR.onTrackChange(async (track) => {
        const myToken = ++colorToken;
        const c = await extractColor(track.artwork);
        if (myToken !== colorToken) return;
        currentColor = c;
        applyVisuals(window.YTMR.getPluginConfig('themes'));
      });
      if (window.YTMR.track?.artwork) {
        const myToken = ++colorToken;
        extractColor(window.YTMR.track.artwork).then((c) => {
          if (myToken !== colorToken) return;
          currentColor = c;
          applyVisuals(window.YTMR.getPluginConfig('themes'));
        });
      }
    },
    onConfigChange(cfg) {
      applyVisuals(cfg);
    },
    stop() {
      colorToken += 1;
      unsubTrack?.();
      unsubTrack = null;
      styleEl?.remove();
      styleEl = null;
      glowEl?.remove();
      glowEl = null;
      window.YTMR.applyAccentColor?.();
    },
  });
})();
