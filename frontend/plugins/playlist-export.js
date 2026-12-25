(function () {
  let injectTimer = null;
  let injectedBtn = null;

  const getVideoIdFromLink = (href) => {
    if (!href) return '';
    try {
      const u = new URL(href, 'https://music.youtube.com');
      return u.searchParams.get('v') || '';
    } catch {
      return '';
    }
  };

  const scrapeTracks = (source) => {
    const tracks = [];
    const seen = new Set();

    const pushTrack = (title, artist, album, url) => {
      const t = (title || '').trim();
      if (!t) return;
      const key = `${t}|${(artist || '').trim()}|${url || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      tracks.push({
        title: t,
        artist: (artist || '').trim(),
        album: (album || '').trim(),
        url: url || '',
      });
    };

    const scrapeQueue = () => {
      document.querySelectorAll('ytmusic-player-queue-item').forEach((item) => {
        const title = item.querySelector('.song-title')?.textContent;
        const byline = item.querySelector('.byline')?.textContent || '';
        const parts = byline.split('•').map((s) => s.trim());
        const artist = parts[0] || '';
        const album = parts[1] || '';
        const link = item.querySelector('a[href*="watch?v="]')?.getAttribute('href');
        const vid = getVideoIdFromLink(link);
        const url = vid ? `https://music.youtube.com/watch?v=${vid}` : '';
        pushTrack(title, artist, album, url);
      });
    };

    const scrapePageList = () => {
      document
        .querySelectorAll('ytmusic-browse-response ytmusic-responsive-list-item-renderer')
        .forEach((row) => {
          const titleEl = row.querySelector(
            '.title-column yt-formatted-string a, .title-column yt-formatted-string',
          );
          const title = titleEl?.textContent;
          const link =
            row.querySelector('.title-column a[href*="watch?v="]')?.getAttribute('href') ||
            row.querySelector('a[href*="watch?v="]')?.getAttribute('href');
          const vid = getVideoIdFromLink(link);
          const url = vid ? `https://music.youtube.com/watch?v=${vid}` : '';

          const secCols = row.querySelectorAll(
            '.secondary-flex-columns yt-formatted-string',
          );
          const artist = secCols[0]?.textContent || '';
          const album = secCols[1]?.textContent || '';
          pushTrack(title, artist, album, url);
        });
    };

    if (source === 'queue') {
      scrapeQueue();
    } else if (source === 'page') {
      scrapePageList();
    } else {
      scrapePageList();
      if (tracks.length === 0) scrapeQueue();
    }

    return tracks;
  };

  const getPlaylistName = () => {
    const raw =
      document.querySelector(
        'ytmusic-responsive-header-renderer .title, ytmusic-detail-header-renderer .title, ytmusic-editable-playlist-detail-header-renderer .title',
      )?.textContent ||
      document.title.replace(/\s*-\s*YouTube Music.*$/i, '') ||
      'playlist';
    const clean = raw
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/[. ]+$/g, '')
      .slice(0, 64) || 'playlist';
    return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean) ? `_${clean}` : clean;
  };

  const formatTracks = (tracks, format) => {
    if (format === 'json') {
      return JSON.stringify(tracks, null, 2);
    }
    if (format === 'csv') {
      const esc = (v) => {
        let s = String(v || '');
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
      };
      const rows = ['Title,Artist,Album,URL'];
      tracks.forEach((t) => {
        rows.push([esc(t.title), esc(t.artist), esc(t.album), esc(t.url)].join(','));
      });
      return rows.join('\n');
    }
    if (format === 'm3u') {
      const stripNl = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
      const lines = ['#EXTM3U'];
      tracks.forEach((t) => {
        const label = stripNl(t.artist ? `${t.artist} - ${t.title}` : t.title);
        const url = stripNl(t.url);
        lines.push(`#EXTINF:-1,${label}`);
        lines.push(url || label);
      });
      return lines.join('\n');
    }
    // txt
    return tracks
      .map((t, i) => {
        const label = t.artist ? `${t.artist} — ${t.title}` : t.title;
        return t.url ? `${i + 1}. ${label} (${t.url})` : `${i + 1}. ${label}`;
      })
      .join('\n');
  };

  const MIME_BY_FORMAT = {
    txt: 'text/plain;charset=utf-8',
    csv: 'text/csv;charset=utf-8',
    json: 'application/json;charset=utf-8',
    m3u: 'audio/x-mpegurl;charset=utf-8',
  };

  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  const extractVideoId = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (VIDEO_ID_RE.test(s)) return s;
    try {
      const u = new URL(s, 'https://music.youtube.com');
      const v = u.searchParams.get('v');
      if (v && VIDEO_ID_RE.test(v)) return v;
      if (u.hostname.toLowerCase().endsWith('youtu.be')) {
        const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
        if (VIDEO_ID_RE.test(seg)) return seg;
      }
    } catch (_) {}
    const m = s.match(/(?:[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
    return m ? m[1] : '';
  };

  const parseCsvLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out.map((cell) => (cell.startsWith("'") ? cell.slice(1) : cell).trim());
  };

  const parseImportedVideoIds = (text, fileName) => {
    const ext = String(fileName || '').toLowerCase().split('.').pop() || '';
    const ids = [];
    const seen = new Set();
    const pushId = (raw) => {
      const id = extractVideoId(raw);
      if (id && !seen.has(id) && ids.length < 500) {
        seen.add(id);
        ids.push(id);
      }
    };

    if (ext === 'json' || text.trim().startsWith('[')) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (typeof item === 'string') pushId(item);
            else if (item && typeof item === 'object') {
              pushId(item.url || item.videoId || item.video_id || '');
            }
          }
          if (ids.length > 0) return ids;
        }
      } catch (_) {}
    }

    if (ext === 'csv') {
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      for (let i = 0; i < lines.length; i += 1) {
        const cols = parseCsvLine(lines[i]);
        if (i === 0 && /^title$/i.test(cols[0] || '') && /url/i.test(cols[cols.length - 1] || '')) {
          continue;
        }
        for (let c = cols.length - 1; c >= 0; c -= 1) {
          const id = extractVideoId(cols[c]);
          if (id) {
            pushId(id);
            break;
          }
        }
      }
      if (ids.length > 0) return ids;
    }

    // M3U / M3U8 / TXT / fallback URL scan
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const matches = trimmed.match(/https?:\/\/[^\s)"',<>]+/gi);
      if (matches) {
        for (const u of matches) pushId(u);
      } else {
        pushId(trimmed);
      }
    }
    return ids;
  };

  const importPlaylistFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.csv,.json,.m3u,.m3u8';
    input.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      if (file.size > MAX_IMPORT_BYTES) {
        window.YTMR.toast('Файл слишком большой (лимит 2 МБ)');
        return;
      }
      file
        .text()
        .then((text) => {
          const ids = parseImportedVideoIds(text, file.name);
          if (ids.length === 0) {
            window.YTMR.toast('Не найдено ссылок YouTube Music (watch?v=...)');
            return;
          }
          const batch = ids.slice(0, 50);
          window.YTMR.toast(
            ids.length > batch.length
              ? `Импортировано ${batch.length} из ${ids.length} треков (лимит очереди YTM)`
              : `Импортировано ${batch.length} трек(ов) — открываю очередь`,
          );
          window.location.href = `https://music.youtube.com/watch_videos?video_ids=${batch.join(',')}`;
        })
        .catch(() => {
          window.YTMR.toast('Не удалось прочитать файл');
        });
    });
    document.body.appendChild(input);
    input.click();
  };

  const exportTracks = async (cfg, mode = 'download') => {
    const source = cfg.source || 'auto';
    const format = cfg.format || 'txt';
    const tracks = scrapeTracks(source);

    if (tracks.length === 0) {
      window.YTMR.toast('Треки не найдены — откройте плейлист или очередь');
      return;
    }

    const content = formatTracks(tracks, format);

    if (mode === 'copy') {
      try {
        await navigator.clipboard.writeText(content);
        window.YTMR.toast(`Скопировано ${tracks.length} трек(ов) (${format.toUpperCase()})`);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = content;
        ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        window.YTMR.toast(`Скопировано ${tracks.length} трек(ов) (${format.toUpperCase()})`);
      }
      return;
    }

    const name = `${getPlaylistName()}.${format}`;
    const blob = new Blob([content], { type: MIME_BY_FORMAT[format] || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    window.YTMR.toast(`Экспортировано ${tracks.length} трек(ов) в ${name}`);
  };

  const removeInlineBtn = () => {
    if (injectedBtn) {
      injectedBtn.remove();
      injectedBtn = null;
    }
  };

  const ensureInlineBtn = () => {
    const cfg = window.YTMR.getPluginConfig('playlistExport');
    if (!cfg.enabled || !cfg.showHeaderButton) {
      removeInlineBtn();
      return;
    }

    const headerActions = document.querySelector(
      'ytmusic-responsive-header-renderer #action-buttons, ytmusic-detail-header-renderer #action-buttons, ytmusic-editable-playlist-detail-header-renderer #action-buttons',
    );
    if (!headerActions) {
      removeInlineBtn();
      return;
    }
    if (headerActions.querySelector('#ytmr-export-playlist-btn')) return;

    removeInlineBtn();
    const btn = document.createElement('button');
    btn.id = 'ytmr-export-playlist-btn';
    btn.type = 'button';
    btn.textContent = 'Экспорт';
    btn.title = 'Экспортировать список треков';
    btn.style.cssText = [
      'height: 36px',
      'padding: 0 16px',
      'margin-left: 8px',
      'border-radius: 9999px',
      'border: 1px solid rgba(255,255,255,0.22)',
      'background: rgba(255,255,255,0.08)',
      'color: #ffffff',
      'font-size: 13px',
      'font-weight: 500',
      'cursor: pointer',
      'font-family: inherit',
    ].join(';');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      exportTracks(window.YTMR.getPluginConfig('playlistExport'), 'download');
    });
    headerActions.appendChild(btn);
    injectedBtn = btn;
  };

  window.YTMR.registerPlugin({
    id: 'playlistExport',
    category: 'player',
    name: 'Экспорт и импорт плейлиста',
    description:
      'Выгрузка треков в файл или буфер обмена и импорт очереди из TXT, CSV, JSON или M3U.',
    defaultConfig: {
      enabled: true,
      format: 'txt',
      source: 'auto',
      showHeaderButton: true,
    },
    settings: [
      {
        key: 'format',
        type: 'select',
        label: 'Формат',
        options: [
          { value: 'txt', label: 'TXT' },
          { value: 'csv', label: 'CSV' },
          { value: 'json', label: 'JSON' },
          { value: 'm3u', label: 'M3U' },
        ],
      },
      {
        key: 'source',
        type: 'select',
        label: 'Источник',
        options: [
          { value: 'auto', label: 'Авто' },
          { value: 'page', label: 'Страница' },
          { value: 'queue', label: 'Очередь' },
        ],
      },
      {
        key: 'showHeaderButton',
        type: 'toggle',
        label: 'Кнопка «Экспорт» в шапке плейлиста',
      },
      {
        type: 'actions',
        label: 'Действия',
        buttons: [
          { id: 'download', label: 'Скачать файл' },
          { id: 'copy', label: 'Скопировать список' },
          { id: 'import', label: 'Импорт файла' },
        ],
        onAction(actionId, cfg) {
          if (actionId === 'import') {
            importPlaylistFile();
          } else {
            exportTracks(cfg, actionId);
          }
        },
      },
    ],
    start() {
      if (injectTimer) clearInterval(injectTimer);
      ensureInlineBtn();
      injectTimer = setInterval(ensureInlineBtn, 1500);
    },
    onConfigChange() {
      ensureInlineBtn();
    },
    stop() {
      if (injectTimer) {
        clearInterval(injectTimer);
        injectTimer = null;
      }
      removeInlineBtn();
    },
  });
})();
