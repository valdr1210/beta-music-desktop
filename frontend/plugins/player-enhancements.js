(function () {
  // 1. Unobtrusive Player (prevents player queue page from auto-popping on song play)
  let unobtrusiveStyle = null;
  let didClickPlayAt = 0;

  const isRecentPlayClick = () => didClickPlayAt > 0 && Date.now() - didClickPlayAt < 2500;

  const onDocClick = (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('ytmusic-player-bar')) {
      didClickPlayAt = 0;
      clearClosingClass();
      return;
    }
    if (t.closest('ytmusic-player-page')) {
      clearClosingClass();
      return;
    }
    if (
      (t.closest('ytmusic-play-button-renderer') || t.closest('#ytmr-your-mix-card')) &&
      !t.closest('ytmusic-player-page')
    ) {
      didClickPlayAt = Date.now();
    }
  };

  let layoutObs = null;
  let closingTimer = null;
  let pendingTimers = new Set();
  const clearClosingClass = () => {
    if (closingTimer) {
      clearTimeout(closingTimer);
      closingTimer = null;
    }
    document.body.classList.remove('ytmr-closing-player');
  };
  const scheduleClosingClear = (ms) => {
    if (closingTimer) clearTimeout(closingTimer);
    closingTimer = setTimeout(() => {
      closingTimer = null;
      document.body.classList.remove('ytmr-closing-player');
    }, ms);
  };
  const trackTimeout = (fn, ms) => {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  };
  const clearTrackedTimers = () => {
    pendingTimers.forEach((id) => clearTimeout(id));
    pendingTimers.clear();
  };

  window.YTMR.registerPlugin({
    id: 'unobtrusive',
    name: 'Ненавязчивый плеер',
    description:
      'Не разворачивает экран очереди при запуске трека из ленты или поиска.',
    defaultConfig: { enabled: true },
    start() {
      const closeIfOpen = (layout) => {
        const state = layout?.getAttribute('player-ui-state');
        if (state === 'PLAYER_PAGE_OPEN') {
          didClickPlayAt = 0;
          document.body.classList.add('ytmr-closing-player');
          const toggleBtn =
            document.querySelector('ytmusic-player-bar .toggle-player-page-button') ||
            document.querySelector('.toggle-player-page-button');
          toggleBtn?.click();
          scheduleClosingClear(350);
          return true;
        }
        return false;
      };

      if (window.YTMR) {
        window.YTMR._markUnobtrusivePlay = () => {
          didClickPlayAt = Date.now();
          document.body.classList.add('ytmr-closing-player');
          [80, 220, 480, 800].forEach((delay) => {
            trackTimeout(() => {
              if (!isRecentPlayClick()) {
                clearClosingClass();
                return;
              }
              const layout = document.querySelector('ytmusic-app-layout');
              closeIfOpen(layout);
            }, delay);
          });
          scheduleClosingClear(950);
        };
      }
      document.addEventListener('click', onDocClick, true);
      unobtrusiveStyle = document.createElement('style');
      unobtrusiveStyle.textContent = `
        body.ytmr-closing-player ytmusic-player-page {
          transition: none !important;
          opacity: 0 !important;
        }
      `;
      document.head.appendChild(unobtrusiveStyle);

      const watchLayout = () => {
        const layout = document.querySelector('ytmusic-app-layout');
        if (!layout) {
          trackTimeout(watchLayout, 600);
          return;
        }
        layoutObs = new MutationObserver(() => {
          if (isRecentPlayClick()) {
            closeIfOpen(layout);
          }
        });
        layoutObs.observe(layout, {
          attributes: true,
          attributeFilter: ['player-ui-state'],
        });
      };
      watchLayout();
    },
    stop() {
      clearTrackedTimers();
      didClickPlayAt = 0;
      if (window.YTMR) {
        delete window.YTMR._markUnobtrusivePlay;
      }
      document.body.classList.remove('ytmr-closing-player');
      document.removeEventListener('click', onDocClick, true);
      layoutObs?.disconnect();
      layoutObs = null;
      unobtrusiveStyle?.remove();
      unobtrusiveStyle = null;
    },
  });

  // 2. Auto-skip disliked songs
  let dislikeTimer = null;
  let lastSkippedTitle = '';
  let pendingDislikeKey = '';
  let pendingDislikeCount = 0;

  window.YTMR.registerPlugin({
    id: 'skipDisliked',
    name: 'Пропуск дизлайкнутых треков',
    description:
      'Пропускает треки с отметкой «Не нравится».',
    defaultConfig: { enabled: true },
    start() {
      dislikeTimer = setInterval(() => {
        const likeRenderer = document.querySelector('ytmusic-player-bar #like-button-renderer');
        const status = likeRenderer?.getAttribute('like-status');
        const title = window.YTMR.track?.title || '';
        const dedupKey = window.YTMR.track?.videoId || title;
        const video = window.YTMR.getVideo?.();
        if (status !== 'DISLIKE' || !dedupKey || dedupKey === lastSkippedTitle) {
          pendingDislikeKey = '';
          pendingDislikeCount = 0;
          return;
        }
        if (video && video.currentTime < 0.6) {
          return;
        }
        if (pendingDislikeKey === dedupKey) {
          pendingDislikeCount += 1;
        } else {
          pendingDislikeKey = dedupKey;
          pendingDislikeCount = 1;
        }
        if (pendingDislikeCount >= 2) {
          pendingDislikeKey = '';
          pendingDislikeCount = 0;
          lastSkippedTitle = dedupKey;
          try {
            window.__ytmrRecordDislike?.(
              window.YTMR.track?.videoId || '',
              title,
              window.YTMR.track?.artist || '',
            );
          } catch (_) {}
          window.YTMR.toast(`Пропущен дизлайк: ${title || dedupKey}`);
          window.YTMR.playerCommand('next');
        }
      }, 1200);
    },
    stop() {
      clearInterval(dislikeTimer);
      dislikeTimer = null;
      lastSkippedTitle = '';
      pendingDislikeKey = '';
      pendingDislikeCount = 0;
    },
  });

  // 3. Precise mouse-wheel volume over bottom player bar
  let wheelTimer = 0;
  let wheelTargetVol = null;

  const flushWheelVolume = () => {
    wheelTimer = 0;
    const vol = wheelTargetVol;
    if (vol === null) return;
    wheelTargetVol = null;

    // While uncut owns playback, route volume straight to altAudio so YouTube's
    // player API never unmutes/leaks the underlying <video> stream.
    if (window.__ytmrUncutActive?.()) {
      try { window.__ytmrUncutSetVolume?.(vol); } catch (_) {}
      return;
    }

    const api = window.YTMR.getPlayerApi();
    const video = window.YTMR.getVideo();

    if (typeof api?.setVolume === 'function') {
      try {
        if (vol > 0 && api.isMuted?.()) api.unMute?.();
        api.setVolume(vol);
      } catch (_) {}
    } else if (video) {
      try {
        if (vol > 0 && video.muted) video.muted = false;
        video.volume = vol / 100;
      } catch (_) {}
    }
  };

  const onWheel = (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('ytmusic-player-bar')) return;
    e.preventDefault();

    const cfg = window.YTMR.getPluginConfig('preciseVolume');
    const step = Number(cfg.step || 2);
    const delta = e.deltaY < 0 ? step : -step;

    const bar = document.querySelector('ytmusic-player-bar');
    const slider = bar?.querySelector('#volume-slider, tp-yt-paper-slider#volume-slider');
    const api = window.YTMR.getPlayerApi();
    const video = window.YTMR.getVideo();

    let cur = wheelTargetVol !== null ? wheelTargetVol : NaN;
    if (!Number.isFinite(cur) && window.__ytmrUncutActive?.()) {
      const uv = Number(window.__ytmrUncutGetVolume?.());
      if (Number.isFinite(uv)) cur = uv;
    }
    if (!Number.isFinite(cur) && slider && Number.isFinite(Number(slider.value))) {
      cur = Number(slider.value);
    } else if (!Number.isFinite(cur) && typeof api?.getVolume === 'function') {
      const av = Number(api.getVolume());
      if (Number.isFinite(av)) cur = av;
    } else if (!Number.isFinite(cur) && video && Number.isFinite(video.volume)) {
      cur = Math.round(video.volume * 100);
    }
    if (!Number.isFinite(cur)) cur = 50;

    const vol = Math.max(0, Math.min(100, Math.round(cur + delta)));
    wheelTargetVol = vol;

    // Update slider immediately for crisp visual feedback; throttle actual audio API calls
    // to ~50ms so rapid scrolling never floods the audio buffer or crackles.
    if (slider) {
      try { slider.value = vol; } catch (_) {}
    }
    if (!wheelTimer) {
      wheelTimer = setTimeout(flushWheelVolume, 45);
    }

    window.YTMR.hud(`Громкость: ${vol}%`);
  };

  window.YTMR.registerPlugin({
    id: 'preciseVolume',
    name: 'Точная громкость колёсиком',
    description:
      'Регулировка громкости прокруткой колеса мыши над нижней панелью плеера.',
    defaultConfig: { enabled: false, step: 2 },
    settings: [
      {
        key: 'step',
        type: 'select',
        label: 'Шаг колеса',
        options: [
          { value: 1, label: '1%' },
          { value: 2, label: '2%' },
          { value: 5, label: '5%' },
          { value: 10, label: '10%' },
        ],
      },
    ],
    start() {
      window.addEventListener('wheel', onWheel, { passive: false });
    },
    stop() {
      window.removeEventListener('wheel', onWheel);
      if (wheelTimer) {
        clearTimeout(wheelTimer);
        wheelTimer = 0;
      }
      wheelTargetVol = null;
    },
  });
})();
