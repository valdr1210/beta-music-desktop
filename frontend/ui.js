(function () {
  const { h, invoke } = window.YTMR;
  const t = (key) => window.YTMR_I18N?.t(key) || key;
  const tr = (ruText) => window.YTMR_I18N?.tr?.(ruText) ?? ruText;

  let shadow = null;
  let modalBackdrop = null;
  let hubEl = null;
  let hubBodyEl = null;
  let hubTitleEl = null;
  const tabLabels = {};
  let navTitleEl = null;
  const tbLabels = {};
  let tabButtons = {};
  let activeTab = 'plugins';
  const expandedPlugins = new Set();
  let toastEl = null;
  let toastTimer = null;
  let hudEl = null;
  let hudTimer = null;
  let prevFocusedEl = null;

  const ACCENT_PRESETS = [
    { hex: '#EADDFF', label: 'Lavender' },
    { hex: '#9fe870', label: 'Emerald' },
    { hex: '#60cdff', label: 'Blue' },
    { hex: '#cfbcff', label: 'Purple' },
    { hex: '#ffb77c', label: 'Amber' },
    { hex: '#ffb0cd', label: 'Rose' },
  ];

  const GRUVBOX_ACCENT_PRESETS = [
    { hex: '#fabd2f', label: 'Жёлтый' },
    { hex: '#fe8019', label: 'Оранжевый' },
    { hex: '#fb4934', label: 'Красный' },
    { hex: '#b8bb26', label: 'Зелёный' },
    { hex: '#8ec07c', label: 'Бирюзовый' },
    { hex: '#83a598', label: 'Синий' },
    { hex: '#d3869b', label: 'Фиолетовый' },
  ];

  // Official Google Material Symbols Rounded (viewBox 0 -960 960 960)
  const ICONS = {
    plugins: 'M352-120H200q-33 0-56.5-23.5T120-200v-152q48 0 84-30.5t36-77.5q0-47-36-77.5T120-568v-152q0-33 23.5-56.5T200-800h160q0-42 29-71t71-29q42 0 71 29t29 71h160q33 0 56.5 23.5T800-720v160q42 0 71 29t29 71q0 42-29 71t-71 29v160q0 33-23.5 56.5T720-120H568q0-50-31.5-85T460-240q-45 0-76.5 35T352-120Zm-152-80h85q24-66 77-93t98-27q45 0 98 27t77 93h85v-240h80q8 0 14-6t6-14q0-8-6-14t-14-6h-80v-240H480v-80q0-8-6-14t-14-6q-8 0-14 6t-6 14v80H200v88q54 20 87 67t33 105q0 57-33 104t-87 68v88Zm260-260Z',
    palette: 'M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 32.5-156t88-127Q256-817 330-848.5T488-880q80 0 151 27.5t124.5 76q53.5 48.5 85 115T880-518q0 115-70 176.5T640-280h-74q-9 0-12.5 5t-3.5 11q0 12 15 34.5t15 51.5q0 50-27.5 74T480-80Zm0-400Zm-220 40q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm120-160q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm200 0q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17Zm120 160q26 0 43-17t17-43q0-26-17-43t-43-17q-26 0-43 17t-17 43q0 26 17 43t43 17ZM480-160q9 0 14.5-5t5.5-13q0-14-15-33t-15-57q0-42 29-67t71-25h70q66 0 113-38.5T800-518q0-121-92.5-201.5T488-800q-136 0-232 93t-96 227q0 133 93.5 226.5T480-160Z',
    settings: 'M433-80q-27 0-46.5-18T363-142l-9-66q-13-5-24.5-12T307-235l-62 26q-25 11-50 2t-39-32l-47-82q-14-23-8-49t27-43l53-40q-1-7-1-13.5v-27q0-6.5 1-13.5l-53-40q-21-17-27-43t8-49l47-82q14-23 39-32t50 2l62 26q11-8 23-15t24-12l9-66q4-26 23.5-44t46.5-18h94q27 0 46.5 18t23.5 44l9 66q13 5 24.5 12t22.5 15l62-26q25-11 50-2t39 32l47 82q14 23 8 49t-27 43l-53 40q1 7 1 13.5v27q0 6.5-2 13.5l53 40q21 17 27 43t-8 49l-48 82q-14 23-39 32t-50-2l-60-26q-11 8-23 15t-24 12l-9 66q-4 26-23.5 44T527-80h-94Zm7-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z',
    check: 'm382-354 339-339q12-12 28-12t28 12q12 12 12 28.5T777-636L410-268q-12 12-28 12t-28-12L182-440q-12-12-11.5-28.5T183-497q12-12 28.5-12t28.5 12l142 143Z',
    tune: 'M480-120q-17 0-28.5-11.5T440-160v-160q0-17 11.5-28.5T480-360q17 0 28.5 11.5T520-320v40h280q17 0 28.5 11.5T840-240q0 17-11.5 28.5T800-200H520v40q0 17-11.5 28.5T480-120Zm-320-80q-17 0-28.5-11.5T120-240q0-17 11.5-28.5T160-280h160q17 0 28.5 11.5T360-240q0 17-11.5 28.5T320-200H160Zm160-160q-17 0-28.5-11.5T280-400v-40H160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520h120v-40q0-17 11.5-28.5T320-600q17 0 28.5 11.5T360-560v160q0 17-11.5 28.5T320-360Zm160-80q-17 0-28.5-11.5T440-480q0-17 11.5-28.5T480-520h320q17 0 28.5 11.5T840-480q0 17-11.5 28.5T800-440H480Zm160-160q-17 0-28.5-11.5T600-640v-160q0-17 11.5-28.5T640-840q17 0 28.5 11.5T680-800v40h120q17 0 28.5 11.5T840-720q0 17-11.5 28.5T800-680H680v40q0 17-11.5 28.5T640-600Zm-480-80q-17 0-28.5-11.5T120-720q0-17 11.5-28.5T160-760h320q17 0 28.5 11.5T520-720q0 17-11.5 28.5T480-680H160Z',
    close: 'M480-424 284-228q-11 11-28 11t-28-11q-11-11-11-28t11-28l196-196-196-196q-11-11-11-28t11-28q11-11 28-11t28 11l196 196 196-196q11-11 28-11t28 11q11 11 11 28t-11 28L536-480l196 196q11 11 11 28t-11 28q-11 11-28 11t-28-11L480-424Z',
    minimize: 'M240-440q-17 0-28.5-11.5T200-480q0-17 11.5-28.5T240-520h480q17 0 28.5 11.5T760-480q0 17-11.5 28.5T720-440H240Z',
    language: 'M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 31.5-155.5t86-127Q252-817 325-848.5T480-880q83 0 155.5 31.5t127 86q54.5 54.5 86 127T880-480q0 82-31.5 155t-86 127.5q-54.5 54.5-127 86T480-80Zm0-82q26-36 45-75t31-83H404q12 44 31 83t45 75Zm-104-16q-18-33-31.5-68.5T322-320H204q29 50 72.5 87t99.5 55Zm208 0q56-18 99.5-55t72.5-87H638q-9 38-22.5 73.5T584-178ZM170-400h136q-3-20-4.5-39.5T300-480q0-21 1.5-40.5T306-560H170q-5 20-7.5 39.5T160-480q0 21 2.5 40.5T170-400Zm216 0h188q3-20 4.5-39.5T580-480q0-21-1.5-40.5T574-560H386q-3 20-4.5 39.5T380-480q0 21 1.5 40.5T386-400Zm268 0h136q5-20 7.5-39.5T800-480q0-21-2.5-40.5T790-560H654q3 20 4.5 39.5T660-480q0 21-1.5 40.5T654-400Zm-16-240h118q-29-50-72.5-87T584-782q18 33 31.5 68.5T638-640Zm-234 0h152q-12-44-31-83t-45-75q-26 36-45 75t-31 83Zm-200 0h118q9-38 22.5-73.5T376-782q-56 18-99.5 55T204-640Z',
  };

  const svgIcon = (pathD, size = 16) =>
    h(
      'svg',
      {
        width: size,
        height: size,
        viewBox: '0 -960 960 960',
        fill: 'currentColor',
        'aria-hidden': 'true',
      },
      h('path', { d: pathD }),
    );

  const brandIcon = () =>
    h(
      'svg',
      { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
      h('circle', { cx: 12, cy: 12, r: 10, fill: '#FF0033' }),
      h('circle', { cx: 12, cy: 12, r: 5.5, stroke: '#FFFFFF', 'stroke-width': '1.2' }),
      h('path', { d: 'M10.5 9.5L15 12l-4.5 2.5V9.5z', fill: '#FFFFFF' }),
    );

  const m3Switch = (checked, label, onToggle) =>
    h(
      'button',
      {
        className: `m3-switch ${checked ? 'on' : ''}`,
        role: 'switch',
        'aria-checked': String(Boolean(checked)),
        'aria-label': label,
        onClick: onToggle,
      },
      h(
        'span',
        { className: 'm3-switch-thumb' },
        checked ? svgIcon(ICONS.check, 12, 2.5) : null,
      ),
    );

  const renderSettingControl = (pluginId, setting, cfg) => {
    const val = cfg[setting.key];
    if (setting.type === 'toggle') {
      const on = Boolean(val);
      return h(
        'div',
        { className: 'list-row', style: { width: '100%' } },
        h(
          'div',
          { className: 'list-text' },
          h('div', { className: 'list-title' }, tr(setting.label)),
          setting.description ? h('div', { className: 'list-desc' }, tr(setting.description)) : null,
        ),
        m3Switch(on, tr(setting.label || setting.key), () =>
          window.YTMR.updatePluginConfig(pluginId, { [setting.key]: !on }),
        ),
      );
    }
    if (setting.type === 'chip') {
      const on = Boolean(val);
      return h(
        'button',
        {
          className: `m3-chip ${on ? 'on' : ''}`,
          'aria-pressed': String(on),
          onClick: () =>
            window.YTMR.updatePluginConfig(pluginId, { [setting.key]: !on }),
        },
        on ? svgIcon(ICONS.check, 13, 2.2) : null,
        tr(setting.label),
      );
    }
    if (setting.type === 'select') {
      return h(
        'div',
        { className: 'control-group' },
        h('span', {}, tr(setting.label)),
        h(
          'div',
          { className: 'm3-segmented', role: 'group', 'aria-label': tr(setting.label) },
          setting.options.map((opt) => {
            const selected = String(val) === String(opt.value);
            const nextVal =
              typeof opt.value === 'number' ? Number(opt.value) : opt.value;
            return h(
              'button',
              {
                className: `m3-seg-btn ${selected ? 'on' : ''}`,
                'aria-pressed': String(selected),
                onClick: () =>
                  window.YTMR.updatePluginConfig(pluginId, {
                    [setting.key]: nextVal,
                  }),
              },
              selected ? svgIcon(ICONS.check, 12, 2.2) : null,
              tr(opt.label),
            );
          }),
        ),
      );
    }
    if (setting.type === 'range') {
      const valSpan = h('span', { className: 'slider-val' }, `${val}${setting.unit || ''}`);
      return h(
        'label',
        { className: 'control-group' },
        tr(setting.label),
        h('input', {
          type: 'range',
          className: 'm3-slider',
          min: setting.min,
          max: setting.max,
          step: setting.step || 1,
          value: val,
          'aria-label': tr(setting.label),
          onInput: (e) => {
            const num = Number(e.target.value);
            valSpan.textContent = `${num}${setting.unit || ''}`;
            window.YTMR.updatePluginConfig(
              pluginId,
              { [setting.key]: num },
              { skipUiUpdate: true },
            );
          },
        }),
        valSpan,
      );
    }
    if (setting.type === 'textarea') {
      let saveTimer = null;
      const ta = h('textarea', {
        className: 'm3-textarea',
        rows: 5,
        placeholder: setting.placeholder || '',
        'aria-label': setting.label,
        onInput: (e) => {
          const nextCss = e.target.value;
          clearTimeout(saveTimer);
          saveTimer = setTimeout(() => {
            window.YTMR.updatePluginConfig(
              pluginId,
              { [setting.key]: nextCss },
              { skipUiUpdate: true },
            );
          }, 250);
        },
        onKeydown: (e) => {
          if (e.ctrlKey && e.key === 'Enter') {
            clearTimeout(saveTimer);
            window.YTMR.updatePluginConfig(
              pluginId,
              { [setting.key]: ta.value },
              { skipUiUpdate: true },
            );
            window.YTMR.toast(tr('CSS применён'));
          }
        },
      });
      ta.value = val || '';

      return h(
        'div',
        { className: 'control-block' },
        h(
          'div',
          { className: 'control-block-head' },
          h('span', {}, tr(setting.label)),
          h(
            'div',
            { style: { display: 'flex', gap: '6px' } },
            h(
              'button',
              {
                className: 'm3-tonal-btn sm',
                onClick: () => {
                  clearTimeout(saveTimer);
                  ta.value = '';
                  window.YTMR.updatePluginConfig(pluginId, { [setting.key]: '' });
                },
              },
              tr('Очистить'),
            ),
            h(
              'button',
              {
                className: 'm3-tonal-btn sm',
                onClick: () => {
                  clearTimeout(saveTimer);
                  window.YTMR.updatePluginConfig(
                    pluginId,
                    { [setting.key]: ta.value },
                    { skipUiUpdate: true },
                  );
                  window.YTMR.toast(tr('CSS применён'));
                },
              },
              tr('Применить'),
            ),
          ),
        ),
        ta,
      );
    }
    if (setting.type === 'actions') {
      return h(
        'div',
        { className: 'control-group' },
        h('span', {}, tr(setting.label)),
        h(
          'div',
          { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
          (setting.buttons || []).map((btn) =>
            h(
              'button',
              {
                className: 'm3-tonal-btn sm',
                onClick: () =>
                  setting.onAction?.(
                    btn.id,
                    window.YTMR.getPluginConfig(pluginId),
                  ),
              },
              tr(btn.label),
            ),
          ),
        ),
      );
    }
    if (setting.type === 'custom' && typeof setting.render === 'function') {
      return setting.render(h, window.YTMR.getPluginConfig(pluginId), pluginId);
    }
    return null;
  };

  const buildPluginItem = (plg, { alwaysExpand = false } = {}) => {
    const cfg = window.YTMR.getPluginConfig(plg.id);
    const enabled = Boolean(cfg.enabled);
    const hasSettings = Array.isArray(plg.settings) && plg.settings.length > 0;
    const isExpanded = enabled && hasSettings && (alwaysExpand || expandedPlugins.has(plg.id));

    return h(
      'div',
      { className: 'list-item' },
      h(
        'div',
        { className: 'list-row' },
        h(
          'div',
          { className: 'list-text' },
          h('div', { className: 'list-title' }, tr(plg.name)),
          h('div', { className: 'list-desc' }, tr(plg.description)),
          plg.footerLink && plg.footerLink.url
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'm3-inline-link',
                  onClick: (e) => {
                    e.stopPropagation();
                    window.YTMR.invoke('ytmr_open_external', { url: plg.footerLink.url }).catch(() => {});
                  },
                },
                h('span', {}, tr(plg.footerLink.label)),
                svgIcon('M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z', 13),
              )
            : null,
        ),
        h(
          'div',
          { className: 'item-actions' },
          enabled && hasSettings && !alwaysExpand
            ? h(
                'button',
                {
                  className: `expand-btn ${isExpanded ? 'on' : ''}`,
                  title: tr('Параметры расширения'),
                  'aria-label': tr(plg.name),
                  'aria-expanded': String(isExpanded),
                  onClick: () => {
                    if (expandedPlugins.has(plg.id)) {
                      expandedPlugins.delete(plg.id);
                    } else {
                      expandedPlugins.add(plg.id);
                    }
                    renderHubModal();
                  },
                },
                svgIcon(ICONS.tune, 17),
              )
            : null,
          m3Switch(enabled, plg.name, () =>
            window.YTMR.updatePluginConfig(plg.id, { enabled: !enabled }),
          ),
        ),
      ),
      isExpanded
        ? h(
            'div',
            { className: 'list-controls' },
            plg.settings.map((s) => renderSettingControl(plg.id, s, cfg)),
          )
        : null,
    );
  };

  const buildPluginsTab = (tabPlugins) => {
    const playbackIds = new Set(['adblocker', 'sponsorblock', 'skipDisliked']);
    const playback = tabPlugins.filter((p) => playbackIds.has(p.id));
    const interfacePlgs = tabPlugins.filter((p) => !playbackIds.has(p.id));

    const groups = [];
    if (playback.length) {
      groups.push(
        h(
          'div',
          {},
          h('div', { className: 'section-label' }, t('playbackSection')),
          h('div', { className: 'list-group' }, playback.map((p) => buildPluginItem(p))),
        ),
      );
    }
    if (interfacePlgs.length) {
      groups.push(
        h(
          'div',
          {},
          h('div', { className: 'section-label' }, tr('Плеер и управление')),
          h('div', { className: 'list-group' }, interfacePlgs.map((p) => buildPluginItem(p))),
        ),
      );
    }
    return groups;
  };

  const buildSystemTab = () => {
    const sys = window.YTMR.config.system || {};
    const sysItem = (key, title, desc, defVal = false) => {
      const on = sys[key] ?? defVal;
      return h(
        'div',
        { className: 'list-item' },
        h(
          'div',
          { className: 'list-row' },
          h(
            'div',
            { className: 'list-text' },
            h('div', { className: 'list-title' }, title),
            h('div', { className: 'list-desc' }, desc),
          ),
          m3Switch(on, title, () => window.YTMR.setSystemOption(key, !on)),
        ),
      );
    };

    const proxyVal = sys.proxy || 'system';
    const proxyLower = String(proxyVal).toLowerCase();
    const proxyMode =
      ['off', 'none', 'direct'].includes(proxyLower)
        ? 'off'
        : proxyLower === 'system'
          ? 'system'
          : 'custom';
    const proxyInput = h('input', {
      type: 'text',
      className: 'm3-input',
      value: proxyMode === 'custom' && proxyVal !== 'custom' ? proxyVal : '',
      placeholder:
        proxyVal === 'custom'
          ? tr('Прокси с авторизацией активен (введите новый для замены)')
          : 'socks5://127.0.0.1:1080 / http://127.0.0.1:7890',
      'aria-label': tr('Адрес прокси-сервера'),
    });

    const setProxyMode = async (modeVal, msg) => {
      await window.YTMR.setSystemOption('proxy', modeVal);
      window.YTMR.toast(msg);
    };

    return [
      h(
        'div',
        {},
        h('div', { className: 'section-label' }, t('windowSection')),
        h(
          'div',
          { className: 'list-group' },
          sysItem(
            'alwaysOnTop',
            t('alwaysOnTop'),
            t('alwaysOnTopDesc'),
            false,
          ),
          sysItem(
            'tray',
            t('tray'),
            t('trayDesc'),
            false,
          ),
          sysItem(
            'trayClickPlayPause',
            t('trayClick'),
            t('trayClickDesc'),
            false,
          ),
          sysItem(
            'startAtLogin',
            t('autostart'),
            t('autostartDesc'),
            false,
          ),
          sysItem(
            'resumeLastTrack',
            t('resumeLast'),
            t('resumeLastDesc'),
            true,
          ),
        ),
      ),
      h(
        'div',
        {},
        h('div', { className: 'section-label' }, tr('Сеть и конфигурация')),
        h(
          'div',
          { className: 'list-group' },
          h(
            'div',
            { className: 'list-item' },
            h(
              'div',
              { className: 'list-text' },
              h(
                'div',
                { className: 'list-title' },
                tr('Прокси-сервер'),
                h(
                  'span',
                  { className: 'list-badge' },
                  proxyMode === 'off'
                    ? tr('Выключен')
                    : proxyMode === 'system'
                      ? tr('Системный')
                      : tr('Свой'),
                ),
              ),
              h(
                'div',
                { className: 'list-desc' },
                tr('Изменение режима прокси применяется после перезапуска приложения.'),
              ),
            ),
            h(
              'div',
              { className: 'm3-segmented', role: 'group', 'aria-label': tr('Режим прокси') },
              [
                { id: 'system', label: tr('Системный'), msg: tr('Включён системный прокси (нужен перезапуск)') },
                { id: 'off', label: tr('Выключен'), msg: tr('Прокси отключён (нужен перезапуск)') },
              ].map((opt) => {
                const on = proxyMode === opt.id;
                return h(
                  'button',
                  {
                    className: `m3-seg-btn ${on ? 'on' : ''}`,
                    'aria-pressed': String(on),
                    onClick: () => setProxyMode(opt.id, opt.msg),
                  },
                  on ? svgIcon(ICONS.check, 12, 2.2) : null,
                  opt.label,
                );
              }),
            ),
            h(
              'div',
              { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
              proxyInput,
              h(
                'button',
                {
                  className: 'm3-tonal-btn sm',
                  onClick: async () => {
                    const val = proxyInput.value.trim();
                    if (!val || /^(system|off|none|direct)$/i.test(val)) {
                      const mode = val ? val.toLowerCase() : 'system';
                      await setProxyMode(
                        mode,
                        mode === 'system'
                          ? tr('Включён системный прокси (нужен перезапуск)')
                          : tr('Прокси отключён (нужен перезапуск)'),
                      );
                      return;
                    }
                    try {
                      const u = new URL(val);
                      if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(u.protocol)) {
                        throw new Error('bad scheme');
                      }
                      await setProxyMode(val, tr('Прокси сохранён (нужен перезапуск)'));
                    } catch (_) {
                      window.YTMR.toast(tr('Неверный адрес прокси (http://, https://, socks5://)'));
                    }
                  },
                },
                tr('Применить'),
              ),
            ),
          ),
          h(
            'div',
            { className: 'list-item' },
            h(
              'div',
              { className: 'list-row' },
              h(
                'div',
                { className: 'list-text' },
                h('div', { className: 'list-title' }, tr('Локальный API (127.0.0.1:8766)')),
                h('div', { className: 'list-desc' }, tr('Требует заголовок X-Api-Token.')),
              ),
              m3Switch(Boolean(sys.localApiEnabled), tr('Локальный API (127.0.0.1:8766)'), () =>
                window.YTMR.setSystemOption('localApiEnabled', !sys.localApiEnabled),
              ),
            ),
            sys.localApiEnabled
              ? h(
                  'div',
                  { style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' } },
                  h('input', {
                    type: 'text',
                    className: 'm3-input',
                    readOnly: true,
                    value: sys.localApiToken || '',
                    'aria-label': 'X-Api-Token',
                  }),
                  h(
                    'button',
                    {
                      className: 'm3-tonal-btn sm',
                      onClick: async () => {
                        try {
                          await navigator.clipboard.writeText(sys.localApiToken || '');
                          window.YTMR.toast(tr('Токен скопирован'));
                        } catch (_) {}
                      },
                    },
                    tr('Копировать'),
                  ),
                  h(
                    'button',
                    {
                      className: 'm3-tonal-btn sm',
                      onClick: () => window.YTMR.setSystemOption('regenerateApiToken', true),
                    },
                    tr('Обновить'),
                  ),
                )
              : null,
          ),
          h(
            'div',
            { className: 'list-item' },
            h(
              'div',
              { className: 'list-row' },
              h(
                'div',
                { className: 'list-text' },
                h('div', { className: 'list-title' }, tr('Конфигурация')),
                h('div', { className: 'list-desc' }, 'ytm-rust-config.json'),
              ),
              h(
                'div',
                { style: { display: 'flex', gap: '8px' } },
                h(
                  'button',
                  {
                    className: 'm3-tonal-btn',
                    onClick: () => window.YTMR.setSystemOption('openConfig', true),
                  },
                  tr('Открыть файл'),
                ),
                h(
                  'button',
                  {
                    className: 'm3-tonal-btn',
                    onClick: () => invoke('ytmr_window_action', { action: 'restart' }),
                  },
                  tr('Перезапустить'),
                ),
              ),
            ),
          ),
        ),
      ),
    ];
  };

  const buildThemesTab = (tabThemes) => {
    const newDesignCfg = window.YTMR.getPluginConfig('newDesign');
    const cssCfg = newDesignCfg?.enabled
      ? newDesignCfg
      : window.YTMR.getPluginConfig('customCss');
    const isGruvbox = Boolean(cssCfg?.enabled && cssCfg?.preset === 'gruvbox');
    const accentKey = isGruvbox ? 'gruvboxAccent' : 'accentColor';
    const presets = isGruvbox ? GRUVBOX_ACCENT_PRESETS : ACCENT_PRESETS;
    const defaultAccent = isGruvbox ? '#fabd2f' : '#eaddff';
    const currentAccent = (
      window.YTMR.config.system?.[accentKey] || defaultAccent
    ).toLowerCase();

    const accentCard = h(
      'div',
      { className: 'list-group' },
      h(
        'div',
        { className: 'list-item' },
        h(
          'div',
          { className: 'list-row' },
          h(
            'div',
            { className: 'list-text' },
            h(
              'div',
              { className: 'list-title' },
              isGruvbox ? t('accentTitleGruvbox') : t('accentTitle'),
            ),
            h(
              'div',
              { className: 'list-desc' },
              isGruvbox ? t('accentDescGruvbox') : t('accentDesc'),
            ),
          ),
          h(
            'div',
            { className: 'color-swatches' },
            presets.map((p) => {
              const isOn = currentAccent === p.hex.toLowerCase();
              return h(
                'button',
                {
                  className: `color-swatch ${isOn ? 'on' : ''}`,
                  style: { backgroundColor: p.hex },
                  title: tr(p.label),
                  'aria-label': tr(p.label),
                  'aria-pressed': String(isOn),
                  onClick: () =>
                    window.YTMR.setSystemOption(accentKey, p.hex),
                },
                isOn ? svgIcon(ICONS.check, 13, 2.5) : null,
              );
            }),
            h(
              'label',
              { className: 'color-picker-wrap', title: 'Свой цвет' },
              h('input', {
                type: 'color',
                className: 'color-picker-input',
                value: /^#[0-9a-f]{3}$/i.test(currentAccent)
                  ? `#${currentAccent[1]}${currentAccent[1]}${currentAccent[2]}${currentAccent[2]}${currentAccent[3]}${currentAccent[3]}`
                  : currentAccent,
                'aria-label': t('customColor'),
                onInput: (e) =>
                  window.YTMR.setSystemOption(accentKey, e.target.value, {
                    skipUiUpdate: true,
                  }),
                onChange: (e) =>
                  window.YTMR.setSystemOption(accentKey, e.target.value),
              }),
              t('customColor'),
            ),
          ),
        ),
      ),
    );

    return [
      accentCard,
      h(
        'div',
        {},
        h('div', { className: 'section-label' }, t('effectsSection')),
        h(
          'div',
          { className: 'list-group' },
          tabThemes.map((p) => buildPluginItem(p, { alwaysExpand: true })),
        ),
      ),
    ];
  };

  const LANG_FLAG_SHAPES = {
    ru_RU: [
      ['rect', { width: 24, height: 6, fill: '#fff' }],
      ['rect', { y: 6, width: 24, height: 6, fill: '#0039a6' }],
      ['rect', { y: 12, width: 24, height: 6, fill: '#d52b1e' }],
    ],
    en_US: [
      ['rect', { width: 24, height: 18, fill: '#b22234' }],
      ['rect', { y: 2.6, width: 24, height: 2, fill: '#fff' }],
      ['rect', { y: 6.6, width: 24, height: 2, fill: '#fff' }],
      ['rect', { y: 10.6, width: 24, height: 2, fill: '#fff' }],
      ['rect', { y: 14.6, width: 24, height: 2, fill: '#fff' }],
      ['rect', { width: 10.5, height: 9.5, fill: '#3c3b6e' }],
      ['circle', { cx: 2.5, cy: 2.5, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 5.2, cy: 2.5, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 7.9, cy: 2.5, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 3.8, cy: 4.8, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 6.6, cy: 4.8, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 2.5, cy: 7.1, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 5.2, cy: 7.1, r: 0.7, fill: '#fff' }],
      ['circle', { cx: 7.9, cy: 7.1, r: 0.7, fill: '#fff' }],
    ],
    zh_CN: [
      ['rect', { width: 24, height: 18, fill: '#de2910' }],
      ['polygon', { points: '5.2,2.6 5.9,4.7 8.1,4.7 6.3,6 7,8.1 5.2,6.8 3.4,8.1 4.1,6 2.3,4.7 4.5,4.7', fill: '#ffde00' }],
      ['circle', { cx: 9.8, cy: 3.1, r: 0.75, fill: '#ffde00' }],
      ['circle', { cx: 11.1, cy: 4.8, r: 0.75, fill: '#ffde00' }],
      ['circle', { cx: 10.9, cy: 7, r: 0.75, fill: '#ffde00' }],
      ['circle', { cx: 9.4, cy: 8.4, r: 0.75, fill: '#ffde00' }],
    ],
    de_DE: [
      ['rect', { width: 24, height: 6, fill: '#181818' }],
      ['rect', { y: 6, width: 24, height: 6, fill: '#dd0000' }],
      ['rect', { y: 12, width: 24, height: 6, fill: '#ffce00' }],
    ],
    fr_FR: [
      ['rect', { width: 8, height: 18, fill: '#002395' }],
      ['rect', { x: 8, width: 8, height: 18, fill: '#fff' }],
      ['rect', { x: 16, width: 8, height: 18, fill: '#ed2939' }],
    ],
    es_ES: [
      ['rect', { width: 24, height: 4.5, fill: '#aa151b' }],
      ['rect', { y: 4.5, width: 24, height: 9, fill: '#f1bf00' }],
      ['rect', { y: 13.5, width: 24, height: 4.5, fill: '#aa151b' }],
      ['rect', { x: 5, y: 6.8, width: 2.4, height: 4.2, rx: 0.6, fill: '#aa151b' }],
    ],
    pt_BR: [
      ['rect', { width: 24, height: 18, fill: '#009c3b' }],
      ['polygon', { points: '12,2.6 21,9 12,15.4 3,9', fill: '#ffdf00' }],
      ['circle', { cx: 12, cy: 9, r: 3.4, fill: '#002776' }],
      ['path', { d: 'M8.8 8.7c2-.9 4.4-.9 6.4 0', stroke: '#fff', 'stroke-width': '0.9', fill: 'none' }],
    ],
    ja_JP: [
      ['rect', { width: 24, height: 18, fill: '#fff' }],
      ['circle', { cx: 12, cy: 9, r: 4.8, fill: '#bc002d' }],
    ],
  };

  const flagIcon = (code) =>
    h(
      'svg',
      { viewBox: '0 0 24 18', className: 'lang-flag', 'aria-hidden': 'true' },
      (LANG_FLAG_SHAPES[code] || []).map(([tag, attrs]) => h(tag, attrs)),
    );

  const buildLanguageTab = () => {
    const current = window.YTMR_I18N?.getLang?.() || 'en_US';
    const langs = window.YTMR_I18N?.LANGUAGES || [];

    return [
      h(
        'div',
        {},
        h('div', { className: 'section-label' }, t('language')),
        h(
          'div',
          { className: 'list-group' },
          langs.map((lang) => {
            const active = current === lang.code;
            return h(
              'button',
              {
                type: 'button',
                className: `list-item lang-row ${active ? 'on' : ''}`,
                'aria-pressed': String(active),
                onClick: () =>
                  window.YTMR.setSystemOption('language', lang.code),
              },
              h(
                'div',
                { className: 'list-row' },
                h(
                  'div',
                  { className: 'lang-info' },
                  flagIcon(lang.code),
                  h('div', { className: 'list-title' }, lang.label),
                ),
                h(
                  'div',
                  { className: `lang-check ${active ? 'on' : ''}` },
                  active ? svgIcon(ICONS.check, 16, 2.4) : null,
                ),
              ),
            );
          }),
        ),
      ),
    ];
  };

  const TAB_TITLES = {
    get plugins() { return t('extensions'); },
    get themes() { return t('themes'); },
    get system() { return t('system'); },
    get language() { return t('languageTab'); },
  };

  const renderHubModal = () => {
    if (tbLabels.plugins) tbLabels.plugins.textContent = t('extensions');
    if (tbLabels.themes) tbLabels.themes.textContent = t('themes');
    if (tbLabels.system) tbLabels.system.textContent = t('settings');
    if (navTitleEl) navTitleEl.textContent = t('params');
    if (tabLabels.plugins) tabLabels.plugins.textContent = t('extensions');
    if (tabLabels.themes) tabLabels.themes.textContent = t('themes');
    if (tabLabels.system) tabLabels.system.textContent = t('system');
    if (tabLabels.language) tabLabels.language.textContent = t('languageTab');

    if (!modalBackdrop || !hubBodyEl) return;

    if (hubTitleEl) {
      hubTitleEl.textContent = TAB_TITLES[activeTab] || 'Параметры';
    }

    Object.entries(tabButtons).forEach(([id, btn]) => {
      const isActive = activeTab === id;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    const prevScroll = hubBodyEl.scrollTop;
    hubBodyEl.textContent = '';

    const allPlugins = [...window.YTMR.plugins.values()];
    const tabPlugins = allPlugins.filter((p) => p.category !== 'theme');
    const tabThemes = allPlugins.filter((p) => p.category === 'theme');

    const bodyContent =
      activeTab === 'plugins'
        ? buildPluginsTab(tabPlugins)
        : activeTab === 'themes'
          ? buildThemesTab(tabThemes)
          : activeTab === 'language'
            ? buildLanguageTab()
            : buildSystemTab();

    if (Array.isArray(bodyContent)) {
      bodyContent.forEach((node) => hubBodyEl.appendChild(node));
    } else {
      hubBodyEl.appendChild(bodyContent);
    }
    hubBodyEl.scrollTop = prevScroll;
  };

  const openHub = (tab = 'plugins') => {
    activeTab = tab;
    if (!modalBackdrop) {
      prevFocusedEl = shadow?.activeElement || document.activeElement;
      modalBackdrop = h('div', {
        className: 'backdrop',
        onClick: closeHub,
        onWheel: (e) => {
          const path = e.composedPath ? e.composedPath() : [];
          if (!hubBodyEl || !path.includes(hubBodyEl)) {
            e.preventDefault();
            if (hubBodyEl && path.includes(hubEl)) {
              hubBodyEl.scrollTop += e.deltaY;
            }
          }
        },
      });

      const makeNav = (id, label, iconPath) => {
        const labelEl = h('span', {}, label);
        tabLabels[id] = labelEl;
        const btn = h(
          'button',
          {
            className: `nav-item ${activeTab === id ? 'active' : ''}`,
            role: 'tab',
            'aria-selected': String(activeTab === id),
            onClick: () => {
              activeTab = id;
              hubBodyEl.scrollTop = 0;
              renderHubModal();
            },
          },
          svgIcon(iconPath, 18),
          labelEl,
        );
        tabButtons[id] = btn;
        return btn;
      };

      tabButtons = {};
      hubTitleEl = h('div', { className: 'hub-main-title' }, TAB_TITLES[activeTab]);
      hubBodyEl = h('div', { className: 'hub-body' });
      hubEl = h(
        'div',
        {
          className: 'hub',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': 'Параметры',
          onClick: (e) => e.stopPropagation(),
        },
        h(
          'div',
          { className: 'hub-nav', role: 'tablist' },
          (navTitleEl = h('div', { className: 'hub-nav-title' }, t('params'))),
          makeNav('plugins', t('extensions'), ICONS.plugins),
          makeNav('themes', t('themes'), ICONS.palette),
          makeNav('system', t('system'), ICONS.settings),
          makeNav('language', t('languageTab'), ICONS.language),
        ),
        h(
          'div',
          { className: 'hub-main' },
          h(
            'div',
            { className: 'hub-header' },
            hubTitleEl,
            h(
              'button',
              {
                className: 'icon-btn',
                onClick: closeHub,
                title: 'Закрыть',
                'aria-label': 'Закрыть окно настроек',
              },
              svgIcon(ICONS.close, 18),
            ),
          ),
          hubBodyEl,
        ),
      );

      modalBackdrop.appendChild(hubEl);
      shadow.appendChild(modalBackdrop);
      tabButtons[activeTab]?.focus?.();
    }
    renderHubModal();
  };

  const closeHub = () => {
    if (modalBackdrop) {
      modalBackdrop.remove();
      modalBackdrop = null;
      hubEl = null;
      hubBodyEl = null;
      hubTitleEl = null;
      tabButtons = {};
      if (prevFocusedEl && typeof prevFocusedEl.focus === 'function' && prevFocusedEl.isConnected) {
        try {
          prevFocusedEl.focus();
        } catch (_) {}
      }
      prevFocusedEl = null;
    }
  };

  window.YTMR.openHub = openHub;
  window.YTMR.closeHub = closeHub;
  window.YTMR.getShadowRoot = () => shadow;

  window.YTMR._showToast = (text) => {
    if (!shadow) return;
    if (!toastEl) {
      toastEl = h('div', { className: 'toast', role: 'status' });
      shadow.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.style.opacity = '0';
    }, 2400);
  };

  window.YTMR._showHud = (text) => {
    if (!shadow) return;
    if (!hudEl) {
      hudEl = h('div', { className: 'hud', role: 'status' });
      shadow.appendChild(hudEl);
    }
    hudEl.textContent = text;
    hudEl.style.display = 'block';
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => {
      if (hudEl) hudEl.style.display = 'none';
    }, 1100);
  };

  let uiListenersBound = false;

  function applyHostGuardStyles(host) {
    host.style.position = 'fixed';
    host.style.top = '0';
    host.style.left = '0';
    host.style.right = '0';
    host.style.height = '0';
    host.style.zIndex = '2147483647';
    host.style.display = 'block';
    host.style.visibility = 'visible';
    host.style.opacity = '1';
  }

  window.YTMR.initUI = () => {
    const existing = document.getElementById('ytmr-host');
    if (existing) {
      applyHostGuardStyles(existing);
      const sr = existing.shadowRoot || shadow;
      if (sr && sr.querySelector('.titlebar')) {
        shadow = sr;
        const st = sr.querySelector('style');
        if (st && !st.textContent.trim() && window.__YTMR_SHADOW_CSS__) {
          st.textContent = window.__YTMR_SHADOW_CSS__;
        }
        return;
      }
      // Broken or empty host — rebuild cleanly and reset detached refs
      existing.remove();
      modalBackdrop = null;
      hubEl = null;
      hubBodyEl = null;
      hubTitleEl = null;
      tabButtons = {};
      toastEl = null;
      hudEl = null;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      if (hudTimer) { clearTimeout(hudTimer); hudTimer = null; }
    }

    const host = document.createElement('div');
    host.id = 'ytmr-host';
    applyHostGuardStyles(host);
    (document.documentElement || document.body).appendChild(host);

    shadow = host.attachShadow({ mode: 'open' });
    const styleEl = h('style', {}, window.__YTMR_SHADOW_CSS__ || '');
    shadow.appendChild(styleEl);

    const dragZone = h(
      'div',
      {
        className: 'tb-center',
        onMousedown: (e) => {
          if (e.button === 0 && e.detail === 1) {
            invoke('ytmr_window_action', { action: 'start_dragging' });
          }
        },
        onDblclick: () => {
          invoke('ytmr_window_action', { action: 'toggle_maximize' });
        },
      },
    );

    const titlebar = h(
      'div',
      { className: 'titlebar' },
      h(
        'div',
        { className: 'tb-left' },
        h(
          'button',
          { className: 'tb-btn', onClick: () => openHub('plugins') },
          svgIcon(ICONS.plugins, 14),
          (tbLabels.plugins = h('span', {}, t('extensions'))),
        ),
        h(
          'button',
          { className: 'tb-btn', onClick: () => openHub('themes') },
          svgIcon(ICONS.palette, 14),
          (tbLabels.themes = h('span', {}, t('themes'))),
        ),
        h(
          'button',
          { className: 'tb-btn', onClick: () => openHub('system') },
          svgIcon(ICONS.settings, 14),
          (tbLabels.system = h('span', {}, t('settings'))),
        ),
      ),
      dragZone,
      h(
        'div',
        { className: 'tb-right' },
        h(
          'button',
          {
            className: 'win-btn',
            title: 'Свернуть',
            'aria-label': 'Свернуть окно',
            onClick: () => invoke('ytmr_window_action', { action: 'minimize' }),
          },
          svgIcon(ICONS.minimize, 13, 1.6),
        ),
        h(
          'button',
          {
            className: 'win-btn',
            title: 'Развернуть',
            'aria-label': 'Развернуть окно',
            onClick: () =>
              invoke('ytmr_window_action', { action: 'toggle_maximize' }),
          },
          h(
            'svg',
            { width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': 'true' },
            h('rect', {
              x: 1.5,
              y: 1.5,
              width: 9,
              height: 9,
              stroke: 'currentColor',
              'stroke-width': '1.3',
            }),
          ),
        ),
        h(
          'button',
          {
            className: 'win-btn close',
            title: 'Закрыть',
            'aria-label': 'Закрыть окно',
            onClick: () => invoke('ytmr_window_action', { action: 'close' }),
          },
          svgIcon(ICONS.close, 14, 1.6),
        ),
      ),
    );

    shadow.appendChild(titlebar);

    if (!window.__YTMR_UPDATE_CHECKED__) {
      window.__YTMR_UPDATE_CHECKED__ = true;
      const compareSemver = (a, b) => {
        const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
        const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
        for (let i = 0; i < 3; i++) {
          if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
        }
        return 0;
      };
      const localVer = window.__YTMR_VERSION__ || '1.4.3';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      fetch('https://api.github.com/repos/valdr1210/beta-music-desktop/releases/latest', { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          clearTimeout(timer);
          const tag = data?.tag_name;
          if (!tag || compareSemver(tag, localVer) <= 0) return;
          if (shadow.querySelector('.update-pill')) return;
          const isRu = window.YTMR_I18N?.getLang?.() === 'ru_RU';
          const btn = h(
            'button',
            {
              className: 'update-pill-btn',
              onClick: async () => {
                if (btn.disabled) return;
                btn.disabled = true;
                btn.textContent = isRu ? 'Обновляю…' : 'Updating…';
                try {
                  await invoke('ytmr_install_update');
                } catch (_) {
                  btn.textContent = isRu ? 'Открыть сайт' : 'Open site';
                  btn.disabled = false;
                  btn.onclick = () =>
                    invoke('ytmr_open_external', { url: 'https://bettermusic.abrdns.com/#downloads' });
                  window.YTMR?.toast?.(
                    isRu
                      ? 'Автообновление недоступно для этой сборки — откройте сайт.'
                      : 'In-app update unavailable for this package — open the site.',
                  );
                }
              },
            },
            isRu ? 'Обновить' : 'Update',
          );
          const pill = h(
            'div',
            { className: 'update-pill', role: 'status' },
            h('span', { className: 'update-pill-dot', 'aria-hidden': 'true' }),
            h('span', {}, isRu ? `Доступна ${tag}` : `${tag} available`),
            btn,
            h(
              'button',
              {
                className: 'update-pill-close',
                'aria-label': isRu ? 'Закрыть' : 'Dismiss',
                onClick: () => pill.remove(),
              },
              '×',
            ),
          );
          shadow.appendChild(pill);
        })
        .catch(() => clearTimeout(timer));
    }

    if (!uiListenersBound) {
      uiListenersBound = true;
      window.YTMR.onUiUpdate(() => {
        if (modalBackdrop) renderHubModal();
      });

      window.addEventListener('keydown', (e) => {
        if (!modalBackdrop || !hubEl) return;
        if (e.key === 'Escape') {
          closeHub();
          return;
        }
        if (e.key === 'Tab') {
          const focusables = Array.from(
            hubEl.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
          ).filter((el) => el.offsetParent !== null);
          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const cur = shadow?.activeElement;
          if (e.shiftKey && (cur === first || !hubEl.contains(cur))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (cur === last || !hubEl.contains(cur))) {
            e.preventDefault();
            first.focus();
          }
        }
      });
    }
  };

  window.YTMR.ensureUI = () => {
    if (!document.documentElement) return;
    const host = document.getElementById('ytmr-host');
    if (!host || !host.isConnected || !host.shadowRoot?.querySelector('.titlebar')) {
      window.YTMR.initUI();
      window.YTMR.applyAccentColor?.();
    } else {
      applyHostGuardStyles(host);
      const st = host.shadowRoot.querySelector('style');
      if (st && !st.textContent.trim() && window.__YTMR_SHADOW_CSS__) {
        st.textContent = window.__YTMR_SHADOW_CSS__;
      }
    }
  };
})();
