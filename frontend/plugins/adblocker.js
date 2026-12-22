(function () {
  let styleEl = null;
  let observer = null;
  let wasMuted = null;

  const applyCss = (cfg) => {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'ytmr-plg-adblock';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
      ytmusic-mealbar-promo-renderer,
      ytmusic-statement-banner-renderer,
      ytd-ad-slot-renderer,
      .ytp-ad-module,
      .ytp-ad-overlay-container,
      .ytp-ad-player-overlay {
        display: none !important;
      }
      ${
        cfg.hideUpgrade
          ? `ytmusic-guide-entry-renderer:has(path[d*="M10 9.35L15 12l-5 2.65"]),
             ytmusic-pivot-bar-item-renderer[tab-id="SPunlimited"] {
               display: none !important;
             }`
          : ''
      }
    `;
  };

  const checkAd = () => {
    const player = document.getElementById('movie_player');
    if (!player) return;
    const isAd =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting');
    const video = document.querySelector('video');

    if (!isAd) {
      if (wasMuted !== null && video) {
        video.muted = wasMuted;
        wasMuted = null;
      }
      return;
    }

    const skipBtn = document.querySelector(
      '.ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern',
    );
    if (skipBtn) skipBtn.click();

    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      if (wasMuted === null) wasMuted = video.muted;
      video.muted = true;
      video.currentTime = video.duration;
    }
  };

  window.YTMR.registerPlugin({
    id: 'adblocker',
    name: 'Блокировщик рекламы',
    badge: 'Встроен',
    description:
      'Убирает прероллы перед треками, рекламные запросы и промо-баннеры.',
    defaultConfig: { enabled: true, hideUpgrade: true },
    settings: [
      {
        key: 'hideUpgrade',
        type: 'chip',
        label: 'Скрыть вкладку «Подписка / Upgrade»',
      },
    ],
    start(cfg) {
      applyCss(cfg);
      observer = new MutationObserver(checkAd);
      if (document.body) {
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['class'],
        });
      }
    },
    onConfigChange(cfg) {
      applyCss(cfg);
    },
    stop() {
      const video = window.YTMR?.getVideo?.();
      if (wasMuted !== null && video) {
        video.muted = wasMuted;
        wasMuted = null;
      }
      observer?.disconnect();
      observer = null;
      styleEl?.remove();
      styleEl = null;
    },
  });
})();
