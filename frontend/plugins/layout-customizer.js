(function () {
  let styleEl = null;
  let editBar = null;
  let editMode = false;
  let hoveredEl = null;
  let observer = null;
  let hideDebounce = null;

  const EDITABLE_SELECTORS = [
    'ytmusic-cast-button',
    'ytmusic-settings-button',
    'ytmusic-like-button-renderer',
    'ytmusic-search-box',
    'ytmusic-nav-bar yt-icon-button',
    'ytmusic-nav-bar tp-yt-paper-icon-button',
    'ytmusic-player-bar yt-icon-button',
    'ytmusic-player-bar tp-yt-paper-icon-button',
    'ytmusic-guide-section-renderer ytmusic-button-renderer',
    'button.yt-spec-button-shape-next',
    'ytmusic-carousel-shelf-renderer',
    'ytmusic-music-carousel-shelf-renderer',
    'ytmusic-grid-renderer',
    'ytmusic-shelf-renderer',
    'ytmusic-item-section-renderer',
    'ytmusic-chip-cloud-renderer',
    'ytmusic-guide-entry-renderer',
    'ytmusic-guide-section-renderer',
  ];

  const getSectionTitle = (el) => {
    if (!el) return '';
    const aria =
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.querySelector('[aria-label]')?.getAttribute('aria-label');
    if (aria && el.tagName.toLowerCase() !== 'ytmusic-carousel-shelf-renderer') {
      return aria.replace(/\s+/g, ' ').trim();
    }
    const titleEl = el.querySelector(
      'h2, .header .title, yt-formatted-string.title, .title.ytmusic-guide-entry-renderer',
    );
    const text = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text;
    if (el.tagName.toLowerCase() === 'ytmusic-cast-button') return 'Трансляция (Cast)';
    if (el.tagName.toLowerCase() === 'ytmusic-search-box') return 'Поиск';
    if (el.tagName.toLowerCase() === 'ytmusic-settings-button') return 'Настройки YT Music';
    return '';
  };

  const getElementKey = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'ytmusic-cast-button') return 'ytmusic-cast-button';
    if (tag === 'ytmusic-search-box') return 'ytmusic-search-box';
    if (tag === 'ytmusic-settings-button') return 'ytmusic-settings-button';
    const id = el.id;
    if (id && !/^\d+$/.test(id)) return `${tag}#${id}`;
    const aria =
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.querySelector('button[aria-label], [aria-label]')?.getAttribute('aria-label');
    if (aria) return `${tag}:aria:${aria.replace(/\s+/g, ' ').trim()}`;
    const title = getSectionTitle(el);
    if (title) return `${tag}:${title}`;
    const href = el.querySelector('a[href]')?.getAttribute('href');
    if (href) return `${tag}:href:${href}`;
    return `${tag}:idx:${Array.from(el.parentElement?.children || []).indexOf(el)}`;
  };

  const buildPresetCss = (cfg) => {
    const rules = [];

    if (cfg.hideCastButton) {
      rules.push(
        'ytmusic-cast-button, ytmusic-nav-bar ytmusic-cast-button, #cast-button, tp-yt-paper-icon-button[aria-label*="трансл" i], tp-yt-paper-icon-button[aria-label*="cast" i] { display: none !important; }',
      );
    }
    if (cfg.hideChips) {
      rules.push(
        'ytmusic-browse-response ytmusic-chip-cloud-renderer { display: none !important; }',
      );
    }
    if (cfg.hideUpgrade) {
      rules.push(
        'ytmusic-guide-entry-renderer a[href*="upgrade"], ytmusic-guide-entry-renderer:has(a[href*="upgrade"]), ytmusic-guide-entry-renderer a[href*="music_premium"] { display: none !important; }',
      );
    }
    if (cfg.hideNewPlaylist) {
      rules.push(
        'ytmusic-guide-section-renderer ytmusic-button-renderer, #guide-wrapper #new-playlist-button { display: none !important; }',
      );
    }
    if (cfg.hideSidebarPlaylists) {
      rules.push(
        'ytmusic-guide-section-renderer + ytmusic-guide-section-renderer { display: none !important; }',
      );
    }
    if (cfg.hideExplore) {
      rules.push(
        'ytmusic-guide-entry-renderer:has(a[href="/explore"]), ytmusic-pivot-bar-item-renderer:has(a[href="/explore"]) { display: none !important; }',
      );
    }
    if (cfg.hideSamples) {
      rules.push(
        'ytmusic-guide-entry-renderer:has(a[href="/samples"]), ytmusic-pivot-bar-item-renderer:has(a[href="/samples"]) { display: none !important; }',
      );
    }
    if (cfg.hideLibrary) {
      rules.push(
        'ytmusic-guide-entry-renderer:has(a[href="/library"]), ytmusic-pivot-bar-item-renderer:has(a[href="/library"]) { display: none !important; }',
      );
    }
    if (cfg.hideCarousels) {
      rules.push(
        'ytmusic-browse-response ytmusic-carousel-shelf-renderer, ytmusic-browse-response ytmusic-music-carousel-shelf-renderer { display: none !important; }',
      );
    }

    if (editMode) {
      rules.push(`
        .ytmr-layout-hover {
          outline: 2px dashed var(--ytmr-accent, #eaddff) !important;
          outline-offset: -2px !important;
          cursor: crosshair !important;
          position: relative !important;
          transition: outline 0.1s ease !important;
        }
        .ytmr-layout-hover:not(button):not(yt-icon-button):not(tp-yt-paper-icon-button):not(ytmusic-cast-button)::after {
          content: "Клик — скрыть блок";
          position: absolute;
          top: 6px;
          right: 8px;
          z-index: 9999;
          padding: 4px 10px;
          border-radius: 9999px;
          background: var(--ytmr-accent, #eaddff);
          color: #1d1b20;
          font-size: 11px;
          font-weight: 600;
          pointer-events: none;
        }
      `);
    }

    return rules.join('\n');
  };

  const applyDynamicHiding = (cfg) => {
    const hiddenItems = Array.isArray(cfg.hiddenItems) ? cfg.hiddenItems : [];
    const hiddenSet = new Set(hiddenItems);

    const textFilters = [];
    if (cfg.hidePodcasts) textFilters.push(/подкаст|выпуск|podcast|episode/i);
    if (cfg.hideMixes) textFilters.push(/микс|подборк|mix|supermix/i);
    if (cfg.hideQuickPicks) textFilters.push(/быстрый выбор|quick picks/i);
    if (cfg.hideMoods) textFilters.push(/настроени|жанр|mood|genre/i);
    if (cfg.hideMusicVideos) textFilters.push(/клип|видео|music video/i);

    const navTextFilters = [];
    if (cfg.hideExplore) navTextFilters.push(/^(навигатор|explore)$/i);
    if (cfg.hideSamples) navTextFilters.push(/^(сэмплы|samples)$/i);
    if (cfg.hideLibrary) navTextFilters.push(/^(библиотека|library)$/i);
    if (cfg.hideUpgrade) navTextFilters.push(/(обновить|upgrade|premium)/i);

    document.querySelectorAll(EDITABLE_SELECTORS.join(',')).forEach((el) => {
      if (el.closest('#ytmr-host')) return;
      const key = getElementKey(el);
      const title = getSectionTitle(el);
      const isNav = el.tagName.toLowerCase() === 'ytmusic-guide-entry-renderer';

      let shouldHide = hiddenSet.has(key);
      if (!shouldHide && title) {
        const filters = isNav ? navTextFilters : textFilters;
        if (filters.some((re) => re.test(title))) {
          shouldHide = true;
        }
      }

      if (shouldHide) {
        el.style.setProperty('display', 'none', 'important');
        el.dataset.ytmrHidden = '1';
      } else if (el.dataset.ytmrHidden === '1') {
        el.style.removeProperty('display');
        delete el.dataset.ytmrHidden;
      }
    });
  };

  const applyAll = (cfg) => {
    if (!styleEl) {
      styleEl =
        document.getElementById('ytmr-plg-layout-customizer') ||
        document.createElement('style');
      styleEl.id = 'ytmr-plg-layout-customizer';
      if (!styleEl.parentNode) document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPresetCss(cfg);
    applyDynamicHiding(cfg);
  };

  const findEditableTarget = (target) => {
    if (!(target instanceof Element) || target.closest('#ytmr-host') || target.closest('#ytmr-layout-edit-bar')) {
      return null;
    }
    return target.closest(EDITABLE_SELECTORS.join(','));
  };

  const onMouseMove = (e) => {
    if (!editMode) return;
    const target = findEditableTarget(e.target);
    if (hoveredEl && hoveredEl !== target) {
      hoveredEl.classList.remove('ytmr-layout-hover');
    }
    if (target && target !== hoveredEl) {
      target.classList.add('ytmr-layout-hover');
    }
    hoveredEl = target;
  };

  const onClickCapture = (e) => {
    if (!editMode) return;
    const target = findEditableTarget(e.target);
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();

    const key = getElementKey(target);
    const title = getSectionTitle(target) || target.tagName.toLowerCase();
    const cfg = window.YTMR.getPluginConfig('layoutCustomizer');
    const prev = Array.isArray(cfg.hiddenItems) ? cfg.hiddenItems : [];
    if (!prev.includes(key)) {
      window.YTMR.updatePluginConfig('layoutCustomizer', {
        hiddenItems: [...prev, key],
      });
      window.YTMR.toast(`Скрыто: ${title}`);
    }
    target.classList.remove('ytmr-layout-hover');
    hoveredEl = null;
  };

  const onKeyDown = (e) => {
    if (editMode && e.key === 'Escape') {
      setEditMode(false);
    }
  };

  const removeEditBar = () => {
    if (editBar) {
      editBar.remove();
      editBar = null;
    }
  };

  const setEditMode = (next) => {
    editMode = Boolean(next);
    if (hoveredEl) {
      hoveredEl.classList.remove('ytmr-layout-hover');
      hoveredEl = null;
    }

    if (editMode) {
      window.YTMR.closeHub?.();
      document.addEventListener('mousemove', onMouseMove, true);
      document.addEventListener('click', onClickCapture, true);
      document.addEventListener('keydown', onKeyDown, true);

      removeEditBar();
      editBar = document.createElement('div');
      editBar.id = 'ytmr-layout-edit-bar';
      editBar.style.cssText = [
        'position: fixed',
        'top: 44px',
        'left: 50%',
        'transform: translateX(-50%)',
        'z-index: 2147483645',
        'display: flex',
        'align-items: center',
        'gap: 12px',
        'padding: 8px 14px',
        'border-radius: 9999px',
        'background: #1d1b20',
        'border: 1px solid #49454f',
        'color: #e6e1e5',
        'font-family: "Segoe UI", system-ui, sans-serif',
        'font-size: 13px',
        'box-shadow: 0 8px 28px rgba(0,0,0,0.45)',
      ].join(';');

      const label = document.createElement('span');
      label.textContent = 'Режим правки: кликни по любому блоку или кнопке, чтобы скрыть';

      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.textContent = 'Готово';
      doneBtn.style.cssText = [
        'padding: 5px 14px',
        'border-radius: 9999px',
        'border: none',
        'background: var(--ytmr-accent, #eaddff)',
        'color: #1d1b20',
        'font-weight: 600',
        'font-size: 12px',
        'cursor: pointer',
      ].join(';');
      doneBtn.addEventListener('click', () => setEditMode(false));

      editBar.appendChild(label);
      editBar.appendChild(doneBtn);
      document.body.appendChild(editBar);
    } else {
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('keydown', onKeyDown, true);
      removeEditBar();
    }

    const cfg = window.YTMR.getPluginConfig('layoutCustomizer');
    applyAll(cfg);
  };

  window.YTMR.registerPlugin({
    id: 'layoutCustomizer',
    category: 'theme',
    name: 'Настройка разделов и главной',
    description:
      'Скрытие лишних блоков, разделов навигации и интерактивный режим правки страницы.',
    defaultConfig: {
      enabled: true,
      hideExplore: false,
      hideSamples: false,
      hideLibrary: false,
      hideUpgrade: true,
      hideNewPlaylist: false,
      hideCastButton: false,
      hideSidebarPlaylists: false,
      hideChips: false,
      hidePodcasts: false,
      hideMixes: false,
      hideQuickPicks: false,
      hideMoods: false,
      hideMusicVideos: false,
      hideCarousels: false,
      hiddenItems: [],
    },
    settings: [
      {
        type: 'actions',
        label: 'Интерактивная настройка',
        buttons: [
          { id: 'edit', label: 'Выбрать и скрыть блоки' },
          { id: 'reset', label: 'Показать все скрытые' },
        ],
        onAction(actionId) {
          if (actionId === 'edit') {
            setEditMode(true);
          } else if (actionId === 'reset') {
            window.YTMR.updatePluginConfig('layoutCustomizer', {
              hiddenItems: [],
            });
            window.YTMR.toast('Все пользовательские блоки возвращены');
          }
        },
      },
      { key: 'hideExplore', type: 'toggle', label: 'Скрыть «Навигатор»' },
      { key: 'hideSamples', type: 'toggle', label: 'Скрыть «Сэмплы»' },
      { key: 'hideLibrary', type: 'toggle', label: 'Скрыть «Библиотеку»' },
      { key: 'hideUpgrade', type: 'toggle', label: 'Скрыть «Обновить / Premium»' },
      { key: 'hideCastButton', type: 'toggle', label: 'Скрыть кнопку «Трансляция» (Cast)' },
      { key: 'hideNewPlaylist', type: 'toggle', label: 'Скрыть кнопку «+ Новый»' },
      { key: 'hideSidebarPlaylists', type: 'toggle', label: 'Скрыть плейлисты в сайдбаре' },
      { key: 'hideChips', type: 'toggle', label: 'Скрыть фильтры жанров сверху' },
      { key: 'hideQuickPicks', type: 'toggle', label: 'Скрыть «Быстрый выбор»' },
      { key: 'hidePodcasts', type: 'toggle', label: 'Скрыть подкасты и выпуски' },
      { key: 'hideMixes', type: 'toggle', label: 'Скрыть миксы и подборки' },
      { key: 'hideMoods', type: 'toggle', label: 'Скрыть «Настроения и жанры»' },
      { key: 'hideMusicVideos', type: 'toggle', label: 'Скрыть клипы и видео' },
      { key: 'hideCarousels', type: 'toggle', label: 'Скрыть все карусели на главной' },
      {
        type: 'custom',
        label: 'Скрытые вручную',
        render(h, cfg, pluginId) {
          const items = Array.isArray(cfg.hiddenItems) ? cfg.hiddenItems : [];
          if (items.length === 0) return null;
          return h(
            'div',
            { className: 'control-block' },
            h(
              'div',
              { className: 'control-block-head' },
              h('span', {}, `Скрытые вручную (${items.length})`),
            ),
            h(
              'div',
              { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
              items.map((key) => {
                const label = key.includes(':')
                  ? key.split(':').slice(1).join(':')
                  : key;
                return h(
                  'button',
                  {
                    className: 'm3-tonal-btn sm',
                    title: 'Нажмите, чтобы вернуть блок',
                    onClick: () => {
                      const next = items.filter((k) => k !== key);
                      window.YTMR.updatePluginConfig(pluginId, {
                        hiddenItems: next,
                      });
                    },
                  },
                  `${label.slice(0, 28)} ×`,
                );
              }),
            ),
          );
        },
      },
    ],
    start(cfg) {
      applyAll(cfg);
      if (observer) observer.disconnect();
      observer = new MutationObserver(() => {
        if (hideDebounce) return;
        hideDebounce = setTimeout(() => {
          hideDebounce = null;
          applyDynamicHiding(window.YTMR.getPluginConfig('layoutCustomizer'));
        }, 180);
      });
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    },
    onConfigChange(cfg) {
      applyAll(cfg);
    },
    stop() {
      setEditMode(false);
      if (hideDebounce) {
        clearTimeout(hideDebounce);
        hideDebounce = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      styleEl?.remove();
      styleEl = null;
      document.querySelectorAll('[data-ytmr-hidden="1"]').forEach((el) => {
        el.style.removeProperty('display');
        delete el.dataset.ytmrHidden;
      });
    },
  });
})();
