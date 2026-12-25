(function () {
  if (window.__YTMR_MINIPLAYER_INIT__) return;
  window.__YTMR_MINIPLAYER_INIT__ = true;

  const OFFSET_KEY = 'ytmr_miniplayer_offset';
  const LEGACY_POS_KEY = 'ytmr_miniplayer_pos';
  const HIDDEN_KEY = 'ytmr_miniplayer_hidden';
  const DRAG_THRESHOLD = 5;

  try {
    localStorage.removeItem(LEGACY_POS_KEY);
  } catch (_) {}

  const isEn = () => {
    const lang = window.__YTMR_CONFIG__?.system?.language || '';
    return typeof lang === 'string' && lang.toLowerCase().startsWith('en');
  };

  const labels = () =>
    isEn()
      ? {
          drag: 'Drag mini-player (double-click to reset)',
          hide: 'Hide mini-player',
          show: 'Show mini-player',
        }
      : {
          drag: 'Переместить мини-плеер (двойной клик — сброс)',
          hide: 'Скрыть мини-плеер',
          show: 'Показать мини-плеер',
        };

  const loadOffset = () => {
    try {
      const raw = localStorage.getItem(OFFSET_KEY);
      if (!raw) return { dx: 0, dy: 0 };
      const p = JSON.parse(raw);
      if (p && Number.isFinite(p.dx) && Number.isFinite(p.dy)) {
        return { dx: p.dx, dy: p.dy };
      }
    } catch (_) {}
    return { dx: 0, dy: 0 };
  };

  const saveOffset = (off) => {
    try {
      if (off && (off.dx !== 0 || off.dy !== 0)) {
        localStorage.setItem(OFFSET_KEY, JSON.stringify({ dx: Math.round(off.dx), dy: Math.round(off.dy) }));
      } else {
        localStorage.removeItem(OFFSET_KEY);
      }
    } catch (_) {}
  };

  const loadHidden = () => {
    try {
      return localStorage.getItem(HIDDEN_KEY) === '1';
    } catch (_) {
      return false;
    }
  };

  const saveHidden = (hidden) => {
    try {
      localStorage.setItem(HIDDEN_KEY, hidden ? '1' : '0');
    } catch (_) {}
  };

  let offset = loadOffset();
  let isHidden = loadHidden();
  let currentPlayer = null;
  let controlsEl = null;
  let restoreBtn = null;
  let styleEl = null;
  let dragState = null;
  let suppressNextClick = false;
  let syncRaf = 0;

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const makeSvg = (dList, viewBox = '0 0 24 24', size = 16) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const def of dList) {
      if (typeof def === 'string') {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', def);
        svg.appendChild(path);
      } else if (def.tag === 'circle') {
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('cx', String(def.cx));
        c.setAttribute('cy', String(def.cy));
        c.setAttribute('r', String(def.r));
        if (def.fill) c.setAttribute('fill', def.fill);
        if (def.stroke) c.setAttribute('stroke', def.stroke);
        svg.appendChild(c);
      }
    }
    return svg;
  };

  const createGripIcon = () =>
    makeSvg(
      [
        { tag: 'circle', cx: 12, cy: 6, r: 1.8, fill: 'currentColor', stroke: 'none' },
        { tag: 'circle', cx: 12, cy: 12, r: 1.8, fill: 'currentColor', stroke: 'none' },
        { tag: 'circle', cx: 12, cy: 18, r: 1.8, fill: 'currentColor', stroke: 'none' },
      ],
      '0 0 24 24',
      16,
    );

  const createEyeOffIcon = (size = 15) =>
    makeSvg(
      [
        'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94',
        'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19',
        'M14.12 14.12a3 3 0 1 1-4.24-4.24',
        'M1 1l22 22',
      ],
      '0 0 24 24',
      size,
    );

  const createEyeIcon = (size = 20) =>
    makeSvg(
      [
        'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z',
        { tag: 'circle', cx: 12, cy: 12, r: 3 },
      ],
      '0 0 24 24',
      size,
    );

  const ensureStyles = () => {
    if (styleEl && styleEl.isConnected) return;
    styleEl = document.getElementById('ytmr-miniplayer-style') || document.createElement('style');
    styleEl.id = 'ytmr-miniplayer-style';
    styleEl.textContent = `
      ytmusic-player.ytmr-mp-active {
        transition: opacity 150ms ease !important;
      }
      ytmusic-player.ytmr-mp-dragging {
        transition: none !important;
        cursor: grabbing !important;
        user-select: none !important;
      }
      ytmusic-player.ytmr-mp-hidden {
        opacity: 0 !important;
        pointer-events: none !important;
        visibility: hidden !important;
      }
      #ytmr-mp-controls {
        position: absolute;
        top: 6px;
        left: 6px;
        z-index: 25;
        display: flex;
        align-items: center;
        gap: 4px;
        opacity: 0;
        transform: translateY(-2px);
        transition: opacity 150ms ease, transform 150ms ease;
        pointer-events: none;
      }
      ytmusic-player.ytmr-mp-active:hover #ytmr-mp-controls,
      ytmusic-player.ytmr-mp-dragging #ytmr-mp-controls,
      #ytmr-mp-controls:focus-within {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
      .ytmr-mp-btn {
        width: 26px;
        height: 26px;
        border: none;
        border-radius: 50%;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: rgba(18, 18, 22, 0.72);
        color: #fff;
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        transition: background 140ms ease, transform 120ms ease;
      }
      .ytmr-mp-btn:hover {
        background: rgba(28, 28, 34, 0.92);
        transform: scale(1.06);
      }
      .ytmr-mp-btn:active {
        transform: scale(0.96);
      }
      .ytmr-mp-grip {
        cursor: grab;
        width: 22px;
        border-radius: 10px;
      }
      ytmusic-player.ytmr-mp-dragging .ytmr-mp-grip {
        cursor: grabbing;
      }
      #ytmr-mp-restore:hover {
        background: rgba(255, 255, 255, 0.1) !important;
        color: #ffffff !important;
      }
      #ytmr-mp-restore:active {
        background: rgba(255, 255, 255, 0.16) !important;
        transform: scale(0.95);
      }
    `;
    (document.head || document.documentElement).appendChild(styleEl);
  };

  const getPlayerBarHeight = () => {
    const bar = document.querySelector('ytmusic-player-bar');
    if (bar) {
      const h = bar.getBoundingClientRect().height;
      if (h > 20) return h;
    }
    return 72;
  };

  const isPlayerPageOpen = () =>
    Boolean(document.querySelector('ytmusic-app-layout')?.hasAttribute('player-page-open'));

  const getUiState = (player) =>
    player?.getAttribute('player-ui-state') ||
    document.querySelector('ytmusic-player-page')?.getAttribute('player-ui-state') ||
    '';

  const isMiniplayerActive = (player) => {
    if (!player || !player.isConnected) return false;
    if (isPlayerPageOpen()) return false;
    if (document.fullscreenElement) return false;
    const state = getUiState(player);
    return state === 'MINIPLAYER';
  };

  const applyOffset = (player, off, clamp = true) => {
    if (!player) return off;
    let dx = Number.isFinite(off?.dx) ? off.dx : 0;
    let dy = Number.isFinite(off?.dy) ? off.dy : 0;

    if (dx === 0 && dy === 0) {
      player.style.removeProperty('translate');
      return { dx: 0, dy: 0 };
    }

    player.style.setProperty('translate', `${dx}px ${dy}px`, 'important');

    if (clamp) {
      const rect = player.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        const minLeft = 8;
        const maxLeft = Math.max(minLeft, window.innerWidth - rect.width - 8);
        const minTop = 36;
        const maxTop = Math.max(minTop, window.innerHeight - getPlayerBarHeight() - rect.height - 8);

        let adjustX = 0;
        let adjustY = 0;
        if (rect.left < minLeft) adjustX = minLeft - rect.left;
        else if (rect.left > maxLeft) adjustX = maxLeft - rect.left;
        if (rect.top < minTop) adjustY = minTop - rect.top;
        else if (rect.top > maxTop) adjustY = maxTop - rect.top;

        if (adjustX !== 0 || adjustY !== 0) {
          dx += adjustX;
          dy += adjustY;
          player.style.setProperty('translate', `${dx}px ${dy}px`, 'important');
        }
      }
    }
    return { dx, dy };
  };

  const clearOffset = (player) => {
    if (!player) return;
    player.classList.remove('ytmr-mp-dragging');
    player.style.removeProperty('translate');
    player.style.removeProperty('left');
    player.style.removeProperty('top');
  };

  const ensureControls = (player) => {
    if (!player) return;
    const txt = labels();
    if (!controlsEl || !controlsEl.isConnected || controlsEl.parentElement !== player) {
      controlsEl?.remove();
      controlsEl = document.createElement('div');
      controlsEl.id = 'ytmr-mp-controls';

      const gripBtn = document.createElement('button');
      gripBtn.type = 'button';
      gripBtn.className = 'ytmr-mp-btn ytmr-mp-grip';
      gripBtn.title = txt.drag;
      gripBtn.setAttribute('aria-label', txt.drag);
      gripBtn.appendChild(createGripIcon());
      gripBtn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        startDrag(e, player, true);
      });
      gripBtn.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        offset = { dx: 0, dy: 0 };
        saveOffset(offset);
        clearOffset(player);
      });
      gripBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });

      const hideBtn = document.createElement('button');
      hideBtn.type = 'button';
      hideBtn.className = 'ytmr-mp-btn ytmr-mp-eye';
      hideBtn.title = txt.hide;
      hideBtn.setAttribute('aria-label', txt.hide);
      hideBtn.appendChild(createEyeOffIcon(15));
      hideBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      hideBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        isHidden = true;
        saveHidden(true);
        sync();
      });

      controlsEl.appendChild(gripBtn);
      controlsEl.appendChild(hideBtn);
      player.appendChild(controlsEl);
    }
  };

  const getRestoreMount = () => {
    const toggleBtn =
      document.querySelector('ytmusic-player-bar .toggle-player-page-button') ||
      document.querySelector('.toggle-player-page-button');
    if (toggleBtn && toggleBtn.parentElement) {
      return { parent: toggleBtn.parentElement, before: toggleBtn };
    }
    const rightBtns = document.querySelector('ytmusic-player-bar .right-controls-buttons');
    if (rightBtns) {
      return { parent: rightBtns, before: null };
    }
    const bar = document.querySelector('ytmusic-player-bar');
    if (bar) {
      return { parent: bar, before: null };
    }
    return null;
  };

  const ensureRestoreBtn = () => {
    const mount = getRestoreMount();
    if (!mount) return null;
    if (!restoreBtn) {
      restoreBtn = document.getElementById('ytmr-mp-restore') || document.createElement('button');
      restoreBtn.id = 'ytmr-mp-restore';
      restoreBtn.type = 'button';
      restoreBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        isHidden = !isHidden;
        saveHidden(isHidden);
        sync();
      };
    }
    const stateKey = isHidden ? 'hidden' : 'shown';
    if (restoreBtn.dataset.state !== stateKey) {
      const txt = labels();
      restoreBtn.dataset.state = stateKey;
      while (restoreBtn.firstChild) restoreBtn.removeChild(restoreBtn.firstChild);
      restoreBtn.appendChild(isHidden ? createEyeIcon(20) : createEyeOffIcon(19));
      restoreBtn.title = isHidden ? txt.show : txt.hide;
      restoreBtn.setAttribute('aria-label', isHidden ? txt.show : txt.hide);
    }
    restoreBtn.style.setProperty('width', '40px', 'important');
    restoreBtn.style.setProperty('height', '40px', 'important');
    restoreBtn.style.setProperty('min-width', '40px', 'important');
    restoreBtn.style.setProperty('padding', '0', 'important');
    restoreBtn.style.setProperty('margin', '0 2px', 'important');
    restoreBtn.style.setProperty('border', 'none', 'important');
    restoreBtn.style.setProperty('border-radius', '50%', 'important');
    restoreBtn.style.setProperty('background', 'transparent', 'important');
    restoreBtn.style.setProperty('color', isHidden ? '#ffffff' : 'rgba(255, 255, 255, 0.55)', 'important');
    restoreBtn.style.setProperty('align-items', 'center', 'important');
    restoreBtn.style.setProperty('justify-content', 'center', 'important');
    restoreBtn.style.setProperty('cursor', 'pointer', 'important');
    restoreBtn.style.setProperty('flex', '0 0 auto', 'important');
    restoreBtn.style.setProperty('transition', 'background 140ms ease, color 140ms ease, transform 120ms ease', 'important');
    if (restoreBtn.parentElement !== mount.parent) {
      if (mount.before) mount.parent.insertBefore(restoreBtn, mount.before);
      else mount.parent.appendChild(restoreBtn);
    }
    return restoreBtn;
  };

  const isInteractiveTarget = (target) => {
    if (!(target instanceof Element)) return false;
    if (target.closest('#ytmr-mp-controls')) return true;
    return Boolean(
      target.closest(
        'button, a, tp-yt-paper-icon-button, yt-icon-button, .ytp-button, .ytp-chrome-controls, input, [role="slider"]',
      ),
    );
  };

  const startDrag = (e, player, immediate) => {
    if (!isMiniplayerActive(player) || isHidden) return;
    dragState = {
      player,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originDx: offset.dx,
      originDy: offset.dy,
      active: Boolean(immediate),
    };
    if (immediate) {
      e.preventDefault();
      e.stopPropagation();
      player.classList.add('ytmr-mp-dragging');
    }
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
  };

  const onPointerMove = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const moveX = e.clientX - dragState.startX;
    const moveY = e.clientY - dragState.startY;
    if (!dragState.active) {
      if (Math.hypot(moveX, moveY) < DRAG_THRESHOLD) return;
      dragState.active = true;
      suppressNextClick = true;
      dragState.player.classList.add('ytmr-mp-dragging');
    }
    e.preventDefault();
    offset = applyOffset(
      dragState.player,
      { dx: dragState.originDx + moveX, dy: dragState.originDy + moveY },
      true,
    );
  };

  const onPointerUp = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wasActive = dragState.active;
    const player = dragState.player;
    dragState = null;
    window.removeEventListener('pointermove', onPointerMove, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerUp, true);
    player?.classList.remove('ytmr-mp-dragging');
    if (wasActive) {
      saveOffset(offset);
    }
    if (suppressNextClick) {
      setTimeout(() => {
        suppressNextClick = false;
      }, 60);
    }
  };

  const bindPlayer = (player) => {
    if (currentPlayer === player) return;
    currentPlayer = player;
    player.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 || !isMiniplayerActive(player) || isHidden) return;
        if (isInteractiveTarget(e.target)) return;
        startDrag(e, player, false);
      },
      true,
    );
    player.addEventListener(
      'click',
      (e) => {
        if (suppressNextClick) {
          suppressNextClick = false;
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
  };

  const sync = () => {
    syncRaf = 0;
    try {
      ensureStyles();
      const player = document.querySelector('ytmusic-player');
      const rBtn = ensureRestoreBtn();
      const isFs = Boolean(document.fullscreenElement);
      if (rBtn) {
        rBtn.style.setProperty('display', isHidden && !isFs ? 'inline-flex' : 'none', 'important');
      }

      if (!player) return;
      bindPlayer(player);

      const active = isMiniplayerActive(player);
      if (!active) {
        player.classList.remove('ytmr-mp-active', 'ytmr-mp-hidden');
        clearOffset(player);
        if (controlsEl) controlsEl.style.display = 'none';
        return;
      }

      player.classList.add('ytmr-mp-active');
      ensureControls(player);
      if (controlsEl) controlsEl.style.display = '';

      offset = applyOffset(player, offset, !isHidden);

      if (isHidden) {
        player.classList.add('ytmr-mp-hidden');
      } else {
        player.classList.remove('ytmr-mp-hidden');
      }
    } catch (e) {
      console.error('[YTMR-MP]', e);
    }
  };

  const scheduleSync = () => {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(sync);
  };

  const start = () => {
    ensureStyles();
    sync();
    const mo = new MutationObserver(scheduleSync);
    mo.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['player-ui-state', 'player-page-open'],
    });
    window.addEventListener('resize', scheduleSync, { passive: true });
    document.addEventListener('fullscreenchange', scheduleSync);
    setInterval(sync, 1000);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
