(function () {
  // 1. Unobtrusive Player (prevents player queue page from auto-popping on song play)
  let unobtrusiveStyle = null;
  let didClickPlay = false;

  const onDocClick = (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('ytmusic-player-bar')) {
      didClickPlay = false;
      return;
    }
    if (
      (t.closest('ytmusic-play-button-renderer') || t.closest('#ytmr-your-mix-card')) &&
      !t.closest('ytmusic-player-page')
    ) {
      didClickPlay = true;
    }
  };

  let layoutObs = null;
  window.YTMR.registerPlugin({
    id: 'unobtrusive',
    name: 'Ненавязчивый плеер',
    description:
      'Не разворачивает экран очереди при запуске трека из ленты или поиска.',
    defaultConfig: { enabled: true },
    start() {
      if (window.YTMR) {
        window.YTMR._markUnobtrusivePlay = () => {
          didClickPlay = true;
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
          setTimeout(watchLayout, 600);
          return;
        }
        layoutObs = new MutationObserver(() => {
          const state = layout.getAttribute('player-ui-state');
          if (didClickPlay && state === 'PLAYER_PAGE_OPEN') {
            didClickPlay = false;
            document.body.classList.add('ytmr-closing-player');
            document.querySelector('.toggle-player-page-button')?.click();
            setTimeout(() => {
              document.body.classList.remove('ytmr-closing-player');
            }, 350);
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
      if (window.YTMR) {
        delete window.YTMR._markUnobtrusivePlay;
      }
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

  window.YTMR.registerPlugin({
    id: 'skipDisliked',
    name: 'Пропуск дизлайкнутых треков',
    description:
      'Пропускает треки с отметкой «Не нравится».',
    defaultConfig: { enabled: true },
    start() {
      dislikeTimer = setInterval(() => {
        const likeRenderer = document.getElementById('like-button-renderer');
        const status = likeRenderer?.getAttribute('like-status');
        const title = window.YTMR.track?.title || '';
        if (status === 'DISLIKE' && title && title !== lastSkippedTitle) {
          lastSkippedTitle = title;
          window.YTMR.toast(`Пропущен дизлайк: ${title}`);
          window.YTMR.playerCommand('next');
        }
      }, 1200);
    },
    stop() {
      clearInterval(dislikeTimer);
      dislikeTimer = null;
    },
  });

  // 3. Precise mouse-wheel volume over bottom player bar
  const onWheel = (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('ytmusic-player-bar')) return;
    e.preventDefault();

    const cfg = window.YTMR.getPluginConfig('preciseVolume');
    const step = Number(cfg.step || 2);
    const delta = e.deltaY < 0 ? step : -step;

    const api = window.YTMR.getPlayerApi();
    const video = window.YTMR.getVideo();
    let vol = 50;

    if (typeof api?.getVolume === 'function' && typeof api?.setVolume === 'function') {
      vol = Math.max(0, Math.min(100, Math.round(api.getVolume() + delta)));
      api.setVolume(vol);
      const bar = document.querySelector('ytmusic-player-bar');
      if (typeof bar?.updateVolume === 'function') bar.updateVolume(vol);
    } else if (video) {
      vol = Math.max(0, Math.min(100, Math.round(video.volume * 100 + delta)));
      video.volume = vol / 100;
    }

    window.YTMR.hud(`Громкость: ${vol}%`);
  };

  window.YTMR.registerPlugin({
    id: 'preciseVolume',
    name: 'Точная громкость колёсиком',
    description:
      'Регулировка громкости прокруткой колеса мыши над нижней панелью плеера.',
    defaultConfig: { enabled: true, step: 2 },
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
    },
  });
})();
