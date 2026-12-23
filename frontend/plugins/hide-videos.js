(() => {
  'use strict';

  const STYLE_ID = 'ytmr-hide-videos-style';
  const ITEM_ATTR = 'data-ytmr-is-video';
  const SHELF_ATTR = 'data-ytmr-video-shelf';

  const VIEW_RE = /\d[\d\s,.]*\s*(?:тыс|млн|млрд|k|m|b)?\.?\s*(?:просмотр(?:ов|а|ы)?|views?)(?![\p{L}\p{N}])/iu;
  const VIDEO_TYPE_RE = /^(?:видео|клип|video|music video)(?:\s*•|$)/i;
  const VIDEO_SHELF_TITLES = [
    'музыкальные видео',
    'рекомендованные видео',
    'рекомендованные музыкальные видео',
    'видеоклипы',
    'видео',
    'клипы',
    'music videos',
    'recommended music videos',
    'recommended videos',
    'videos',
  ];

  let observer = null;
  let scanTimer = null;
  let activeCfg = { enabled: true, hideVideoShelves: true, hideInLists: true };

  function ensureStyle() {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    el.textContent = `
      ytmusic-two-row-item-renderer[aspect-ratio="MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9"],
      ytmusic-two-row-item-renderer[${ITEM_ATTR}="1"],
      ytmusic-responsive-list-item-renderer[${ITEM_ATTR}="1"],
      ytmusic-carousel-shelf-renderer[${SHELF_ATTR}="1"],
      ytmusic-shelf-renderer[${SHELF_ATTR}="1"] {
        display: none !important;
      }
    `;
  }

  function removeStyle() {
    document.getElementById(STYLE_ID)?.remove();
  }

  function clearMarks() {
    document.querySelectorAll(`[${ITEM_ATTR}]`).forEach((el) => el.removeAttribute(ITEM_ATTR));
    document.querySelectorAll(`[${SHELF_ATTR}]`).forEach((el) => el.removeAttribute(SHELF_ATTR));
  }

  function isVideoSubtitle(text) {
    if (!text) return false;
    const t = text.replace(/\s+/g, ' ').trim();
    return VIEW_RE.test(t) || VIDEO_TYPE_RE.test(t);
  }

  function scan() {
    scanTimer = null;

    // 1. Two-row cards (Home carousels, Artist shelves, Explore)
    document.querySelectorAll('ytmusic-two-row-item-renderer').forEach((card) => {
      const ratio = card.getAttribute('aspect-ratio') || '';
      const sub = card.querySelector('.subtitle')?.textContent || '';
      const isVid =
        ratio === 'MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9' ||
        isVideoSubtitle(sub);
      if (isVid) {
        card.setAttribute(ITEM_ATTR, '1');
      } else {
        card.removeAttribute(ITEM_ATTR);
      }
    });

    // 2. List rows (Search, Library, Playlists)
    document.querySelectorAll('ytmusic-responsive-list-item-renderer').forEach((row) => {
      if (!activeCfg.hideInLists) {
        row.removeAttribute(ITEM_ATTR);
        return;
      }
      const cols = row.querySelector('.secondary-flex-columns')?.textContent || '';
      const thumb = row.querySelector('ytmusic-thumbnail-renderer');
      const rect = thumb ? thumb.getBoundingClientRect() : null;
      const isWideThumb = rect && rect.height > 10 && rect.width > rect.height * 1.25;
      const isVid = isWideThumb || isVideoSubtitle(cols);
      if (isVid) {
        row.setAttribute(ITEM_ATTR, '1');
      } else {
        row.removeAttribute(ITEM_ATTR);
      }
    });

    // 3. Video-only shelves
    document
      .querySelectorAll('ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer')
      .forEach((shelf) => {
        if (!activeCfg.hideVideoShelves) {
          shelf.removeAttribute(SHELF_ATTR);
          return;
        }
        const titleEl = shelf.querySelector(
          'ytmusic-carousel-shelf-basic-header-renderer .title, .header .title, h2.title',
        );
        const title = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const isVideoShelf = VIDEO_SHELF_TITLES.some(
          (k) => title === k || (k.length >= 10 && title.includes(k)),
        );
        if (isVideoShelf) {
          shelf.setAttribute(SHELF_ATTR, '1');
        } else {
          shelf.removeAttribute(SHELF_ATTR);
        }
      });
  }

  function scheduleScan() {
    if (scanTimer != null) return;
    scanTimer = setTimeout(scan, 200);
  }

  window.YTMR?.registerPlugin?.({
    id: 'hideVideos',
    name: 'Скрывать видео',
    description:
      'Прячет клипы и видео, оставляя только аудио-треки (Topic), альбомы и плейлисты.',
    defaultConfig: {
      enabled: true,
      hideVideoShelves: true,
      hideInLists: true,
    },
    settings: [
      {
        key: 'hideVideoShelves',
        type: 'toggle',
        label: 'Скрывать полки с видео',
        description: 'Прятать разделы вроде «Музыкальные видео» и «Видеоклипы».',
      },
      {
        key: 'hideInLists',
        type: 'toggle',
        label: 'Скрывать видео в поиске и списках',
        description: 'Прятать строки с просмотрами и широкими видео-обложками.',
      },
    ],
    start(cfg) {
      activeCfg = Object.assign(
        { enabled: true, hideVideoShelves: true, hideInLists: true },
        cfg || {},
      );
      ensureStyle();
      scan();
      if (!observer) {
        observer = new MutationObserver(scheduleScan);
        observer.observe(document.documentElement, { childList: true, subtree: true });
      }
    },
    onConfigChange(cfg) {
      activeCfg = Object.assign(
        { enabled: true, hideVideoShelves: true, hideInLists: true },
        cfg || {},
      );
      scan();
    },
    stop() {
      if (scanTimer != null) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      removeStyle();
      clearMarks();
    },
  });
})();
