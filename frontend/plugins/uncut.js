(function () {
  if (!window.YTMR) return;

  let indexEntries = {};
  let indexCount = 0;
  let activeKey = '';
  let activeBlobUrl = '';
  let loadToken = 0;
  let altAudio = null;
  let hookedVideo = null;
  let unsubTrack = null;
  let syncTimer = null;
  let savedVideoMuted = false;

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
    if (restoreMute && activeKey) {
      const video = window.YTMR.getVideo();
      if (video) {
        video.muted = savedVideoMuted;
      }
    }
    if (window.__ytmrUncutAbort) {
      try { window.__ytmrUncutAbort.abort(); } catch (_) {}
      window.__ytmrUncutAbort = null;
    }
    activeKey = '';
  };

  const syncFromVideo = () => {
    if (!activeKey || !altAudio) return;
    const video = window.YTMR.getVideo();
    if (!video) return;
    if (!video.muted) {
      savedVideoMuted = false;
      video.muted = true;
    }
    const targetVol = Math.max(0, Math.min(1, Number(video.volume) || 0));
    if (Math.abs(altAudio.volume - targetVol) > 0.01) {
      altAudio.volume = targetVol;
    }
    const drift = Math.abs((altAudio.currentTime || 0) - (video.currentTime || 0));
    if (Number.isFinite(video.currentTime) && drift > 0.65 && altAudio.readyState >= 1) {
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
    if (!hookedVideo) return;
    hookedVideo.removeEventListener('play', syncFromVideo);
    hookedVideo.removeEventListener('pause', syncFromVideo);
    hookedVideo.removeEventListener('seeked', syncFromVideo);
    hookedVideo.removeEventListener('volumechange', syncFromVideo);
    hookedVideo = null;
  };

  const bindVideo = () => {
    const video = window.YTMR.getVideo();
    if (!video || video === hookedVideo) return;
    unbindVideo();
    hookedVideo = video;
    video.addEventListener('play', syncFromVideo);
    video.addEventListener('pause', syncFromVideo);
    video.addEventListener('seeked', syncFromVideo);
    video.addEventListener('volumechange', syncFromVideo);
  };

  const loadIndex = async () => {
    try {
      const res = await window.YTMR.invoke('ytmr_read_local_index');
      if (res?.ok && res.entries && typeof res.entries === 'object') {
        indexEntries = res.entries;
        indexCount = Object.keys(indexEntries).length;
        onTrackChange(window.YTMR.track);
      }
    } catch (_) {}
  };

  const onTrackChange = (track) => {
    if (!track || !track.title || indexCount === 0) {
      stopAlt(true);
      return;
    }
    const key = makeKey(track.artist, track.title);
    let entry = indexEntries[key];
    if (!entry && track.artist) {
      const firstArtist = normalizeText(track.artist.split(/,|&|\bfeat\b|\bft\b/i)[0]);
      const tNorm = normalizeText(track.title);
      if (firstArtist && tNorm) {
        entry = indexEntries[`${firstArtist}|${tNorm}`];
      }
    }
    if (!entry || !entry.url) {
      stopAlt(true);
      return;
    }
    if (key === activeKey && altAudio?.src) {
      syncFromVideo();
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(entry.url);
    } catch (_) {
      stopAlt(true);
      return;
    }
    if (parsedUrl.protocol !== 'https:') {
      stopAlt(true);
      return;
    }

    const video = window.YTMR.getVideo();
    if (video) {
      if (!activeKey) {
        savedVideoMuted = video.muted;
      }
      video.muted = true;
    }
    bindVideo();
    stopAlt(false);
    const myToken = loadToken;
    activeKey = key;

    const MAX_AUDIO_BYTES = 35 * 1024 * 1024;
    if (window.__ytmrUncutAbort) {
      try { window.__ytmrUncutAbort.abort(); } catch (_) {}
    }
    const abortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
    window.__ytmrUncutAbort = abortCtrl;
    fetch(parsedUrl.toString(), {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      ...(abortCtrl ? { signal: abortCtrl.signal } : {}),
    })
      .then(async (res) => {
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
        return { buf, mime: ct.startsWith('audio/') ? ct : 'audio/mpeg' };
      })
      .then(({ buf, mime }) => {
        if (buf.byteLength > MAX_AUDIO_BYTES) throw new Error('file too large');
        if (myToken !== loadToken) return;
        const blob = new Blob([buf], { type: mime });
        activeBlobUrl = URL.createObjectURL(blob);
        const audio = ensureAudio();
        audio.src = activeBlobUrl;
        const applyInitialSync = () => {
          if (myToken !== loadToken) return;
          const v = window.YTMR.getVideo();
          audio.volume = v ? Math.max(0, Math.min(1, Number(v.volume) || 0)) : 1;
          if (v && Number.isFinite(v.currentTime)) {
            try {
              audio.currentTime = v.currentTime;
            } catch (_) {}
          }
        };
        if (audio.readyState >= 1) {
          applyInitialSync();
        } else {
          audio.addEventListener('loadedmetadata', applyInitialSync, { once: true });
        }
        const v = window.YTMR.getVideo();
        audio.volume = v ? Math.max(0, Math.min(1, Number(v.volume) || 0)) : 1;
        if (!v || !v.paused) {
          audio.play().catch(() => {
            if (myToken !== loadToken) return;
            stopAlt(true);
          });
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
    description:
      'Подменяет аудиопоток из других источников, где песня без цензуры (спасибо FckCensor).',
    defaultConfig: {
      enabled: false,
    },
    start() {
      loadIndex();
      bindVideo();
      unsubTrack = window.YTMR.onTrackChange(onTrackChange);
      syncTimer = setInterval(() => {
        bindVideo();
        syncFromVideo();
      }, 300);
    },
    stop() {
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
