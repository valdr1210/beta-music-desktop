(function () {
  let canvas = null;
  let ctx = null;
  let rafId = 0;
  let dataArr = null;
  let unsubTrack = null;
  let unsubTime = null;
  let running = false;

  let lastBottomSync = 0;
  let lastAccentSync = 0;
  let lastDrawAt = 0;
  let cachedAccent = '#eaddff';

  const syncBottom = () => {
    if (!canvas) return;
    const bar = document.querySelector('ytmusic-player-bar');
    if (bar) {
      const rect = bar.getBoundingClientRect();
      if (rect.height > 0 && rect.top < window.innerHeight) {
        const bottom = Math.max(0, Math.round(window.innerHeight - rect.top));
        const val = `${bottom}px`;
        if (canvas.style.bottom !== val) canvas.style.bottom = val;
        return;
      }
    }
    if (canvas.style.bottom !== '72px') canvas.style.bottom = '72px';
  };

  const ensureCanvas = (cfg) => {
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'ytmr-visualizer';
      Object.assign(canvas.style, {
        position: 'fixed',
        left: '0',
        right: '0',
        bottom: '72px',
        width: '100vw',
        pointerEvents: 'none',
        zIndex: '4',
      });
      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');
    }
    const h = Number(cfg.height || 54);
    canvas.style.height = `${h}px`;
    canvas.style.opacity = String((cfg.opacity ?? 65) / 100);
    canvas.width = window.innerWidth;
    canvas.height = h;
    syncBottom();
  };

  const onResize = () => {
    if (!canvas) return;
    const cfg = window.YTMR.getPluginConfig('visualizer');
    canvas.width = window.innerWidth;
    canvas.height = Number(cfg.height || 54);
    syncBottom();
  };

  const isReducedMotion = () =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const ensureLoop = () => {
    if (!running || !canvas || !ctx) return;
    if (document.hidden || isReducedMotion() || window.YTMR.track?.paused) {
      stopLoop();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    if (!rafId) {
      rafId = requestAnimationFrame(drawFrame);
    }
  };

  const onVisibilityChange = () => ensureLoop();

  const drawFrame = (now) => {
    rafId = 0;
    if (!running || !canvas || !ctx) return;
    if (document.hidden || isReducedMotion() || window.YTMR.track?.paused) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    rafId = requestAnimationFrame(drawFrame);

    if (now - lastDrawAt < 33) return;
    lastDrawAt = now;

    if (now - lastBottomSync > 1500) {
      lastBottomSync = now;
      syncBottom();
    }
    if (now - lastAccentSync > 1500) {
      lastAccentSync = now;
      cachedAccent =
        getComputedStyle(document.documentElement)
          .getPropertyValue('--ytmr-accent')
          .trim() || '#eaddff';
    }

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const analyser = window.YTMR.getAudioAnalyser();
    if (!analyser) return;

    const bins = analyser.frequencyBinCount;
    if (!dataArr || dataArr.length !== bins) {
      dataArr = new Uint8Array(bins);
    }
    analyser.getByteFrequencyData(dataArr);

    const accent = cachedAccent;
    const cfg = window.YTMR.getPluginConfig('visualizer');
    const mode = cfg.mode || 'bars';

    ctx.fillStyle = accent;
    ctx.strokeStyle = accent;

    const usable = Math.floor(bins * 0.72);

    if (mode === 'wave') {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < usable; i++) {
        const x = (i / (usable - 1)) * w;
        const val = (dataArr[i] / 255) * h * 0.92;
        ctx.lineTo(x, h - val);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.globalAlpha = 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (mode === 'mirror') {
      const half = Math.floor(usable / 2);
      const barW = w / (half * 2);
      const mid = w / 2;
      for (let i = 0; i < half; i++) {
        const barH = Math.max(2, (dataArr[i] / 255) * h * 0.95);
        const gap = Math.max(1, barW * 0.25);
        ctx.fillRect(mid + i * barW, h - barH, barW - gap, barH);
        ctx.fillRect(mid - (i + 1) * barW, h - barH, barW - gap, barH);
      }
    } else {
      const count = Math.min(72, usable);
      const barW = w / count;
      const gap = Math.max(2, barW * 0.26);
      for (let i = 0; i < count; i++) {
        const idx = Math.floor((i / count) * usable);
        const barH = Math.max(2, (dataArr[idx] / 255) * h * 0.95);
        ctx.beginPath();
        ctx.roundRect(i * barW + gap / 2, h - barH, barW - gap, barH, [3, 3, 0, 0]);
        ctx.fill();
      }
    }
  };

  window.YTMR.registerPlugin({
    id: 'visualizer',
    category: 'theme',
    name: 'Визуализатор спектра',
    description:
      'Спектр звука над панелью плеера в цвет обложки текущего трека.',
    defaultConfig: { enabled: false, mode: 'bars', opacity: 65, height: 54 },
    settings: [
      {
        key: 'mode',
        type: 'select',
        label: 'Стиль',
        options: [
          { value: 'bars', label: 'Столбики' },
          { value: 'mirror', label: 'Центр' },
          { value: 'wave', label: 'Волна' },
        ],
      },
      {
        key: 'height',
        type: 'range',
        label: 'Высота',
        min: 28,
        max: 140,
        step: 4,
        unit: 'px',
      },
      {
        key: 'opacity',
        type: 'range',
        label: 'Прозрачность',
        min: 15,
        max: 100,
        step: 5,
        unit: '%',
      },
    ],
    start(cfg) {
      running = true;
      ensureCanvas(cfg);
      window.addEventListener('resize', onResize);
      document.addEventListener('visibilitychange', onVisibilityChange);
      unsubTrack = window.YTMR.onTrackChange(ensureLoop);
      unsubTime = window.YTMR.onTimeUpdate(() => {
        if (!rafId && !window.YTMR.track?.paused && !document.hidden) {
          ensureLoop();
        }
      });
      ensureLoop();
    },
    onConfigChange(cfg) {
      ensureCanvas(cfg);
      ensureLoop();
    },
    stop() {
      running = false;
      stopLoop();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubTrack?.();
      unsubTime?.();
      unsubTrack = null;
      unsubTime = null;
      canvas?.remove();
      canvas = null;
      ctx = null;
    },
  });
})();
