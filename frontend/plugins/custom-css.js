(function () {
  let styleEl = null;

  const PRESETS = {
    none: `
      body,
      ytmusic-app {
        background: #030303 !important;
      }
      #nav-bar-background.ytmusic-app-layout,
      #guide-wrapper.ytmusic-app,
      #mini-guide-background.ytmusic-app-layout,
      ytmusic-guide-renderer,
      ytmusic-player-bar,
      #player-bar-background.ytmusic-app-layout {
        background: #030303 !important;
      }
    `,
    oled: `
      /* AMOLED Чёрный */
      html {
        background: transparent !important;
      }
      body,
      ytmusic-app {
        --ytmusic-background: #000000 !important;
        background: #000000 !important;
      }
      ytmusic-app-layout,
      #content.ytmusic-app-layout,
      ytmusic-browse-response,
      .background-gradient.ytmusic-browse-response,
      #nav-bar-background.ytmusic-app-layout,
      #guide-wrapper.ytmusic-app,
      #mini-guide-background.ytmusic-app-layout,
      ytmusic-guide-renderer,
      ytmusic-player-bar,
      #player-bar-background.ytmusic-app-layout,
      ytmusic-player-page {
        background: #000000 !important;
        background-image: none !important;
      }
      ytmusic-player-bar {
        border-top: 1px solid rgba(255, 255, 255, 0.08) !important;
      }
      #guide-wrapper.ytmusic-app,
      ytmusic-guide-renderer,
      #nav-bar-background.ytmusic-app-layout,
      ytmusic-nav-bar .left-content.ytmusic-nav-bar,
      #nav-bar-divider.ytmusic-app-layout {
        border-right: none !important;
        border-color: rgba(255, 255, 255, 0.08) !important;
      }
    `,
    md3: `
      /* Material Design 3 (единые токены MaterialLauncherV2) */
      html {
        background: transparent !important;
      }
      body,
      ytmusic-app {
        --ytmusic-background: var(--ml-surface, #1D1B20) !important;
        --ytmusic-text-primary: var(--ml-on-surface, #E6E1E5) !important;
        --ytmusic-text-secondary: var(--ml-on-surface-variant, #CAC4D0) !important;
        background: var(--ml-surface, #1D1B20) !important;
        color: var(--ml-on-surface, #E6E1E5) !important;
      }
      ytmusic-app-layout,
      #content.ytmusic-app-layout,
      ytmusic-browse-response,
      ytmusic-browse-response > #background,
      .background-gradient.ytmusic-browse-response,
      ytmusic-player-page {
        background: transparent !important;
        background-image: none !important;
      }
      #nav-bar-background.ytmusic-app-layout,
      ytmusic-player-bar,
      #player-bar-background.ytmusic-app-layout,
      #guide-wrapper.ytmusic-app,
      #mini-guide-background.ytmusic-app-layout,
      ytmusic-guide-renderer {
        background: var(--ml-surface, #1D1B20) !important;
        backdrop-filter: none !important;
      }
      ytmusic-player-bar {
        border-top: 1px solid var(--ml-outline-variant, #49454F) !important;
      }
      #nav-bar-divider.ytmusic-app-layout {
        border-color: var(--ml-outline-variant, #49454F) !important;
      }
      #guide-wrapper.ytmusic-app,
      ytmusic-guide-renderer {
        border-right: 1px solid var(--ml-outline-variant, #49454F) !important;
      }
      ytmusic-search-box .search-box.ytmusic-search-box {
        background: var(--ml-surface-low, #25222D) !important;
        border: 1px solid var(--ml-outline-variant, #49454F) !important;
        border-radius: 9999px !important;
      }
      ytmusic-guide-entry-renderer[active] {
        background: transparent !important;
        border: none !important;
      }
      ytmusic-guide-entry-renderer[active] tp-yt-paper-item.ytmusic-guide-entry-renderer,
      ytmusic-guide-entry-renderer[active] #endpoint.ytmusic-guide-entry-renderer {
        background: color-mix(in srgb, var(--ytmr-accent, #EADDFF) 16%, transparent) !important;
        border-radius: 9999px !important;
      }
      ytmusic-chip-cloud-chip-renderer a {
        background: var(--ml-surface-low, #25222D) !important;
        border: 1px solid var(--ml-outline-variant, #49454F) !important;
        color: var(--ml-on-surface-variant, #CAC4D0) !important;
        border-radius: 8px !important;
      }
      ytmusic-chip-cloud-chip-renderer[is-selected] a {
        background: var(--ml-surface-container, #2D2937) !important;
        border-color: var(--ytmr-accent, #EADDFF) !important;
        color: var(--ytmr-accent, #EADDFF) !important;
      }
      ytmusic-two-row-item-renderer,
      ytmusic-responsive-list-item-renderer {
        border-radius: 16px !important;
        transition: background-color 0.16s ease !important;
      }
      ytmusic-two-row-item-renderer:hover,
      ytmusic-responsive-list-item-renderer:hover {
        background: var(--ml-surface-low, #25222D) !important;
      }
      ytmusic-two-row-item-renderer .thumbnail-wrapper,
      ytmusic-responsive-list-item-renderer ytmusic-thumbnail-renderer {
        border-radius: 12px !important;
        overflow: hidden !important;
      }
      .title.ytmusic-player-bar,
      .title.ytmusic-player-bar a,
      .title.ytmusic-two-row-item-renderer,
      .title.ytmusic-two-row-item-renderer a,
      .title.ytmusic-responsive-list-item-renderer,
      .title.ytmusic-responsive-list-item-renderer a,
      h2.ytmusic-carousel-shelf-basic-header-renderer,
      yt-formatted-string.title,
      yt-formatted-string.title a {
        color: var(--ml-on-surface, #E6E1E5) !important;
      }
      .byline.ytmusic-player-bar,
      .byline.ytmusic-player-bar *,
      .subtitle.ytmusic-two-row-item-renderer,
      .subtitle.ytmusic-two-row-item-renderer *,
      .secondary-flex-columns yt-formatted-string,
      .secondary-flex-columns yt-formatted-string *,
      .secondary-flex-columns a {
        color: var(--ml-on-surface-variant, #CAC4D0) !important;
      }
    `,
    gruvbox: `
      /* Gruvbox Dark Hard (в стиле Antigravity) */
      html {
        background: transparent !important;
      }
      body,
      ytmusic-app {
        --ytmusic-background: #1d2021 !important;
        --ytmusic-text-primary: #ebdbb2 !important;
        --ytmusic-text-secondary: #a89984 !important;
        --ytmr-accent: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        background: #1d2021 !important;
        color: #ebdbb2 !important;
      }
      ytmusic-app-layout,
      #content.ytmusic-app-layout,
      ytmusic-browse-response,
      ytmusic-browse-response > #background,
      .background-gradient.ytmusic-browse-response,
      ytmusic-player-page {
        background: #1d2021 !important;
        background-image: none !important;
      }
      #nav-bar-background.ytmusic-app-layout,
      #guide-wrapper.ytmusic-app,
      #mini-guide-background.ytmusic-app-layout,
      ytmusic-guide-renderer,
      ytmusic-player-bar,
      #player-bar-background.ytmusic-app-layout {
        background: #1d2021 !important;
      }
      #guide-wrapper.ytmusic-app,
      ytmusic-guide-renderer,
      #nav-bar-background.ytmusic-app-layout,
      ytmusic-nav-bar .left-content.ytmusic-nav-bar {
        border-right: none !important;
      }
      ytmusic-player-bar {
        border-top: 1px solid #3c3836 !important;
      }
      #nav-bar-divider.ytmusic-app-layout {
        border-color: #3c3836 !important;
      }
      ytmusic-search-box .search-box.ytmusic-search-box {
        background: #282828 !important;
        border: 1px solid #3c3836 !important;
      }
      ytmusic-guide-entry-renderer[active] {
        background: transparent !important;
        border: none !important;
      }
      ytmusic-guide-entry-renderer[active] tp-yt-paper-item.ytmusic-guide-entry-renderer,
      ytmusic-guide-entry-renderer[active] #endpoint.ytmusic-guide-entry-renderer {
        background: #282828 !important;
        border: 1px solid #3c3836 !important;
        border-radius: 10px !important;
      }
      ytmusic-two-row-item-renderer:hover,
      ytmusic-responsive-list-item-renderer:hover {
        background: #282828 !important;
        border-radius: 10px !important;
      }
      .title.ytmusic-player-bar,
      .title.ytmusic-player-bar a,
      .title.ytmusic-two-row-item-renderer,
      .title.ytmusic-two-row-item-renderer a,
      .title.ytmusic-responsive-list-item-renderer,
      .title.ytmusic-responsive-list-item-renderer a,
      h2.ytmusic-carousel-shelf-basic-header-renderer,
      yt-formatted-string.title,
      yt-formatted-string.title a {
        color: #ebdbb2 !important;
      }
      .byline.ytmusic-player-bar,
      .byline.ytmusic-player-bar *,
      .subtitle.ytmusic-two-row-item-renderer,
      .subtitle.ytmusic-two-row-item-renderer *,
      .secondary-flex-columns yt-formatted-string,
      .secondary-flex-columns yt-formatted-string *,
      .secondary-flex-columns a {
        color: #a89984 !important;
      }
      ytmusic-chip-cloud-chip-renderer a {
        background: #282828 !important;
        border: 1px solid #3c3836 !important;
        color: #d5c4a1 !important;
      }
      ytmusic-chip-cloud-chip-renderer[is-selected] a {
        background: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        border-color: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        color: #1d2021 !important;
      }
      #primaryProgress.tp-yt-paper-progress,
      #progress-bar #primaryProgress,
      tp-yt-paper-progress #primaryProgress {
        background: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        background-color: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        background-image: none !important;
      }
      .slider-knob-inner.tp-yt-paper-slider {
        background-color: var(--ytmr-gruvbox-accent, #fabd2f) !important;
        border-color: var(--ytmr-gruvbox-accent, #fabd2f) !important;
      }
    `,
    compact: `
      /* Компактный интерфейс */
      html {
        background: transparent !important;
      }
      body,
      ytmusic-app {
        --ytmusic-player-bar-height: 60px !important;
        background: #0f0f12 !important;
      }
      #nav-bar-background.ytmusic-app-layout,
      #guide-wrapper.ytmusic-app,
      #mini-guide-background.ytmusic-app-layout,
      ytmusic-guide-renderer,
      ytmusic-player-bar,
      #player-bar-background.ytmusic-app-layout {
        background: #0f0f12 !important;
      }
      ytmusic-player-bar {
        height: 60px !important;
      }
      ytmusic-guide-entry-renderer {
        height: 40px !important;
      }
      ytmusic-carousel-shelf-renderer {
        margin-bottom: 20px !important;
      }
      ytmusic-two-row-item-renderer .image-wrapper {
        border-radius: 8px !important;
        overflow: hidden !important;
      }
    `,
  };

  const BASE_TRANSPARENT = `
    ytmusic-app-layout,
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
    }
  `;

  const applyCss = (cfg) => {
    const root = document.head || document.documentElement;
    if (!root) return;
    if (!styleEl || !styleEl.isConnected) {
      styleEl =
        styleEl ||
        document.getElementById('ytmr-plg-custom-css') ||
        document.createElement('style');
      styleEl.id = 'ytmr-plg-custom-css';
      if (!styleEl.isConnected) root.appendChild(styleEl);
    }
    const key = cfg.preset === 'glass' ? 'md3' : cfg.preset;
    const presetCss = PRESETS[key] || '';
    const userCss = cfg.css || '';
    styleEl.textContent = `${BASE_TRANSPARENT}\n${presetCss}\n${userCss}`;
    if (styleEl.isConnected) {
      document.getElementById('ytmr-early-theme')?.remove();
    }

    const shadowHost = document.getElementById('ytmr-host');
    if (shadowHost) {
      shadowHost.classList.toggle('ytmr-oled', key === 'oled');
      shadowHost.classList.toggle('ytmr-md3', key === 'md3');
      shadowHost.classList.toggle('ytmr-gruvbox', key === 'gruvbox');
      shadowHost.classList.toggle('ytmr-compact', key === 'compact');
    }
    window.YTMR?.applyAccentColor?.();
  };

  window.YTMR._designModules = window.YTMR._designModules || {};
  window.YTMR._designModules.customCss = {
    start(cfg) {
      applyCss(cfg);
    },
    onConfigChange(cfg) {
      applyCss(cfg);
    },
    stop() {
      styleEl?.remove();
      styleEl = null;
      document.getElementById('ytmr-early-theme')?.remove();
      const shadowHost = document.getElementById('ytmr-host');
      shadowHost?.classList.remove(
        'ytmr-oled',
        'ytmr-md3',
        'ytmr-gruvbox',
        'ytmr-compact',
      );
    },
  };
})();
