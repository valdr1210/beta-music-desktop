(() => {
  'use strict';

  const CARD_ID = 'ytmr-your-mix-card';
  let mountTimer = null;
  let rafId = null;
  let observer = null;
  let isVisible = true;

  function parseHexToRgb(str, fallback) {
    if (!str) return fallback;
    const s = str.trim();
    if (s.startsWith('#')) {
      const hex = s.slice(1);
      if (hex.length === 3) {
        return [
          parseInt(hex[0] + hex[0], 16) / 255,
          parseInt(hex[1] + hex[1], 16) / 255,
          parseInt(hex[2] + hex[2], 16) / 255,
        ];
      }
      if (hex.length >= 6) {
        return [
          parseInt(hex.slice(0, 2), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255,
        ];
      }
    }
    const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) {
      return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
    }
    return fallback;
  }

  function rgbToHsv(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [h, max === 0 ? 0 : d / max, max];
  }

  function hsvToRgb(h, s, v) {
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    switch (i % 6) {
      case 0: return [v, t, p];
      case 1: return [q, v, p];
      case 2: return [p, v, t];
      case 3: return [p, q, v];
      case 4: return [t, p, v];
      default: return [v, p, q];
    }
  }

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const accentRaw =
      cs.getPropertyValue('--ytmr-accent') ||
      cs.getPropertyValue('--md-sys-color-primary') ||
      '#eaddff';
    const primary = parseHexToRgb(accentRaw, [0.91, 0.86, 1.0]);
    const [h, s] = rgbToHsv(primary[0], primary[1], primary[2]);
    const sat = Math.max(s, 0.56);
    const c1 = hsvToRgb(h, Math.min(1, sat * 0.9), 0.14);
    const c2 = hsvToRgb(h, Math.min(1, sat * 1.05), 0.54);
    const c3 = hsvToRgb((h + 0.04) % 1, Math.min(1, sat * 0.92), 0.72);
    const c4 = primary;
    return { c1, c2, c3, c4 };
  }

  function stopAnim() {
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function removeCard() {
    stopAnim();
    document.getElementById(CARD_ID)?.remove();
  }

  function trMix(key, fallback) {
    return window.YTMR_I18N?.t?.(key) || fallback;
  }

  function syncCardText(card) {
    const label = trMix('yourMixTitle', 'Ваш микс');
    card.setAttribute('aria-label', label);
    const titleEl = card.querySelector('[data-ytmr-mix-title="1"]');
    if (titleEl && titleEl.textContent !== label) {
      titleEl.textContent = label;
    }
  }

  const RECENT_SEEDS_KEY = 'ytmr_mix_recent_seeds_v3';
  const RECENT_ARTISTS_KEY = 'ytmr_mix_recent_artists_v3';
  const RECENT_TRACKS_KEY = 'ytmr_mix_recent_tracks_v3';

  function loadJsonList(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function rememberValue(key, val, limit) {
    if (!val) return;
    try {
      const list = loadJsonList(key).filter((id) => id !== val);
      list.unshift(val);
      localStorage.setItem(key, JSON.stringify(list.slice(0, limit)));
    } catch (_) {}
  }

  function extractVideoId(href) {
    if (!href) return '';
    const m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function getShelfTitleFor(el) {
    const shelf = el.closest('ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer');
    if (!shelf) return '';
    const titleEl = shelf.querySelector(
      'ytmusic-carousel-shelf-basic-header-renderer .title, .header .title, h2.title',
    );
    return (titleEl?.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isListenAgainShelf(title) {
    return (
      title === 'послушать ещё раз' ||
      title === 'послушать еще раз' ||
      title === 'listen again'
    );
  }

  function isDiscoveryShelf(title) {
    return (
      title.includes('микс') ||
      title.includes('mix') ||
      title.includes('давно не слушали') ||
      title.includes('forgotten') ||
      title.includes('кавер') ||
      title.includes('ремикс') ||
      title.includes('похожи') ||
      title.includes('discover') ||
      title.includes('альбом') ||
      title.includes('album')
    );
  }

  function extractArtistKey(subtitle) {
    if (!subtitle) return '';
    const clean = subtitle
      .replace(/\b(композиция|song|альбом|album|видео|video|микс|mix)\b/gi, '')
      .split('•')
      .map((s) => s.trim())
      .find((s) => s.length > 0);
    return (clean || '').toLowerCase();
  }

  function collectMixSeeds() {
    const seeds = [];
    const seen = new Set();

    document.querySelectorAll('ytmusic-two-row-item-renderer').forEach((card) => {
      if (card.hasAttribute('data-ytmr-is-video')) return;
      if (card.getAttribute('aspect-ratio') === 'MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9') return;
      const link = card.querySelector('a[href*="watch?v="]');
      if (!link) return;
      const vid = extractVideoId(link.getAttribute('href') || '');
      if (!vid || seen.has(vid)) return;
      seen.add(vid);
      const title = (
        card.querySelector('.title')?.textContent ||
        link.getAttribute('title') ||
        ''
      ).trim();
      const subtitle = (card.querySelector('.subtitle')?.textContent || '').trim();
      const shelfTitle = getShelfTitleFor(card);
      let weight = 1.6;
      if (isListenAgainShelf(shelfTitle)) {
        weight = 0.7;
      } else if (isDiscoveryShelf(shelfTitle)) {
        weight = 3.0;
      } else if (/композиция|song/i.test(subtitle)) {
        weight = 2.0;
      }
      seeds.push({
        videoId: vid,
        title,
        artistKey: extractArtistKey(subtitle),
        link,
        weight,
        isDiscovery: !isListenAgainShelf(shelfTitle),
      });
    });

    document.querySelectorAll('ytmusic-responsive-list-item-renderer').forEach((row) => {
      if (row.hasAttribute('data-ytmr-is-video')) return;
      const link = row.querySelector('a[href*="watch?v="]');
      if (!link) return;
      const vid = extractVideoId(link.getAttribute('href') || '');
      if (!vid || seen.has(vid)) return;
      seen.add(vid);
      const title = (
        row.querySelector('.title')?.textContent ||
        link.getAttribute('title') ||
        ''
      ).trim();
      const subtitle = (row.querySelector('.secondary-flex-columns')?.textContent || '').trim();
      const shelfTitle = getShelfTitleFor(row);
      seeds.push({
        videoId: vid,
        title,
        artistKey: extractArtistKey(subtitle),
        link,
        weight: isDiscoveryShelf(shelfTitle) ? 3.2 : 2.2,
        isDiscovery: true,
      });
    });

    return seeds;
  }

  function findFallbackMixLink() {
    const links = Array.from(document.querySelectorAll('a[href*="playlist?list=RDTMAK5uy_"]'));
    return links[Math.floor(Math.random() * links.length)] || null;
  }

  // ---- Multi-Seed Better Music Mix Engine (v1.1.0) ----
  const mixState = {
    active: false,
    queue: [],
    index: -1,
    allSeeds: [],
    usedSeedIds: new Set(),
    refilling: false,
    lastAdvanceAt: 0,
    boundVideo: null,
    boundNextBtn: null,
  };

  function getCookieValue(name) {
    const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    return m ? m[1] : '';
  }

  async function buildSapisidAuth() {
    const sapisid = getCookieValue('SAPISID') || getCookieValue('__Secure-3PAPISID');
    if (!sapisid || !window.crypto?.subtle) return '';
    try {
      const ts = Math.floor(Date.now() / 1000);
      const origin = location.origin;
      const input = new TextEncoder().encode(`${ts} ${sapisid} ${origin}`);
      const digest = await window.crypto.subtle.digest('SHA-1', input);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `SAPISIDHASH ${ts}_${hex}`;
    } catch (_) {
      return '';
    }
  }

  function extractRelatedFromNext(root, seedVideoId) {
    const out = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i]);
        return;
      }
      const p = node.playlistPanelVideoRenderer;
      if (p && p.videoId && p.videoId !== seedVideoId && !seen.has(p.videoId)) {
        seen.add(p.videoId);
        const title = (p.title?.runs?.map((r) => r.text).join('') || p.title?.simpleText || '').trim();
        const byline = (p.shortBylineText?.runs?.map((r) => r.text).join('') || '').trim();
        out.push({
          videoId: p.videoId,
          title,
          artistKey: extractArtistKey(byline),
        });
      }
      const vals = Object.values(node);
      for (let i = 0; i < vals.length; i++) walk(vals[i]);
    };
    walk(root);
    return out;
  }

  async function fetchSeedRelated(seedVideoId) {
    try {
      const ytcfg = window.ytcfg;
      const hl = ytcfg?.get?.('HL') || 'ru';
      const gl = ytcfg?.get?.('GL') || 'RU';
      const ver = ytcfg?.get?.('INNERTUBE_CLIENT_VERSION') || '1.20250101.01.00';
      const apiKey = ytcfg?.get?.('INNERTUBE_API_KEY') || '';
      const auth = await buildSapisidAuth();
      const headers = { 'Content-Type': 'application/json' };
      if (auth) headers.Authorization = auth;
      const url = apiKey
        ? `/youtubei/v1/next?key=${encodeURIComponent(apiKey)}&prettyPrint=false`
        : '/youtubei/v1/next?prettyPrint=false';
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: ver,
              hl,
              gl,
            },
          },
          videoId: seedVideoId,
          playlistId: `RDAMVM${seedVideoId}`,
          isAudioOnly: true,
          enablePersistentPlaylistPanel: true,
        }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return extractRelatedFromNext(data, seedVideoId);
    } catch (_) {
      return [];
    }
  }

  function pickDiverseSeeds(pool, count, excludeIds) {
    const recent = new Set(loadJsonList(RECENT_SEEDS_KEY));
    const recentArtists = new Set(loadJsonList(RECENT_ARTISTS_KEY));
    const scored = pool
      .filter((s) => s.videoId && !excludeIds.has(s.videoId))
      .map((item) => ({
        item,
        score:
          item.weight +
          (recent.has(item.videoId) ? -3.5 : 0) +
          (item.artistKey && recentArtists.has(item.artistKey) ? -2.0 : 0) +
          Math.random() * 2.6,
      }))
      .sort((a, b) => b.score - a.score);

    const chosen = [];
    const usedArtists = new Set();
    for (const { item } of scored) {
      if (chosen.length >= count) break;
      if (item.artistKey && usedArtists.has(item.artistKey)) continue;
      chosen.push(item);
      if (item.artistKey) usedArtists.add(item.artistKey);
    }
    if (chosen.length < count) {
      const chosenIds = new Set(chosen.map((c) => c.videoId));
      for (const { item } of scored) {
        if (chosen.length >= count) break;
        if (!chosenIds.has(item.videoId)) {
          chosen.push(item);
          chosenIds.add(item.videoId);
        }
      }
    }
    return chosen;
  }

  function interleaveMultiSeedBuckets(buckets, existingIds, recentIds) {
    const merged = [];
    const seen = new Set(existingIds);
    const artistCounts = new Map();
    const lastArtists = [];

    const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
    const flat = [];
    for (let i = 0; i < maxLen; i++) {
      for (let b = 0; b < buckets.length; b++) {
        const tr = buckets[b][i];
        if (!tr || !tr.videoId || seen.has(tr.videoId)) continue;
        if (recentIds.has(tr.videoId)) continue;
        seen.add(tr.videoId);
        flat.push(tr);
      }
    }

    const remaining = flat.slice();
    while (remaining.length > 0) {
      let pickIdx = remaining.findIndex((tr) => {
        if (!tr.artistKey) return true;
        if ((artistCounts.get(tr.artistKey) || 0) >= 3) return false;
        return !lastArtists.includes(tr.artistKey);
      });
      if (pickIdx === -1) {
        pickIdx = remaining.findIndex((tr) => !tr.artistKey || (artistCounts.get(tr.artistKey) || 0) < 3);
      }
      if (pickIdx === -1) break;
      const picked = remaining.splice(pickIdx, 1)[0];
      merged.push(picked);
      if (picked.artistKey) {
        artistCounts.set(picked.artistKey, (artistCounts.get(picked.artistKey) || 0) + 1);
        lastArtists.push(picked.artistKey);
        if (lastArtists.length > 3) lastArtists.shift();
      }
    }
    return merged;
  }

  function navigateToWatchTrack(videoId) {
    if (!videoId) return;
    window.YTMR?._markUnobtrusivePlay?.();
    const a = document.createElement('a');
    a.className = 'yt-simple-endpoint';
    a.href = `/watch?v=${encodeURIComponent(videoId)}`;
    a.style.display = 'none';
    const host = document.querySelector('ytmusic-app') || document.body;
    host.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 50);
  }

  async function refillMixQueueIfNeeded() {
    if (!mixState.active || mixState.refilling) return;
    const remaining = mixState.queue.length - 1 - mixState.index;
    if (remaining >= 4) return;
    mixState.refilling = true;
    try {
      const freshSeeds = pickDiverseSeeds(mixState.allSeeds, 2, mixState.usedSeedIds);
      if (!freshSeeds.length) return;
      freshSeeds.forEach((s) => {
        mixState.usedSeedIds.add(s.videoId);
        rememberValue(RECENT_SEEDS_KEY, s.videoId, 40);
      });
      const results = await Promise.allSettled(freshSeeds.map((s) => fetchSeedRelated(s.videoId)));
      const buckets = results
        .filter((r) => r.status === 'fulfilled' && r.value.length > 0)
        .map((r) => r.value);
      if (buckets.length === 0) return;
      const existing = new Set(mixState.queue.map((t) => t.videoId));
      const recent = new Set(loadJsonList(RECENT_TRACKS_KEY));
      const extra = interleaveMultiSeedBuckets(buckets, existing, recent);
      if (extra.length > 0) {
        mixState.queue.push(...extra);
      }
    } finally {
      mixState.refilling = false;
    }
  }

  function advanceMixTrack() {
    if (!mixState.active || mixState.queue.length === 0) return false;
    const now = Date.now();
    if (now - mixState.lastAdvanceAt < 900) return true;
    mixState.lastAdvanceAt = now;
    if (mixState.index + 1 >= mixState.queue.length) {
      refillMixQueueIfNeeded();
      return false;
    }
    mixState.index += 1;
    const next = mixState.queue[mixState.index];
    rememberValue(RECENT_TRACKS_KEY, next.videoId, 60);
    rememberValue(RECENT_ARTISTS_KEY, next.artistKey, 8);
    navigateToWatchTrack(next.videoId);
    refillMixQueueIfNeeded();
    return true;
  }

  function bindMixPlaybackHooks() {
    const v = window.YTMR?.getVideo?.() || document.querySelector('video');
    if (v && mixState.boundVideo !== v) {
      mixState.boundVideo = v;
      v.addEventListener('ended', () => {
        if (mixState.active) advanceMixTrack();
      });
    }
    const nextBtn = document.querySelector('ytmusic-player-bar .next-button');
    if (nextBtn && mixState.boundNextBtn !== nextBtn) {
      mixState.boundNextBtn = nextBtn;
      nextBtn.addEventListener(
        'click',
        (e) => {
          if (!mixState.active || mixState.queue.length <= 1) return;
          e.preventDefault();
          e.stopPropagation();
          advanceMixTrack();
        },
        true,
      );
    }
  }

  const PLAY_SVG =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  const PAUSE_SVG =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';

  let isPlayingState = false;
  let mixStarted = false;
  let stateTimer = null;

  function isVideoPlaying() {
    const v = window.YTMR?.getVideo?.() || document.querySelector('video');
    return Boolean(v && !v.paused && !v.ended);
  }

  function syncCardPlayIcon(card) {
    if (!card) return;
    const playing = isVideoPlaying();
    isPlayingState = playing;
    const btn = card.querySelector('[data-ytmr-mix-play="1"]');
    if (btn) {
      const target = playing ? PAUSE_SVG : PLAY_SVG;
      if (btn.getAttribute('data-state') !== (playing ? 'pause' : 'play')) {
        btn.setAttribute('data-state', playing ? 'pause' : 'play');
        btn.innerHTML = target;
      }
    }
  }

  async function startSmartMix() {
    const v = window.YTMR?.getVideo?.() || document.querySelector('video');
    if (isVideoPlaying()) {
      window.YTMR?.playerCommand?.('pause') ?? v?.pause?.();
      syncCardPlayIcon(document.getElementById(CARD_ID));
      return;
    }
    if (mixStarted && v && v.src) {
      window.YTMR?.playerCommand?.('play') ?? v.play?.().catch?.(() => {});
      syncCardPlayIcon(document.getElementById(CARD_ID));
      return;
    }

    const pool = collectMixSeeds();
    if (pool.length === 0) {
      const fallback = findFallbackMixLink();
      if (fallback) {
        mixStarted = true;
        window.YTMR?._markUnobtrusivePlay?.();
        fallback.click();
        setTimeout(() => syncCardPlayIcon(document.getElementById(CARD_ID)), 300);
      }
      return;
    }

    const seeds = pickDiverseSeeds(pool, 4, new Set());
    const starter = seeds[0];
    mixState.active = true;
    mixState.allSeeds = pool;
    mixState.usedSeedIds = new Set(seeds.map((s) => s.videoId));
    mixState.queue = [starter];
    mixState.index = 0;
    mixStarted = true;

    seeds.forEach((s) => rememberValue(RECENT_SEEDS_KEY, s.videoId, 40));
    rememberValue(RECENT_TRACKS_KEY, starter.videoId, 60);
    rememberValue(RECENT_ARTISTS_KEY, starter.artistKey, 8);

    navigateToWatchTrack(starter.videoId);
    bindMixPlaybackHooks();
    setTimeout(() => {
      syncCardPlayIcon(document.getElementById(CARD_ID));
      bindMixPlaybackHooks();
    }, 350);

    const results = await Promise.allSettled(seeds.map((s) => fetchSeedRelated(s.videoId)));
    const buckets = results
      .filter((r) => r.status === 'fulfilled' && r.value.length > 0)
      .map((r) => r.value);

    const existing = new Set(mixState.queue.map((t) => t.videoId));
    const recent = new Set(loadJsonList(RECENT_TRACKS_KEY));
    if (buckets.length > 0) {
      mixState.queue.push(...interleaveMultiSeedBuckets(buckets, existing, recent));
    } else {
      const fallbackBucket = seeds.slice(1).concat(pool.filter((p) => !existing.has(p.videoId)));
      mixState.queue.push(...interleaveMultiSeedBuckets([fallbackBucket], existing, recent));
    }
  }

  function buildCard() {
    const label = trMix('yourMixTitle', 'Ваш микс');
    const card = document.createElement('section');
    card.id = CARD_ID;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', label);
    card.style.cssText = [
      'position: relative',
      'width: auto',
      'height: 310px',
      'margin: 20px 101px 28px 101px',
      'border-radius: 24px',
      'overflow: hidden',
      'background: #141217',
      'border: 1px solid rgba(255,255,255,0.12)',
      'display: flex',
      'flex-direction: column',
      'align-items: center',
      'justify-content: center',
      'gap: 16px',
      'text-align: center',
      'cursor: pointer',
      'user-select: none',
      'box-sizing: border-box',
      'z-index: 0',
    ].join(';');

    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
    card.appendChild(canvas);

    const vignette = document.createElement('div');
    vignette.style.cssText =
      'position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 50%, rgba(20,18,23,0.06) 0%, rgba(20,18,23,0.34) 100%);';
    card.appendChild(vignette);

    const title = document.createElement('div');
    title.setAttribute('data-ytmr-mix-title', '1');
    title.textContent = label;
    title.style.cssText =
      'position:relative;z-index:1;font-size:38px;font-weight:700;letter-spacing:-0.02em;color:#f4f0fa;line-height:1.1;';
    card.appendChild(title);

    const playBtn = document.createElement('div');
    playBtn.style.cssText = [
      'position: relative',
      'z-index: 1',
      'width: 56px',
      'height: 56px',
      'border-radius: 50%',
      'background: var(--ytmr-accent, #eaddff)',
      'color: #141218',
      'display: flex',
      'align-items: center',
      'justify-content: center',
      'transition: transform 0.16s ease',
    ].join(';');
    playBtn.setAttribute('data-ytmr-mix-play', '1');
    playBtn.setAttribute('data-state', 'play');
    playBtn.innerHTML = PLAY_SVG;
    card.appendChild(playBtn);
    syncCardPlayIcon(card);

    card.addEventListener('pointerenter', () => {
      playBtn.style.transform = 'scale(1.06)';
    });
    card.addEventListener('pointerleave', () => {
      playBtn.style.transform = 'scale(1)';
    });

    const onActivate = () => {
      startSmartMix();
    };
    card.addEventListener('click', onActivate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    });

    startShader(card, canvas);
    return card;
  }

  function startShader(card, canvas) {
    const gl = canvas.getContext('webgl');
    if (!gl) return;

    const vsSource = `
      attribute vec2 position;
      void main() { gl_Position = vec4(position, 0.0, 1.0); }
    `;
    const fsSource = `
      precision highp float;
      uniform float u_time;
      uniform vec2 u_resolution;
      uniform vec2 u_mouse;
      uniform vec3 u_col1;
      uniform vec3 u_col2;
      uniform vec3 u_col3;
      uniform vec3 u_col4;

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        float aspect = u_resolution.x / max(u_resolution.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

        vec2 mouse = (u_mouse - 0.5) * vec2(aspect, 1.0);
        float dist = length(p - mouse);
        p += (p - mouse) * exp(-dist * 3.0) * 0.22;

        float t = u_time;
        for (float i = 1.0; i < 5.0; i++) {
          p.x += 0.35 / i * sin(i * 2.4 * p.y + t + cos(t * 0.5 + i));
          p.y += 0.35 / i * cos(i * 2.4 * p.x + t + sin(t * 0.5 + i));
        }

        float m1 = 0.5 + 0.5 * sin(p.x * 2.2 + t * 0.8);
        float m2 = 0.5 + 0.5 * cos(p.y * 2.2 - t * 0.6);
        float m3 = 0.5 + 0.5 * sin((p.x + p.y) * 1.8 + t);

        vec3 color = mix(u_col1, u_col2, m1);
        color = mix(color, u_col3, m2 * 0.65);
        color = mix(color, u_col4, pow(m3, 3.0) * 0.45);

        float vignette = 1.0 - smoothstep(0.35, 1.25, length(uv - 0.5));
        color *= mix(0.68, 1.02, vignette);

        gl_FragColor = vec4(color, 1.0);
      }
    `;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(program);
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const pos = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    const u = {
      time: gl.getUniformLocation(program, 'u_time'),
      res: gl.getUniformLocation(program, 'u_resolution'),
      mouse: gl.getUniformLocation(program, 'u_mouse'),
      c1: gl.getUniformLocation(program, 'u_col1'),
      c2: gl.getUniformLocation(program, 'u_col2'),
      c3: gl.getUniformLocation(program, 'u_col3'),
      c4: gl.getUniformLocation(program, 'u_col4'),
    };

    const target = { x: 0.5, y: 0.5 };
    const current = { x: 0.5, y: 0.5 };
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      target.x = (e.clientX - rect.left) / Math.max(rect.width, 1);
      target.y = 1.0 - (e.clientY - rect.top) / Math.max(rect.height, 1);
    });
    card.addEventListener('pointerleave', () => {
      target.x = 0.5;
      target.y = 0.5;
    });

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver((entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      });
      observer.observe(card);
    }

    let cachedCols = getThemeColors();
    let lastColorCheck = 0;

    const render = (now) => {
      if (!document.body.contains(card)) {
        stopAnim();
        return;
      }
      if (isVisible && !document.hidden) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
        current.x += (target.x - current.x) * 0.06;
        current.y += (target.y - current.y) * 0.06;

        if (now - lastColorCheck > 500) {
          lastColorCheck = now;
          cachedCols = getThemeColors();
        }
        const cols = cachedCols;
        gl.uniform1f(u.time, now * 0.001 * 0.45);
        gl.uniform2f(u.res, w, h);
        gl.uniform2f(u.mouse, current.x, current.y);
        gl.uniform3fv(u.c1, cols.c1);
        gl.uniform3fv(u.c2, cols.c2);
        gl.uniform3fv(u.c3, cols.c3);
        gl.uniform3fv(u.c4, cols.c4);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
  }

  function syncCardMargins(card) {
    const host = card.parentElement;
    if (!host) return;
    const sample = host.querySelector('ytmusic-carousel-shelf-renderer, ytmusic-music-carousel-shelf-renderer');
    if (!sample) return;
    const hostRect = host.getBoundingClientRect();
    const items = sample.querySelector('#items');
    if (items) {
      const iRect = items.getBoundingClientRect();
      const leftGap = Math.max(0, Math.round(iRect.left - hostRect.left));
      const rightGap = Math.max(0, Math.round(hostRect.right - iRect.right));
      card.style.marginLeft = `${leftGap}px`;
      card.style.marginRight = `${rightGap}px`;
      return;
    }
    const header = sample.querySelector('.header, ytmusic-carousel-shelf-basic-header-renderer');
    const refRect = header ? header.getBoundingClientRect() : sample.getBoundingClientRect();
    const gap = Math.max(0, Math.round(refRect.left - hostRect.left));
    card.style.marginLeft = `${gap}px`;
    card.style.marginRight = `${gap}px`;
  }

  function hideListenAgainUserHeader() {
    const headers = document.querySelectorAll('ytmusic-carousel-shelf-basic-header-renderer');
    headers.forEach((hdr) => {
      const titleEl = hdr.querySelector('.title');
      const title = (titleEl?.textContent || '').trim().toLowerCase();
      if (title === 'послушать ещё раз' || title === 'послушать еще раз' || title === 'listen again') {
        hdr.setAttribute('data-ytmr-hide-user', '1');
      }
    });
  }

  function ensureCard() {
    const isHome = location.pathname === '/' || location.pathname === '';
    const existing = document.getElementById(CARD_ID);
    if (!isHome) {
      if (existing) removeCard();
      return;
    }
    hideListenAgainUserHeader();
    if (existing) {
      syncCardText(existing);
      syncCardPlayIcon(existing);
      syncCardMargins(existing);
      return;
    }

    const host =
      document.querySelector('ytmusic-browse-response[page-type="MUSIC_PAGE_TYPE_HOME"] #contents') ||
      document.querySelector('ytmusic-section-list-renderer #contents');
    if (!host) return;
    const card = buildCard();
    host.prepend(card);
    syncCardMargins(card);
  }

  if (window.YTMR) {
    window.YTMR._designModules = window.YTMR._designModules || {};
    window.YTMR._designModules.yourMix = {
      start() {
        if (mountTimer) clearInterval(mountTimer);
        if (stateTimer) clearInterval(stateTimer);
        ensureCard();
        mountTimer = setInterval(ensureCard, 1200);
        stateTimer = setInterval(() => {
          syncCardPlayIcon(document.getElementById(CARD_ID));
          bindMixPlaybackHooks();
        }, 350);
      },
      stop() {
        if (mountTimer) {
          clearInterval(mountTimer);
          mountTimer = null;
        }
        if (stateTimer) {
          clearInterval(stateTimer);
          stateTimer = null;
        }
        removeCard();
      },
    };
  }
})();
