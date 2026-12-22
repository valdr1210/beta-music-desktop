(() => {
  'use strict';

  const DEFAULT_CFG = {
    enabled: true,
    showYourMix: true,
    limitShelves: true,
    minimalCards: true,
    preset: 'oled',
    css: '',
  };

  function mods() {
    return window.YTMR?._designModules || {};
  }

  function applyAll(rawCfg) {
    document.body?.classList.add('ytmr-new-design');
    const cfg = Object.assign({}, DEFAULT_CFG, rawCfg || {});
    const { customCss, yourMix, cleanHome } = mods();

    if (customCss) {
      const cssPayload = { enabled: true, preset: cfg.preset, css: cfg.css };
      if (customCss._active) {
        customCss.onConfigChange?.(cssPayload);
      } else {
        customCss._active = true;
        customCss.start?.(cssPayload);
      }
    }

    if (yourMix) {
      if (cfg.showYourMix) {
        if (!yourMix._active) {
          yourMix._active = true;
          yourMix.start?.();
        }
      } else if (yourMix._active) {
        yourMix._active = false;
        yourMix.stop?.();
      }
    }

    if (cleanHome) {
      const homePayload = {
        enabled: true,
        limitShelves: cfg.limitShelves,
        minimalCards: cfg.minimalCards,
      };
      if (cfg.limitShelves || cfg.minimalCards) {
        if (cleanHome._active) {
          cleanHome.onConfigChange?.(homePayload);
        } else {
          cleanHome._active = true;
          cleanHome.start?.(homePayload);
        }
      } else if (cleanHome._active) {
        cleanHome._active = false;
        cleanHome.stop?.();
      }
    }
  }

  function stopAll() {
    document.body?.classList.remove('ytmr-new-design');
    const { customCss, yourMix, cleanHome } = mods();
    if (customCss?._active) {
      customCss._active = false;
      customCss.stop?.();
    }
    if (yourMix?._active) {
      yourMix._active = false;
      yourMix.stop?.();
    }
    if (cleanHome?._active) {
      cleanHome._active = false;
      cleanHome.stop?.();
    }
  }

  window.YTMR?.registerPlugin?.({
    id: 'newDesign',
    category: 'theme',
    name: 'Новый дизайн',
    description:
      'Обновлённая главная: карточка «Ваш микс», спокойная лента без перегруза, минималистичные карточки и оформление (пресеты / свой CSS).',
    defaultConfig: DEFAULT_CFG,
    settings: [
      {
        key: 'showYourMix',
        type: 'toggle',
        label: 'Карточка «Ваш микс»',
        description: 'Анимированная волна вверху главной страницы.',
      },
      {
        key: 'limitShelves',
        type: 'toggle',
        label: 'Только основные полки',
        description:
          'Оставить «Послушать ещё раз», «Миксы из треков», «Альбомы для вас» и «Миксы для вас». Остальное — по кнопке внизу.',
      },
      {
        key: 'minimalCards',
        type: 'toggle',
        label: 'Минималистичные карточки',
        description:
          'Скругление 12px, спокойные заголовки и кнопки Play только при наведении.',
      },
      {
        key: 'preset',
        type: 'select',
        label: 'Пресет',
        options: [
          { value: 'none', label: 'Нет' },
          { value: 'oled', label: 'AMOLED' },
          { value: 'md3', label: 'MD3' },
          { value: 'gruvbox', label: 'Gruvbox' },
          { value: 'compact', label: 'Компакт' },
        ],
      },
      {
        key: 'css',
        type: 'textarea',
        label: 'Свой CSS',
        placeholder: '/* Например: ytmusic-player-bar { background: #0c0c10 !important; } */',
      },
    ],
    start(cfg) {
      applyAll(cfg);
    },
    onConfigChange(cfg) {
      applyAll(cfg);
    },
    stop() {
      stopAll();
    },
  });
})();
