(function () {
  if (window.YTMR) return;

  const invoke = async (cmd, args = {}) => {
    const fn =
      window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (!fn) return null;
    try {
      return await fn(cmd, args);
    } catch (err) {
      console.warn('[YTMR] invoke error:', cmd, err);
      return null;
    }
  };

  const listenTauri = (eventName, cb) => {
    const tryBind = (attempt = 0) => {
      const listen = window.__TAURI__?.event?.listen;
      if (!listen) {
        if (attempt < 40) setTimeout(() => tryBind(attempt + 1), 50);
        return;
      }
      listen(eventName, (ev) => cb(ev.payload));
    };
    tryBind();
  };

  // Pure DOM helper (zero innerHTML, 100% TrustedTypes safe)
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const h = (tag, attrs = {}, ...children) => {
    const isSvg =
      tag === 'svg' ||
      tag === 'path' ||
      tag === 'circle' ||
      tag === 'rect' ||
      tag === 'line' ||
      tag === 'polygon';
    const el = isSvg
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') {
          el.setAttribute('class', v);
        } else if (k === 'style' && typeof v === 'object') {
          Object.assign(el.style, v);
        } else if (k.startsWith('on') && typeof v === 'function') {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'checked' || k === 'value' || k === 'disabled') {
          el[k] = v;
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    const append = (child) => {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) {
        child.forEach(append);
      } else if (child instanceof Node) {
        el.appendChild(child);
      } else {
        el.appendChild(document.createTextNode(String(child)));
      }
    };
    children.forEach(append);
    return el;
  };

  const plugins = new Map();
  const trackListeners = new Set();
  const timeListeners = new Set();
  const uiListeners = new Set();

  let currentTrack = {
    videoId: '',
    title: '',
    artist: '',
    album: '',
    artwork: '',
    duration: 0,
    paused: true,
  };

  let audioCtx = null;
  let audioSource = null;
  let audioAnalyser = null;
  let hookedVideo = null;

  const YTMR = {
    h,
    invoke,
    listenTauri,
    plugins,
    get config() {
      return window.__YTMR_CONFIG__ || { system: {}, plugins: {} };
    },
    get track() {
      return currentTrack;
    },

    getPluginConfig(id) {
      const def = plugins.get(id)?.defaultConfig || {};
      const saved = this.config.plugins?.[id] || {};
      return { ...def, ...saved };
    },

    async updatePluginConfig(id, patch, opts = {}) {
      if (!window.__YTMR_CONFIG__) window.__YTMR_CONFIG__ = { plugins: {} };
      if (!window.__YTMR_CONFIG__.plugins) window.__YTMR_CONFIG__.plugins = {};
      const next = { ...this.getPluginConfig(id), ...patch };
      window.__YTMR_CONFIG__.plugins[id] = next;

      const plugin = plugins.get(id);
      if (plugin) {
        if ('enabled' in patch) {
          try {
            if (next.enabled && !plugin._active) {
              plugin._active = true;
              plugin.start?.(next);
            } else if (!next.enabled && plugin._active) {
              plugin._active = false;
              plugin.stop?.();
            }
          } catch (e) {
            console.error(`[YTMR] Plugin ${id} toggle error:`, e);
          }
        }
        if (plugin._active) {
          try {
            plugin.onConfigChange?.(next);
          } catch (e) {
            console.error(`[YTMR] Plugin ${id} config error:`, e);
          }
        }
      }

      if (!opts.skipUiUpdate) {
        uiListeners.forEach((fn) => fn());
      }
      await invoke('ytmr_save_config', {
        patch: { plugins: { [id]: next } },
      });
    },

    applyAccentColor() {
      const safeHex = (v, fb) =>
        typeof v === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())
          ? v.trim()
          : fb;
      const hex = safeHex(this.config.system?.accentColor, '#EADDFF');
      const gruvboxHex = safeHex(this.config.system?.gruvboxAccent, '#fabd2f');
      const palettes = {
        '#eaddff': {
          surface: '#1D1B20',
          low: '#25222D',
          container: '#2D2937',
          high: '#353040',
          highest: '#3E384C',
          onSurface: '#E6E1E5',
          onSurfaceVar: '#CAC4D0',
          outline: '#79747E',
          outlineVar: '#49454F',
        },
        '#9fe870': {
          surface: '#101712',
          low: '#141b16',
          container: '#18221b',
          high: '#1e2a22',
          highest: '#243329',
          onSurface: '#e2ece3',
          onSurfaceVar: '#7d9484',
          outline: '#38493d',
          outlineVar: '#223126',
        },
        '#60cdff': {
          surface: '#0f1824',
          low: '#131f2e',
          container: '#172637',
          high: '#1e2f44',
          highest: '#253952',
          onSurface: '#e2efff',
          onSurfaceVar: '#8ea3bd',
          outline: '#364f6b',
          outlineVar: '#1f3248',
        },
        '#cfbcff': {
          surface: '#181124',
          low: '#1e162d',
          container: '#251c37',
          high: '#2d2243',
          highest: '#372a51',
          onSurface: '#f2e8ff',
          onSurfaceVar: '#a493be',
          outline: '#4f3c6d',
          outlineVar: '#2b1f40',
        },
        '#ffb77c': {
          surface: '#1a130e',
          low: '#201811',
          container: '#291f16',
          high: '#33271c',
          highest: '#3d2f22',
          onSurface: '#fff1e6',
          onSurfaceVar: '#b59e8b',
          outline: '#624a35',
          outlineVar: '#36281b',
        },
        '#ffb0cd': {
          surface: '#1a1015',
          low: '#21141b',
          container: '#2a1923',
          high: '#34202c',
          highest: '#402737',
          onSurface: '#ffeaf2',
          onSurfaceVar: '#b58fa0',
          outline: '#623a4e',
          outlineVar: '#38202c',
        },
      };
      const p = palettes[hex.toLowerCase()] || {
        surface: `color-mix(in srgb, ${hex} 4%, #1D1B20)`,
        low: `color-mix(in srgb, ${hex} 5%, #25222D)`,
        container: `color-mix(in srgb, ${hex} 6%, #2D2937)`,
        high: `color-mix(in srgb, ${hex} 7%, #353040)`,
        highest: `color-mix(in srgb, ${hex} 8%, #3E384C)`,
        onSurface: '#E6E1E5',
        onSurfaceVar: '#CAC4D0',
        outline: '#79747E',
        outlineVar: '#49454F',
      };

      const applyVars = (el) => {
        if (!el) return;
        el.style.setProperty('--ytmr-accent', hex);
        el.style.setProperty('--ytmr-gruvbox-accent', gruvboxHex);
        el.style.setProperty('--ml-surface', p.surface);
        el.style.setProperty('--ml-surface-low', p.low);
        el.style.setProperty('--ml-surface-container', p.container);
        el.style.setProperty('--ml-surface-high', p.high);
        el.style.setProperty('--ml-surface-highest', p.highest);
        el.style.setProperty('--ml-on-surface', p.onSurface);
        el.style.setProperty('--ml-on-surface-variant', p.onSurfaceVar);
        el.style.setProperty('--ml-outline', p.outline);
        el.style.setProperty('--ml-outline-variant', p.outlineVar);
      };

      applyVars(document.documentElement);
      applyVars(document.getElementById('ytmr-host'));
      const themesKey = `${hex}|${gruvboxHex}`;
      const themesChanged = this._lastThemesAccentKey !== themesKey;
      this._lastThemesAccentKey = themesKey;
      const themesPlg = plugins.get('themes');
      if (themesPlg?._active && themesChanged) {
        themesPlg.onConfigChange?.(this.getPluginConfig('themes'));
      }
    },

    async setSystemOption(key, value, opts = {}) {
      if (!window.__YTMR_CONFIG__) window.__YTMR_CONFIG__ = { system: {}, plugins: {} };
      if (!window.__YTMR_CONFIG__.system) window.__YTMR_CONFIG__.system = {};
      if (key !== 'openConfig') {
        window.__YTMR_CONFIG__.system[key] = value;
      }
      if (key === 'accentColor' || key === 'gruvboxAccent') {
        this.applyAccentColor();
      }
      if (!opts.skipUiUpdate) {
        uiListeners.forEach((fn) => fn());
      }
      const reqSeq = (this._sysOptSeq = (this._sysOptSeq || 0) + 1);
      const updated = await invoke('ytmr_set_system_option', { key, value });
      if (updated && reqSeq === this._sysOptSeq) {
        window.__YTMR_CONFIG__ = updated;
        if (
          !opts.skipUiUpdate &&
          (key === 'localApiEnabled' || key === 'regenerateApiToken' || key === 'proxy')
        ) {
          uiListeners.forEach((fn) => {
            try { fn(); } catch (e) { console.error('[YTMR] uiListener error:', e); }
          });
        }
      }
    },

    registerPlugin(def) {
      plugins.set(def.id, { ...def, _active: false });
    },

    onTrackChange(fn) {
      trackListeners.add(fn);
      return () => trackListeners.delete(fn);
    },

    onTimeUpdate(fn) {
      timeListeners.add(fn);
      return () => timeListeners.delete(fn);
    },

    onUiUpdate(fn) {
      uiListeners.add(fn);
      return () => uiListeners.delete(fn);
    },

    getPlayerApi() {
      return document.getElementById('movie_player');
    },

    getVideo() {
      return document.querySelector('video');
    },

    playerCommand(cmd, extra) {
      const api = this.getPlayerApi();
      const video = this.getVideo();
      switch (cmd) {
        case 'toggle-play':
          if (video) {
            if (video.paused) video.play().catch(() => {});
            else video.pause();
          } else {
            document.querySelector('#play-pause-button')?.click();
          }
          break;
        case 'play':
          if (video) video.play().catch(() => {});
          else if (api?.playVideo) api.playVideo();
          break;
        case 'pause':
          video?.pause();
          break;
        case 'next':
          document.querySelector('.next-button.ytmusic-player-bar')?.click();
          break;
        case 'prev':
          document.querySelector('.previous-button.ytmusic-player-bar')?.click();
          break;
        case 'like': {
          const btn = document.querySelector(
            'ytmusic-player-bar #like-button-renderer button[aria-label*="like" i]:not([aria-label*="dislike" i]), ytmusic-player-bar #like-button-renderer .like button',
          );
          btn?.click();
          break;
        }
        case 'dislike': {
          const btn = document.querySelector(
            'ytmusic-player-bar #like-button-renderer button[aria-label*="dislike" i], ytmusic-player-bar #like-button-renderer .dislike button',
          );
          btn?.click();
          break;
        }
        case 'shuffle':
          document.querySelector('ytmusic-player-bar .shuffle')?.click();
          break;
        case 'repeat':
          document.querySelector('ytmusic-player-bar .repeat')?.click();
          break;
        case 'seek': {
          const sec = Number(extra?.sec);
          if (Number.isFinite(sec) && sec >= 0) {
            if (video) video.currentTime = sec;
            else if (api?.seekTo) api.seekTo(sec, true);
          }
          break;
        }
        case 'volume': {
          const raw = Number(extra?.value);
          if (Number.isFinite(raw)) {
            const val = Math.max(0, Math.min(100, Math.round(raw)));
            if (video) {
              video.volume = val / 100;
              if (val > 0 && video.muted) video.muted = false;
            }
            if (api?.setVolume) {
              api.setVolume(val);
              if (val > 0 && api.unMute) api.unMute();
            }
            const slider = document.querySelector('ytmusic-player-bar #volume-slider');
            if (slider) {
              slider.value = val;
              slider.dispatchEvent(new CustomEvent('change', { bubbles: true, composed: true }));
            }
          }
          break;
        }
        case 'play-index': {
          const idx = Number(extra?.index);
          const items = document.querySelectorAll('ytmusic-player-queue #contents ytmusic-player-queue-item');
          const item = Number.isInteger(idx) && idx >= 0 ? items[idx] : null;
          if (item) {
            const target = item.querySelector('ytmusic-play-button-renderer, .play-button, .song-title') || item;
            target.click();
          }
          break;
        }
        case 'open-hub':
          this.openHub?.('plugins');
          break;
      }
    },

    getAudioAnalyser() {
      const video = this.getVideo();
      if (!video) return null;
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      if (hookedVideo !== video) {
        try {
          if (audioSource) {
            try { audioSource.disconnect(); } catch (_) {}
            audioSource = null;
          }
          if (audioAnalyser) {
            try { audioAnalyser.disconnect(); } catch (_) {}
            audioAnalyser = null;
          }
          audioSource = audioCtx.createMediaElementSource(video);
          audioAnalyser = audioCtx.createAnalyser();
          audioAnalyser.fftSize = 256;
          audioAnalyser.smoothingTimeConstant = 0.82;
          audioSource.connect(audioAnalyser);
          audioAnalyser.connect(audioCtx.destination);
          hookedVideo = video;
        } catch (err) {
          hookedVideo = video;
          console.warn('[YTMR] AudioContext hook notice:', err);
        }
      }
      return audioAnalyser;
    },

    toast(text) {
      this._showToast?.(text);
    },

    hud(text) {
      this._showHud?.(text);
    },

    async boot() {
      if (this._booted) return;
      this._booted = true;

      // Apply UI & theme immediately from preloaded config (zero delay)
      if (this.ensureUI) this.ensureUI();
      else this.initUI?.();
      this.applyAccentColor();
      if (!this._uiGuardInstalled) {
        this._uiGuardInstalled = true;
        const syncScrollState = () => {
          const appEl = document.querySelector('ytmusic-app');
          const top = Math.max(
            window.scrollY || 0,
            document.documentElement?.scrollTop || 0,
            appEl?.scrollTop || 0,
          );
          document.documentElement?.classList.toggle('ytmr-scrolled', top > 8);
        };
        window.addEventListener('scroll', syncScrollState, { passive: true, capture: true });
        syncScrollState();
        const repair = () => {
          try {
            this.ensureUI?.();
            if (!document.documentElement.style.getPropertyValue('--ytmr-accent')) {
              this.applyAccentColor?.();
            }
            const nd = plugins.get('newDesign');
            const ndCfg = nd ? this.getPluginConfig('newDesign') : null;
            if (nd && ndCfg?.enabled) {
              if (document.body && !document.body.classList.contains('ytmr-new-design')) {
                document.body.classList.add('ytmr-new-design');
              }
              const cssMod = this._designModules?.customCss;
              const st = document.getElementById('ytmr-plg-custom-css');
              if (cssMod && (!st || !st.isConnected)) {
                cssMod._active = true;
                cssMod.onConfigChange?.({
                  enabled: true,
                  preset: ndCfg.preset,
                  css: ndCfg.css,
                });
              }
            }
            syncScrollState();
          } catch (_) {}
        };
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', repair, { once: true });
        }
        window.addEventListener('load', repair);
        window.addEventListener('pageshow', repair);
        window.addEventListener('yt-navigate-finish', repair);
        setInterval(repair, 3000);
      }
      const earlyCssPlg = plugins.get('newDesign');
      if (earlyCssPlg && this.getPluginConfig('newDesign').enabled) {
        try {
          earlyCssPlg._active = true;
          earlyCssPlg.start?.(this.getPluginConfig('newDesign'));
        } catch (e) {
          console.error('[YTMR] Early newDesign error:', e);
        }
      }

      const latest = await this.invoke('ytmr_get_config');
      if (latest && typeof latest === 'object') {
        window.__YTMR_CONFIG__ = latest;
      }

      const resumeEnabled = this.config.system?.resumeLastTrack ?? true;
      const lastPlayback = this.config.playback;
      const hasUrlVideo = new URLSearchParams(location.search).get('v');
      const isHomeRoute = location.pathname === '/' || location.pathname === '';
      if (
        resumeEnabled &&
        lastPlayback?.videoId &&
        isHomeRoute &&
        !hasUrlVideo &&
        !sessionStorage.getItem('ytmr_resumed')
      ) {
        sessionStorage.setItem('ytmr_resumed', '1');
        sessionStorage.setItem('ytmr_pause_on_resume', '1');
        const t = Math.floor(Number(lastPlayback.time) || 0);
        const target = `https://music.youtube.com/watch?v=${encodeURIComponent(
          lastPlayback.videoId,
        )}${t > 3 ? `&t=${t}` : ''}`;
        window.location.replace(target);
        return;
      }
      sessionStorage.setItem('ytmr_resumed', '1');

      if (sessionStorage.getItem('ytmr_pause_on_resume') === '1') {
        sessionStorage.removeItem('ytmr_pause_on_resume');
        let pausedOnce = false;
        let userInteracted = false;
        const markUser = () => { userInteracted = true; };
        window.addEventListener('pointerdown', markUser, { once: true, capture: true });
        window.addEventListener('keydown', markUser, { once: true, capture: true });
        let tries = 0;
        const pauseTimer = setInterval(() => {
          tries += 1;
          if (userInteracted || pausedOnce || tries > 30) {
            clearInterval(pauseTimer);
            return;
          }
          const v = document.querySelector('video');
          if (v && !v.paused && v.readyState >= 1) {
            try {
              const api = document.querySelector('ytmusic-player-bar');
              if (api && typeof api.pause === 'function') api.pause();
              else v.pause();
              pausedOnce = true;
            } catch (_) {
              v.pause();
              pausedOnce = true;
            }
          }
        }, 250);
      }

      this.applyAccentColor();

      // Start enabled plugins (or sync early-started plugins with latest disk config)
      for (const [id, plg] of plugins.entries()) {
        const cfg = this.getPluginConfig(id);
        if (plg._active) {
          try {
            if (cfg.enabled) {
              plg.onConfigChange?.(cfg);
            } else {
              plg._active = false;
              plg.stop?.();
            }
          } catch (e) {
            console.error(`[YTMR] Failed to sync plugin ${id}:`, e);
          }
          continue;
        }
        if (cfg.enabled) {
          try {
            plg._active = true;
            plg.start?.(cfg);
          } catch (e) {
            console.error(`[YTMR] Failed to start plugin ${id}:`, e);
          }
        }
      }

      // Listen to Rust commands (tray, global media keys & optional local API)
      listenTauri('ytmr:command', (payload) => {
        if (payload?.cmd) this.playerCommand(payload.cmd, payload);
      });

      const syncMaximized = (isMax) => {
        document.documentElement.classList.toggle('ytmr-maximized', Boolean(isMax));
        document.getElementById('ytmr-host')?.classList.toggle('ytmr-maximized', Boolean(isMax));
      };
      this.invoke('ytmr_window_action', { action: 'is_maximized' })
        .then(syncMaximized)
        .catch(() => {});
      listenTauri('ytmr:maximized', (payload) => syncMaximized(payload));

      this._startTrackWatcher();

      // Auto-size search box to fit placeholder / typed query
      const fitSearchCanvas = document.createElement('canvas');
      const fitSearchCtx = fitSearchCanvas.getContext('2d');
      let boundSearchInput = null;
      const fitSearchWidth = () => {
        const box = document.querySelector('ytmusic-search-box');
        const input = box?.querySelector('input');
        if (!box || !input || !fitSearchCtx) return;
        if (input !== boundSearchInput) {
          boundSearchInput = input;
          input.addEventListener('input', fitSearchWidth);
        }
        const cs = getComputedStyle(input);
        fitSearchCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const text = input.value || input.placeholder || '';
        const textW = Math.ceil(fitSearchCtx.measureText(text).width);
        const targetW = Math.max(240, Math.min(640, textW + 112));
        box.style.setProperty('--ytmr-search-w', `${targetW}px`);
      };
      setTimeout(fitSearchWidth, 600);
      setInterval(fitSearchWidth, 1800);
    },

    _startTrackWatcher() {
      let lastKey = '';
      let boundVideo = null;
      let lastSavedAt = 0;

      const savePlayback = (force = false) => {
        if (!currentTrack.videoId) return;
        const now = Date.now();
        if (!force && now - lastSavedAt < 5000) return;
        lastSavedAt = now;
        const v = this.getVideo();
        const t = Math.floor(Number(v?.currentTime) || 0);
        invoke('ytmr_save_config', {
          patch: { playback: { videoId: currentTrack.videoId, time: t } },
        });
      };

      window.addEventListener('pagehide', () => savePlayback(true));

      const syncTrack = () => {
        const api = this.getPlayerApi();
        const video = this.getVideo();

        if (video && video !== boundVideo) {
          boundVideo = video;
          video.addEventListener('timeupdate', () => {
            timeListeners.forEach((fn) => fn(video.currentTime, video.duration || 0));
            if (!video.paused) savePlayback(false);
          });
          video.addEventListener('play', () => {
            if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
            syncTrack();
          });
          video.addEventListener('pause', () => {
            savePlayback(true);
            syncTrack();
          });
        }

        const vd = api?.getVideoData?.() || {};
        const titleEl = document.querySelector(
          'ytmusic-player-bar .title.ytmusic-player-bar',
        );
        const bylineEl = document.querySelector(
          'ytmusic-player-bar .byline.ytmusic-player-bar',
        );
        const imgEl = document.querySelector(
          'ytmusic-player-bar img.image.ytmusic-player-bar, ytmusic-player-bar #img',
        );

        const title = (titleEl?.textContent || vd.title || '').trim();
        const rawByline = (bylineEl?.textContent || vd.author || '').trim();
        const parts = rawByline.split('•').map((s) => s.trim());
        const artist = parts[0] || vd.author || '';
        const album = parts[1] || '';
        const artwork = imgEl?.src || '';
        const videoId = vd.video_id || new URLSearchParams(location.search).get('v') || '';
        const duration = Number(video?.duration || api?.getDuration?.() || 0);
        const paused = video ? video.paused : true;

        if (this.config?.system?.localApiEnabled) {
          const readQueue = () => {
            const rows = document.querySelectorAll('ytmusic-player-queue #contents ytmusic-player-queue-item');
            const out = [];
            const limit = Math.min(rows.length, 30);
            for (let i = 0; i < limit; i++) {
              const row = rows[i];
              const tEl = row.querySelector('.song-title');
              const aEl = row.querySelector('.byline');
              const dEl = row.querySelector('.duration');
              const iEl = row.querySelector('img');
              const link = row.querySelector('a[href*="v="]')?.getAttribute('href') || '';
              const vidMatch = link.match(/[?&]v=([^&]+)/);
              const durText = (dEl?.textContent || '').trim();
              const durParts = durText.split(':').map((n) => parseInt(n, 10) || 0);
              const durSec = durParts.length === 3
                ? durParts[0] * 3600 + durParts[1] * 60 + durParts[2]
                : durParts.length === 2
                  ? durParts[0] * 60 + durParts[1]
                  : 0;
              out.push({
                index: i,
                video_id: vidMatch ? vidMatch[1] : '',
                title: (tEl?.textContent || '').trim(),
                artist: (aEl?.textContent || '').trim(),
                duration_sec: durSec,
                cover_url: iEl?.src || '',
              });
            }
            return out;
          };

          const likeStatus = document
            .querySelector('ytmusic-player-bar #like-button-renderer')
            ?.getAttribute('like-status') || '';
          const repeatModeRaw = (
            document.querySelector('ytmusic-player-bar')?.getAttribute('repeat-mode_') ||
            document.querySelector('ytmusic-player-bar .repeat')?.getAttribute('aria-label') ||
            ''
          ).toUpperCase();
          const repeat = repeatModeRaw.includes('ONE') || repeatModeRaw.includes('ОДИН')
            ? 'one'
            : repeatModeRaw.includes('ALL') || repeatModeRaw.includes('ВСЕ')
              ? 'all'
              : 'off';
          const shuffleBtn = document.querySelector('ytmusic-player-bar .shuffle');
          const shuffle = Boolean(
            shuffleBtn?.getAttribute('aria-pressed') === 'true' ||
            document.querySelector('ytmusic-player-bar')?.hasAttribute('shuffle-on_'),
          );
          const slider = document.querySelector('ytmusic-player-bar #volume-slider');
          const volRaw = slider && slider.value !== undefined && slider.value !== ''
            ? Number(slider.value)
            : video
              ? video.volume * 100
              : api?.getVolume?.() ?? 100;
          const volume = Number.isFinite(volRaw) ? Math.max(0, Math.min(100, Math.round(volRaw))) : 100;
          const posSec = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;

          invoke('ytmr_api_update_state', {
            snapshot: {
              video_id: videoId,
              title,
              artist,
              album,
              cover_url: artwork,
              paused,
              position_sec: posSec,
              duration_sec: Number.isFinite(duration) ? duration : 0,
              liked: likeStatus === 'LIKE',
              disliked: likeStatus === 'DISLIKE',
              shuffle,
              repeat,
              volume,
              queue: readQueue(),
            },
          });
        }

        const key = `${videoId}|${title}|${artist}|${paused}|${artwork}`;
        if (key !== lastKey) {
          const trackChanged =
            videoId !== currentTrack.videoId || title !== currentTrack.title;
          lastKey = key;
          currentTrack = {
            videoId,
            title,
            artist,
            album,
            artwork,
            duration: Number.isFinite(duration) ? duration : 0,
            paused,
          };

          invoke('ytmr_update_track', { title, artist, paused });
          this._updateTitlebarTrack?.(currentTrack);

          if (trackChanged && currentTrack.videoId) {
            savePlayback(true);
          }
          if (trackChanged && title) {
            trackListeners.forEach((fn) => {
              try {
                fn(currentTrack);
              } catch (e) {
                console.error('[YTMR] trackListener error:', e);
              }
            });
          }
        }
      };

      setInterval(syncTrack, 800);
      syncTrack();
    },
  };

  window.YTMR = YTMR;
})();
