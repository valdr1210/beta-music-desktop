(function () {
  const { h } = window.YTMR;

  const PROVIDERS = [
    { value: 'auto', label: 'Авто' },
    { value: 'lrclib', label: 'LRCLIB' },
    { value: 'lyricsovh', label: 'Lyrics.ovh' },
    { value: 'ytm', label: 'YouTube Music' },
  ];

  let styleEl = null;
  let hostEl = null;
  let barEl = null;
  let listEl = null;
  let domObs = null;
  let unsubTrack = null;
  let unsubTime = null;

  let lines = [];
  let lineEls = [];
  let activeIdx = -1;
  let activeSource = '';
  let statusMessage = '';
  let fetchToken = 0;
  let attachTimer = null;
  let lastProvider = '';
  let forcedPanelOpen = false;
  let boundPaperTabs = null;

  const LYRICS_TAB_RE = /(?:текст|lyrics)/i;

  const ensureStyles = () => {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'ytmr-plg-synced-lyrics';
    styleEl.textContent = `
      .ytmr-lyrics-active ytmusic-description-shelf-renderer,
      .ytmr-lyrics-active ytmusic-lyrics-renderer,
      .ytmr-lyrics-active ytmusic-message-renderer {
        display: none !important;
      }

      #ytmr-lyrics-box {
        width: 100%;
        box-sizing: border-box;
        padding: 12px 0 64px;
        display: flex;
        flex-direction: column;
        gap: 16px;
        font-family: 'Segoe UI Variable', 'Segoe UI', Roboto, system-ui, sans-serif;
      }

      #ytmr-lyrics-box.ytmr-forced-panel {
        padding: 12px 16px 64px;
        overflow-y: auto;
        height: 100%;
      }

      .ytmr-forced-hidden {
        display: none !important;
      }

      #ytmr-lyrics-box.hidden {
        display: none !important;
      }

      .ytmr-lyrics-bar {
        width: 100%;
        display: flex;
        align-items: center;
        padding-bottom: 10px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }

      .ytmr-prov-group {
        display: flex;
        width: 100%;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 9999px;
        overflow: hidden;
      }

      .ytmr-prov-btn {
        flex: 1;
        height: 30px;
        padding: 0 10px;
        border: none;
        border-left: 1px solid rgba(255, 255, 255, 0.14);
        background: transparent;
        color: #a6a0a8;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.14s ease, color 0.14s ease;
      }

      .ytmr-prov-btn:first-child {
        border-left: none;
      }

      .ytmr-prov-btn:hover {
        background: rgba(255, 255, 255, 0.06);
        color: #e6e1e6;
      }

      .ytmr-prov-btn.on {
        background: color-mix(in srgb, var(--ytmr-accent, #eaddff) 22%, transparent);
        color: #ffffff;
      }

      .ytmr-lyrics-meta {
        font-size: 12px;
        color: #9a949c;
      }

      .ytmr-lyrics-lines {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .ytmr-lyric-line {
        color: rgba(255, 255, 255, 0.42);
        font-weight: 600;
        line-height: 1.45;
        cursor: pointer;
        transition: color 0.18s ease, transform 0.18s ease;
        transform-origin: left center;
        display: flex;
        align-items: baseline;
        gap: 10px;
      }

      .ytmr-lyric-line:hover {
        color: rgba(255, 255, 255, 0.78);
      }

      .ytmr-lyric-line.active {
        color: #ffffff;
        transform: scale(1.02);
      }

      .ytmr-lyric-tc {
        font-size: 11px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: rgba(255, 255, 255, 0.35);
        flex-shrink: 0;
      }

      .ytmr-lyrics-status {
        color: #9a949c;
        font-size: 13px;
        padding: 16px 0;
      }
    `;
    document.head.appendChild(styleEl);
  };

  const formatTc = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const parseLrc = (lrcText) => {
    const out = [];
    const re = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\](.*)/g;
    let m;
    while ((m = re.exec(lrcText)) !== null) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      const text = m[4].trim();
      if (text) out.push({ time: mins * 60 + secs + frac, text });
    }
    return out.sort((a, b) => a.time - b.time);
  };

  const findLyricsTab = () =>
    document.querySelector('ytmusic-player-page ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');

  const findLyricsPaperTab = () => {
    const tabs = document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab');
    for (const t of tabs) {
      if (LYRICS_TAB_RE.test((t.textContent || '').trim())) return t;
    }
    return null;
  };

  const getSidePanelContainer = () =>
    document.querySelector('ytmusic-player-page #tab-renderer') ||
    document.querySelector('ytmusic-player-page .side-panel');

  const ensureHost = () => {
    if (!hostEl) {
      barEl = h('div', { className: 'ytmr-lyrics-bar' });
      listEl = h('div', { className: 'ytmr-lyrics-lines' });
      hostEl = h('div', { id: 'ytmr-lyrics-box' }, barEl, listEl);
    }
  };

  const closeForcedPanel = () => {
    if (!forcedPanelOpen) return;
    forcedPanelOpen = false;
    const container = getSidePanelContainer();
    if (container) {
      container.querySelectorAll('.ytmr-forced-hidden').forEach((el) => {
        el.classList.remove('ytmr-forced-hidden');
      });
    }
    if (hostEl) {
      hostEl.classList.remove('ytmr-forced-panel');
      if (!findLyricsTab()) hostEl.style.display = 'none';
    }
    const pTab = findLyricsPaperTab();
    if (pTab) pTab.classList.remove('iron-selected');
  };

  const openForcedPanel = () => {
    if (!lines.length) return;
    const container = getSidePanelContainer();
    if (!container) return;
    ensureHost();
    forcedPanelOpen = true;
    Array.from(container.children).forEach((child) => {
      if (child !== hostEl && child.tagName?.toLowerCase() !== 'style') {
        child.classList.add('ytmr-forced-hidden');
      }
    });
    if (hostEl.parentElement !== container) {
      container.prepend(hostEl);
    }
    hostEl.classList.add('ytmr-forced-panel');
    hostEl.style.display = '';
    listEl.style.display = 'flex';
    renderBar();
    renderLines();

    const tabs = document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab');
    tabs.forEach((t) => t.classList.toggle('iron-selected', LYRICS_TAB_RE.test((t.textContent || '').trim())));
  };

  const bindPaperTabClicks = () => {
    const tabBar = document.querySelector('ytmusic-player-page tp-yt-paper-tabs');
    if (!tabBar || tabBar === boundPaperTabs) return;
    boundPaperTabs = tabBar;
    tabBar.addEventListener('click', (e) => {
      const clicked = e.target?.closest?.('tp-yt-paper-tab');
      if (!clicked) return;
      const isLyricsBtn = LYRICS_TAB_RE.test((clicked.textContent || '').trim());
      if (isLyricsBtn) {
        if (clicked.getAttribute('data-ytmr-forced') === '1' && lines.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          openForcedPanel();
        }
      } else if (forcedPanelOpen) {
        closeForcedPanel();
      }
    }, true);
  };

  let syncingTab = false;
  let tabObsTimer = 0;

  const syncLyricsTabAvailability = () => {
    if (syncingTab) return;
    syncingTab = true;
    try {
      bindPaperTabClicks();
      const pTab = findLyricsPaperTab();
      if (!pTab) return;

      const hasExternal = lines.length > 0;
      const wasForced = pTab.getAttribute('data-ytmr-forced') === '1';
      const isNativelyDisabled =
        pTab.hasAttribute('disabled') ||
        pTab.getAttribute('aria-disabled') === 'true' ||
        Boolean(pTab.disabled);

      if (hasExternal && (isNativelyDisabled || wasForced)) {
        if (!wasForced) pTab.setAttribute('data-ytmr-forced', '1');
        if (pTab.hasAttribute('disabled')) pTab.removeAttribute('disabled');
        if (pTab.getAttribute('aria-disabled') !== 'false') pTab.setAttribute('aria-disabled', 'false');
        if (pTab.getAttribute('tabindex') !== '0') pTab.setAttribute('tabindex', '0');
        try { if (pTab.disabled) pTab.disabled = false; } catch (_) {}
        if (pTab.style.pointerEvents !== 'auto') pTab.style.pointerEvents = 'auto';
        if (pTab.style.opacity !== '1') pTab.style.opacity = '1';
        if (pTab.style.cursor !== 'pointer') pTab.style.cursor = 'pointer';
      } else if (!hasExternal && wasForced) {
        closeForcedPanel();
        pTab.removeAttribute('data-ytmr-forced');
        if (!pTab.hasAttribute('disabled')) pTab.setAttribute('disabled', '');
        if (pTab.getAttribute('aria-disabled') !== 'true') pTab.setAttribute('aria-disabled', 'true');
        try { if (!pTab.disabled) pTab.disabled = true; } catch (_) {}
        pTab.style.pointerEvents = '';
        pTab.style.opacity = '';
        pTab.style.cursor = '';
      }
    } finally {
      syncingTab = false;
    }
  };

  const renderBar = () => {
    if (!barEl) return;
    barEl.textContent = '';
    const cfg = window.YTMR.getPluginConfig('syncedLyrics');
    const selected = cfg.provider || 'auto';

    barEl.appendChild(
      h(
        'div',
        { className: 'ytmr-prov-group' },
        PROVIDERS.map((p) =>
          h(
            'button',
            {
              className: `ytmr-prov-btn ${selected === p.value ? 'on' : ''}`,
              onClick: () =>
                window.YTMR.updatePluginConfig('syncedLyrics', {
                  provider: p.value,
                }),
            },
            p.label,
          ),
        ),
      ),
    );
  };

  const renderLines = () => {
    if (!listEl) return;
    listEl.textContent = '';
    lineEls = [];
    activeIdx = -1;

    const cfg = window.YTMR.getPluginConfig('syncedLyrics');
    const fontSize = `${cfg.fontSize || 18}px`;
    const showTc = Boolean(cfg.showTimeCodes);

    if (!lines.length) {
      if (statusMessage) {
        listEl.appendChild(h('div', { className: 'ytmr-lyrics-status' }, statusMessage));
      }
      return;
    }

    lines.forEach((item) => {
      const seekToLine = () => {
        const video = window.YTMR.getVideo();
        if (video && item.time >= 0) video.currentTime = item.time;
      };
      const row = h(
        'div',
        {
          className: 'ytmr-lyric-line',
          role: item.time >= 0 ? 'button' : undefined,
          tabindex: item.time >= 0 ? '0' : undefined,
          style: { fontSize },
          onClick: seekToLine,
          onKeydown: (e) => {
            if (item.time >= 0 && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              seekToLine();
            }
          },
        },
        showTc && item.time >= 0
          ? h('span', { className: 'ytmr-lyric-tc' }, formatTc(item.time))
          : null,
        h('span', {}, item.text),
      );
      lineEls.push(row);
      listEl.appendChild(row);
    });
  };

  const mountIntoTab = () => {
    syncLyricsTabAvailability();
    const tab = findLyricsTab();
    if (!tab) {
      document.querySelectorAll('ytmusic-player-page ytmusic-tab-renderer.ytmr-lyrics-active').forEach((el) => {
        el.classList.remove('ytmr-lyrics-active');
      });
      if (forcedPanelOpen && lines.length > 0) {
        openForcedPanel();
      } else {
        closeForcedPanel();
        if (hostEl) hostEl.style.display = 'none';
      }
      return;
    }

    closeForcedPanel();
    const cfg = window.YTMR.getPluginConfig('syncedLyrics');
    const provider = cfg.provider || 'auto';

    ensureHost();
    hostEl.classList.remove('ytmr-forced-panel');
    hostEl.style.display = '';
    if (hostEl.parentElement !== tab) {
      tab.prepend(hostEl);
    }

    const useNative = provider === 'ytm' || (provider === 'auto' && !lines.length && !statusMessage);
    tab.classList.toggle('ytmr-lyrics-active', !useNative);
    listEl.style.display = useNative ? 'none' : 'flex';

    renderBar();
    renderLines();
  };

  const cleanQuery = (track) => ({
    title: (track.title || '')
      .replace(/\s*\((official|lyrics?|audio|video|remaster[^)]*)\)/gi, '')
      .trim(),
    artist: (track.artist || '').split(/[,&]/)[0].trim(),
  });

  const tryLrclib = async (title, artist, duration) => {
    if (duration > 0) {
      const getUrl = new URLSearchParams({
        track_name: title,
        artist_name: artist,
        duration: String(Math.round(duration)),
      });
      const r = await fetch(`https://lrclib.net/api/get?${getUrl.toString()}`);
      if (r.ok) {
        const d = await r.json();
        if (d?.syncedLyrics) return { lines: parseLrc(d.syncedLyrics), source: 'LRCLIB (синхронизировано)' };
        if (d?.plainLyrics) {
          return {
            lines: d.plainLyrics.split('\n').map((s) => s.trim()).filter(Boolean).map((text) => ({ time: -1, text })),
            source: 'LRCLIB',
          };
        }
      }
    }
    const q = new URLSearchParams({ q: `${artist} ${title}`.trim() });
    const res = await fetch(`https://lrclib.net/api/search?${q.toString()}`);
    if (!res.ok) return null;
    const list = await res.json();
    if (!Array.isArray(list) || !list.length) return null;
    const synced = list.find((i) => i.syncedLyrics);
    if (synced?.syncedLyrics) {
      return { lines: parseLrc(synced.syncedLyrics), source: 'LRCLIB (синхронизировано)' };
    }
    const plain = list.find((i) => i.plainLyrics);
    if (plain?.plainLyrics) {
      return {
        lines: plain.plainLyrics.split('\n').map((s) => s.trim()).filter(Boolean).map((text) => ({ time: -1, text })),
        source: 'LRCLIB',
      };
    }
    return null;
  };

  const tryLyricsOvh = async (title, artist) => {
    if (!artist || !title) return null;
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.lyrics) return null;
    return {
      lines: data.lyrics
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => ({ time: -1, text })),
      source: 'Lyrics.ovh',
    };
  };

  const fetchLyrics = async (track) => {
    const cfg = window.YTMR.getPluginConfig('syncedLyrics');
    const provider = cfg.provider || 'auto';
    lastProvider = provider;

    const token = ++fetchToken;
    lines = [];
    activeSource = '';
    statusMessage = '';

    if (provider === 'ytm') {
      activeSource = 'YouTube Music';
      mountIntoTab();
      return;
    }

    if (!track?.title) {
      statusMessage = 'Запустите трек';
      mountIntoTab();
      return;
    }

    statusMessage = 'Поиск текста…';
    mountIntoTab();

    const { title, artist } = cleanQuery(track);

    try {
      if (provider === 'lrclib' || provider === 'auto') {
        const res = await tryLrclib(title, artist, track.duration);
        if (token !== fetchToken) return;
        if (res && res.lines.length) {
          lines = res.lines;
          activeSource = res.source;
          statusMessage = '';
          mountIntoTab();
          return;
        }
      }

      if (provider === 'lyricsovh' || provider === 'auto') {
        const res = await tryLyricsOvh(title, artist);
        if (token !== fetchToken) return;
        if (res && res.lines.length) {
          lines = res.lines;
          activeSource = res.source;
          statusMessage = '';
          mountIntoTab();
          return;
        }
      }
    } catch (_) {}

    if (token !== fetchToken) return;

    if (provider === 'auto') {
      // Fall back to native YouTube Music lyrics tab when external providers have nothing
      lines = [];
      statusMessage = '';
      activeSource = 'YouTube Music (резерв)';
      mountIntoTab();
    } else {
      statusMessage = 'Текст не найден у выбранного провайдера';
      mountIntoTab();
    }
  };

  const syncHighlight = (currentTime) => {
    if (!lines.length || lines[0].time < 0) return;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (currentTime + 0.18 >= lines[i].time) idx = i;
      else break;
    }
    if (idx !== activeIdx) {
      if (lineEls[activeIdx]) lineEls[activeIdx].classList.remove('active');
      activeIdx = idx;
      if (lineEls[activeIdx]) {
        lineEls[activeIdx].classList.add('active');
        const tab = findLyricsTab();
        const layoutOpen = document.querySelector('ytmusic-app-layout')?.getAttribute('player-ui-state') === 'PLAYER_PAGE_OPEN';
        if (layoutOpen && (forcedPanelOpen || (tab && tab.getAttribute('aria-hidden') !== 'true'))) {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
          lineEls[activeIdx].scrollIntoView({
            behavior: reduced ? 'auto' : 'smooth',
            block: 'center',
          });
        }
      }
    }
  };

  window.YTMR.registerPlugin({
    id: 'syncedLyrics',
    name: 'Синхронизированный текст',
    description:
      'Добавляет выбор провайдера (LRCLIB, Lyrics.ovh, YouTube Music) и синхронизацию строк во встроенную вкладку «Текст».',
    defaultConfig: {
      enabled: true,
      provider: 'auto',
      fontSize: 18,
      showTimeCodes: false,
    },
    settings: [
      {
        key: 'provider',
        type: 'select',
        label: 'Провайдер',
        options: PROVIDERS,
      },
      {
        key: 'fontSize',
        type: 'range',
        label: 'Шрифт',
        min: 14,
        max: 26,
        step: 1,
        unit: 'px',
      },
      {
        key: 'showTimeCodes',
        type: 'chip',
        label: 'Показывать таймкоды',
      },
    ],
    start() {
      ensureStyles();
      unsubTrack = window.YTMR.onTrackChange(fetchLyrics);
      unsubTime = window.YTMR.onTimeUpdate(syncHighlight);

      const attachObserver = () => {
        attachTimer = null;
        const page = document.querySelector('ytmusic-player-page');
        if (!page) {
          attachTimer = setTimeout(attachObserver, 500);
          return;
        }
        mountIntoTab();
        domObs = new MutationObserver(() => {
          if (tabObsTimer) return;
          tabObsTimer = setTimeout(() => {
            tabObsTimer = 0;
            syncLyricsTabAvailability();
            const tab = findLyricsTab();
            const isVisible = Boolean(hostEl && hostEl.style.display !== 'none');
            if (!forcedPanelOpen && (Boolean(tab) !== isVisible || (tab && hostEl?.parentElement !== tab))) {
              mountIntoTab();
            }
          }, 150);
        });
        domObs.observe(page, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['page-type'],
        });
      };
      attachObserver();

      if (window.YTMR.track?.title) fetchLyrics(window.YTMR.track);
    },
    onConfigChange(cfg) {
      const nextProvider = cfg?.provider || 'auto';
      if (nextProvider !== lastProvider) {
        if (window.YTMR.track?.title) fetchLyrics(window.YTMR.track);
        else mountIntoTab();
      } else {
        mountIntoTab();
      }
    },
    stop() {
      fetchToken += 1;
      if (attachTimer) {
        clearTimeout(attachTimer);
        attachTimer = null;
      }
      unsubTrack?.();
      unsubTime?.();
      unsubTrack = null;
      unsubTime = null;
      if (tabObsTimer) {
        clearTimeout(tabObsTimer);
        tabObsTimer = 0;
      }
      domObs?.disconnect();
      domObs = null;
      closeForcedPanel();
      const pTab = findLyricsPaperTab();
      if (pTab && pTab.getAttribute('data-ytmr-forced') === '1') {
        pTab.removeAttribute('data-ytmr-forced');
        pTab.setAttribute('disabled', '');
        pTab.setAttribute('aria-disabled', 'true');
        try { pTab.disabled = true; } catch (_) {}
        pTab.style.pointerEvents = '';
        pTab.style.opacity = '';
        pTab.style.cursor = '';
      }
      boundPaperTabs = null;
      findLyricsTab()?.classList.remove('ytmr-lyrics-active');
      hostEl?.remove();
      hostEl = null;
      barEl = null;
      listEl = null;
      styleEl?.remove();
      styleEl = null;
      lines = [];
      lineEls = [];
      activeIdx = -1;
      activeSource = '';
      statusMessage = '';
      lastProvider = '';
    },
  });
})();
