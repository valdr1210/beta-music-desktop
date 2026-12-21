(function () {
  const CATEGORY_NAMES = {
    sponsor: 'Спонсор',
    intro: 'Вступление',
    outro: 'Концовка',
    selfpromo: 'Самореклама',
    interaction: 'Призыв к подписке',
    music_offtopic: 'Не-музыкальная вставка',
  };

  let segments = [];
  let unsubTrack = null;
  let unsubTime = null;
  let lastSkippedEnd = -1;

  const loadSegments = async (track) => {
    segments = [];
    lastSkippedEnd = -1;
    if (!track?.videoId) return;

    const cfg = window.YTMR.getPluginConfig('sponsorblock');
    const cats = Object.keys(CATEGORY_NAMES).filter((k) => cfg[k]);
    if (cats.length === 0) return;

    try {
      const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(
        track.videoId,
      )}&categories=${encodeURIComponent(JSON.stringify(cats))}`;
      const res = await fetch(url);
      if (res.status !== 200) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        segments = data
          .filter((item) => Array.isArray(item.segment) && item.segment.length === 2)
          .map((item) => ({
            start: Number(item.segment[0]),
            end: Number(item.segment[1]),
            category: item.category,
          }))
          .sort((a, b) => a.start - b.start);
      }
    } catch (_) {}
  };

  const onTime = (currentTime) => {
    if (!segments.length) return;
    const video = window.YTMR.getVideo();
    if (!video) return;

    for (const seg of segments) {
      if (
        currentTime >= seg.start &&
        currentTime < seg.end - 0.25 &&
        Math.abs(lastSkippedEnd - seg.end) > 0.5
      ) {
        lastSkippedEnd = seg.end;
        video.currentTime = seg.end;
        const label = CATEGORY_NAMES[seg.category] || seg.category;
        window.YTMR.toast(`SponsorBlock: пропущено (${label})`);
        break;
      }
    }
  };

  window.YTMR.registerPlugin({
    id: 'sponsorblock',
    name: 'SponsorBlock',
    description:
      'Пропускает вступления, спонсорские вставки и не-музыкальные фрагменты в клипах.',
    defaultConfig: {
      enabled: true,
      sponsor: true,
      intro: true,
      outro: true,
      selfpromo: true,
      interaction: true,
      music_offtopic: true,
    },
    settings: Object.entries(CATEGORY_NAMES).map(([key, label]) => ({
      key,
      type: 'chip',
      label,
    })),
    start() {
      unsubTrack = window.YTMR.onTrackChange(loadSegments);
      unsubTime = window.YTMR.onTimeUpdate(onTime);
      if (window.YTMR.track?.videoId) loadSegments(window.YTMR.track);
    },
    onConfigChange() {
      if (window.YTMR.track?.videoId) loadSegments(window.YTMR.track);
    },
    stop() {
      unsubTrack?.();
      unsubTime?.();
      segments = [];
    },
  });
})();
