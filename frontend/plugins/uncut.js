(function () {
  if (!window.YTMR) return;

  const INDEX_URL = 'https://raw.githubusercontent.com/valdr1210/beta-bd/refs/heads/main/index.json';
  const BETA_BD_URL = 'https://raw.githubusercontent.com/valdr1210/beta-bd/refs/heads/main/BetaBD.json';
  const ALLOWED_HOSTS = new Set(['raw.githubusercontent.com']);
  const MAX_INDEX_BYTES = 8 * 1024 * 1024;
  const MAX_AUDIO_BYTES = 35 * 1024 * 1024;
  const INDEX_TIMEOUT_MS = 10000;
  const AUDIO_TIMEOUT_MS = 25000;

  let pluginActive = false;
  let indexEntries = Object.create(null);
  let sortedEntries = Object.create(null);
  let titleEntries = Object.create(null);
  let indexCount = 0;
  let activeKey = '';
  let activeBlobUrl = '';
  let altReady = false;
  let loadToken = 0;
  let altAudio = null;
  let hookedVideo = null;
  let unsubTrack = null;
  let syncTimer = null;
  let indexAbort = null;
  let savedVideoMuted = false;
  let savedVideoVolume = 1;
  let userVolume = 1;
  let userMuted = false;
  let hookedSlider = null;
  let hookedMuteBtn = null;

  const isAllowedUrl = (urlStr) => {
    try {
      const u = new URL(String(urlStr || ''));
      if (u.protocol !== 'https:') return false;
      if (u.username || u.password) return false;
      return ALLOWED_HOSTS.has(u.hostname.toLowerCase());
    } catch (_) {
      return false;
    }
  };

  const isSafeKey = (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';

  const normalizeText = (value) =>
    String(value || '')
      .toLowerCase()
      .trim()
      .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^)\]]*[\)\]]/g, '')
      .replace(/\s+(?:feat\.?|ft\.?)\s+.*$/g, '')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const makeKey = (artist, title) => `${normalizeText(artist)}|${normalizeText(title)}`;

  const normalizeArtistCollab = (value) =>
    normalizeText(value)
      .replace(/(?:^|\s)(?:и|and|with|x|feat|ft)(?=\s|$)/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const makeSortedArtistKey = (artist, title) => {
    const t = normalizeText(title);
    const tokens = normalizeArtistCollab(artist)
      .split(' ')
      .filter(Boolean)
      .sort();
    return tokens.length && t ? `${tokens.join(' ')}|${t}` : '';
  };

  const rebuildLookups = () => {
    sortedEntries = Object.create(null);
    titleEntries = Object.create(null);
    for (const k of Object.keys(indexEntries)) {
      const entry = indexEntries[k];
      const sep = k.indexOf('|');
      if (sep < 0) continue;
      const a = k.slice(0, sep);
      const t = k.slice(sep + 1);
      const sk = makeSortedArtistKey(a, t);
      if (sk && !sortedEntries[sk]) sortedEntries[sk] = entry;
      if (t) {
        if (!titleEntries[t]) titleEntries[t] = [];
        titleEntries[t].push({ artist: a, entry });
      }
    }
  };

  const ensureAudio = () => {
    if (!altAudio) {
      altAudio = new Audio();
      altAudio.preload = 'auto';
      altAudio.style.display = 'none';
    }
    return altAudio;
  };

  const stopAlt = (restoreMute = true) => {
    loadToken += 1;
    altReady = false;
    if (altAudio) {
      try {
        altAudio.pause();
        altAudio.removeAttribute('src');
        altAudio.load();
      } catch (_) {}
    }
    if (activeBlobUrl) {
      try {
        URL.revokeObjectURL(activeBlobUrl);
      } catch (_) {}
      activeBlobUrl = '';
    }
    if (window.__ytmrUncutAbort) {
      try { window.__ytmrUncutAbort.abort(); } catch (_) {}
      window.__ytmrUncutAbort = null;
    }
    if (restoreMute && activeKey) {
      const video = window.YTMR.getVideo();
      if (video) {
        video.muted = userMuted || userVolume <= 0.001;
        video.volume = Math.max(0, Math.min(1, userVolume));
      }
    }
    activeKey = '';
  };

  const fetchWithTimeout = async (urlStr, timeoutMs, externalCtrl) => {
    const ctrl = externalCtrl || new AbortController();
    const timer = setTimeout(() => {
      try { ctrl.abort(); } catch (_) {}
    }, timeoutMs);
    try {
      return await fetch(urlStr, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchAudioBlob = async (urlStr, abortCtrl) => {
    const res = await fetchWithTimeout(urlStr, AUDIO_TIMEOUT_MS, abortCtrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (ct && !ct.startsWith('audio/') && ct !== 'application/octet-stream') {
      throw new Error(`unexpected content-type: ${ct}`);
    }
    const cl = Number(res.headers.get('content-length') || 0);
    if (cl > MAX_AUDIO_BYTES) throw new Error('file too large');
    let buf;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_AUDIO_BYTES) {
          try { abortCtrl?.abort(); } catch (_) {}
          throw new Error('file too large');
        }
        chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      buf = merged.buffer;
    } else {
      buf = await res.arrayBuffer();
    }
    if (buf.byteLength > MAX_AUDIO_BYTES) throw new Error('file too large');
    return { buf, mime: ct.startsWith('audio/') ? ct : 'audio/mpeg' };
  };

  const getVolumeSlider = () =>
    document.querySelector('ytmusic-player-bar #volume-slider, ytmusic-player-bar tp-yt-paper-slider#volume-slider');

  const getMuteBtn = () =>
    document.querySelector('ytmusic-player-bar .volume, ytmusic-player-bar #volume-button');

  const readUiVolume = () => {
    const slider = getVolumeSlider();
    if (!slider) return null;
    const raw =
      slider.dragging && slider.immediateValue !== undefined && slider.immediateValue !== ''
        ? slider.immediateValue
        : slider.value;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return Math.max(0, Math.min(1, num / 100));
    }
    return null;
  };

  const isUiMuted = () => {
    const btn = getMuteBtn();
    if (!btn) return false;
    if (btn.hasAttribute('muted') || btn.getAttribute('aria-pressed') === 'true') return true;
    const aria = (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
    if (aria.includes('включить звук') || aria.includes('unmute')) return true;
    return false;
  };

  const applyVolumeToAlt = () => {
    if (!pluginActive || !altAudio || !activeKey || !altReady) return;
    const nextVol = Math.max(0, Math.min(1, userVolume));
    const nextMuted = Boolean(userMuted || nextVol <= 0.001);
    if (altAudio.muted !== nextMuted) {
      altAudio.muted = nextMuted;
    }
    if (Math.abs(altAudio.volume - nextVol) > 0.001) {
      altAudio.volume = nextVol;
    }
  };

  const syncVolumeFromUi = () => {
    const uiVol = readUiVolume();
    if (uiVol !== null) {
      userVolume = uiVol;
    }
    userMuted = isUiMuted();
    applyVolumeToAlt();
  };

  const onMuteClick = () => {
    setTimeout(syncVolumeFromUi, 0);
    setTimeout(syncVolumeFromUi, 60);
  };

  const syncVolumeFromVideo = () => {
    if (!pluginActive || !altAudio || !activeKey || !altReady) return;
    const video = window.YTMR.getVideo();
    if (!video) return;
    // Keep the underlying YTM <video> completely silent (muted + volume=0)
    // so YouTube's internal unmute on setVolume can never leak double audio.
    if (!video.muted) {
      video.muted = true;
    }
    if (video.volume !== 0) {
      try { video.volume = 0; } catch (_) {}
    }
    syncVolumeFromUi();
  };

  const setUserVolume = (volPercent) => {
    const v = Math.max(0, Math.min(1, (Number(volPercent) || 0) / 100));
    userVolume = v;
    userMuted = v <= 0.001;
    applyVolumeToAlt();
  };

  const syncFromVideo = () => {
    if (!pluginActive || !altAudio || !activeKey || !altReady) return;
    const video = window.YTMR.getVideo();
    if (!video) return;
    syncVolumeFromVideo();
    const drift = Math.abs((altAudio.currentTime || 0) - (video.currentTime || 0));
    if (drift > 0.35 && Number.isFinite(video.currentTime)) {
      try {
        altAudio.currentTime = video.currentTime;
      } catch (_) {}
    }
    if (video.paused && !altAudio.paused) {
      altAudio.pause();
    } else if (!video.paused && altAudio.paused && altAudio.src) {
      altAudio.play().catch(() => {});
    }
  };

  const unbindVideo = () => {
    if (hookedVideo) {
      hookedVideo.removeEventListener('play', syncFromVideo);
      hookedVideo.removeEventListener('pause', syncFromVideo);
      hookedVideo.removeEventListener('seeked', syncFromVideo);
      hookedVideo.removeEventListener('volumechange', syncVolumeFromVideo);
      hookedVideo = null;
    }
    if (hookedSlider) {
      hookedSlider.removeEventListener('input', syncVolumeFromUi);
      hookedSlider.removeEventListener('change', syncVolumeFromUi);
      hookedSlider.removeEventListener('immediate-value-change', syncVolumeFromUi);
      hookedSlider.removeEventListener('value-change', syncVolumeFromUi);
      hookedSlider = null;
    }
    if (hookedMuteBtn) {
      hookedMuteBtn.removeEventListener('click', onMuteClick);
      hookedMuteBtn = null;
    }
  };

  const bindVideo = () => {
    const video = window.YTMR.getVideo();
    if (video && video !== hookedVideo) {
      if (hookedVideo) {
        hookedVideo.removeEventListener('play', syncFromVideo);
        hookedVideo.removeEventListener('pause', syncFromVideo);
        hookedVideo.removeEventListener('seeked', syncFromVideo);
        hookedVideo.removeEventListener('volumechange', syncVolumeFromVideo);
      }
      hookedVideo = video;
      video.addEventListener('play', syncFromVideo);
      video.addEventListener('pause', syncFromVideo);
      video.addEventListener('seeked', syncFromVideo);
      video.addEventListener('volumechange', syncVolumeFromVideo);
    }
    const slider = getVolumeSlider();
    if (slider && slider !== hookedSlider) {
      if (hookedSlider) {
        hookedSlider.removeEventListener('input', syncVolumeFromUi);
        hookedSlider.removeEventListener('change', syncVolumeFromUi);
        hookedSlider.removeEventListener('immediate-value-change', syncVolumeFromUi);
        hookedSlider.removeEventListener('value-change', syncVolumeFromUi);
      }
      hookedSlider = slider;
      slider.addEventListener('input', syncVolumeFromUi);
      slider.addEventListener('change', syncVolumeFromUi);
      slider.addEventListener('immediate-value-change', syncVolumeFromUi);
      slider.addEventListener('value-change', syncVolumeFromUi);
    }
    const muteBtn = getMuteBtn();
    if (muteBtn && muteBtn !== hookedMuteBtn) {
      if (hookedMuteBtn) hookedMuteBtn.removeEventListener('click', onMuteClick);
      hookedMuteBtn = muteBtn;
      muteBtn.addEventListener('click', onMuteClick);
    }
  };

  const mergeNonRemovedEntries = (base, incoming) => {
    const out = Object.create(null);
    if (base) {
      for (const k of Object.keys(base)) {
        if (isSafeKey(k)) out[k] = base[k];
      }
    }
    if (incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
      for (const k of Object.keys(incoming)) {
        if (!isSafeKey(k)) continue;
        const v = incoming[k];
        if (v && v.removed === true) continue;
        out[k] = v;
      }
    }
    return out;
  };

  const fetchRemoteJson = async (url, ctrl) => {
    const r = await fetchWithTimeout(url, INDEX_TIMEOUT_MS, ctrl);
    if (!pluginActive || !r.ok) return null;
    const cl = Number(r.headers.get('content-length') || 0);
    if (cl > MAX_INDEX_BYTES) return null;
    const text = await r.text();
    if (!pluginActive || text.length > MAX_INDEX_BYTES) return null;
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  };

  const loadIndex = async () => {
    // 1. Optional local override next to the executable
    try {
      const res = await window.YTMR.invoke('ytmr_read_local_index');
      if (!pluginActive) return;
      if (res?.ok && res.entries && typeof res.entries === 'object') {
        indexEntries = mergeNonRemovedEntries(indexEntries, res.entries);
        indexCount = Object.keys(indexEntries).length;
        rebuildLookups();
        onTrackChange(window.YTMR.track);
      }
    } catch (_) {}

    if (!pluginActive) return;
    // 2. Fetch both index.json and BetaBD.json straight from GitHub (always up to date, zero bloat in exe)
    const ctrl = new AbortController();
    indexAbort = ctrl;
    try {
      const [mainRes, betaRes] = await Promise.allSettled([
        fetchRemoteJson(INDEX_URL, ctrl),
        fetchRemoteJson(BETA_BD_URL, ctrl),
      ]);
      if (!pluginActive) return;
      let merged = indexEntries;
      let changed = false;
      if (mainRes.status === 'fulfilled' && mainRes.value) {
        merged = mergeNonRemovedEntries(merged, mainRes.value);
        changed = true;
      }
      if (betaRes.status === 'fulfilled' && betaRes.value) {
        merged = mergeNonRemovedEntries(merged, betaRes.value);
        changed = true;
      }
      if (changed) {
        indexEntries = merged;
        indexCount = Object.keys(indexEntries).length;
        rebuildLookups();
        onTrackChange(window.YTMR.track);
      }
    } catch (_) {} finally {
      if (indexAbort === ctrl) indexAbort = null;
    }
  };

  const onTrackChange = (track) => {
    if (!pluginActive) return;
    if (!track || !track.title || indexCount === 0) {
      stopAlt(true);
      return;
    }
    const key = makeKey(track.artist, track.title);
    const tNorm = normalizeText(track.title);
    let entry = indexEntries[key];
    if (!entry && track.artist && tNorm) {
      const collabArtist = normalizeArtistCollab(track.artist);
      if (collabArtist) {
        entry = indexEntries[`${collabArtist}|${tNorm}`];
      }
    }
    if (!entry && track.artist && tNorm) {
      const sortedKey = makeSortedArtistKey(track.artist, track.title);
      if (sortedKey) {
        entry = sortedEntries[sortedKey];
      }
    }
    if (!entry && track.artist && tNorm) {
      const firstArtist = normalizeText(
        track.artist.split(/,|&|\s+и\s+|\s+x\s+|\bfeat\b|\bft\b/i)[0],
      );
      if (firstArtist) {
        entry = indexEntries[`${firstArtist}|${tNorm}`];
      }
    }
    if (!entry && track.artist && tNorm) {
      const cands = titleEntries[tNorm];
      if (cands && cands.length) {
        const qTokens = new Set(normalizeArtistCollab(track.artist).split(' ').filter(Boolean));
        const hit = cands.find((c) => {
          const eTokens = normalizeArtistCollab(c.artist).split(' ').filter(Boolean);
          return eTokens.length > 0 && eTokens.every((tok) => qTokens.has(tok));
        });
        if (hit) entry = hit.entry;
      }
    }
    if (!entry || !entry.url || entry.removed === true) {
      stopAlt(true);
      return;
    }
    const vCheck = window.YTMR.getVideo();
    if (
      vCheck &&
      vCheck.readyState >= 1 &&
      Number.isFinite(vCheck.duration) &&
      vCheck.duration > 0 &&
      Number(entry.duration_sec) > 0 &&
      Math.abs(vCheck.duration - Number(entry.duration_sec)) > 10
    ) {
      stopAlt(true);
      return;
    }
    // Avoid aborting and re-downloading the exact same track while already active/in-flight.
    if (key === activeKey) {
      if (altReady && altAudio?.src) syncFromVideo();
      return;
    }

    if (!isAllowedUrl(entry.url)) {
      stopAlt(true);
      return;
    }

    bindVideo();
    stopAlt(false);
    const myToken = loadToken;
    activeKey = key;

    const abortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
    window.__ytmrUncutAbort = abortCtrl;
    fetchAudioBlob(entry.url, abortCtrl)
      .then(({ buf, mime }) => {
        if (!pluginActive || myToken !== loadToken) return;
        const blob = new Blob([buf], { type: mime });
        activeBlobUrl = URL.createObjectURL(blob);
        const audio = ensureAudio();
        audio.src = activeBlobUrl;
        const applyReady = () => {
          if (!pluginActive || myToken !== loadToken) return;
          const v = window.YTMR.getVideo();
          if (v) {
            if (!altReady) {
              savedVideoMuted = v.muted;
              savedVideoVolume = Number.isFinite(v.volume) ? v.volume : 1;
              const uiVol = readUiVolume();
              userVolume = uiVol !== null ? uiVol : savedVideoVolume;
              userMuted = isUiMuted();
            }
            v.muted = true;
            try { v.volume = 0; } catch (_) {}
            audio.volume = Math.max(0, Math.min(1, userVolume));
            audio.muted = Boolean(userMuted || userVolume <= 0.001);
            if (Number.isFinite(v.currentTime)) {
              try { audio.currentTime = v.currentTime; } catch (_) {}
            }
          }
          altReady = true;
          if (!v || !v.paused) {
            audio.play().catch(() => {
              if (myToken !== loadToken) return;
              stopAlt(true);
            });
          }
        };
        if (audio.readyState >= 1) {
          applyReady();
        } else {
          audio.addEventListener('loadedmetadata', applyReady, { once: true });
        }
      })
      .catch(() => {
        if (myToken !== loadToken) return;
        stopAlt(true);
      });
  };

  window.YTMR.registerPlugin({
    id: 'uncut',
    name: 'Убрать цензуру треков',
    description: 'Подменяет аудиопоток из других источников, где песня без цензуры (спасибо FckCensor).',
    defaultConfig: {
      enabled: false,
    },
    footerLink: {
      label: 'Нашли трек с цензурой?',
      url: 'https://valdr1210.github.io/beta-bd/',
    },
    start() {
      pluginActive = true;
      window.__ytmrUncutActive = () => Boolean(pluginActive && activeKey && altReady);
      window.__ytmrUncutSetVolume = setUserVolume;
      window.__ytmrUncutGetVolume = () => Math.round(userVolume * 100);
      loadIndex();
      bindVideo();
      unsubTrack = window.YTMR.onTrackChange(onTrackChange);
      syncTimer = setInterval(() => {
        bindVideo();
        syncFromVideo();
      }, 300);
    },
    stop() {
      pluginActive = false;
      window.__ytmrUncutActive = null;
      window.__ytmrUncutSetVolume = null;
      window.__ytmrUncutGetVolume = null;
      if (indexAbort) {
        try { indexAbort.abort(); } catch (_) {}
        indexAbort = null;
      }
      unsubTrack?.();
      unsubTrack = null;
      if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = null;
      }
      unbindVideo();
      stopAlt(true);
    },
  });
})();
