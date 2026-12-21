(() => {
  'use strict';

  const STYLE_ID = 'ytmr-clean-home-style';
  const HIDDEN_SHELF_ATTR = 'data-ytmr-extra-shelf';
  const EXPAND_BTN_ID = 'ytmr-show-more-shelves';

  // Core Home shelves kept visible by default (Russian + English)
  const CORE_SHELF_TITLES = [
    'послушать ещё раз',
    'послушать еще раз',
    'listen again',
    'миксы из треков',
    'быстрый выбор',
    'quick picks',
    'альбомы для вас',
    'albums for you',
    'миксы для вас',
    'mixed for you',
  ];

  let observer = null;
  let scanTimer = null;
  let expanded = false;
  let activeCfg = { enabled: true, limitShelves: true, minimalCards: true };

  function ensureStyle() {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }

    const rules = [];

    if (activeCfg.limitShelves) {
      rules.push(`
        ytmusic-browse-response[page-type="MUSIC_PAGE_TYPE_HOME"] [${HIDDEN_SHELF_ATTR}="1"],
        ytmusic-browse-response[browse-id="FEmusic_home"] [${HIDDEN_SHELF_ATTR}="1"],
        ytmusic-section-list-renderer #contents > [${HIDDEN_SHELF_ATTR}="1"] {
          display: none !important;
        }
        /* Hide infinite-scroll spinner when Home is curated/collapsed */
        ytmusic-section-list-renderer #continuations,
        ytmusic-section-list-renderer yt-next-continuation {
          opacity: 0.35;
        }
      `);
    }

    if (activeCfg.minimalCards) {
      rules.push(`
        /* Calm, refined shelf headers */
        ytmusic-browse-response ytmusic-carousel-shelf-basic-header-renderer .title {
          font-size: 22px !important;
          font-weight: 600 !important;
          line-height: 1.25 !important;
          letter-spacing: -0.02em !important;
        }

        ytmusic-browse-response ytmusic-carousel-shelf-renderer {
          margin-top: 28px !important;
          margin-bottom: 12px !important;
        }

        /* Rounded artwork with clean framing */
        ytmusic-two-row-item-renderer .image-wrapper,
        ytmusic-two-row-item-renderer ytmusic-thumbnail-renderer,
        ytmusic-two-row-item-renderer yt-img-shadow {
          border-radius: 12px !important;
          overflow: hidden !important;
        }

        ytmusic-responsive-list-item-renderer ytmusic-thumbnail-renderer,
        ytmusic-responsive-list-item-renderer yt-img-shadow {
          border-radius: 8px !important;
          overflow: hidden !important;
        }

        /* Hide intrusive white persistent Play triangles over album art; reveal smoothly on hover */
        ytmusic-two-row-item-renderer ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #background,
        ytmusic-two-row-item-renderer ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #play-button,
        ytmusic-two-row-item-renderer ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] ytmusic-menu-renderer {
          opacity: 0 !important;
          transition: opacity 0.18s ease !important;
        }

        ytmusic-two-row-item-renderer:hover ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #background,
        ytmusic-two-row-item-renderer:hover ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #play-button,
        ytmusic-two-row-item-renderer:hover ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] ytmusic-menu-renderer,
        ytmusic-two-row-item-renderer:focus-within ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #background,
        ytmusic-two-row-item-renderer:focus-within ytmusic-item-thumbnail-overlay-renderer[display-style="MUSIC_ITEM_THUMBNAIL_OVERLAY_DISPLAY_STYLE_PERSISTENT"] #play-button {
          opacity: 1 !important;
        }

        /* Quieter typography under cards */
        ytmusic-two-row-item-renderer .title {
          font-size: 14px !important;
          font-weight: 500 !important;
          line-height: 1.3 !important;
        }

        ytmusic-two-row-item-renderer .subtitle {
          font-size: 13px !important;
          color: rgba(255, 255, 255, 0.58) !important;
        }

        /* Softer carousel navigation buttons */
        ytmusic-carousel-shelf-renderer .button-group {
          opacity: 0.55 !important;
          transition: opacity 0.18s ease !important;
        }

        ytmusic-carousel-shelf-renderer:hover .button-group {
          opacity: 1 !important;
        }
      `);
    }

    rules.push(`
      #${EXPAND_BTN_ID} {
        display: flex;
        justify-content: center;
        padding: 20px 101px 40px 101px;
        box-sizing: border-box;
      }
      #${EXPAND_BTN_ID} button {
        appearance: none;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.06);
        color: rgba(255, 255, 255, 0.86);
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        padding: 10px 22px;
        border-radius: 999px;
        cursor: pointer;
        transition: background 0.16s ease, border-color 0.16s ease;
      }
      #${EXPAND_BTN_ID} button:hover {
        background: rgba(255, 255, 255, 0.12);
        border-color: rgba(255, 255, 255, 0.24);
      }
    `);

    el.textContent = rules.join('\n');
  }

  function removeStyle() {
    document.getElementById(STYLE_ID)?.remove();
  }

  function clearMarks() {
    document.querySelectorAll(`[${HIDDEN_SHELF_ATTR}]`).forEach((el) => {
      el.removeAttribute(HIDDEN_SHELF_ATTR);
    });
    document.getElementById(EXPAND_BTN_ID)?.remove();
  }

  function getShelfTitle(shelf) {
    const titleEl = shelf.querySelector(
      'ytmusic-carousel-shelf-basic-header-renderer .title, .header .title, h2.title',
    );
    return (titleEl?.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isHomePage() {
    return location.pathname === '/' || location.pathname === '';
  }

  function syncExpandButton(host, hiddenCount) {
    let wrap = document.getElementById(EXPAND_BTN_ID);
    if (!activeCfg.limitShelves || !isHomePage() || hiddenCount === 0 && !expanded) {
      wrap?.remove();
      return;
    }
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = EXPAND_BTN_ID;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        expanded = !expanded;
        scan();
      });
      wrap.appendChild(btn);
      host.appendChild(wrap);
    } else if (wrap.parentElement !== host || host.lastElementChild !== wrap) {
      host.appendChild(wrap);
    }
    const btn = wrap.querySelector('button');
    if (btn) {
      btn.textContent = expanded
        ? 'Скрыть лишние подборки'
        : `Показать ещё подборки (${hiddenCount})`;
    }
  }

  function scan() {
    scanTimer = null;
    if (!isHomePage()) {
      clearMarks();
      return;
    }

    const host =
      document.querySelector('ytmusic-browse-response[page-type="MUSIC_PAGE_TYPE_HOME"] #contents') ||
      document.querySelector('ytmusic-browse-response[browse-id="FEmusic_home"] #contents') ||
      document.querySelector('ytmusic-section-list-renderer #contents');
    if (!host) return;

    const shelves = Array.from(host.children).filter((el) => {
      const tag = el.tagName.toLowerCase();
      return (
        tag === 'ytmusic-carousel-shelf-renderer' ||
        tag === 'ytmusic-music-carousel-shelf-renderer' ||
        tag === 'ytmusic-shelf-renderer'
      );
    });

    if (!activeCfg.limitShelves) {
      shelves.forEach((s) => s.removeAttribute(HIDDEN_SHELF_ATTR));
      document.getElementById(EXPAND_BTN_ID)?.remove();
      return;
    }

    const seenCore = new Set();
    let hiddenCount = 0;

    shelves.forEach((shelf) => {
      // Skip shelves already hidden by hideVideos plugin
      if (shelf.hasAttribute('data-ytmr-video-shelf')) {
        shelf.removeAttribute(HIDDEN_SHELF_ATTR);
        return;
      }

      const title = getShelfTitle(shelf);
      const isCore = CORE_SHELF_TITLES.some((k) => title === k);
      const isDuplicate = isCore && seenCore.has(title);
      if (isCore) seenCore.add(title);

      if (isCore && !isDuplicate) {
        shelf.removeAttribute(HIDDEN_SHELF_ATTR);
      } else {
        hiddenCount += 1;
        if (expanded) {
          shelf.removeAttribute(HIDDEN_SHELF_ATTR);
        } else {
          shelf.setAttribute(HIDDEN_SHELF_ATTR, '1');
        }
      }
    });

    syncExpandButton(host, hiddenCount);
  }

  function scheduleScan() {
    if (scanTimer != null) return;
    scanTimer = setTimeout(scan, 220);
  }

  if (window.YTMR) {
    window.YTMR._designModules = window.YTMR._designModules || {};
    window.YTMR._designModules.cleanHome = {
      start(cfg) {
        activeCfg = Object.assign(
          { enabled: true, limitShelves: true, minimalCards: true },
          cfg || {},
        );
        expanded = false;
        ensureStyle();
        scan();
        if (!observer) {
          observer = new MutationObserver(scheduleScan);
          observer.observe(document.documentElement, { childList: true, subtree: true });
        }
      },
      onConfigChange(cfg) {
        activeCfg = Object.assign(
          { enabled: true, limitShelves: true, minimalCards: true },
          cfg || {},
        );
        ensureStyle();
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
    };
  }
})();
