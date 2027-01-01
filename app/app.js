(() => {
  'use strict';

  const invoke = async (cmd, args = {}) => {
    const fn = window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke;
    if (!fn) throw new Error('tauri_unavailable');
    return fn(cmd, args);
  };

  const listen = (eventName, cb) => {
    const fn = window.__TAURI__?.event?.listen;
    if (fn) fn(eventName, (ev) => cb(ev.payload));
  };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CIRCUMFERENCE = 2 * Math.PI * 12;
  const INDEX_URL = 'https://raw.githubusercontent.com/valdr1210/beta-bd/refs/heads/main/index.json';
  const BETA_BD_URL = 'https://raw.githubusercontent.com/valdr1210/beta-bd/refs/heads/main/BetaBD.json';
  const SEARCH_HISTORY_KEY = 'ytmr_search_history';
  const DOWNLOADS_KEY = 'ytmr_downloads';
  const VOLUME_KEY = 'ytmr_volume';
  const BOOT_CACHE_KEY = 'ytmr_boot_cache_v1';
  const HOME_CACHE_KEY = 'ytmr_home_cache_v1';
  const LIBRARY_CACHE_KEY = 'ytmr_library_cache_v1';
  const PLAYLISTS_CACHE_KEY = 'ytmr_playlists_cache_v1';
  const UNCUT_CACHE_KEY = 'ytmr_uncut_cache_v1';
  const LOCAL_LIKES_KEY = 'ytmr_local_likes_v1';

  // Official Google Material Symbols Rounded paths
  const ICON = {
    play: 'M320-200v-560l440 280-440 280Z',
    pause: 'M520-200v-560h240v560H520Zm-320 0v-560h240v560H200Z',
    download: 'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z',
    check: 'm382-354 339-339q12-12 28-12t28 12q12 12 12 28.5T777-636L410-268q-12 12-28 12t-28-12L182-440q-12-12-11.5-28.5T183-497q12-12 28.5-12t28.5 12l142 143Z',
    error: 'M480-280q17 0 28.5-11.5T520-320q0-17-11.5-28.5T480-360q-17 0-28.5 11.5T440-320q0 17 11.5 28.5T480-280Zm-40-160h80v-240h-80v240Zm40 360q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
    search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
    volOn: 'M780-481q0-94-52.5-169T590-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 131T840-481q0 111-61.5 201T616-149q-13 5-25.5.5T573-165q-5-11 0-22t17-16q85-34 137.5-109T780-481ZM280-360H150q-13 0-21.5-8.5T120-390v-180q0-13 8.5-21.5T150-600h130l149-149q14-14 32.5-6.5T480-728v496q0 20-18.5 27.5T429-211L280-360Zm380-120q0 52-26 94t-73 64q-8 4-14.5-1t-6.5-13v-289q0-8 6.5-13t14.5-1q47 22 73 65t26 94ZM420-648 307-540H180v120h127l113 109v-337ZM298-480Z',
    volOff: 'M681-188q-17 12-35.5 22T607-148q-12 5-24.5 0T565-165q-5-11 .5-22t17.5-16q15-5 28.5-12t26.5-17L473-397v165q0 20-18.5 27.5T422-211L273-360H143q-13 0-21.5-8.5T113-390v-180q0-13 8.5-21.5T143-600h126L70-799q-9-9-8.5-21.5T71-842q9-9 21.5-9t21.5 9l721 721q9 9 9 21.5T835-78q-9 9-22 9t-22-9L681-188Zm92-293q0-93-52.5-168.5T583-759q-12-5-17-16t0-22q5-12 17.5-16.5t25.5.5q101 41 162.5 130.5T833-481q0 38-7.5 75T802-334q-8 17-19.5 20.5T760-315q-11-5-16.5-14.5t.5-20.5q15-30 22-63t7-68ZM576-628q38 23 57.5 63.5T653-480v15q0 7-2 15-2 10-11 13t-17-5l-61-61q-5-5-7-10t-2-11v-91q0-9 7.5-13.5t15.5.5Zm-196-57q-5-5-5-11t5-11l42-42q14-14 32.5-6.5T473-728v100q0 10-9.5 13.5T447-618l-67-67Zm33 379v-150l-84-84H173v120h126l114 114Zm-42-192Z',
    history: 'M477-120q-142 0-243.5-95.5T121-451q-1-12 7.5-21t21.5-9q12 0 20.5 8.5T181-451q11 115 95 193t201 78q127 0 215-89t88-216q0-124-89-209.5T477-780q-68 0-127.5 31T246-667h75q13 0 21.5 8.5T351-637q0 13-8.5 21.5T321-607H172q-13 0-21.5-8.5T142-637v-148q0-13 8.5-21.5T172-815q13 0 21.5 8.5T202-785v76q52-61 123.5-96T477-840q75 0 141 28t115.5 76.5Q783-687 811.5-622T840-482q0 75-28.5 141t-78 115Q684-177 618-148.5T477-120Zm34-374 115 113q9 9 9 21.5t-9 21.5q-9 9-21 9t-21-9L460-460q-5-5-7-10.5t-2-11.5v-171q0-13 8.5-21.5T481-683q13 0 21.5 8.5T511-653v159Z',
    delete: 'M261-120q-24.75 0-42.37-17.63Q201-155.25 201-180v-570h-11q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h158q0-13 8.63-21.5 8.62-8.5 21.37-8.5h204q12.75 0 21.38 8.62Q612-822.75 612-810h158q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-11v570q0 24.75-17.62 42.37Q723.75-120 699-120H261Zm438-630H261v570h438v-570ZM418.5-274.63q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63Zm166 0q8.5-8.62 8.5-21.37v-339q0-12.75-8.68-21.38-8.67-8.62-21.5-8.62-12.82 0-21.32 8.62-8.5 8.63-8.5 21.38v339q0 12.75 8.68 21.37 8.67 8.63 21.5 8.63 12.82 0 21.32-8.63ZM261-750v570-570Z',
    repeat: 'm236-210 65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z',
    repeatOne: 'M466-551h-32q-10.4 0-17.2-7.12-6.8-7.11-6.8-18 0-10.88 7.08-17.38 7.09-6.5 17.92-6.5h50q12.75 0 21.38 8.62Q515-582.75 515-570v184q0 10.4-6.5 17.2-6.5 6.8-17.38 6.8-10.89 0-18-7.08Q466-376.17 466-387v-164ZM236-210l65 65q9 9 8.5 21t-8.75 21.12q-9 9.12-21.37 9.5Q267-93 258-102L141-219q-5-5-7-10.13-2-5.14-2-11 0-5.87 2-10.87 2-5 7-10l117-117q9.07-9 21.53-8.5Q292-386 301-377q8.25 9 8.63 21 .37 12-8.63 21l-65 65h464v-130q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v130q0 24.75-17.62 42.37Q724.75-210 700-210H236Zm488-480H260v130q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-130q0-24.75 17.63-42.38Q235.25-750 260-750h464l-65-65q-9-9-8.5-21t8.75-21.12q9-9.12 21.38-9.5Q693-867 702-858l117 117q5 5 7 10.13 2 5.14 2 11 0 5.87-2 10.87-2 5-7 10L702-582q-9.07 9-21.53 8.5Q668-574 659-583q-8.25-9-8.62-21-.38-12 8.62-21l65-65Z',
    like: 'm480-120-58-52q-101-91-167-157T150-447.5Q111-500 95.5-544T80-634q0-94 63-157t157-63q52 0 99 22t81 62q34-40 81-62t99-22q94 0 157 63t63 157q0 46-15.5 90T810-447.5Q771-395 705-329T538-172l-58 52Zm0-108q96-86 158-147.5t98-107q36-45.5 50-81t14-70.5q0-60-40-100t-100-40q-47 0-87 26.5T518-680h-76q-15-41-55-67.5T300-774q-60 0-100 40t-40 100q0 35 14 70.5t50 81q36 45.5 98 107T480-228Zm0-273Z',
    likeFilled: 'm480-120-58-52q-101-91-167-157T150-447.5Q111-500 95.5-544T80-634q0-94 63-157t157-63q52 0 99 22t81 62q34-40 81-62t99-22q94 0 157 63t63 157q0 46-15.5 90T810-447.5Q771-395 705-329T538-172l-58 52Z',
    radio: 'M480-400q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm-169 89q-71-71-71-169t71-169l57 57q-48 48-48 112t48 112l-57 57Zm338 0-57-57q48-48 48-112t-48-112l57-57q71 71 71 169t-71 169ZM198-198q-118-118-118-282t118-282l57 57q-94 94-94 225t94 225l-57 57Zm564 0-57-57q94-94 94-225t-94-225l57-57q118 118 118 282T762-198Z',
    playNext: 'M120-320v-80h320v80H120Zm0-160v-80h480v80H120Zm0-160v-80h480v80H120Zm520 480v-320l240 160-240 160Z',
    queueAdd: 'M640-160v-120H520v-80h120v-120h80v120h120v80H720v120h-80ZM120-320v-80h320v80H120Zm0-160v-80h480v80H120Zm0-160v-80h480v80H120Z',
    libraryAdd: 'M500-482h80v-120h120v-80H580v-120h-80v120H380v80h120v120ZM320-240q-33 0-56.5-23.5T240-320v-480q0-33 23.5-56.5T320-880h480q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H320Zm0-80h480v-480H320v480ZM160-80q-33 0-56.5-23.5T80-160v-560h80v560h560v80H160Zm160-720v480-480Z',
    person: 'M480-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Z',
    link: 'M440-280H280q-83 0-141.5-58.5T80-480q0-83 58.5-141.5T280-680h160v80H280q-50 0-85 35t-35 85q0 50 35 85t85 35h160v80ZM320-440v-80h320v80H320Zm200 160v-80h160q50 0 85-35t35-85q0-50-35-85t-85-35H520v-80h160q83 0 141.5 58.5T880-480q0 83-58.5 141.5T680-280H520Z',
    openInNew: 'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z',
    musicNote: 'M400-120q-66 0-113-47t-47-113q0-66 47-113t113-47q23 0 42.5 5.5T480-418v-422h240v160H560v400q0 66-47 113t-113 47Z',
  };

  const ACCENT_PRESETS = [
    { hex: '#eaddff', label: 'Lavender' },
    { hex: '#9fe870', label: 'Emerald' },
    { hex: '#60cdff', label: 'Blue' },
    { hex: '#cfbcff', label: 'Purple' },
    { hex: '#ffb77c', label: 'Amber' },
    { hex: '#ffb0cd', label: 'Rose' },
  ];

  const FLAG_SVG = {
    en_US: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#fff"/><path d="M0 0h21v1.15H0zm0 2.31h21v1.15H0zm0 2.31h21v1.15H0zm0 2.31h21v1.15H0zm0 2.31h21v1.15H0zm0 2.31h21v1.15H0zm0 2.31h21V15H0z" fill="#b22234"/><rect width="9" height="8.08" fill="#3c3b6e"/></svg>',
    ru_RU: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="5" fill="#fff"/><rect y="5" width="21" height="5" fill="#0039a6"/><rect y="10" width="21" height="5" fill="#d52b1e"/></svg>',
    zh_CN: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#de2910"/><polygon points="4,2 4.6,3.8 6.5,3.8 5,4.9 5.5,6.7 4,5.6 2.5,6.7 3,4.9 1.5,3.8 3.4,3.8" fill="#ffde00"/><circle cx="7.8" cy="1.8" r="0.6" fill="#ffde00"/><circle cx="9.1" cy="3.2" r="0.6" fill="#ffde00"/><circle cx="9.1" cy="5.1" r="0.6" fill="#ffde00"/><circle cx="7.8" cy="6.4" r="0.6" fill="#ffde00"/></svg>',
    de_DE: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="5" fill="#000"/><rect y="5" width="21" height="5" fill="#dd0000"/><rect y="10" width="21" height="5" fill="#ffce00"/></svg>',
    fr_FR: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="7" height="15" fill="#0055a4"/><rect x="7" width="7" height="15" fill="#fff"/><rect x="14" width="7" height="15" fill="#ef4135"/></svg>',
    es_ES: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#aa151b"/><rect y="3.75" width="21" height="7.5" fill="#f1bf00"/></svg>',
    pt_BR: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#009b3a"/><polygon points="10.5,2 19,7.5 10.5,13 2,7.5" fill="#fedf00"/><circle cx="10.5" cy="7.5" r="3" fill="#002776"/></svg>',
    ja_JP: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#fff"/><circle cx="10.5" cy="7.5" r="4.2" fill="#bc002d"/></svg>',
    ko_KR: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#fff"/><path d="M10.5 3.6a3.9 3.9 0 0 1 0 7.8 1.95 1.95 0 0 1 0-3.9 1.95 1.95 0 0 0 0-3.9z" fill="#cd2e3a"/><path d="M10.5 11.4a3.9 3.9 0 0 1 0-7.8 1.95 1.95 0 0 1 0 3.9 1.95 1.95 0 0 0 0 3.9z" fill="#0047a0"/></svg>',
    it_IT: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="7" height="15" fill="#009246"/><rect x="7" width="7" height="15" fill="#fff"/><rect x="14" width="7" height="15" fill="#ce2b37"/></svg>',
    pl_PL: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="7.5" fill="#fff"/><rect y="7.5" width="21" height="7.5" fill="#dc143c"/></svg>',
    tr_TR: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#e30a17"/><circle cx="8.2" cy="7.5" r="3.6" fill="#fff"/><circle cx="9.3" cy="7.5" r="2.9" fill="#e30a17"/><polygon points="12.7,7.5 14.3,8 13.3,6.6 13.3,8.4 14.3,7" fill="#fff"/></svg>',
    zh_TW: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#fe0000"/><rect width="10.5" height="7.5" fill="#000095"/><circle cx="5.25" cy="3.75" r="1.9" fill="#fff"/></svg>',
    uk_UA: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="7.5" fill="#005bbb"/><rect y="7.5" width="21" height="7.5" fill="#ffd500"/></svg>',
    ar_SA: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="15" fill="#006c35"/><rect x="5" y="6.3" width="11" height="1.5" rx="0.5" fill="#fff"/><rect x="6.5" y="9.2" width="8" height="0.9" rx="0.4" fill="#fff"/></svg>',
    hi_IN: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="5" fill="#ff9933"/><rect y="5" width="21" height="5" fill="#fff"/><rect y="10" width="21" height="5" fill="#138808"/><circle cx="10.5" cy="7.5" r="1.7" fill="none" stroke="#000080" stroke-width="0.7"/></svg>',
    id_ID: '<svg viewBox="0 0 21 15" width="21" height="15" aria-hidden="true"><rect width="21" height="7.5" fill="#ce1126"/><rect y="7.5" width="21" height="7.5" fill="#fff"/></svg>',
  };

  const LANGUAGES = [
    { code: 'en_US', label: 'English (US)', flag: '🇺🇸' },
    { code: 'ru_RU', label: 'Русский', flag: '🇷🇺' },
    { code: 'zh_CN', label: '简体中文', flag: '🇨🇳' },
    { code: 'de_DE', label: 'Deutsch', flag: '🇩🇪' },
    { code: 'fr_FR', label: 'Français', flag: '🇫🇷' },
    { code: 'es_ES', label: 'Español', flag: '🇪🇸' },
    { code: 'pt_BR', label: 'Português (Brasil)', flag: '🇧🇷' },
    { code: 'ja_JP', label: '日本語', flag: '🇯🇵' },
    { code: 'ko_KR', label: '한국어', flag: '🇰🇷' },
    { code: 'it_IT', label: 'Italiano', flag: '🇮🇹' },
    { code: 'pl_PL', label: 'Polski', flag: '🇵🇱' },
    { code: 'tr_TR', label: 'Türkçe', flag: '🇹🇷' },
    { code: 'zh_TW', label: '繁體中文', flag: '🇹🇼' },
    { code: 'uk_UA', label: 'Українська', flag: '🇺🇦' },
    { code: 'ar_SA', label: 'العربية', flag: '🇸🇦' },
    { code: 'hi_IN', label: 'हिन्दी', flag: '🇮🇳' },
    { code: 'id_ID', label: 'Bahasa Indonesia', flag: '🇮🇩' },
  ];

  const localeCache = Object.create(null);
  const EN_UI_FALLBACK = {
    "home": "Home",
    "liked": "Liked",
    "downloads": "Downloads",
    "settings": "Settings",
    "signIn": "Sign in",
    "account": "Account",
    "searchPh": "Search songs and artists",
    "yourMix": "Your Mix",
    "recs": "Recommendations",
    "refresh": "Refresh",
    "openFolder": "Open folder",
    "tabPlugins": "Plugins",
    "tabSystem": "System",
    "tabLanguage": "Language",
    "settingsTitle": "Settings & Plugins",
    "likedTitle": "Liked Songs",
    "queue": "Queue",
    "lyrics": "Lyrics",
    "playlists": "Playlists",
    "selectTrack": "Select a track",
    "signOut": "Sign out",
    "loading": "Loading…",
    "newPlaylist": "New playlist",
    "addToPlaylist": "Add to playlist",
    "playlistName": "Playlist name",
    "cancel": "Cancel",
    "create": "Create",
    "openArtist": "Open artist page:",
    "moreMix": "Start mix",
    "moreNext": "Play next",
    "moreQueue": "Add to queue",
    "moreDownload": "Download",
    "moreArtist": "Go to artist",
    "moreCopy": "Copy link",
    "moreOpenYtm": "Open in YouTube Music",
    "moreSleep": "Sleep timer",
    "moreOff": "Off",
    "moreClear": "Clear queue",
    "back": "← Back",
    "play": "Play",
    "shuffle": "Shuffle",
    "mix": "Mix",
    "showAll": "Show all",
    "topTracks": "Top tracks",
    "tracks": "Tracks",
    "artist": "Artist",
    "playlist": "Playlist",
    "album": "Album",
    "del": "Delete",
    "delConfirm": "Confirm delete?",
    "noPlaylists": "No playlists",
    "noUserPlaylists": "No user playlists",
    "signInPlaylists": "Sign in to see playlists",
    "createPlaylist": "Create playlist",
    "noDownloads": "No downloads yet.",
    "searchEmpty": "No results found.",
    "min15": "15m",
    "min30": "30m",
    "min60": "60m",
    "close": "Close",
    "pause": "Pause",
    "repeatOne": "one track",
    "repeatAll": "all",
    "repeatOff": "off",
    "repeatLabel": "Repeat",
    "dlProgress": "Downloading",
    "dlSaved": "Saved",
    "dlRetry": "Error — click to retry",
    "dlUncut": "Download from our server (uncensored)",
    "dlOrig": "Download original track",
    "untitled": "Untitled",
    "uncensored": "Uncensored",
    "removeFromQueue": "Remove from queue",
    "queueEmpty": "Queue is empty.",
    "downloadsEmpty": "Downloaded tracks will appear here. Files are saved to \"Downloads/Beta Music\".",
    "lyricsNotFound": "Lyrics not found.",
    "lyricsSearching": "Searching lyrics…",
    "homeLoading": "Loading recommendations…",
    "homeEmpty": "Nothing found — click Refresh.",
    "homeError": "Failed to load recommendations.",
    "signInPrompt": "Sign in using the button in the sidebar.",
    "likedEmpty": "No liked songs yet.",
    "likedError": "Failed to load liked songs.",
    "artistLoading": "Loading artist…",
    "artistNotFound": "Artist not found",
    "pageError": "Failed to open page",
    "tracksNotFound": "No tracks found.",
    "pageLoadError": "Failed to load page.",
    "nothingFound": "Nothing found.",
    "searching": "Searching…",
    "searchError": "Search error.",
    "imported": "Imported",
    "lastTrack": "Last track",
    "onboardLoginTitle": "Please sign in before enjoying your music",
    "onboardLoginBtn": "Sign in",
    "onboardPrepTitle": "Great, preparing the app for you",
    "onboardDoneTitle": "Ready",
    "onboardErr": "Failed to download component. Please try again.",
    "retry": "Retry",
    "expandMenu": "Expand sidebar",
    "collapseMenu": "Collapse sidebar",
    "search": "Search",
    "tabSongs": "Songs",
    "tabAlbums": "Albums",
    "tabArtists": "Artists",
    "tabPlaylists": "Playlists",
    "like": "Like",
    "removeLike": "Remove from liked",
    "dislike": "Dislike",
    "moreActions": "More actions",
    "prevTrack": "Previous track",
    "nextTrack": "Next track",
    "mute": "Mute",
    "closeLyrics": "Close lyrics"
  };
  const loadLocale = async (code) => {
    const safe = LANGUAGES.some((l) => l.code === code) ? code : 'en_US';
    if (localeCache[safe]) return localeCache[safe];
    try {
      const r = await fetch(`locales/${safe}.json`);
      if (r.ok) {
        const data = await r.json();
        if (data && typeof data === 'object') {
          localeCache[safe] = data;
          return data;
        }
      }
    } catch (_) {}
    return null;
  };

  // State
  const audio = document.getElementById('audio');
  const shell = document.getElementById('shell');
  const surface = document.getElementById('surface');
  const ambientGlow = document.getElementById('ambientGlow');
  const visualizerCanvas = document.getElementById('visualizerCanvas');
  const queuePanel = document.getElementById('queuePanel');
  const lyricsPanel = document.getElementById('lyricsPanel');

  let appConfig = { system: {}, plugins: {} };
  let homeTracks = [];
  let searchTracks = [];
  let searchFilter = 'songs';
  let lastSearchQuery = '';
  let browseTracks = [];
  let browseStack = [];
  let currentBrowseEntry = null;
  let browseToken = 0;
  let prevViewName = 'home';
  const browseCache = new Map();
  const BROWSE_CACHE_TTL_MS = 5 * 60 * 1000;
  const BROWSE_CACHE_MAX = 30;
  const getCachedBrowse = (key) => {
    const entry = browseCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > BROWSE_CACHE_TTL_MS) {
      browseCache.delete(key);
      return null;
    }
    return entry.data;
  };
  const setCachedBrowse = (key, data) => {
    if (browseCache.size >= BROWSE_CACHE_MAX) {
      const oldestKey = browseCache.keys().next().value;
      if (oldestKey) browseCache.delete(oldestKey);
    }
    browseCache.set(key, { data, ts: Date.now() });
  };
  const invalidateBrowseCache = (browseId) => {
    if (!browseId) return;
    const raw = String(browseId).replace(/^VL/, '');
    for (const k of Array.from(browseCache.keys())) {
      if (k.startsWith(`${raw}|`) || k.startsWith(`VL${raw}|`)) browseCache.delete(k);
    }
  };
  let libraryTracks = [];
  let likedSet = new Set();
  let dislikedSet = new Set();
  let signedIn = false;
  let accountInfo = { name: '', handle: '', avatarUrl: '' };
  let queue = [];
  let queueIndex = -1;
  let shuffleOn = false;
  let repeatMode = 'off'; // off | all | one
  let isMixActive = false;
  let currentTrack = null;
  let playbackMode = 'audio'; // 'audio' (uncut via <audio>) | 'yt' (original via hidden WebView2 player)
  let switchingBackend = false;
  let trackLoaded = false;
  let ytState = { currentTime: 0, duration: 0, paused: true, ended: false, videoId: '' };
  let ytEndedHandledFor = '';
  let pendingSeekHandler = null;
  let downloadedTracks = [];

  const parseDurationStr = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return 0;
    const parts = s.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };
  const trackDurationSec = (t) => Number(t?.durationSec) || parseDurationStr(t?.duration) || 0;
  let playToken = 0;
  let sponsorSegments = [];
  let lastSkippedSeg = '';
  let lyricsLines = []; // [{ time, text }]
  let activeLyricIdx = -1;
  let updateShaderAccent = () => {};
  let lastSavedPlaybackAt = 0;
  let lastApiSyncAt = 0;
  let audioCtx = null;
  let audioAnalyser = null;
  let visRafId = null;
  let sleepTimerId = null;
  let sleepTimerMinutes = 0;

  const readCache = (key) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  };
  const writeCache = (key, val) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  };
  const persistBootCache = (patch = {}) => {
    const prev = readCache(BOOT_CACHE_KEY) || {};
    writeCache(BOOT_CACHE_KEY, { ...prev, ...patch });
  };
  const clearAccountCaches = () => {
    try {
      localStorage.removeItem(HOME_CACHE_KEY);
      localStorage.removeItem(LIBRARY_CACHE_KEY);
      localStorage.removeItem(PLAYLISTS_CACHE_KEY);
    } catch (_) {}
    persistBootCache({ signedIn: false, accountInfo: { name: '', handle: '', avatarUrl: '' } });
  };
  const sameTrackList = (a, b) => {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i]?.videoId !== b[i]?.videoId || a[i]?.title !== b[i]?.title) return false;
    }
    return true;
  };
  const samePlaylistList = (a, b) => {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i]?.browseId !== b[i]?.browseId || a[i]?.title !== b[i]?.title || a[i]?.subtitle !== b[i]?.subtitle) return false;
    }
    return true;
  };

  try {
    const savedDl = JSON.parse(localStorage.getItem(DOWNLOADS_KEY) || '[]');
    if (Array.isArray(savedDl)) downloadedTracks = savedDl.slice(0, 200);
  } catch (_) {}

  const dlById = new Map();
  const dlStates = new Map();

  const detectSystemLanguage = () => {
    const raw = String(navigator.language || (Array.isArray(navigator.languages) ? navigator.languages[0] : '') || '').toLowerCase();
    if (raw.startsWith('ru')) return 'ru_RU';
    if (raw.startsWith('uk')) return 'uk_UA';
    if (raw.startsWith('zh-tw') || raw.startsWith('zh-hk') || raw.startsWith('zh-mo') || raw.includes('hant')) return 'zh_TW';
    if (raw.startsWith('zh')) return 'zh_CN';
    if (raw.startsWith('de')) return 'de_DE';
    if (raw.startsWith('fr')) return 'fr_FR';
    if (raw.startsWith('es')) return 'es_ES';
    if (raw.startsWith('pt')) return 'pt_BR';
    if (raw.startsWith('ja')) return 'ja_JP';
    if (raw.startsWith('ko')) return 'ko_KR';
    if (raw.startsWith('it')) return 'it_IT';
    if (raw.startsWith('pl')) return 'pl_PL';
    if (raw.startsWith('tr')) return 'tr_TR';
    if (raw.startsWith('ar')) return 'ar_SA';
    if (raw.startsWith('hi')) return 'hi_IN';
    if (raw.startsWith('id') || raw.startsWith('in')) return 'id_ID';
    return 'en_US';
  };

  const getActiveLanguage = () => appConfig.system?.language || detectSystemLanguage();

  const trUi = (key) => {
    const lang = getActiveLanguage();
    const ui = localeCache[lang]?.ui || localeCache.en_US?.ui || EN_UI_FALLBACK;
    return ui[key] || localeCache.en_US?.ui?.[key] || EN_UI_FALLBACK[key] || key;
  };

  const logInfo = (msg) => {
    if (!msg) return;
    console.log('[βeta Music]', msg);
    try { invoke('ytmr_debug_log', { msg: String(msg) }).catch(() => {}); } catch (_) {}
  };

  const setSvgPath = (svgEl, d) => {
    const p = svgEl?.querySelector('path');
    if (p) p.setAttribute('d', d);
  };

  const makeSvg = (pathD, size = 20) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 -960 960 960');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', pathD);
    svg.appendChild(p);
    return svg;
  };

  const fmtTime = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  // Color helpers (shared by accent contrast, dynamic accent & shader)
  const hexToRgb = (hex, fallback = [0.91, 0.86, 1.0]) => {
    const clean = String(hex || '').trim().replace(/^#/, '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return fallback;
    return [
      parseInt(full.slice(0, 2), 16) / 255,
      parseInt(full.slice(2, 4), 16) / 255,
      parseInt(full.slice(4, 6), 16) / 255,
    ];
  };

  const rgbToHsv = (r, g, b) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d > 1e-6) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [h, max === 0 ? 0 : d / max, max];
  };

  const hsvToRgb = (h, s, v) => {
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
  };

  const rgbToHex = (r, g, b) => {
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
    return `#${c(r)}${c(g)}${c(b)}`;
  };

  const ensureReadableAccent = (hex) => {
    const clean = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(hex || '').trim())
      ? String(hex).trim()
      : '#eaddff';
    let [r, g, b] = hexToRgb(clean);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Foolproof guard: lift very dark accents (e.g. #000000) so text, active rows, and buttons stay readable.
    if (lum < 0.22) {
      const [h, s] = rgbToHsv(r, g, b);
      if (s < 0.12) {
        return '#d0d0dc';
      }
      [r, g, b] = hsvToRgb(h, Math.min(s, 0.72), 0.78);
      return rgbToHex(r, g, b);
    }
    return clean;
  };

  let accentRafId = null;
  let currentAccentRgb = [234, 221, 255]; // #eaddff

  const setAccentVars = (hex) => {
    const [r, g, b] = hexToRgb(hex);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const onAccent = lum > 0.45 ? '#181320' : '#f7f5ff';
    document.documentElement.style.setProperty('--accent', hex);
    document.documentElement.style.setProperty('--on-accent', onAccent);
    updateShaderAccent(hex);
  };

  const applyAccent = (hex, opts = {}) => {
    const clean = ensureReadableAccent(hex);
    const [tr, tg, tb] = hexToRgb(clean).map((v) => v * 255);
    if (ambientGlow) ambientGlow.style.opacity = '0';
    shell.classList.remove('blur-nav');
    if (accentRafId) { cancelAnimationFrame(accentRafId); accentRafId = null; }
    if (opts.immediate || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      currentAccentRgb = [tr, tg, tb];
      setAccentVars(clean);
      return;
    }
    const [sr, sg, sb] = currentAccentRgb;
    if (Math.abs(tr - sr) + Math.abs(tg - sg) + Math.abs(tb - sb) < 2) {
      currentAccentRgb = [tr, tg, tb];
      setAccentVars(clean);
      return;
    }
    const start = performance.now();
    const duration = 420;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      // Cubic ease-out for smooth, natural transition
      const e = 1 - Math.pow(1 - p, 3);
      const r = Math.round(sr + (tr - sr) * e);
      const g = Math.round(sg + (tg - sg) * e);
      const b = Math.round(sb + (tb - sb) * e);
      currentAccentRgb = [r, g, b];
      setAccentVars(rgbToHex(r / 255, g / 255, b / 255));
      if (p < 1) {
        accentRafId = requestAnimationFrame(tick);
      } else {
        accentRafId = null;
        setAccentVars(clean);
      }
    };
    accentRafId = requestAnimationFrame(tick);
  };

  const applyDynamicAccentFromArtwork = (url) => {
    if (!appConfig.plugins?.themes?.dynamicAccent || !url) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 8;
        c.height = 8;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0; let g = 0; let b = 0; let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i]; g += data[i + 1]; b += data[i + 2]; count += 1;
        }
        if (count > 0) {
          const toHex = (v) => Math.round(v / count).toString(16).padStart(2, '0');
          applyAccent(`#${toHex(r)}${toHex(g)}${toHex(b)}`);
        }
      } catch (_) {}
    };
    img.src = url;
  };

  // Uncut DB + Restored removed tracks/albums (BetaBD.json "removed": true)
  let uncutEntries = Object.create(null);
  let uncutSorted = Object.create(null);
  let uncutByTitle = Object.create(null);
  let removedEntries = Object.create(null);
  let removedTracksList = [];
  let removedById = Object.create(null);
  let removedAlbums = [];
  let removedAlbumsById = Object.create(null);
  let removedArtistsById = Object.create(null);
  let localLikedTracks = [];
  const isUncutEnabled = () => appConfig.plugins?.uncut?.enabled !== false;
  const isRemovedTrack = (trackOrId) =>
    String(typeof trackOrId === 'string' ? trackOrId : trackOrId?.videoId || '').startsWith('removed:');

  const loadLocalLikes = () => {
    const raw = readCache(LOCAL_LIKES_KEY);
    return Array.isArray(raw) ? raw.filter((t) => t && isRemovedTrack(t.videoId)) : [];
  };
  const saveLocalLikes = (list) => {
    localLikedTracks = list.slice(0, 200);
    writeCache(LOCAL_LIKES_KEY, localLikedTracks);
  };
  localLikedTracks = loadLocalLikes();

  const mergeWithLocalLikes = (remoteTracks) => {
    const out = [];
    const seen = new Set();
    for (const t of localLikedTracks) {
      if (t?.videoId && !seen.has(t.videoId)) {
        seen.add(t.videoId);
        out.push(t);
      }
    }
    for (const t of (Array.isArray(remoteTracks) ? remoteTracks : [])) {
      if (t?.videoId && !seen.has(t.videoId)) {
        seen.add(t.videoId);
        out.push(t);
      }
    }
    return out;
  };

  const normalizeText = (value) =>
    String(value || '')
      .toLowerCase()
      .trim()
      .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?)[^)\]]*[\)\]]/g, '')
      .replace(/\s+(?:feat\.?|ft\.?)\s+.*$/g, '')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizeCollab = (value) =>
    normalizeText(value)
      .replace(/(?:^|\s)(?:и|and|with|x|feat|ft)(?=\s|$)/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const makeSortedKey = (artist, title) => {
    const t = normalizeText(title);
    const tokens = normalizeCollab(artist).split(' ').filter(Boolean).sort();
    return tokens.length && t ? `${tokens.join(' ')}|${t}` : '';
  };

  const slugifyId = (raw) =>
    String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9а-яё_-]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'track';

  const artistNamesMatch = (a, b) => {
    const na = normalizeCollab(a);
    const nb = normalizeCollab(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    const ta = na.split(' ').filter(Boolean);
    const tb = nb.split(' ').filter(Boolean);
    if (!ta.length || !tb.length) return false;
    const sa = new Set(ta);
    const sb = new Set(tb);
    return ta.every((w) => sb.has(w)) || tb.every((w) => sa.has(w));
  };

  const rebuildUncutLookups = () => {
    uncutSorted = Object.create(null);
    uncutByTitle = Object.create(null);
    for (const k of Object.keys(uncutEntries)) {
      const entry = uncutEntries[k];
      const sep = k.indexOf('|');
      if (sep < 0) continue;
      const a = k.slice(0, sep);
      const t = k.slice(sep + 1);
      const sk = makeSortedKey(a, t);
      if (sk && !uncutSorted[sk]) uncutSorted[sk] = entry;
      if (t) {
        if (!uncutByTitle[t]) uncutByTitle[t] = [];
        uncutByTitle[t].push({ artist: a, entry });
      }
    }

    // Build restored ("removed": true) tracks, albums, and fallback artist index
    removedTracksList = [];
    removedById = Object.create(null);
    removedAlbums = [];
    removedAlbumsById = Object.create(null);
    removedArtistsById = Object.create(null);

    const albumMap = new Map();
    const artistMap = new Map();

    for (const k of Object.keys(removedEntries)) {
      const entry = removedEntries[k];
      if (!entry || entry.removed !== true || !isAllowedRawGithubUrl(entry.url)) continue;
      const sep = k.indexOf('|');
      const fallbackArtist = sep >= 0 ? k.slice(0, sep) : '';
      const fallbackTitle = sep >= 0 ? k.slice(sep + 1) : k;
      const title = String(entry.title || fallbackTitle || '').trim();
      const artist = String(entry.artist || fallbackArtist || '').trim();
      if (!title) continue;
      const rawId = String(entry.id || `${artist}-${title}`).trim();
      const videoId = `removed:${slugifyId(rawId)}`;
      const durSec = Math.max(0, Math.round(Number(entry.duration_sec) || 0));
      const trackNum = Number(entry.track_num) > 0 ? Math.floor(Number(entry.track_num)) : 0;
      const year = entry.year ? String(entry.year).trim() : '';
      const album = String(entry.album || '').trim();
      const artwork = isSafeArtworkUrl(entry.cover_url) ? String(entry.cover_url).trim() : '';
      const trackObj = {
        videoId,
        title,
        artist,
        album,
        trackNum,
        year,
        durationSec: durSec,
        duration: durSec > 0 ? fmtTime(durSec) : '',
        artwork,
        sourceUrl: String(entry.url).trim(),
        isRemoved: true,
      };
      removedById[videoId] = trackObj;
      removedTracksList.push(trackObj);

      if (album) {
        const albKey = `${normalizeText(artist)}|${normalizeText(album)}`;
        let alb = albumMap.get(albKey);
        if (!alb) {
          alb = {
            browseId: `removed-album:${albKey}`,
            title: album,
            artist,
            year,
            artwork,
            tracks: [],
          };
          albumMap.set(albKey, alb);
        }
        if (!alb.artwork && artwork) alb.artwork = artwork;
        if (!alb.year && year) alb.year = year;
        alb.tracks.push(trackObj);
      }

      const normA = normalizeText(artist);
      if (normA) {
        let art = artistMap.get(normA);
        if (!art) {
          art = {
            browseId: `removed-artist:${normA}`,
            name: artist,
            artwork,
            tracks: [],
            albums: [],
          };
          artistMap.set(normA, art);
        }
        if (!art.artwork && artwork) art.artwork = artwork;
        art.tracks.push(trackObj);
      }
    }

    const sortRemovedTracks = (list) =>
      list.sort((a, b) => {
        const na = a.trackNum > 0 ? a.trackNum : 9999;
        const nb = b.trackNum > 0 ? b.trackNum : 9999;
        if (na !== nb) return na - nb;
        return String(a.title).localeCompare(String(b.title));
      });

    for (const alb of albumMap.values()) {
      sortRemovedTracks(alb.tracks);
      const countTxt = `${alb.tracks.length}`;
      alb.subtitle = [alb.artist, alb.year].filter(Boolean).join(' • ');
      alb.shelfSubtitle = [trUi('album'), alb.year || countTxt].filter(Boolean).join(' • ');
      removedAlbums.push(alb);
      removedAlbumsById[alb.browseId] = alb;
      const normA = normalizeText(alb.artist);
      if (normA && artistMap.has(normA)) {
        artistMap.get(normA).albums.push(alb);
      }
    }
    for (const art of artistMap.values()) {
      sortRemovedTracks(art.tracks);
      removedArtistsById[art.browseId] = art;
    }
    removedTracksList.sort((a, b) => String(a.artist).localeCompare(String(b.artist)) || (a.trackNum || 9999) - (b.trackNum || 9999));
  };

  const matchesQueryTokens = (query, ...fields) => {
    const tokens = normalizeText(query).split(' ').filter(Boolean);
    if (!tokens.length) return false;
    const hay = normalizeText(fields.filter(Boolean).join(' '));
    return tokens.every((tok) => hay.includes(tok));
  };

  const parseYearNum = (val) => {
    const m = String(val || '').match(/\b(19|20)\d{2}\b/);
    return m ? Number(m[0]) : 0;
  };

  const isDirectTitleMatch = (query, artist, title) => {
    const qTokens = normalizeText(query).split(' ').filter(Boolean);
    if (!qTokens.length) return false;
    const aSet = new Set(normalizeCollab(artist).split(' ').filter(Boolean));
    const nonArtist = qTokens.filter((tok) => !aSet.has(tok));
    if (!nonArtist.length) return false;
    const titleNorm = normalizeText(title);
    return Boolean(titleNorm) && nonArtist.every((tok) => titleNorm.includes(tok));
  };

  const mergeRestoredSearchItems = (query, remote, restored, getKey, getArtist, getTitle) => {
    if (!restored.length) return remote;
    const existingKeys = new Set(remote.map(getKey));
    const fresh = restored.filter((item) => !existingKeys.has(getKey(item)));
    if (!fresh.length) return remote;

    const direct = [];
    const trailing = [];
    for (const item of fresh) {
      if (isDirectTitleMatch(query, getArtist(item), getTitle(item))) {
        direct.push(item);
      } else {
        trailing.push(item);
      }
    }

    const out = remote.slice();
    if (direct.length) {
      // Place direct title matches right after any top YT results that also match the title,
      // never pushing restored entries ahead of YouTube's own exact matches.
      const qTokens = normalizeText(query).split(' ').filter(Boolean);
      const aSet = new Set(normalizeCollab(getArtist(direct[0])).split(' ').filter(Boolean));
      const titleTokens = qTokens.filter((tok) => !aSet.has(tok));
      let insertAt = 0;
      const scanCap = Math.min(out.length, 4);
      for (let i = 0; i < scanCap; i += 1) {
        const rTitle = normalizeText(getTitle(out[i]));
        if (titleTokens.length && titleTokens.every((tok) => rTitle.includes(tok))) {
          insertAt = i + 1;
        }
      }
      out.splice(insertAt, 0, ...direct);
    }
    if (trailing.length) {
      out.push(...trailing);
    }
    return out;
  };

  const searchRemovedTracks = (query, limit = 15) => {
    if (!isUncutEnabled() || !removedTracksList.length) return [];
    const qNorm = normalizeText(query);
    if (!qNorm) return [];
    return removedTracksList
      .filter((t) => matchesQueryTokens(query, t.artist, t.title, t.album))
      .sort((a, b) => {
        const aExact = normalizeText(a.title) === qNorm || normalizeText(a.artist) === qNorm ? 0 : 1;
        const bExact = normalizeText(b.title) === qNorm || normalizeText(b.artist) === qNorm ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return (a.trackNum || 9999) - (b.trackNum || 9999);
      })
      .slice(0, limit);
  };

  const searchRemovedAlbums = (query, limit = 10) => {
    if (!isUncutEnabled() || !removedAlbums.length) return [];
    return removedAlbums
      .filter((a) => matchesQueryTokens(query, a.artist, a.title))
      .slice(0, limit)
      .map((a) => ({
        browseId: a.browseId,
        title: a.title,
        subtitle: [a.artist, a.year].filter(Boolean).join(' • '),
        artwork: a.artwork,
      }));
  };

  const searchRemovedArtists = (query, limit = 5) => {
    if (!isUncutEnabled()) return [];
    return Object.values(removedArtistsById)
      .filter((a) => matchesQueryTokens(query, a.name))
      .slice(0, limit)
      .map((a) => ({
        browseId: a.browseId,
        title: a.name,
        subtitle: trUi('artist'),
        artwork: a.artwork,
      }));
  };

  const buildVirtualBrowseResponse = (browseId) => {
    if (String(browseId).startsWith('removed-album:')) {
      const alb = removedAlbumsById[browseId];
      if (!alb) return null;
      return {
        browseId: alb.browseId,
        kind: 'album',
        title: alb.title,
        artist: alb.artist,
        subtitle: [alb.artist, alb.year].filter(Boolean).join(' • '),
        description: '',
        subscribers: '',
        artwork: alb.artwork,
        banner: '',
        avatar: '',
        playVideoId: '',
        radioVideoId: '',
        topTracksTitle: trUi('tracks'),
        topTracksBrowseId: '',
        topTracksParams: '',
        tracks: alb.tracks.slice(),
        shelves: [],
      };
    }
    if (String(browseId).startsWith('removed-artist:')) {
      const art = removedArtistsById[browseId];
      if (!art) return null;
      const shelves = art.albums.length
        ? [{
            title: trUi('tabAlbums'),
            items: art.albums.map((a) => ({
              kind: 'album',
              title: a.title,
              subtitle: [trUi('album'), a.year].filter(Boolean).join(' • '),
              artwork: a.artwork,
              browseId: a.browseId,
              videoId: '',
              isRound: false,
              isWide: false,
            })),
          }]
        : [];
      return {
        browseId: art.browseId,
        kind: 'artist',
        title: art.name,
        artist: art.name,
        subtitle: '',
        description: '',
        subscribers: '',
        artwork: art.artwork,
        banner: '',
        avatar: art.artwork,
        playVideoId: '',
        radioVideoId: '',
        topTracksTitle: trUi('topTracks'),
        topTracksBrowseId: '',
        topTracksParams: '',
        tracks: art.tracks.slice(),
        shelves,
      };
    }
    return null;
  };

  const enrichBrowseResponseWithRemoved = (res, fallbackArtist = '') => {
    if (!res || typeof res !== 'object' || !isUncutEnabled() || !removedTracksList.length) return res;
    if (String(res.browseId || '').startsWith('removed-')) return res;

    if (res.kind === 'artist') {
      const artistName = res.title || fallbackArtist || '';
      if (!artistName) return res;
      const matchingAlbums = removedAlbums.filter((a) => artistNamesMatch(a.artist, artistName));
      if (!matchingAlbums.length) return res;

      const shelves = Array.isArray(res.shelves)
        ? res.shelves.map((s) => ({ ...s, items: Array.isArray(s.items) ? s.items.slice() : [] }))
        : [];
      const existingAlbumTitles = new Set();
      for (const s of shelves) {
        for (const it of s.items) {
          if (it?.title) existingAlbumTitles.add(normalizeText(it.title));
        }
      }
      const albumsToAdd = matchingAlbums
        .filter((a) => !existingAlbumTitles.has(normalizeText(a.title)))
        .map((a) => ({
          kind: 'album',
          title: a.title,
          subtitle: a.year || trUi('album'),
          yearNum: parseYearNum(a.year),
          artwork: a.artwork,
          browseId: a.browseId,
          videoId: '',
          isRound: false,
          isWide: false,
        }));
      if (albumsToAdd.length) {
        const albShelf = shelves.find((s) => /^(альбомы|albums|релизы|releases|синглы|singles)/i.test(String(s.title || '').trim()));
        if (albShelf) {
          const mergedItems = albShelf.items.slice();
          for (const alb of albumsToAdd) {
            const { yearNum, ...cleanAlb } = alb;
            if (yearNum > 0) {
              const idx = mergedItems.findIndex((it) => {
                const y = parseYearNum(it?.subtitle);
                return y > 0 && y <= yearNum;
              });
              if (idx >= 0) {
                mergedItems.splice(idx, 0, cleanAlb);
                continue;
              }
            }
            mergedItems.push(cleanAlb);
          }
          albShelf.items = mergedItems;
        } else {
          shelves.push({
            title: trUi('tabAlbums'),
            items: albumsToAdd.map(({ yearNum: _y, ...cleanAlb }) => cleanAlb),
          });
        }
      }
      return { ...res, shelves };
    }

    if (res.kind === 'album') {
      const albTitleNorm = normalizeText(res.title || '');
      if (!albTitleNorm) return res;
      const candidateArtist = res.artist
        || (res.tracks?.[0]?.artist || '')
        || (res.subtitle ? res.subtitle.split('•')[0].trim() : '')
        || fallbackArtist;
      const matching = removedTracksList.filter((t) =>
        t.album
        && normalizeText(t.album) === albTitleNorm
        && (!candidateArtist || artistNamesMatch(t.artist, candidateArtist)),
      );
      if (!matching.length) return res;

      const existingTracks = Array.isArray(res.tracks) ? res.tracks.slice() : [];
      const existingTitles = new Set(existingTracks.map((t) => normalizeText(t.title)));
      const missing = matching
        .filter((t) => !existingTitles.has(normalizeText(t.title)))
        .sort((a, b) => (a.trackNum || 9999) - (b.trackNum || 9999));
      if (!missing.length) return res;

      for (const m of missing) {
        if (m.trackNum > 0 && m.trackNum - 1 <= existingTracks.length) {
          existingTracks.splice(m.trackNum - 1, 0, m);
        } else {
          existingTracks.push(m);
        }
      }
      return { ...res, tracks: existingTracks };
    }

    return res;
  };

  const isAllowedRawGithubUrl = (urlStr) => {
    try {
      const u = new URL(String(urlStr || ''));
      if (u.protocol !== 'https:') return false;
      if (u.username || u.password) return false;
      return u.hostname.toLowerCase() === 'raw.githubusercontent.com';
    } catch (_) {
      return false;
    }
  };
  const isSafeKey = (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
  const isSafeArtworkUrl = (urlStr) => {
    if (!urlStr) return false;
    try {
      const u = new URL(String(urlStr));
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch (_) {
      return false;
    }
  };
  const setEmptyState = (el, text) => {
    if (!el) return;
    el.textContent = '';
    const d = document.createElement('div');
    d.className = 'empty-state';
    d.textContent = text;
    el.appendChild(d);
  };
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  let lyricsAbort = null;

  const findUncutUrl = (track) => {
    if (!track) return '';
    if (isRemovedTrack(track)) {
      const direct = track.sourceUrl || removedById[track.videoId]?.sourceUrl || '';
      if (direct && isAllowedRawGithubUrl(direct)) return direct;
    }
    if (!track.title || !isUncutEnabled()) return '';
    const aNorm = normalizeText(track.artist);
    const tNorm = normalizeText(track.title);
    let entry = uncutEntries[`${aNorm}|${tNorm}`];
    if (!entry && track.artist && tNorm) {
      entry = uncutEntries[`${normalizeCollab(track.artist)}|${tNorm}`];
    }
    if (!entry && track.artist && tNorm) {
      entry = uncutSorted[makeSortedKey(track.artist, track.title)];
    }
    if (!entry && track.artist && tNorm) {
      const first = normalizeText(track.artist.split(/,|&|\s+и\s+|\s+x\s+|\bfeat\b|\bft\b/i)[0]);
      if (first) entry = uncutEntries[`${first}|${tNorm}`];
    }
    if (!entry && track.artist && tNorm && uncutByTitle[tNorm]) {
      const qList = normalizeCollab(track.artist).split(' ').filter(Boolean);
      const qTokens = new Set(qList);
      const hit = uncutByTitle[tNorm].find((c) => {
        const eList = normalizeCollab(c.artist).split(' ').filter(Boolean);
        if (!eList.length || !qList.length) return false;
        const eTokens = new Set(eList);
        return eList.every((tok) => qTokens.has(tok)) || qList.every((tok) => eTokens.has(tok));
      });
      if (hit) entry = hit.entry;
    }
    if (entry?.url && entry.removed !== true && isAllowedRawGithubUrl(entry.url)) {
      return entry.url;
    }
    return '';
  };

  const fetchJsonWithTimeout = async (url, timeoutMs = 8000) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      return r.ok ? await r.json() : null;
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const refreshUncutBadgesInDom = () => {
    document.querySelectorAll('.track-row').forEach((row) => {
      const tr = row._track;
      const titleEl = row.querySelector('.track-title');
      if (!tr || !titleEl) return;
      const want = Boolean(findUncutUrl(tr));
      const existing = titleEl.querySelector('.uncut-badge');
      if (want && !existing) {
        const badge = document.createElement('span');
        badge.className = 'uncut-badge';
        badge.title = trUi('uncensored');
        badge.setAttribute('aria-label', trUi('uncensored'));
        const img = document.createElement('img');
        img.src = 'assets/uncut-badge.png';
        img.alt = trUi('uncensored');
        img.width = 15;
        img.height = 15;
        img.draggable = false;
        badge.appendChild(img);
        titleEl.appendChild(badge);
      } else if (!want && existing) {
        existing.remove();
      }
    });
    const playerBadge = document.getElementById('playerUncutBadge');
    if (playerBadge && currentTrack) {
      playerBadge.hidden = !findUncutUrl(currentTrack);
    }
  };

  const ingestUncutMap = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    for (const [k, v] of Object.entries(obj)) {
      if (!isSafeKey(k) || !v || typeof v !== 'object') continue;
      if (v.removed === true) {
        removedEntries[k] = v;
      } else {
        uncutEntries[k] = v;
      }
    }
  };

  const loadUncutIndex = async () => {
    try {
      const local = await invoke('ytmr_read_local_index');
      if (local?.ok && local.entries) {
        ingestUncutMap(local.entries);
        rebuildUncutLookups();
        refreshAllDownloadBadges();
        refreshUncutBadgesInDom();
      }
    } catch (_) {}
    const results = await Promise.allSettled([
      fetchJsonWithTimeout(INDEX_URL, 8000),
      fetchJsonWithTimeout(BETA_BD_URL, 8000),
    ]);
    let updated = false;
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value && typeof r.value === 'object' && !Array.isArray(r.value)) {
        updated = true;
        ingestUncutMap(r.value);
      }
    }
    if (updated) {
      rebuildUncutLookups();
      refreshAllDownloadBadges();
      refreshUncutBadgesInDom();
      writeCache(UNCUT_CACHE_KEY, { ts: Date.now(), entries: uncutEntries, removed: removedEntries });
    }
  };

  // Language & auth UI sync
  const syncAuthUI = () => {
    const authBtn = document.getElementById('authBtn');
    const authName = document.getElementById('authBtnName');
    const authSub = document.getElementById('authBtnSub');
    const authIcon = document.getElementById('authIcon');
    const authAvatar = document.getElementById('authAvatar');
    const menuName = document.getElementById('authMenuName');
    const menuHandle = document.getElementById('authMenuHandle');
    const displayName = signedIn ? (accountInfo.name || trUi('account')) : trUi('signIn');
    const displayHandle = signedIn ? (accountInfo.handle || '') : '';
    if (authBtn) {
      authBtn.classList.toggle('signed-in', signedIn);
      authBtn.setAttribute('aria-label', displayName);
      authBtn.title = displayName;
    }
    if (authName) authName.textContent = displayName;
    if (authSub) {
      authSub.textContent = displayHandle;
      authSub.hidden = !displayHandle;
    }
    if (menuName) menuName.textContent = displayName;
    if (menuHandle) {
      menuHandle.textContent = displayHandle;
      menuHandle.hidden = !displayHandle;
    }
    if (authIcon && authAvatar) {
      const src = signedIn && isSafeArtworkUrl(accountInfo.avatarUrl) ? accountInfo.avatarUrl : '';
      if (src) {
        authAvatar.referrerPolicy = 'no-referrer';
        authAvatar.onerror = () => {
          authAvatar.hidden = true;
          authIcon.style.display = '';
        };
        if (authAvatar.getAttribute('src') !== src) authAvatar.src = src;
        authAvatar.hidden = false;
        authIcon.style.display = 'none';
      } else {
        authAvatar.removeAttribute('src');
        authAvatar.hidden = true;
        authIcon.style.display = '';
      }
    }
  };

  let accountRetryTimer = null;
  const loadAccountInfo = async (attempt = 0) => {
    if (accountRetryTimer) {
      clearTimeout(accountRetryTimer);
      accountRetryTimer = null;
    }
    if (!signedIn) {
      accountInfo = { name: '', handle: '', avatarUrl: '' };
      syncAuthUI();
      return;
    }
    try {
      const info = await invoke('ytmr_account_info');
      if (info && info.signedIn) {
        const hasFresh = Boolean(info.name || info.handle || info.avatarUrl);
        if (hasFresh) {
          accountInfo = {
            name: info.name || accountInfo.name || '',
            handle: info.handle || accountInfo.handle || '',
            avatarUrl: info.avatarUrl || accountInfo.avatarUrl || '',
          };
          persistBootCache({ signedIn: true, accountInfo });
          syncAuthUI();
        } else if (attempt < 1) {
          accountRetryTimer = setTimeout(() => {
            accountRetryTimer = null;
            if (signedIn) loadAccountInfo(attempt + 1);
          }, 2500);
        }
      }
    } catch (_) {
      if (attempt < 1 && signedIn) {
        accountRetryTimer = setTimeout(() => {
          accountRetryTimer = null;
          if (signedIn) loadAccountInfo(attempt + 1);
        }, 2500);
      }
    }
  };

  const applyLanguageUI = () => {
    const lang = getActiveLanguage();
    document.documentElement.lang = lang.split('_')[0] || 'en';
    const setText = (sel, val) => { const el = document.querySelector(sel); if (el) el.textContent = val; };
    setText('[data-view="home"] span', trUi('home'));
    setText('[data-view="library"] span', trUi('liked'));
    setText('[data-view="downloads"] span', trUi('downloads'));
    setText('[data-view="settings"] span', trUi('settings'));
    setText('#heroMixCard .hero-title', trUi('yourMix'));
    setText('#viewHome .section-head h2', trUi('recs'));
    setText('#viewLibrary .section-head h2', trUi('likedTitle'));
    setText('#viewDownloads .section-head h2', trUi('downloads'));
    setText('#refreshHomeBtn', trUi('refresh'));
    setText('#refreshLibraryBtn', trUi('refresh'));
    setText('#openDownloadsDirBtn', trUi('openFolder'));
    setText('#viewSettings .section-head h2', trUi('settingsTitle'));
    setText('#searchTabs [data-filter="songs"]', trUi('tabSongs'));
    setText('#searchTabs [data-filter="albums"]', trUi('tabAlbums'));
    setText('#searchTabs [data-filter="artists"]', trUi('tabArtists'));
    setText('#searchTabs [data-filter="playlists"]', trUi('tabPlaylists'));
    if (!lastSearchQuery) setText('#searchHeading', trUi('search'));
    const setTip = (id, key) => { const el = document.getElementById(id); if (el) { el.title = trUi(key); el.setAttribute('aria-label', trUi(key)); } };
    setTip('playerLikeBtn', 'like');
    setTip('playerDislikeBtn', 'dislike');
    setTip('playerMoreBtn', 'moreActions');
    setTip('shuffleBtn', 'shuffle');
    setTip('prevBtn', 'prevTrack');
    setTip('nextBtn', 'nextTrack');
    setTip('muteBtn', 'mute');
    setTip('lyricsBtn', 'lyrics');
    setTip('lyricsCloseBtn', 'closeLyrics');
    setText('#playlistsToggleBtn span', trUi('playlists'));
    setText('#authLogoutBtn', trUi('signOut'));
    setText('#browseBackBtn', trUi('back'));
    setText('#browsePlayAllBtn', trUi('play'));
    setText('#browseShuffleBtn', trUi('shuffle'));
    setText('#browseRadioBtn', trUi('mix'));
    setText('#browseMoreTracksBtn', trUi('showAll'));
    setText('#plCancelBtn', trUi('cancel'));
    setText('#plSubmitBtn', trUi('create'));
    setText('#queuePanel h3', trUi('queue'));
    setText('#lyricsPanel h3', trUi('lyrics'));
    const addPl = document.getElementById('createPlaylistBtn');
    if (addPl) { addPl.title = trUi('createPlaylist'); addPl.setAttribute('aria-label', trUi('createPlaylist')); }
    const plInp = document.getElementById('plNameInput');
    if (plInp) plInp.placeholder = trUi('playlistName');
    const plTitle = document.getElementById('playerTitle');
    if (plTitle && !currentTrack) plTitle.textContent = trUi('selectTrack');
    const si = document.getElementById('searchInput');
    if (si) si.placeholder = trUi('searchPh');
    syncAuthUI();
  };

  const LAST_VIEW_KEY = 'ytmr_last_view';
  const saveLastView = (state) => {
    try {
      sessionStorage.setItem(LAST_VIEW_KEY, JSON.stringify(state));
    } catch (_) {}
  };

  const setView = (viewName) => {
    const surfaceScroll = document.querySelector('.surface-scroll');
    if (viewName !== 'browse') {
      prevViewName = viewName;
      browseStack = [];
      currentBrowseEntry = null;
      browseToken += 1;
      if (surfaceScroll) surfaceScroll.scrollTop = 0;
      saveLastView(viewName === 'search'
        ? { view: 'search', query: lastSearchQuery || '', filter: searchFilter || 'songs' }
        : { view: viewName });
    }
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById(`view${viewName[0].toUpperCase()}${viewName.slice(1)}`);
    if (target) target.classList.add('active');
    if (viewName === 'downloads') renderDownloads();
    if (viewName === 'library') loadLibrary();
    if (viewName === 'settings') renderSettings();
  };

  const getCurTime = () => (playbackMode === 'yt' ? (ytState.currentTime || 0) : (audio.currentTime || 0));
  const getDuration = () => (playbackMode === 'yt' ? (ytState.duration || 0) : (Number.isFinite(audio.duration) ? audio.duration : 0));
  const isPaused = () => (playbackMode === 'yt' ? Boolean(ytState.paused) : audio.paused);
  const seekActive = (sec) => {
    const s = Math.max(0, Number(sec) || 0);
    if (playbackMode === 'yt') {
      ytState.currentTime = s;
      invoke('ytmr_yt_seek', { sec: s }).catch(() => {});
    } else {
      try { audio.currentTime = s; } catch (_) {}
    }
  };
  const pauseActive = () => {
    // Always pause BOTH backends so nothing can leak audio in the background
    try { audio.pause(); } catch (_) {}
    ytState.paused = true;
    invoke('ytmr_yt_pause').catch(() => {});
    updatePlayIcons();
    reportTrackState();
    reportApiState(true);
    savePlayback(true);
  };
  const playActive = () => {
    if (!currentTrack) return;
    if (!trackLoaded) {
      playTrack(currentTrack, getCurTime());
      return;
    }
    if (playbackMode === 'yt') {
      try { audio.pause(); } catch (_) {}
      ytState.paused = false;
      invoke('ytmr_yt_play').catch(() => {});
      updatePlayIcons();
      reportTrackState();
      reportApiState(true);
    } else {
      invoke('ytmr_yt_pause').catch(() => {});
      audio.play().catch(() => {});
      syncVisualizer();
    }
  };
  const pushYtVolume = () => {
    invoke('ytmr_yt_volume', { volume: audio.volume, muted: audio.muted }).catch(() => {});
  };

  // Playback state reporting (tray + window title + local API)
  const reportTrackState = () => {
    invoke('ytmr_update_track', {
      title: currentTrack?.title || '',
      artist: currentTrack?.artist || '',
      paused: isPaused(),
    }).catch(() => {});
  };

  const reportApiState = (force = false) => {
    if (!appConfig.system?.localApiEnabled) return;
    const now = Date.now();
    if (!force && now - lastApiSyncAt < 800) return;
    lastApiSyncAt = now;
    invoke('ytmr_api_update_state', {
      snapshot: {
        video_id: currentTrack?.videoId || '',
        title: currentTrack?.title || '',
        artist: currentTrack?.artist || '',
        album: currentTrack?.album || '',
        cover_url: currentTrack?.artwork || '',
        paused: isPaused(),
        position_sec: getCurTime(),
        duration_sec: getDuration(),
        liked: Boolean(currentTrack?.videoId && likedSet.has(currentTrack.videoId)),
        disliked: Boolean(currentTrack?.videoId && dislikedSet.has(currentTrack.videoId)),
        shuffle: shuffleOn,
        repeat: repeatMode,
        volume: Math.round((audio.muted ? 0 : audio.volume) * 100),
        queue: queue.slice(0, 30).map((t, i) => ({
          index: i,
          video_id: t.videoId || '',
          title: t.title || '',
          artist: t.artist || '',
          duration_sec: Number(t.durationSec) || 0,
          cover_url: t.artwork || '',
        })),
      },
    }).catch(() => {});
  };

  const SESSION_TRACK_KEY = 'ytmr_session_track';
  const savePlayback = (force = false) => {
    if (!currentTrack?.videoId) return;
    const now = Date.now();
    if (!force && now - lastSavedPlaybackAt < 5000) return;
    lastSavedPlaybackAt = now;
    const t = Math.floor(getCurTime());
    const d = Math.floor(getDuration());
    try {
      sessionStorage.setItem(SESSION_TRACK_KEY, JSON.stringify({
        track: currentTrack,
        time: t,
        duration: d,
        queue: Array.isArray(queue) ? queue.slice(0, 100) : [],
        queueIndex: Math.max(0, queueIndex || 0),
      }));
    } catch (_) {}
    invoke('ytmr_save_config', {
      patch: { playback: { videoId: currentTrack.videoId, time: t, title: currentTrack.title || '', artist: currentTrack.artist || '', artwork: currentTrack.artwork || '' } },
    }).catch(() => {});
  };

  // Icons & controls sync
  const updatePlayIcons = () => {
    const paused = isPaused();
    setSvgPath(document.getElementById('playPauseIcon'), paused ? ICON.play : ICON.pause);
    setSvgPath(document.getElementById('heroPlayIcon'), isMixActive && !paused ? ICON.pause : ICON.play);
    document.getElementById('playPauseBtn').setAttribute('aria-label', paused ? trUi('play') : trUi('pause'));
  };

  const syncLikeIcons = () => {
    const vid = currentTrack?.videoId || '';
    const isLiked = Boolean(vid && likedSet.has(vid));
    const isDisliked = Boolean(vid && dislikedSet.has(vid));
    const likeBtn = document.getElementById('playerLikeBtn');
    const dislikeBtn = document.getElementById('playerDislikeBtn');
    if (likeBtn) {
      likeBtn.classList.toggle('active', isLiked);
      likeBtn.style.color = isLiked ? 'var(--accent)' : '';
    }
    setSvgPath(document.getElementById('playerLikeIcon'), isLiked ? ICON.likeFilled : ICON.like);
    if (dislikeBtn) {
      dislikeBtn.classList.toggle('active', isDisliked);
      dislikeBtn.style.color = isDisliked ? 'var(--error)' : '';
    }
  };

  const syncShuffleRepeatUI = () => {
    const shBtn = document.getElementById('shuffleBtn');
    shBtn?.classList.toggle('active', shuffleOn);
    shBtn?.setAttribute('aria-pressed', String(shuffleOn));
    const rpBtn = document.getElementById('repeatBtn');
    rpBtn?.classList.toggle('active', repeatMode !== 'off');
    setSvgPath(document.getElementById('repeatIcon'), repeatMode === 'one' ? ICON.repeatOne : ICON.repeat);
    if (rpBtn) rpBtn.title = `${trUi('repeatLabel')}: ${repeatMode === 'one' ? trUi('repeatOne') : repeatMode === 'all' ? trUi('repeatAll') : trUi('repeatOff')}`;
  };

  // Track filtering (hideVideos)
  const filterTracks = (tracks) => {
    if (!appConfig.plugins?.hideVideos?.enabled) return tracks;
    return tracks.filter((t) => {
      const ttl = String(t.title || '').toLowerCase();
      return !/\(\s*(?:official\s+)?(?:music\s+)?video\s*\)|премьера клипа|официальный клип/.test(ttl);
    });
  };

  // Download UI
  const applyDlStateToBtn = (btn, track) => {
    const id = track?.videoId || '';
    const st = dlStates.get(id) || { state: 'idle', percent: 0 };
    const isUncut = Boolean(findUncutUrl(track));

    btn.dataset.state = st.state;
    btn.dataset.source = isUncut ? 'uncut' : 'original';
    btn.disabled = st.state === 'downloading';

    const fill = btn.querySelector('.dl-ring-fill');
    if (fill) {
      fill.style.strokeDasharray = String(CIRCUMFERENCE);
      const pct = Math.max(0, Math.min(100, Number(st.percent) || 0));
      fill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - pct / 100));
    }

    const iconWrap = btn.querySelector('.dl-icon');
    if (iconWrap && iconWrap.dataset.icon !== st.state) {
      iconWrap.dataset.icon = st.state;
      iconWrap.textContent = '';
      if (st.state === 'done') iconWrap.appendChild(makeSvg(ICON.check, 18));
      else if (st.state === 'error') iconWrap.appendChild(makeSvg(ICON.error, 18));
      else iconWrap.appendChild(makeSvg(ICON.download, 18));
    }

    const label =
      st.state === 'downloading'
        ? `${trUi('dlProgress')}: ${Math.round(st.percent)}%`
        : st.state === 'done'
          ? trUi('dlSaved')
          : st.state === 'error'
            ? trUi('dlRetry')
            : isUncut
              ? trUi('dlUncut')
              : trUi('dlOrig');
    btn.title = label;
    btn.setAttribute('aria-label', label);
  };

  const refreshAllDownloadBadges = () => {
    const playerBtn = document.getElementById('playerDlBtn');
    if (playerBtn) applyDlStateToBtn(playerBtn, currentTrack);
    document.querySelectorAll('.row-dl-btn').forEach((btn) => {
      if (btn._track) applyDlStateToBtn(btn, btn._track);
    });
  };

  const startDownload = async (track) => {
    if (!track?.videoId) return;
    const vid = track.videoId;
    if (dlStates.get(vid)?.state === 'downloading') return;

    const dlId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sourceUrl = findUncutUrl(track);
    const fmt = appConfig.plugins?.downloader?.format || 'm4a';
    dlById.set(dlId, vid);
    dlStates.set(vid, { state: 'downloading', percent: 0 });
    refreshAllDownloadBadges();

    try {
      const res = await invoke('ytmr_download_track', {
        downloadId: dlId,
        videoId: vid,
        title: track.title || '',
        artist: track.artist || '',
        album: track.album || null,
        artworkUrl: track.artwork || null,
        sourceUrl: sourceUrl || null,
        preferredFormat: fmt,
      });
      dlById.delete(dlId);
      dlStates.set(vid, { state: 'done', percent: 100 });
      downloadedTracks = [
        {
          videoId: vid,
          title: track.title,
          artist: track.artist,
          artwork: track.artwork || '',
          duration: track.duration || '',
          fileName: res?.fileName || '',
          source: res?.source || 'original',
        },
        ...downloadedTracks.filter((d) => d.videoId !== vid),
      ].slice(0, 200);
      try { localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(downloadedTracks)); } catch (_) {}
      refreshAllDownloadBadges();
    } catch (err) {
      dlById.delete(dlId);
      dlStates.set(vid, { state: 'error', percent: 0 });
      refreshAllDownloadBadges();
      logInfo(`download error: ${err}`);
    }
  };

  // Playlist export helper
  const exportTracks = async (format = 'txt', copy = false) => {
    const src = queue.length ? queue : (libraryTracks.length ? libraryTracks : homeTracks);
    if (!src.length) return;
    let content = '';
    if (format === 'json') {
      content = JSON.stringify(src, null, 2);
    } else if (format === 'csv') {
      const esc = (v) => {
        let s = String(v || '');
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
      };
      content = ['Title,Artist,URL', ...src.map((t) => [esc(t.title), esc(t.artist), esc(`https://music.youtube.com/watch?v=${t.videoId}`)].join(','))].join('\n');
    } else if (format === 'm3u') {
      const stripNl = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();
      content = ['#EXTM3U', ...src.flatMap((t) => [`#EXTINF:-1,${stripNl(t.artist)} - ${stripNl(t.title)}`, `https://music.youtube.com/watch?v=${stripNl(t.videoId)}`])].join('\n');
    } else {
      content = src.map((t, i) => `${i + 1}. ${t.artist ? `${t.artist} — ` : ''}${t.title} (https://music.youtube.com/watch?v=${t.videoId})`).join('\n');
    }
    if (copy) {
      navigator.clipboard?.writeText(content).catch(() => {});
      return;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `beta-music-playlist.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Unified Track Context Menu & Player More Menu
  const trackMenuEl = document.getElementById('trackMenu');
  let activeMenuRow = null;
  let activeMenuAnchor = null;

  const setSleepTimer = (minutes) => {
    if (sleepTimerId) {
      clearTimeout(sleepTimerId);
      sleepTimerId = null;
    }
    sleepTimerMinutes = minutes > 0 ? minutes : 0;
    if (sleepTimerMinutes > 0) {
      sleepTimerId = setTimeout(() => {
        sleepTimerId = null;
        sleepTimerMinutes = 0;
        pauseActive();
      }, sleepTimerMinutes * 60 * 1000);
    }
  };

  const closeTrackMenu = () => {
    if (trackMenuEl) {
      trackMenuEl.hidden = true;
      trackMenuEl.textContent = '';
    }
    if (activeMenuRow) {
      activeMenuRow.classList.remove('ctx-open');
      activeMenuRow = null;
    }
    if (activeMenuAnchor) {
      activeMenuAnchor.setAttribute('aria-expanded', 'false');
      activeMenuAnchor = null;
    }
  };

  const openTrackMenu = ({
    track = null,
    x = 0,
    y = 0,
    anchorEl = null,
    mode = 'track',
    rowEl = null,
    queueIdx = -1,
  } = {}) => {
    if (!trackMenuEl) return;
    if (anchorEl && !trackMenuEl.hidden && activeMenuAnchor === anchorEl) {
      closeTrackMenu();
      return;
    }
    closeTrackMenu();
    if (!track && mode !== 'player') return;

    const addDivider = () => {
      const d = document.createElement('div');
      d.className = 'tm-divider';
      d.setAttribute('role', 'separator');
      trackMenuEl.appendChild(d);
    };

    const addItem = (iconPath, label, onClick, opts = {}) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tm-item';
      btn.setAttribute('role', 'menuitem');
      if (opts.accent) btn.classList.add('is-accent');
      if (opts.success) btn.classList.add('is-success');
      if (opts.danger) btn.classList.add('is-danger');
      if (opts.disabled) btn.disabled = true;
      btn.appendChild(makeSvg(iconPath, 18));
      const span = document.createElement('span');
      span.textContent = label;
      btn.appendChild(span);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeTrackMenu();
        onClick();
      });
      trackMenuEl.appendChild(btn);
      return btn;
    };

    if (track) {
      const head = document.createElement('div');
      head.className = 'tm-header';
      const artWrap = document.createElement('div');
      artWrap.className = 'tm-art-wrap';
      if (isSafeArtworkUrl(track.artwork)) {
        const img = document.createElement('img');
        img.src = track.artwork;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => {
          artWrap.textContent = '';
          artWrap.appendChild(makeSvg(ICON.musicNote, 18));
        };
        artWrap.appendChild(img);
      } else {
        artWrap.appendChild(makeSvg(ICON.musicNote, 18));
      }
      const meta = document.createElement('div');
      meta.className = 'tm-meta';
      const titleRow = document.createElement('div');
      titleRow.className = 'tm-title-row';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'tm-title';
      titleSpan.textContent = track.title || trUi('untitled');
      titleRow.appendChild(titleSpan);
      if (findUncutUrl(track)) {
        const badge = document.createElement('span');
        badge.className = 'uncut-badge';
        badge.title = trUi('uncensored');
        const bImg = document.createElement('img');
        bImg.src = 'assets/uncut-badge.png';
        bImg.alt = trUi('uncensored');
        bImg.width = 13;
        bImg.height = 13;
        bImg.draggable = false;
        badge.appendChild(bImg);
        titleRow.appendChild(badge);
      }
      const artistDiv = document.createElement('div');
      artistDiv.className = 'tm-artist';
      artistDiv.textContent = track.artist || 'βeta Music';
      meta.append(titleRow, artistDiv);
      head.append(artWrap, meta);
      trackMenuEl.appendChild(head);
      addDivider();

      // Group 1: Playback & Queue
      addItem(ICON.radio, trUi('moreMix'), () => startMixFromTrack(track));
      addItem(ICON.playNext, trUi('moreNext'), () => {
        if (!queue.length) {
          queue = [track];
          queueIndex = 0;
          playTrack(track);
        } else {
          const at = queueIndex >= 0 ? queueIndex + 1 : queue.length;
          queue.splice(at, 0, track);
          renderQueue();
          reportApiState(true);
        }
      });
      addItem(ICON.queueAdd, trUi('moreQueue'), () => {
        queue.push(track);
        renderQueue();
        reportApiState(true);
      });

      addDivider();

      // Group 2: Library & Offline
      const isRemoved = isRemovedTrack(track);
      const isLiked = Boolean(track.videoId && likedSet.has(track.videoId));
      addItem(
        isLiked ? ICON.likeFilled : ICON.like,
        isLiked ? trUi('removeLike') : trUi('like'),
        () => toggleLikeTrack(track),
        { accent: isLiked },
      );
      if (!isRemoved) {
        addItem(ICON.libraryAdd, trUi('addToPlaylist'), () => {
          if (!signedIn) {
            startQrAuth();
          } else {
            openAddToPlaylistModal(track);
          }
        });
      }
      const dlSt = dlStates.get(track.videoId)?.state || 'idle';
      const dlLabel = dlSt === 'downloading'
        ? `${trUi('dlProgress')}…`
        : dlSt === 'done'
          ? trUi('dlSaved')
          : trUi('moreDownload');
      addItem(
        dlSt === 'done' ? ICON.check : ICON.download,
        dlLabel,
        () => startDownload(track),
        { success: dlSt === 'done', disabled: dlSt === 'downloading' },
      );

      // Group 3: Navigation & Sharing
      if (track.artist || (!isRemoved && track.videoId)) {
        addDivider();
      }
      if (track.artist) {
        addItem(ICON.person, trUi('moreArtist'), () => openArtistByName(track.artist, track.artistId));
      }
      if (track.videoId && !isRemoved) {
        addItem(ICON.link, trUi('moreCopy'), () => {
          navigator.clipboard?.writeText(`https://music.youtube.com/watch?v=${track.videoId}`).catch(() => {});
        });
        addItem(ICON.openInNew, trUi('moreOpenYtm'), () => {
          invoke('ytmr_open_external', { url: `https://music.youtube.com/watch?v=${track.videoId}` }).catch(() => {});
        });
      }

      if (mode === 'queue' && queueIdx >= 0 && queueIdx < queue.length) {
        addDivider();
        addItem(
          ICON.delete,
          trUi('removeFromQueue'),
          () => {
            queue.splice(queueIdx, 1);
            if (queueIdx < queueIndex) queueIndex -= 1;
            else if (queueIdx === queueIndex) queueIndex = Math.min(queueIndex, queue.length - 1);
            renderQueue();
            reportApiState(true);
          },
          { danger: true },
        );
      }
    }

    if (mode === 'player') {
      if (track) addDivider();
      const sleepWrap = document.createElement('div');
      sleepWrap.className = 'tm-sleep';
      const sleepHead = document.createElement('div');
      sleepHead.className = 'tm-sleep-head';
      const sleepLbl = document.createElement('span');
      sleepLbl.className = 'tm-sleep-label';
      sleepLbl.textContent = trUi('moreSleep');
      sleepHead.appendChild(sleepLbl);
      if (sleepTimerMinutes > 0) {
        const sleepBadge = document.createElement('span');
        sleepBadge.className = 'tm-sleep-badge';
        sleepBadge.textContent = sleepTimerMinutes === 15
          ? trUi('min15')
          : sleepTimerMinutes === 30
            ? trUi('min30')
            : trUi('min60');
        sleepHead.appendChild(sleepBadge);
      }
      const sleepSeg = document.createElement('div');
      sleepSeg.className = 'tm-sleep-seg';
      [
        { mins: 15, label: trUi('min15') },
        { mins: 30, label: trUi('min30') },
        { mins: 60, label: trUi('min60') },
        { mins: 0, label: trUi('moreOff') },
      ].forEach((opt) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tm-sleep-btn${sleepTimerMinutes === opt.mins ? ' active' : ''}`;
        b.textContent = opt.label;
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setSleepTimer(opt.mins);
          sleepSeg.querySelectorAll('.tm-sleep-btn').forEach((el) => el.classList.remove('active'));
          b.classList.add('active');
          setTimeout(closeTrackMenu, 110);
        });
        sleepSeg.appendChild(b);
      });
      sleepWrap.append(sleepHead, sleepSeg);
      trackMenuEl.appendChild(sleepWrap);

      if (queue.length > 0) {
        addDivider();
        addItem(
          ICON.delete,
          trUi('moreClear'),
          () => {
            queue = [];
            queueIndex = -1;
            renderQueue();
            reportApiState(true);
          },
          { danger: true },
        );
      }
    }

    // Show off-screen briefly to measure exact size, then clamp into viewport
    trackMenuEl.style.visibility = 'hidden';
    trackMenuEl.hidden = false;
    const w = trackMenuEl.offsetWidth || 268;
    const h = trackMenuEl.offsetHeight || 320;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;

    let left = x;
    let top = y;
    let originX = 'left';
    let originY = 'top';

    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      left = rect.right - w;
      top = rect.top - h - 10;
      originX = 'right';
      originY = 'bottom';
      if (top < pad) {
        top = rect.bottom + 8;
        originY = 'top';
      }
    } else {
      if (left + w > vw - pad) {
        left = Math.max(pad, x - w);
        originX = 'right';
      }
      if (top + h > vh - pad) {
        top = Math.max(pad, y - h);
        originY = 'bottom';
      }
    }

    left = Math.max(pad, Math.min(vw - w - pad, left));
    top = Math.max(pad, Math.min(vh - h - pad, top));

    trackMenuEl.style.left = `${Math.round(left)}px`;
    trackMenuEl.style.top = `${Math.round(top)}px`;
    trackMenuEl.style.transformOrigin = `${originY} ${originX}`;
    trackMenuEl.style.visibility = '';

    if (rowEl) {
      activeMenuRow = rowEl;
      rowEl.classList.add('ctx-open');
    }
    if (anchorEl) {
      activeMenuAnchor = anchorEl;
      anchorEl.setAttribute('aria-expanded', 'true');
    }
  };

  const openTrackCtxMenu = (e, track, opts = {}) => {
    if (!track) return;
    e.preventDefault();
    e.stopPropagation();
    openTrackMenu({
      track,
      x: e.clientX,
      y: e.clientY,
      mode: opts.isQueue ? 'queue' : 'track',
      rowEl: opts.rowEl || null,
      queueIdx: typeof opts.queueIdx === 'number' ? opts.queueIdx : -1,
    });
  };

  document.querySelector('.player-left')?.addEventListener('contextmenu', (e) => {
    if (currentTrack) openTrackCtxMenu(e, currentTrack);
  });

  document.addEventListener('mousedown', (e) => {
    if (trackMenuEl && !trackMenuEl.hidden && !trackMenuEl.contains(e.target) && !activeMenuAnchor?.contains(e.target)) {
      closeTrackMenu();
    }
  });
  document.getElementById('surfaceScroll')?.addEventListener('scroll', () => {
    if (trackMenuEl && !trackMenuEl.hidden) closeTrackMenu();
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (trackMenuEl && !trackMenuEl.hidden) closeTrackMenu();
  });
  trackMenuEl?.addEventListener('keydown', (e) => {
    const items = Array.from(trackMenuEl.querySelectorAll('.tm-item:not(:disabled)'));
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  });

  // Track list renderer with keyboard a11y
  const renderTrackList = (container, tracks, emptyText, opts = {}) => {
    container.textContent = '';
    const visible = filterTracks(tracks);
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = emptyText;
      container.appendChild(empty);
      return;
    }

    visible.forEach((track, idx) => {
      const row = document.createElement('div');
      row.className = 'track-row';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', `${track.artist ? `${track.artist} — ` : ''}${track.title || ''}`);
      if (currentTrack?.videoId === track.videoId) row.classList.add('playing');
      row.dataset.vid = track.videoId;
      row._track = track;

      const art = document.createElement('img');
      art.className = 'track-art';
      art.loading = 'lazy';
      art.alt = '';
      if (isSafeArtworkUrl(track.artwork)) {
        art.src = track.artwork;
        art.onerror = () => { art.removeAttribute('src'); art.style.visibility = 'hidden'; };
      } else {
        art.style.visibility = 'hidden';
      }

      const info = document.createElement('div');
      info.className = 'track-info';
      const title = document.createElement('div');
      title.className = 'track-title';
      title.textContent = track.title || trUi('untitled');
      if (findUncutUrl(track)) {
        const badge = document.createElement('span');
        badge.className = 'uncut-badge';
        badge.title = trUi('uncensored');
        badge.setAttribute('aria-label', trUi('uncensored'));
        const img = document.createElement('img');
        img.src = 'assets/uncut-badge.png';
        img.alt = trUi('uncensored');
        img.width = 15;
        img.height = 15;
        img.draggable = false;
        badge.appendChild(img);
        title.appendChild(badge);
      }
      const sub = document.createElement('div');
      sub.className = 'track-sub';
      sub.textContent = track.artist || '';
      if (track.artist) {
        sub.classList.add('clickable');
        sub.title = `${trUi('openArtist')} ${track.artist}`;
        sub.addEventListener('click', (e) => {
          e.stopPropagation();
          openArtistByName(track.artist, track.artistId);
        });
      }
      info.append(title, sub);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      if (opts.isQueue) {
        actionBtn.className = 'icon-btn';
        actionBtn.setAttribute('aria-label', trUi('removeFromQueue'));
        actionBtn.appendChild(makeSvg(ICON.delete, 16));
        actionBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          queue.splice(idx, 1);
          if (idx < queueIndex) queueIndex -= 1;
          renderQueue();
        });
      } else {
        actionBtn.className = 'icon-btn dl-btn row-dl-btn';
        actionBtn._track = track;
        const ringSvg = document.createElementNS(SVG_NS, 'svg');
        ringSvg.setAttribute('class', 'dl-ring');
        ringSvg.setAttribute('width', '32');
        ringSvg.setAttribute('height', '32');
        ringSvg.setAttribute('viewBox', '0 0 28 28');
        const rTrack = document.createElementNS(SVG_NS, 'circle');
        rTrack.setAttribute('cx', '14'); rTrack.setAttribute('cy', '14'); rTrack.setAttribute('r', '12');
        rTrack.setAttribute('fill', 'none'); rTrack.setAttribute('stroke', 'currentColor');
        rTrack.setAttribute('stroke-opacity', '0.22'); rTrack.setAttribute('stroke-width', '2.2');
        const rFill = document.createElementNS(SVG_NS, 'circle');
        rFill.setAttribute('class', 'dl-ring-fill');
        rFill.setAttribute('cx', '14'); rFill.setAttribute('cy', '14'); rFill.setAttribute('r', '12');
        rFill.setAttribute('fill', 'none'); rFill.setAttribute('stroke', 'var(--accent)');
        rFill.setAttribute('stroke-width', '2.2'); rFill.setAttribute('stroke-linecap', 'round');
        ringSvg.append(rTrack, rFill);
        const iconWrap = document.createElement('span');
        iconWrap.className = 'dl-icon';
        actionBtn.append(ringSvg, iconWrap);
        applyDlStateToBtn(actionBtn, track);
        actionBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          startDownload(track);
        });
      }

      const dur = document.createElement('div');
      dur.className = 'track-dur';
      dur.textContent = opts.hideDuration ? '' : (track.duration || '');

      row.append(art, info, actionBtn, dur);
      const activate = () => {
        if (opts.isQueue) {
          queueIndex = idx;
          playTrack(track);
        } else {
          isMixActive = false;
          queue = visible.slice();
          queueIndex = idx;
          playTrack(track);
        }
      };
      row.addEventListener('pointerdown', (e) => {
        if (e.button === 0) prefetchTrack(track);
      });
      row.addEventListener('click', activate);
      row.addEventListener('contextmenu', (e) => openTrackCtxMenu(e, track, { isQueue: Boolean(opts.isQueue), rowEl: row, queueIdx: idx }));
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });

      container.appendChild(row);
    });
  };

  const renderQueue = () => {
    const el = document.getElementById('queueList');
    if (!el) return;
    renderTrackList(el, queue, trUi('queueEmpty'), { isQueue: true });
  };

  const renderDownloads = () => {
    renderTrackList(
      document.getElementById('downloadsList'),
      downloadedTracks,
      trUi('downloadsEmpty'),
    );
  };

  // SponsorBlock
  const SB_DEFAULT_CATS = ['sponsor', 'intro', 'outro', 'selfpromo', 'interaction', 'music_offtopic'];
  const getSponsorCats = () => {
    const sb = appConfig.plugins?.sponsorblock || {};
    return SB_DEFAULT_CATS.filter((c) => sb[c] !== false);
  };
  let sbSettingsOpen = false;
  let sponsorAbort = null;
  const loadSponsorSegments = async (videoId) => {
    sponsorSegments = [];
    lastSkippedSeg = '';
    if (sponsorAbort) {
      try { sponsorAbort.abort(); } catch (_) {}
      sponsorAbort = null;
    }
    const activeCats = getSponsorCats();
    if (!appConfig.plugins?.sponsorblock?.enabled || !videoId || isRemovedTrack(videoId) || !activeCats.length) return;
    const ctrl = new AbortController();
    sponsorAbort = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const cats = encodeURIComponent(JSON.stringify(activeCats));
      const r = await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`, { signal: ctrl.signal });
      if (!r.ok) return;
      const data = await r.json();
      if (Array.isArray(data) && currentTrack?.videoId === videoId) {
        sponsorSegments = data.map((s) => ({ id: s.UUID, start: s.segment?.[0] || 0, end: s.segment?.[1] || 0 }));
      }
    } catch (_) {} finally {
      clearTimeout(timer);
      if (sponsorAbort === ctrl) sponsorAbort = null;
    }
  };

  // Synced Lyrics
  const MAX_LRC_BYTES = 256 * 1024;
  const parseLrc = (lrc) => {
    const out = [];
    const timeRe = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
    for (const line of String(lrc || '').split(/\r?\n/)) {
      const times = [];
      let m;
      timeRe.lastIndex = 0;
      while ((m = timeRe.exec(line)) !== null) {
        times.push(Number(m[1]) * 60 + Number(m[2]));
      }
      if (!times.length) continue;
      const text = line.replace(timeRe, '').trim() || '♪';
      for (const time of times) out.push({ time, text });
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  };

  const applyCustomLyricsText = (track, text) => {
    const clean = String(text || '');
    if (!clean.trim()) return false;
    const synced = parseLrc(clean);
    if (synced.length) {
      lyricsLines = synced;
    } else {
      lyricsLines = clean.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((t) => ({ time: -1, text: t }));
    }
    activeLyricIdx = -1;
    renderLyrics();
    return true;
  };

  const renderLyrics = () => {
    const body = document.getElementById('lyricsBody');
    if (!body) return;
    body.textContent = '';
    if (!lyricsLines.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = trUi('lyricsNotFound');
      body.appendChild(empty);
      return;
    }
    const lrcCfg = appConfig.plugins?.syncedLyrics || {};
    const fontSize = Math.max(12, Math.min(32, Number(lrcCfg.fontSize) || 18));
    const showTime = Boolean(lrcCfg.showTimeCodes);
    lyricsLines.forEach((l, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lyric-line${i === activeLyricIdx ? ' active' : ''}`;
      btn.style.fontSize = `${fontSize}px`;
      btn.dataset.idx = String(i);
      btn.textContent = showTime && l.time >= 0 ? `[${fmtTime(l.time)}] ${l.text}` : l.text;
      btn.addEventListener('click', () => {
        if (l.time >= 0 && getDuration() > 0) seekActive(l.time);
      });
      body.appendChild(btn);
    });
  };

  const loadLyrics = async (track) => {
    if (lyricsAbort) {
      try { lyricsAbort.abort(); } catch (_) {}
      lyricsAbort = null;
    }
    lyricsLines = [];
    activeLyricIdx = -1;
    if (!track?.title) { renderLyrics(); return; }
    const body = document.getElementById('lyricsBody');
    setEmptyState(body, trUi('lyricsSearching'));
    const ctrl = new AbortController();
    lyricsAbort = ctrl;
    const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, 8000);
    const provider = String(appConfig.plugins?.syncedLyrics?.provider || 'auto');
    if (provider !== 'lyricsovh') {
      try {
        const q = new URLSearchParams({ track_name: track.title, artist_name: track.artist || '' });
        const r = await fetch(`https://lrclib.net/api/get?${q.toString()}`, { signal: ctrl.signal });
        if (r.ok && currentTrack?.videoId === track.videoId) {
          const d = await r.json();
          if (d.syncedLyrics) lyricsLines = parseLrc(d.syncedLyrics);
          else if (d.plainLyrics) lyricsLines = d.plainLyrics.split(/\r?\n/).filter(Boolean).map((text) => ({ time: -1, text }));
        }
      } catch (_) {}
    }
    if (!lyricsLines.length && provider !== 'lrclib' && track.artist && !ctrl.signal.aborted) {
      try {
        const r2 = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(track.artist)}/${encodeURIComponent(track.title)}`, { signal: ctrl.signal });
        if (r2.ok && currentTrack?.videoId === track.videoId) {
          const d2 = await r2.json();
          if (d2.lyrics) lyricsLines = d2.lyrics.split(/\r?\n/).filter(Boolean).map((text) => ({ time: -1, text }));
        }
      } catch (_) {}
    }
    clearTimeout(timer);
    if (lyricsAbort === ctrl) lyricsAbort = null;
    if (currentTrack?.videoId === track.videoId) renderLyrics();
  };

  // Drag-and-drop .lrc / .txt lyrics onto the lyrics panel
  if (lyricsPanel) {
    let dragDepth = 0;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    lyricsPanel.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth += 1;
      lyricsPanel.classList.add('drop-active');
    });
    lyricsPanel.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    lyricsPanel.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) lyricsPanel.classList.remove('drop-active');
    });
    lyricsPanel.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragDepth = 0;
      lyricsPanel.classList.remove('drop-active');
      const file = Array.from(e.dataTransfer?.files || []).find((f) => /\.(lrc|txt)$/i.test(f.name));
      if (!file || file.size > MAX_LRC_BYTES) return;
      try {
        const text = await file.text();
        applyCustomLyricsText(currentTrack, text);
      } catch (_) {}
    });
  }

  // Audio Visualizer removed (createMediaElementSource can break playback on WebView2/CORS)
  const syncVisualizer = () => {
    if (visualizerCanvas) visualizerCanvas.hidden = true;
    if (visRafId) { cancelAnimationFrame(visRafId); visRafId = null; }
  };

  let prefetchTimer = null;
  let hoverPrefetchTimer = null;
  let lastPrefetchedVid = '';
  const prefetchedVids = new Set();
  let ytFallbackTriedFor = '';
  let audioRetryTriedFor = '';
  let audioRetryTimer = null;

  const prefetchTrack = (track) => {
    const vid = track?.videoId;
    if (!vid || isRemovedTrack(vid) || findUncutUrl(track)) return;
    if (vid === currentTrack?.videoId || prefetchedVids.has(vid)) return;
    if (prefetchedVids.size >= 40) {
      const first = prefetchedVids.values().next().value;
      if (first) prefetchedVids.delete(first);
    }
    prefetchedVids.add(vid);
    invoke('ytmr_prefetch_stream', { videoId: vid }).catch(() => {
      prefetchedVids.delete(vid);
    });
  };

  const cancelHoverPrefetch = () => {
    if (hoverPrefetchTimer) {
      clearTimeout(hoverPrefetchTimer);
      hoverPrefetchTimer = null;
    }
  };

  const scheduleHoverPrefetch = (track) => {
    cancelHoverPrefetch();
    const vid = track?.videoId;
    if (!vid || isRemovedTrack(vid) || findUncutUrl(track) || prefetchedVids.has(vid)) return;
    hoverPrefetchTimer = setTimeout(() => {
      hoverPrefetchTimer = null;
      prefetchTrack(track);
    }, 200);
  };

  const schedulePrefetchNext = () => {
    if (prefetchTimer) clearTimeout(prefetchTimer);
    prefetchTimer = null;
    if (!queue.length || shuffleOn) return;
    let nextIdx = -1;
    if (repeatMode === 'one') return;
    if (queueIndex + 1 < queue.length) nextIdx = queueIndex + 1;
    else if (repeatMode === 'all' && queue.length > 1) nextIdx = 0;
    if (nextIdx < 0) return;
    const nextTrack = queue[nextIdx];
    if (!nextTrack?.videoId || nextTrack.videoId === lastPrefetchedVid) return;
    if (isRemovedTrack(nextTrack.videoId) || findUncutUrl(nextTrack)) return;
    const vid = nextTrack.videoId;
    prefetchTimer = setTimeout(() => {
      prefetchTimer = null;
      lastPrefetchedVid = vid;
      prefetchedVids.add(vid);
      invoke('ytmr_prefetch_stream', { videoId: vid }).catch(() => {
        prefetchedVids.delete(vid);
      });
    }, 700);
  };

  const fallbackToYtPlayer = async (track, startAtSec = 0, token = playToken) => {
    if (!track?.videoId || token !== playToken) return false;
    if (ytFallbackTriedFor === track.videoId) return false;
    ytFallbackTriedFor = track.videoId;
    logInfo(`falling back to yt-player for ${track.videoId} at ${Math.floor(startAtSec)}s`);
    try {
      const hadSrc = Boolean(audio.getAttribute('src'));
      audio.pause();
      if (hadSrc) {
        audio.removeAttribute('src');
        audio.load();
      }
    } catch (_) {}
    playbackMode = 'yt';
    switchingBackend = false;
    trackLoaded = true;
    ytState = {
      currentTime: startAtSec > 0 ? startAtSec : 0,
      duration: ytState.duration || trackDurationSec(track),
      paused: false,
      ended: false,
      videoId: track.videoId,
    };
    ytEndedHandledFor = '';
    try {
      await invoke('ytmr_yt_load', {
        videoId: track.videoId,
        startSec: startAtSec > 2 ? startAtSec : null,
        volume: audio.volume,
        muted: audio.muted,
      });
      if (token !== playToken) {
        if (playbackMode !== 'yt') invoke('ytmr_yt_stop').catch(() => {});
        return false;
      }
      updatePlayIcons();
      reportTrackState();
      reportApiState(true);
      return true;
    } catch (e) {
      if (token !== playToken) return false;
      logInfo(`yt-player fallback error: ${e}`);
      trackLoaded = false;
      ytState.paused = true;
      updatePlayIcons();
      reportTrackState();
      return false;
    }
  };

  // Playback engine
  const playTrack = async (track, startAtSec = 0, _skipCount = 0) => {
    if (!track?.videoId) return;
    if (appConfig.plugins?.skipDisliked?.enabled && dislikedSet.has(track.videoId)) {
      if (_skipCount < queue.length) {
        playNext({ fromEnded: false, skipCount: _skipCount + 1 });
      }
      return;
    }
    const token = ++playToken;
    seeking = false;
    trackLoaded = false;
    ytFallbackTriedFor = '';
    audioRetryTriedFor = '';

    // 1. Synchronously tear down previous <audio> BEFORE updating currentTrack or awaiting anything
    switchingBackend = true;
    if (audioRetryTimer) {
      clearTimeout(audioRetryTimer);
      audioRetryTimer = null;
    }
    if (pendingSeekHandler) {
      audio.removeEventListener('loadedmetadata', pendingSeekHandler);
      pendingSeekHandler = null;
    }
    try {
      const hadSrc = Boolean(audio.getAttribute('src'));
      audio.pause();
      if (hadSrc) {
        audio.removeAttribute('src');
        audio.load();
      }
    } catch (_) {}
    ytState = {
      currentTime: startAtSec > 0 ? startAtSec : 0,
      duration: trackDurationSec(track),
      paused: true,
      ended: false,
      videoId: track.videoId,
    };
    ytEndedHandledFor = '';

    const sourceUrl = findUncutUrl(track);
    logInfo(`playTrack START vid=${track.videoId} uncut=${Boolean(sourceUrl)} prevMode=${playbackMode}`);
    cancelHoverPrefetch();
    // Kick off stream resolution + RAM buffer immediately in parallel with UI updates
    const resolvePromise = invoke('ytmr_resolve_stream', {
      videoId: track.videoId,
      sourceUrl: sourceUrl || null,
    });

    currentTrack = track;
    document.getElementById('playerTitle').textContent = track.title || trUi('untitled');
    document.getElementById('playerArtist').textContent = track.artist || '';
    document.getElementById('curTime').textContent = fmtTime(ytState.currentTime);
    document.getElementById('durTime').textContent = fmtTime(ytState.duration);
    seekRange.value = '0';
    seekRange.style.setProperty('--pct', '0%');
    const cover = document.getElementById('playerCover');
    const fb = document.getElementById('playerCoverFallback');
    if (track.artwork && isSafeArtworkUrl(track.artwork)) {
      cover.src = track.artwork;
      cover.hidden = false;
      fb.style.display = 'none';
      applyDynamicAccentFromArtwork(track.artwork);
    } else {
      cover.hidden = true;
      fb.style.display = '';
    }

    document.querySelectorAll('.track-row').forEach((r) => {
      r.classList.toggle('playing', r.dataset.vid === track.videoId);
    });

    document.getElementById('playerUncutBadge').hidden = !sourceUrl;
    applyDlStateToBtn(document.getElementById('playerDlBtn'), track);
    syncLikeIcons();
    renderQueue();
    loadSponsorSegments(track.videoId);
    if (lyricsPanel.classList.contains('open') && appConfig.plugins?.syncedLyrics?.enabled !== false) loadLyrics(track);

    // 2. Stop the hidden YT WebView2 backend only when it was active (keeps user gesture fresh)
    if (playbackMode === 'yt') {
      try {
        await invoke('ytmr_yt_stop');
      } catch (_) {}
      if (token !== playToken) {
        resolvePromise.catch(() => {});
        return;
      }
    }

    try {
      let resolved = null;
      // Prefer local <audio> proxy via uncut (raw.githubusercontent.com), InnerTube RAM buffer, or yt-dlp
      try {
        const res = await resolvePromise;
        if (
          res?.url &&
          (sourceUrl ||
            String(res.source || '').startsWith('innertube') ||
            String(res.source || '').startsWith('ytdlp'))
        ) {
          resolved = res;
        }
      } catch (e) {
        if (sourceUrl) throw e;
        logInfo(`ytmr_resolve_stream fallback to yt-player: ${e}`);
      }
      if (token !== playToken) return;
      if (sourceUrl && !resolved) throw new Error('uncut_resolve_empty');

      if (resolved) {
        // Direct <audio> playback: zero second WebView2, instant pause/seek/resume, full quality
        playbackMode = 'audio';
        switchingBackend = false;
        trackLoaded = true;
        if (startAtSec > 2) {
          pendingSeekHandler = () => {
            pendingSeekHandler = null;
            if (token !== playToken) return;
            try { audio.currentTime = startAtSec; } catch (_) {}
          };
          audio.addEventListener('loadedmetadata', pendingSeekHandler, { once: true });
        }
        audio.src = resolved.url;
        try {
          await audio.play();
        } catch (playErr) {
          if (token !== playToken) return;
          if (playErr?.name === 'AbortError' || playErr?.name === 'NotSupportedError') {
            await new Promise((resolve) => {
              const onReady = () => { cleanup(); resolve(); };
              const onErr = () => { cleanup(); resolve(); };
              const timer = setTimeout(() => { cleanup(); resolve(); }, 4000);
              const cleanup = () => {
                clearTimeout(timer);
                audio.removeEventListener('canplay', onReady);
                audio.removeEventListener('error', onErr);
              };
              audio.addEventListener('canplay', onReady, { once: true });
              audio.addEventListener('error', onErr, { once: true });
            });
            if (token !== playToken) return;
            await audio.play();
          } else {
            throw playErr;
          }
        }
        if (token !== playToken) {
          try { audio.pause(); } catch (_) {}
          return;
        }
        syncVisualizer();
      } else {
        // Automatic fallback: hidden authenticated WebView2 music.youtube.com player
        playbackMode = 'yt';
        switchingBackend = false;
        trackLoaded = true;
        ytState.paused = false;
        await invoke('ytmr_yt_load', {
          videoId: track.videoId,
          startSec: startAtSec > 2 ? startAtSec : null,
          volume: audio.volume,
          muted: audio.muted,
        });
        if (token !== playToken) {
          if (playbackMode !== 'yt') invoke('ytmr_yt_stop').catch(() => {});
          return;
        }
      }
      updatePlayIcons();
      reportTrackState();
      reportApiState(true);
      savePlayback(true);
      schedulePrefetchNext();
    } catch (err) {
      if (token !== playToken) return;
      logInfo(`play error: ${err}`);
      // Do NOT silently fall back to censored yt-player when an uncut version was matched
      if (!sourceUrl && playbackMode === 'audio' && await fallbackToYtPlayer(track, startAtSec, token)) {
        return;
      }
      switchingBackend = false;
      trackLoaded = false;
      if (playbackMode === 'yt') ytState.paused = true;
      updatePlayIcons();
      reportTrackState();
    }
  };

  const togglePlay = () => {
    if (!currentTrack) {
      if (homeTracks.length) {
        queue = homeTracks.slice();
        queueIndex = 0;
        playTrack(homeTracks[0]);
      }
      return;
    }
    if (isPaused()) {
      playActive();
    } else {
      pauseActive();
    }
  };

  const startMixFromTrack = async (seedTrack) => {
    const seed = seedTrack?.videoId || currentTrack?.videoId || homeTracks[0]?.videoId;
    if (!seed) return;
    const token = playToken;
    if (isRemovedTrack(seed)) {
      const baseTrack = seedTrack || removedById[seed];
      if (!baseTrack) return;
      const related = removedTracksList.filter((t) =>
        t.videoId !== baseTrack.videoId && artistNamesMatch(t.artist, baseTrack.artist),
      );
      let mixQueue = [baseTrack, ...related];
      if (baseTrack.artist) {
        try {
          const sr = await invoke('ytmr_search', { query: baseTrack.artist, filter: 'songs' });
          if (token !== playToken) return;
          const ytSeed = Array.isArray(sr?.tracks) ? sr.tracks[0]?.videoId : '';
          if (ytSeed) {
            const mr = await invoke('ytmr_mix', { videoId: ytSeed });
            if (token !== playToken) return;
            const extra = Array.isArray(mr?.tracks) ? mr.tracks : [];
            const seenIds = new Set(mixQueue.map((t) => t.videoId));
            for (const et of extra) {
              if (et?.videoId && !seenIds.has(et.videoId)) {
                seenIds.add(et.videoId);
                mixQueue.push(et);
              }
            }
          }
        } catch (_) {}
      }
      if (token !== playToken) return;
      isMixActive = true;
      queue = mixQueue;
      queueIndex = 0;
      playTrack(queue[0]);
      return;
    }
    try {
      const res = await invoke('ytmr_mix', { videoId: seed });
      if (token !== playToken) return;
      const mix = Array.isArray(res?.tracks) && res.tracks.length ? res.tracks : homeTracks;
      if (mix.length) {
        isMixActive = true;
        queue = mix.slice();
        queueIndex = 0;
        playTrack(queue[0]);
        return;
      }
    } catch (_) {}
    if (token === playToken) {
      if (seedTrack && seedTrack.videoId !== currentTrack?.videoId) {
        queue = [seedTrack];
        queueIndex = 0;
        playTrack(seedTrack);
      } else {
        togglePlay();
      }
    }
  };

  const startYourMix = () => startMixFromTrack(currentTrack || homeTracks[0]);

  const playNext = ({ fromEnded = false, skipCount = 0 } = {}) => {
    if (!queue.length) return;
    if (fromEnded && repeatMode === 'one' && currentTrack) {
      seekActive(0);
      playActive();
      return;
    }
    if (shuffleOn && queue.length > 1) {
      let next = queueIndex;
      while (next === queueIndex) next = Math.floor(Math.random() * queue.length);
      queueIndex = next;
    } else {
      if (queueIndex + 1 >= queue.length && repeatMode === 'off') {
        pauseActive();
        return;
      }
      queueIndex = (queueIndex + 1) % queue.length;
    }
    playTrack(queue[queueIndex], 0, skipCount);
  };

  const playPrev = () => {
    if (!queue.length) return;
    if (getCurTime() > 4) {
      seekActive(0);
      return;
    }
    queueIndex = queueIndex < 0 ? 0 : (queueIndex - 1 + queue.length) % queue.length;
    playTrack(queue[queueIndex]);
  };

  const toggleLikeTrack = async (track) => {
    if (!track?.videoId) return;
    const vid = track.videoId;
    const nextLiked = !likedSet.has(vid);
    if (isRemovedTrack(vid)) {
      if (nextLiked) {
        likedSet.add(vid);
        dislikedSet.delete(vid);
        saveLocalLikes([track, ...localLikedTracks.filter((t) => t.videoId !== vid)]);
      } else {
        likedSet.delete(vid);
        saveLocalLikes(localLikedTracks.filter((t) => t.videoId !== vid));
      }
      libraryTracks = mergeWithLocalLikes(libraryTracks.filter((t) => !isRemovedTrack(t.videoId)));
      if (document.getElementById('viewLibrary')?.classList.contains('active')) {
        renderTrackList(document.getElementById('libraryList'), libraryTracks, trUi('likedEmpty'));
      }
      syncLikeIcons();
      reportApiState(true);
      return;
    }
    if (!signedIn) { startQrAuth(); return; }
    try {
      await invoke('ytmr_like_track', { videoId: vid, liked: nextLiked });
      if (nextLiked) {
        likedSet.add(vid);
        dislikedSet.delete(vid);
        if (!libraryTracks.some((t) => t.videoId === vid)) {
          libraryTracks = mergeWithLocalLikes([track, ...libraryTracks.filter((t) => !isRemovedTrack(t.videoId))]);
          writeCache(LIBRARY_CACHE_KEY, { ts: Date.now(), tracks: libraryTracks.filter((t) => !isRemovedTrack(t.videoId)).slice(0, 100) });
        }
      } else {
        likedSet.delete(vid);
        libraryTracks = libraryTracks.filter((t) => t.videoId !== vid);
        writeCache(LIBRARY_CACHE_KEY, { ts: Date.now(), tracks: libraryTracks.filter((t) => !isRemovedTrack(t.videoId)).slice(0, 100) });
      }
      if (document.getElementById('viewLibrary')?.classList.contains('active')) {
        renderTrackList(document.getElementById('libraryList'), libraryTracks, trUi('likedEmpty'));
      }
      syncLikeIcons();
      reportApiState(true);
    } catch (_) {}
  };

  const toggleLike = () => toggleLikeTrack(currentTrack);

  const toggleDislike = async () => {
    if (!currentTrack?.videoId) return;
    const vid = currentTrack.videoId;
    const nextDisliked = !dislikedSet.has(vid);
    if (isRemovedTrack(vid)) {
      if (nextDisliked) {
        dislikedSet.add(vid);
        likedSet.delete(vid);
        saveLocalLikes(localLikedTracks.filter((t) => t.videoId !== vid));
        syncLikeIcons();
        if (appConfig.plugins?.skipDisliked?.enabled) playNext();
      } else {
        dislikedSet.delete(vid);
        syncLikeIcons();
      }
      reportApiState(true);
      return;
    }
    if (!signedIn) { startQrAuth(); return; }
    try {
      await invoke('ytmr_dislike_track', { videoId: vid, disliked: nextDisliked });
      if (nextDisliked) {
        dislikedSet.add(vid);
        likedSet.delete(vid);
        syncLikeIcons();
        if (appConfig.plugins?.skipDisliked?.enabled) playNext();
      } else {
        dislikedSet.delete(vid);
        syncLikeIcons();
      }
      reportApiState(true);
    } catch (_) {}
  };

  // Remote commands (media keys, tray, local API)
  const handleCommand = (payload) => {
    const cmd = payload?.cmd;
    if (!cmd) return;
    switch (cmd) {
      case 'toggle-play': togglePlay(); break;
      case 'play': if (currentTrack) playActive(); else togglePlay(); break;
      case 'pause': pauseActive(); break;
      case 'next': playNext(); break;
      case 'prev': playPrev(); break;
      case 'like': toggleLike(); break;
      case 'dislike': toggleDislike(); break;
      case 'shuffle': shuffleOn = !shuffleOn; syncShuffleRepeatUI(); reportApiState(true); break;
      case 'repeat':
        repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
        syncShuffleRepeatUI();
        reportApiState(true);
        break;
      case 'seek':
        if (Number.isFinite(Number(payload.sec))) seekActive(Math.max(0, Number(payload.sec)));
        break;
      case 'volume':
        if (Number.isFinite(Number(payload.value))) {
          const v = Math.max(0, Math.min(100, Number(payload.value)));
          volRange.value = String(v);
          audio.volume = v / 100;
          audio.muted = v <= 0;
          pushYtVolume();
          syncVolIcon();
          try { localStorage.setItem(VOLUME_KEY, String(v)); } catch (_) {}
        }
        break;
      case 'play-index': {
        const idx = Number(payload.index);
        if (Number.isInteger(idx) && idx >= 0 && idx < queue.length) {
          queueIndex = idx;
          playTrack(queue[idx]);
        }
        break;
      }
      case 'open-hub':
        setView('settings');
        break;
    }
  };

  // Data loaders (stale-while-revalidate for instant cold startup)
  const loadHome = async (forceRender = false) => {
    const listEl = document.getElementById('homeTrackList');
    if (!homeTracks.length) {
      setEmptyState(listEl, trUi('homeLoading'));
    }
    try {
      const res = await invoke('ytmr_home');
      const fresh = Array.isArray(res?.tracks) ? res.tracks : [];
      if (fresh.length || !homeTracks.length) {
        const changed = forceRender || !sameTrackList(homeTracks, fresh) || !listEl.querySelector('.track-row');
        homeTracks = fresh;
        if (fresh.length) writeCache(HOME_CACHE_KEY, { ts: Date.now(), tracks: fresh.slice(0, 30) });
        if (changed) renderTrackList(listEl, homeTracks, trUi('homeEmpty'));
      }
    } catch (_) {
      if (!homeTracks.length) renderTrackList(listEl, [], trUi('homeError'));
    }
  };

  const loadLibrary = async (forceRender = false) => {
    const el = document.getElementById('libraryList');
    if (!el) return;
    if (!signedIn) {
      if (localLikedTracks.length) {
        libraryTracks = localLikedTracks.slice();
        likedSet = new Set(libraryTracks.map((t) => t.videoId));
        renderTrackList(el, libraryTracks, trUi('likedEmpty'));
        syncLikeIcons();
      } else {
        renderTrackList(el, [], trUi('signInPrompt'));
      }
      return;
    }
    if (!libraryTracks.length) {
      setEmptyState(el, trUi('loading'));
    }
    try {
      const res = await invoke('ytmr_library');
      const remote = Array.isArray(res?.tracks) ? res.tracks : [];
      const merged = mergeWithLocalLikes(remote);
      const changed = forceRender || !sameTrackList(libraryTracks, merged) || !el.querySelector('.track-row');
      libraryTracks = merged;
      likedSet = new Set(libraryTracks.map((t) => t.videoId));
      writeCache(LIBRARY_CACHE_KEY, { ts: Date.now(), tracks: remote.slice(0, 100) });
      if (changed) renderTrackList(el, libraryTracks, trUi('likedEmpty'));
      syncLikeIcons();
    } catch (_) {
      if (!libraryTracks.length) renderTrackList(el, [], trUi('likedError'));
    }
  };

  const loadSearchHistory = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string' && x.trim()) : [];
    } catch (_) { return []; }
  };
  const saveSearchHistory = (items) => {
    try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items.slice(0, 15))); } catch (_) {}
  };
  const addSearchHistory = (q) => {
    const clean = String(q || '').trim();
    if (!clean) return;
    saveSearchHistory([clean, ...loadSearchHistory().filter((i) => i.toLowerCase() !== clean.toLowerCase())]);
  };
  const removeSearchHistory = (q) => {
    saveSearchHistory(loadSearchHistory().filter((i) => i !== q));
  };

  const splitArtistNames = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean) return [];
    const seen = new Set();
    const out = [];
    for (const part of clean.split(/\s*(?:,|&|\s+feat\.?\s+|\s+ft\.?\s+|\s+x\s+|\s+и\s+)\s*/i)) {
      const name = part.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out;
  };

  const openSingleArtistByName = async (primary) => {
    if (!primary) return;
    setView('browse');
    document.getElementById('browseTitle').textContent = primary;
    document.getElementById('browseSub').textContent = trUi('artistLoading');
    document.getElementById('browseArt').hidden = true;
    document.getElementById('browseTrackList').textContent = '';
    try {
      const res = await invoke('ytmr_search', { query: primary, filter: 'artists' });
      const items = Array.isArray(res?.items) ? res.items : [];
      const hit = items.find((i) => i?.browseId) || null;
      if (hit?.browseId) {
        openBrowse(hit.browseId, hit.title || primary, '', hit.artwork || '');
      } else {
        const virtKey = `removed-artist:${normalizeText(primary)}`;
        const virt = isUncutEnabled() ? removedArtistsById[virtKey] : null;
        if (virt) {
          openBrowse(virt.browseId, virt.name, '', virt.artwork || '');
        } else {
          document.getElementById('browseSub').textContent = trUi('artistNotFound');
        }
      }
    } catch (e) {
      document.getElementById('browseSub').textContent = trUi('pageError');
      logInfo(`openArtistByName: ${e}`);
    }
  };

  const openArtistPickerModal = (names) => {
    const m = document.getElementById('playlistModal');
    const titleEl = document.getElementById('plModalTitle');
    const createBody = document.getElementById('plModalCreateBody');
    const pickBody = document.getElementById('plModalPickBody');
    const listEl = document.getElementById('plPickList');
    if (!m || !createBody || !pickBody || !listEl) {
      openSingleArtistByName(names[0]);
      return;
    }
    if (titleEl) titleEl.textContent = getActiveLanguage() === 'ru_RU' ? 'Выберите исполнителя' : 'Choose artist';
    createBody.hidden = true;
    pickBody.hidden = false;
    listEl.textContent = '';
    names.forEach((name) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'more-item artist-pick-row';
      const avWrap = document.createElement('span');
      avWrap.className = 'artist-pick-avatar-wrap';
      avWrap.textContent = String(name).trim().charAt(0).toUpperCase() || '?';
      const lbl = document.createElement('span');
      lbl.textContent = name;
      b.append(avWrap, lbl);

      let resolvedHit = null;
      b.addEventListener('click', () => {
        closePlaylistModal();
        if (resolvedHit?.browseId) {
          openBrowse(resolvedHit.browseId, resolvedHit.title || name, '', resolvedHit.artwork || '');
        } else {
          openSingleArtistByName(name);
        }
      });
      listEl.appendChild(b);

      invoke('ytmr_search', { query: name, filter: 'artists' })
        .then((res) => {
          const items = Array.isArray(res?.items) ? res.items : [];
          const hit = items.find((i) => i?.browseId) || null;
          if (!hit) return;
          resolvedHit = hit;
          if (isSafeArtworkUrl(hit.artwork)) {
            const img = document.createElement('img');
            img.className = 'artist-pick-avatar';
            img.alt = '';
            img.src = hit.artwork;
            img.onerror = () => {
              avWrap.textContent = String(name).trim().charAt(0).toUpperCase() || '?';
            };
            avWrap.textContent = '';
            avWrap.appendChild(img);
          }
        })
        .catch(() => {});
    });
    m.hidden = false;
  };

  const openArtistByName = async (artistName, artistId = '') => {
    const clean = String(artistName || '').trim();
    if (artistId && /^UC[\w-]+$/.test(artistId)) {
      openBrowse(artistId, clean);
      return;
    }
    if (!clean) return;
    const names = splitArtistNames(clean);
    if (names.length > 1) {
      openArtistPickerModal(names);
      return;
    }
    openSingleArtistByName(names[0] || clean);
  };

  let browseMeta = null;

  const renderBrowseShelves = (container, shelves, artistFallbackName = '') => {
    container.textContent = '';
    if (!Array.isArray(shelves) || !shelves.length) return;
    shelves.forEach((shelf) => {
      const shelfTitle = String(shelf?.title || '').trim();
      if (/^(видео|videos)$/i.test(shelfTitle)) return;
      const items = (Array.isArray(shelf?.items) ? shelf.items : []).filter((i) => i && i.kind !== 'video' && !i.isWide);
      if (!items.length) return;
      const section = document.createElement('section');
      section.className = 'browse-shelf';
      if (shelf.title) {
        const h3 = document.createElement('h3');
        h3.className = 'browse-shelf-title';
        h3.textContent = shelf.title;
        section.appendChild(h3);
      }
      const hasWide = items.some((i) => i.isWide || i.kind === 'video');
      const grid = document.createElement('div');
      grid.className = `browse-grid${hasWide ? ' is-wide' : ''}`;
      items.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'browse-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        const img = document.createElement('img');
        const isRound = Boolean(item.isRound || item.kind === 'artist');
        const isWide = Boolean(item.isWide || item.kind === 'video');
        img.className = `browse-card-art${isRound ? ' is-round' : ''}${isWide ? ' is-wide' : ''}`;
        img.loading = 'lazy';
        img.alt = '';
        if (isSafeArtworkUrl(item.artwork)) img.src = item.artwork;
        const title = document.createElement('div');
        title.className = 'browse-card-title';
        title.textContent = item.title || '';
        const sub = document.createElement('div');
        sub.className = 'browse-card-sub';
        sub.textContent = item.subtitle || '';
        card.append(img, title);
        if (item.subtitle) card.appendChild(sub);
        const go = () => {
          if (item.videoId && !item.browseId) {
            playTrack({
              videoId: item.videoId,
              title: item.title || '',
              artist: artistFallbackName || item.subtitle || '',
              artwork: isSafeArtworkUrl(item.artwork) ? item.artwork : '',
            });
          } else if (item.browseId) {
            openBrowse(item.browseId, item.title || '');
          }
        };
        card.addEventListener('click', go);
        if (item.videoId && !item.browseId) {
          card.addEventListener('contextmenu', (e) => {
            openTrackCtxMenu(e, {
              videoId: item.videoId,
              title: item.title || '',
              artist: artistFallbackName || item.subtitle || '',
              artwork: isSafeArtworkUrl(item.artwork) ? item.artwork : '',
            });
          });
        }
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            go();
          }
        });
        grid.appendChild(card);
      });
      section.appendChild(grid);
      container.appendChild(section);
    });
  };

  const toSquareArtistThumb = (urlStr) => {
    if (!urlStr || !isSafeArtworkUrl(urlStr)) return '';
    if (urlStr.includes('googleusercontent.com') || urlStr.includes('ggpht.com')) {
      return urlStr.replace(/=w\d+-h\d+[^?#]*/, '=w544-h544-p-l90-rj');
    }
    return urlStr;
  };

  const openBrowse = async (browseId, fallbackTitle = '', params = '', fallbackArtwork = '', opts = {}) => {
    if (!browseId) return;
    const { pushHistory = true, restoreScrollTop = 0 } = opts;
    const surfaceScroll = document.querySelector('.surface-scroll');
    const isBrowseVisible = Boolean(document.getElementById('viewBrowse')?.classList.contains('active'));
    const samePage = currentBrowseEntry
      && currentBrowseEntry.browseId === browseId
      && (currentBrowseEntry.params || '') === (params || '');

    if (pushHistory && isBrowseVisible && currentBrowseEntry && !samePage) {
      browseStack.push({
        ...currentBrowseEntry,
        scrollTop: surfaceScroll ? surfaceScroll.scrollTop : 0,
      });
    }

    currentBrowseEntry = {
      browseId,
      title: fallbackTitle || '',
      params: params || '',
      fallbackArtwork: fallbackArtwork || '',
      scrollTop: 0,
    };

    const token = ++browseToken;
    setView('browse');
    if (surfaceScroll && !restoreScrollTop) surfaceScroll.scrollTop = 0;
    browseMeta = null;
    const hero = document.getElementById('browseHero');
    const heroBg = document.getElementById('browseHeroBg');
    const art = document.getElementById('browseArt');
    const kindEl = document.getElementById('browseKind');
    const descEl = document.getElementById('browseDesc');
    const subsEl = document.getElementById('browseSubscribers');
    const shuffleBtn = document.getElementById('browseShuffleBtn');
    const radioBtn = document.getElementById('browseRadioBtn');
    const deletePlBtn = document.getElementById('browseDeletePlaylistBtn');
    const tracksHead = document.getElementById('browseTracksHead');
    const tracksTitle = document.getElementById('browseTracksTitle');
    const moreTracksBtn = document.getElementById('browseMoreTracksBtn');
    const shelvesEl = document.getElementById('browseShelves');
    const listEl = document.getElementById('browseTrackList');

    hero?.classList.remove('is-artist');
    if (heroBg) heroBg.style.backgroundImage = '';
    art.hidden = true;
    art.classList.remove('is-round');
    if (kindEl) { kindEl.hidden = true; kindEl.textContent = ''; }
    if (descEl) { descEl.hidden = true; descEl.textContent = ''; descEl.classList.remove('expanded'); }
    if (subsEl) { subsEl.hidden = true; subsEl.textContent = ''; }
    if (shuffleBtn) shuffleBtn.hidden = true;
    if (radioBtn) radioBtn.hidden = true;
    if (deletePlBtn) { deletePlBtn.hidden = true; deletePlBtn.onclick = null; }
    if (tracksHead) tracksHead.hidden = true;
    if (moreTracksBtn) { moreTracksBtn.hidden = true; moreTracksBtn.onclick = null; }
    if (shelvesEl) shelvesEl.textContent = '';
    document.getElementById('browseTitle').textContent = fallbackTitle || trUi('loading');
    document.getElementById('browseSub').textContent = '';
    setEmptyState(listEl, trUi('loading'));

    try {
      let res = null;
      if (String(browseId).startsWith('removed-')) {
        res = buildVirtualBrowseResponse(browseId);
        if (!res) throw new Error('removed_browse_not_found');
      } else {
        const cacheKey = `${browseId}|${params || ''}`;
        res = getCachedBrowse(cacheKey);
        if (!res) {
          const payload = params ? { browseId, params } : { browseId };
          res = await invoke('ytmr_browse', payload);
          if (token !== browseToken) return;
          if (res && typeof res === 'object') setCachedBrowse(cacheKey, res);
        } else if (token !== browseToken) {
          return;
        }
        const stackArtist = browseStack.length ? browseStack[browseStack.length - 1]?.artistName || '' : '';
        res = enrichBrowseResponseWithRemoved(res, stackArtist || fallbackTitle);
      }
      browseMeta = res || null;
      const isArtist = res?.kind === 'artist';
      const titleText = res?.title || fallbackTitle || '';
      if (currentBrowseEntry && titleText) {
        currentBrowseEntry.title = titleText;
        if (isArtist) currentBrowseEntry.artistName = titleText;
      }
      saveLastView({
        view: 'browse',
        browseId,
        title: titleText,
        params: params || '',
        fallbackArtwork: fallbackArtwork || '',
        prevViewName,
        stack: browseStack.slice(-10),
      });
      document.getElementById('browseTitle').textContent = titleText;
      document.getElementById('browseSub').textContent = res?.subtitle || '';

      if (kindEl) {
        kindEl.textContent = isArtist ? trUi('artist') : (res?.kind === 'playlist' ? trUi('playlist') : trUi('album'));
        kindEl.hidden = false;
      }

      const bannerUrl = isSafeArtworkUrl(res?.banner) ? res.banner : '';
      const avatarUrl = isSafeArtworkUrl(res?.avatar) ? res.avatar : '';
      const artUrl = isSafeArtworkUrl(res?.artwork) ? res.artwork : '';
      const fallbackArtUrl = isSafeArtworkUrl(fallbackArtwork) ? fallbackArtwork : '';

      if (isArtist) {
        const chosenAvatar = avatarUrl || fallbackArtUrl || toSquareArtistThumb(bannerUrl || artUrl);
        if (chosenAvatar) {
          art.src = chosenAvatar;
          art.classList.add('is-round');
          art.hidden = false;
        }
      } else if (artUrl || fallbackArtUrl) {
        art.src = artUrl || fallbackArtUrl;
        art.hidden = false;
      }

      if (descEl && res?.description) {
        descEl.textContent = res.description;
        descEl.hidden = false;
      }
      if (subsEl && res?.subscribers) {
        subsEl.textContent = res.subscribers;
        subsEl.hidden = false;
      }

      const rawSubArtist = res?.kind === 'album' && res?.subtitle ? res.subtitle.split('•')[0].trim() : '';
      const safeSubArtist = /^(single|ep|album|сингл|альбом|мини-альбом|playlist|плейлист|\d{4})$/i.test(rawSubArtist) ? '' : rawSubArtist;
      const fallbackAlbumArtist = res?.artist || safeSubArtist || (browseStack.length ? browseStack[browseStack.length - 1]?.artistName || '' : '') || '';
      const fallbackRowArt = artUrl || fallbackArtUrl;
      browseTracks = (Array.isArray(res?.tracks) ? res.tracks : []).map((t) => ({
        ...t,
        artwork: t?.artwork || fallbackRowArt || '',
        artist: t?.artist || fallbackAlbumArtist || '',
      }));
      if (shuffleBtn) shuffleBtn.hidden = browseTracks.length < 2 && !res?.playVideoId;
      if (radioBtn) radioBtn.hidden = !res?.radioVideoId && !browseTracks.length;
      if (deletePlBtn && signedIn && /^(VL)?PL/.test(String(browseId))) {
        deletePlBtn.hidden = false;
        let armed = false;
        let armTimer = null;
        deletePlBtn.textContent = trUi('del');
        deletePlBtn.onclick = async () => {
          if (!armed) {
            armed = true;
            deletePlBtn.textContent = trUi('delConfirm');
            armTimer = setTimeout(() => {
              armed = false;
              deletePlBtn.textContent = trUi('del');
            }, 4000);
            return;
          }
          clearTimeout(armTimer);
          deletePlBtn.disabled = true;
          try {
            await invoke('ytmr_delete_playlist', { playlistId: browseId });
            invalidateBrowseCache(browseId);
            await loadSidebarPlaylists();
            setView('home');
          } catch (e) {
            logInfo(`delete_playlist: ${e}`);
          } finally {
            deletePlBtn.disabled = false;
          }
        };
      }

      if (tracksHead && (isArtist || (Array.isArray(res?.shelves) && res.shelves.length))) {
        tracksTitle.textContent = res?.topTracksTitle || (isArtist ? trUi('topTracks') : trUi('tracks'));
        tracksHead.hidden = false;
        if (moreTracksBtn && res?.topTracksBrowseId) {
          moreTracksBtn.hidden = false;
          moreTracksBtn.onclick = () => openBrowse(res.topTracksBrowseId, titleText, res.topTracksParams || '');
        }
      }

      renderTrackList(listEl, browseTracks, trUi('tracksNotFound'), { hideDuration: isArtist });
      if (shelvesEl) {
        renderBrowseShelves(shelvesEl, res?.shelves, titleText);
      }
      if (surfaceScroll && restoreScrollTop > 0) {
        requestAnimationFrame(() => {
          if (token === browseToken) surfaceScroll.scrollTop = restoreScrollTop;
        });
      }
    } catch (_) {
      if (token !== browseToken) return;
      renderTrackList(listEl, [], trUi('pageLoadError'));
    }
  };

  const goBackBrowse = () => {
    if (browseStack.length > 0) {
      const prev = browseStack.pop();
      openBrowse(prev.browseId, prev.title, prev.params, prev.fallbackArtwork, {
        pushHistory: false,
        restoreScrollTop: prev.scrollTop || 0,
      });
    } else {
      setView(prevViewName || 'home');
    }
  };

  const renderBrowseCards = (container, items) => {
    container.textContent = '';
    if (!items.length) {
      setEmptyState(container, trUi('nothingFound'));
      return;
    }
    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'track-row';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      const art = document.createElement('img');
      art.className = 'track-art';
      art.alt = '';
      if (isSafeArtworkUrl(item.artwork)) {
        art.src = item.artwork;
        art.onerror = () => { art.removeAttribute('src'); art.style.visibility = 'hidden'; };
      } else {
        art.style.visibility = 'hidden';
      }
      if (searchFilter === 'artists') {
        art.style.borderRadius = '50%';
        art.style.objectPosition = 'center 20%';
      }
      const info = document.createElement('div');
      info.className = 'track-info';
      const title = document.createElement('div');
      title.className = 'track-title';
      title.textContent = item.title || '';
      const sub = document.createElement('div');
      sub.className = 'track-sub';
      sub.textContent = item.subtitle || '';
      info.append(title, sub);
      row.append(art, info);
      const go = () => openBrowse(item.browseId, item.title, '', item.artwork || '');
      row.addEventListener('click', go);
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      container.appendChild(row);
    });
  };

  const runSearch = async (query, filter = searchFilter) => {
    const q = String(query || '').trim();
    if (!q) return;
    lastSearchQuery = q;
    searchFilter = filter;
    addSearchHistory(q);
    setView('search');
    document.querySelectorAll('#searchTabs .settings-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === searchFilter);
    });
    document.getElementById('searchHeading').textContent = `${q}`;
    const listEl = document.getElementById('searchTrackList');
    setEmptyState(listEl, trUi('searching'));
    try {
      const res = await invoke('ytmr_search', { query: q, filter: searchFilter });
      if (searchFilter === 'albums') {
        const remote = Array.isArray(res?.items) ? res.items : [];
        const restored = searchRemovedAlbums(q);
        const merged = mergeRestoredSearchItems(
          q,
          remote,
          restored,
          (i) => normalizeText(i.title),
          (i) => String(i.subtitle || '').split('•')[0].trim(),
          (i) => i.title || '',
        );
        renderBrowseCards(listEl, merged);
        return;
      }
      if (searchFilter === 'artists') {
        const remote = Array.isArray(res?.items) ? res.items : [];
        const restored = searchRemovedArtists(q);
        const existingNorm = new Set(remote.map((i) => normalizeText(i.title)));
        const merged = [
          ...remote,
          ...restored.filter((a) => !existingNorm.has(normalizeText(a.title))),
        ];
        renderBrowseCards(listEl, merged);
        return;
      }
      if (Array.isArray(res?.items) && res.items.length) {
        renderBrowseCards(listEl, res.items);
        return;
      }
      const remoteTracks = Array.isArray(res?.tracks) ? res.tracks : [];
      const restoredTracks = searchFilter === 'songs' ? searchRemovedTracks(q) : [];
      searchTracks = mergeRestoredSearchItems(
        q,
        remoteTracks,
        restoredTracks,
        (t) => `${normalizeText(t.artist)}|${normalizeText(t.title)}`,
        (t) => t.artist || '',
        (t) => t.title || '',
      );
      renderTrackList(listEl, searchTracks, trUi('searchEmpty'));
    } catch (_) {
      if (searchFilter === 'albums') {
        const restored = searchRemovedAlbums(q);
        if (restored.length) { renderBrowseCards(listEl, restored); return; }
      } else if (searchFilter === 'songs') {
        const restored = searchRemovedTracks(q);
        if (restored.length) { searchTracks = restored; renderTrackList(listEl, searchTracks, trUi('searchEmpty')); return; }
      }
      renderTrackList(listEl, [], trUi('searchError'));
    }
  };

  // Settings & Plugins UI
  const makeSwitch = (checked, label, onToggle) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `m3-switch${checked ? ' on' : ''}`;
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', String(Boolean(checked)));
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', onToggle);
    return btn;
  };

  const makeSettingRow = (title, desc, control) => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const text = document.createElement('div');
    text.className = 'setting-text';
    const t = document.createElement('div');
    t.className = 'setting-title';
    t.textContent = title;
    text.appendChild(t);
    if (desc) {
      const d = document.createElement('div');
      d.className = 'setting-desc';
      d.textContent = desc;
      text.appendChild(d);
    }
    row.append(text, control);
    return row;
  };

  // SETTINGS_I18N loaded dynamically from locales/*.json
  const trS = (key) => {
    const lang = getActiveLanguage();
    const st = localeCache[lang]?.settings || localeCache.en_US?.settings || {};
    return st[key] || localeCache.en_US?.settings?.[key] || key;
  };

  const renderSettings = () => {
    const body = document.getElementById('settingsBody');
    if (!body) return;
    body.textContent = '';

    const makeGroup = (title) => {
      const g = document.createElement('div');
      g.className = 'settings-group';
      const h = document.createElement('h3');
      h.className = 'settings-group-title';
      h.textContent = title;
      g.appendChild(h);
      return g;
    };

    const pluginToggle = (id, title, desc, link) => {
      const cur = id === 'uncut'
        ? appConfig.plugins?.uncut?.enabled !== false
        : Boolean(appConfig.plugins?.[id]?.enabled);
      const row = makeSettingRow(title, desc, makeSwitch(cur, title, async () => {
        const next = !cur;
        appConfig.plugins = appConfig.plugins || {};
        appConfig.plugins[id] = { ...(appConfig.plugins[id] || {}), enabled: next };
        await invoke('ytmr_save_config', { patch: { plugins: { [id]: { enabled: next } } } }).catch(() => {});
        if (id === 'uncut') { refreshAllDownloadBadges(); refreshUncutBadgesInDom(); }
        if (id === 'visualizer') syncVisualizer();
        if (id === 'themes') applyAccent(appConfig.system?.accentColor || '#eaddff');
        if (id === 'syncedLyrics') {
          if (next && lyricsPanel.classList.contains('open') && currentTrack) loadLyrics(currentTrack);
          else if (!next) { activeLyricIdx = -1; document.querySelectorAll('.lyric-line.active').forEach((el) => el.classList.remove('active')); }
        }
        if (id === 'hideVideos') {
          renderTrackList(document.getElementById('homeTrackList'), homeTracks, trUi('nothingFound'));
        }
        renderSettings();
      }));
      if (link) {
        const a = document.createElement('button');
        a.type = 'button';
        a.className = 'setting-link';
        a.textContent = link.label;
        a.addEventListener('click', () => invoke('ytmr_open_external', { url: link.url }).catch(() => {}));
        row.querySelector('.setting-text')?.appendChild(a);
      }
      return row;
    };

    const isRu = getActiveLanguage() === 'ru_RU';
    const openPanels = (window.__ytmrOpenPluginPanels ||= new Set());
    if (sbSettingsOpen) openPanels.add('sponsorblock');

    const makeChip = (label, active, onClick) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `plugin-chip${active ? ' active' : ''}`;
      chip.setAttribute('aria-pressed', String(active));
      if (active) chip.appendChild(makeSvg(ICON.check, 14));
      const span = document.createElement('span');
      span.textContent = label;
      chip.appendChild(span);
      chip.addEventListener('click', onClick);
      return chip;
    };

    const makePluginSlider = (label, value, min, max, unit, onSave) => {
      const wrap = document.createElement('div');
      wrap.className = 'plugin-slider-row';
      const lbl = document.createElement('span');
      lbl.textContent = label;
      const ctrl = document.createElement('div');
      ctrl.className = 'plugin-slider-ctrl';
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.className = 'range setting-range';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = '1';
      inp.value = String(value);
      const valEl = document.createElement('span');
      valEl.className = 'time-label';
      valEl.textContent = `${value}${unit}`;
      inp.addEventListener('input', () => { valEl.textContent = `${inp.value}${unit}`; });
      inp.addEventListener('change', () => onSave(Number(inp.value)));
      ctrl.append(inp, valEl);
      wrap.append(lbl, ctrl);
      return wrap;
    };

    const buildExpandablePluginRow = (id, title, desc, populatePanel, onToggle) => {
      const cur = Boolean(appConfig.plugins?.[id]?.enabled);
      const isOpen = openPanels.has(id);
      const row = document.createElement('div');
      row.className = 'setting-row';
      const col = document.createElement('div');
      col.className = 'setting-col';
      const top = document.createElement('div');
      top.className = 'setting-row-top';
      const txt = document.createElement('div');
      txt.className = 'setting-text';
      const t = document.createElement('div');
      t.className = 'setting-title';
      t.textContent = title;
      const d = document.createElement('div');
      d.className = 'setting-desc';
      d.textContent = desc;
      txt.append(t, d);

      const ctrls = document.createElement('div');
      ctrls.className = 'setting-ctrl-group';
      const tuneBtn = document.createElement('button');
      tuneBtn.type = 'button';
      tuneBtn.className = `setting-tune-btn${isOpen ? ' active' : ''}`;
      tuneBtn.setAttribute('aria-label', `${title} settings`);
      tuneBtn.setAttribute('aria-expanded', String(isOpen));
      tuneBtn.appendChild(makeSvg('M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z', 18));

      const sw = makeSwitch(cur, title, async () => {
        const next = !cur;
        appConfig.plugins = appConfig.plugins || {};
        appConfig.plugins[id] = { ...(appConfig.plugins[id] || {}), enabled: next };
        await invoke('ytmr_save_config', { patch: { plugins: { [id]: { enabled: next } } } }).catch(() => {});
        if (onToggle) onToggle(next);
        renderSettings();
      });
      ctrls.append(tuneBtn, sw);
      top.append(txt, ctrls);

      const panel = document.createElement('div');
      panel.className = 'plugin-sub-panel';
      panel.hidden = !isOpen;
      populatePanel(panel);

      tuneBtn.addEventListener('click', () => {
        const nextOpen = !openPanels.has(id);
        if (nextOpen) openPanels.add(id); else openPanels.delete(id);
        if (id === 'sponsorblock') sbSettingsOpen = nextOpen;
        panel.hidden = !nextOpen;
        tuneBtn.classList.toggle('active', nextOpen);
        tuneBtn.setAttribute('aria-expanded', String(nextOpen));
      });

      col.append(top, panel);
      row.appendChild(col);
      return row;
    };

    const savePluginField = async (id, key, val) => {
      appConfig.plugins = appConfig.plugins || {};
      appConfig.plugins[id] = { ...(appConfig.plugins[id] || {}), [key]: val };
      await invoke('ytmr_save_config', { patch: { plugins: { [id]: { [key]: val } } } }).catch(() => {});
    };

    const buildSponsorBlockRow = () => buildExpandablePluginRow(
      'sponsorblock',
      trS('sbT'),
      trS('sbD'),
      (panel) => {
        const catMeta = [
          { id: 'sponsor', label: isRu ? 'Спонсор' : 'Sponsor' },
          { id: 'intro', label: isRu ? 'Интро' : 'Intro' },
          { id: 'outro', label: isRu ? 'Аутро' : 'Outro' },
          { id: 'selfpromo', label: isRu ? 'Самореклама' : 'Self-promo' },
          { id: 'interaction', label: isRu ? 'Призывы' : 'Interaction' },
          { id: 'music_offtopic', label: isRu ? 'Не музыка' : 'Non-music' },
        ];
        const activeCats = new Set(getSponsorCats());
        catMeta.forEach((cat) => {
          const on = activeCats.has(cat.id);
          panel.appendChild(makeChip(cat.label, on, async () => {
            const nextVal = !on;
            if (!nextVal && getSponsorCats().length <= 1) return;
            await savePluginField('sponsorblock', cat.id, nextVal);
            if (currentTrack?.videoId) loadSponsorSegments(currentTrack.videoId);
            renderSettings();
          }));
        });
      },
      () => { if (currentTrack?.videoId) loadSponsorSegments(currentTrack.videoId); },
    );

    const buildSyncedLyricsRow = () => buildExpandablePluginRow(
      'syncedLyrics',
      trS('lyricsT'),
      trS('lyricsD'),
      (panel) => {
        const cfg = appConfig.plugins?.syncedLyrics || {};
        const curProv = String(cfg.provider || 'auto');
        [
          { id: 'auto', label: 'Auto' },
          { id: 'lrclib', label: 'LRCLIB' },
          { id: 'lyricsovh', label: 'Lyrics.ovh' },
        ].forEach((p) => {
          panel.appendChild(makeChip(p.label, curProv === p.id, async () => {
            await savePluginField('syncedLyrics', 'provider', p.id);
            if (lyricsPanel.classList.contains('open') && currentTrack) loadLyrics(currentTrack);
            renderSettings();
          }));
        });
        const showTc = Boolean(cfg.showTimeCodes);
        panel.appendChild(makeChip(isRu ? 'Таймкоды' : 'Timestamps', showTc, async () => {
          await savePluginField('syncedLyrics', 'showTimeCodes', !showTc);
          renderLyrics();
          renderSettings();
        }));
        panel.appendChild(makePluginSlider(
          isRu ? 'Размер шрифта' : 'Font size',
          Number(cfg.fontSize) || 18,
          12,
          28,
          'px',
          async (val) => {
            await savePluginField('syncedLyrics', 'fontSize', val);
            renderLyrics();
          },
        ));
      },
      (next) => {
        if (next && lyricsPanel.classList.contains('open') && currentTrack) loadLyrics(currentTrack);
        else if (!next) { activeLyricIdx = -1; document.querySelectorAll('.lyric-line.active').forEach((el) => el.classList.remove('active')); }
      },
    );

    const buildThemesRow = () => buildExpandablePluginRow(
      'themes',
      trS('themeT'),
      trS('themeD'),
      (panel) => {
        const cfg = appConfig.plugins?.themes || {};
        const ambientOn = Boolean(cfg.ambientGlow);
        const dynOn = Boolean(cfg.dynamicAccent);
        const blurOn = Boolean(cfg.blurNav);
        panel.appendChild(makeChip(isRu ? 'Подсветка' : 'Ambient glow', ambientOn, async () => {
          await savePluginField('themes', 'ambientGlow', !ambientOn);
          applyAccent(appConfig.system?.accentColor || '#eaddff');
          renderSettings();
        }));
        panel.appendChild(makeChip(isRu ? 'Динам. акцент' : 'Dynamic accent', dynOn, async () => {
          await savePluginField('themes', 'dynamicAccent', !dynOn);
          applyAccent(appConfig.system?.accentColor || '#eaddff');
          renderSettings();
        }));
        panel.appendChild(makeChip(isRu ? 'Блюр навигации' : 'Blur nav', blurOn, async () => {
          await savePluginField('themes', 'blurNav', !blurOn);
          shell.classList.toggle('blur-nav', Boolean(appConfig.plugins?.themes?.enabled && !blurOn));
          renderSettings();
        }));
        panel.appendChild(makePluginSlider(
          isRu ? 'Яркость свечения' : 'Glow opacity',
          Number(cfg.glowOpacity) || 35,
          10,
          100,
          '%',
          async (val) => {
            await savePluginField('themes', 'glowOpacity', val);
            if (ambientGlow) ambientGlow.style.opacity = String(val / 100);
          },
        ));
      },
      () => applyAccent(appConfig.system?.accentColor || '#eaddff'),
    );

    const buildVisualizerRow = () => buildExpandablePluginRow(
      'visualizer',
      trS('visT'),
      trS('visD'),
      (panel) => {
        const cfg = appConfig.plugins?.visualizer || {};
        panel.appendChild(makePluginSlider(
          isRu ? 'Прозрачность' : 'Opacity',
          Number(cfg.opacity) || 65,
          15,
          100,
          '%',
          async (val) => {
            await savePluginField('visualizer', 'opacity', val);
            syncVisualizer();
          },
        ));
        panel.appendChild(makePluginSlider(
          isRu ? 'Высота' : 'Height',
          Number(cfg.height) || 54,
          28,
          120,
          'px',
          async (val) => {
            await savePluginField('visualizer', 'height', val);
            syncVisualizer();
          },
        ));
      },
      () => syncVisualizer(),
    );

    const gFilter = makeGroup(trS('gFilter'));
    gFilter.append(
      pluginToggle('uncut', trS('uncutT'), trS('uncutD'), {
        label: trS('uncutLink'),
        url: 'https://valdr1210.github.io/beta-bd/',
      }),
      buildSponsorBlockRow(),
      pluginToggle('skipDisliked', trS('skipDisT'), trS('skipDisD')),
    );

    const gPlayer = makeGroup(trS('gPlayer'));
    gPlayer.append(
      pluginToggle('preciseVolume', trS('pVolT'), trS('pVolD')),
      buildSyncedLyricsRow(),
      pluginToggle('hideVideos', trS('hideVidT'), trS('hideVidD')),
    );

    const stepInput = document.createElement('input');
    stepInput.type = 'range';
    stepInput.className = 'range setting-range';
    stepInput.min = '1'; stepInput.max = '10'; stepInput.step = '1';
    stepInput.value = String(Number(appConfig.plugins?.preciseVolume?.step) || 2);
    const stepLabel = document.createElement('span');
    stepLabel.className = 'time-label';
    stepLabel.textContent = `${stepInput.value}%`;
    stepInput.addEventListener('input', () => { stepLabel.textContent = `${stepInput.value}%`; });
    stepInput.addEventListener('change', async () => {
      const step = Number(stepInput.value);
      appConfig.plugins = appConfig.plugins || {};
      appConfig.plugins.preciseVolume = { ...(appConfig.plugins.preciseVolume || {}), step };
      await invoke('ytmr_save_config', { patch: { plugins: { preciseVolume: { step } } } }).catch(() => {});
    });
    const stepCtrl = document.createElement('div');
    stepCtrl.className = 'proxy-row';
    stepCtrl.append(stepInput, stepLabel);
    gPlayer.appendChild(makeSettingRow(trS('volStepT'), trS('volStepD'), stepCtrl));

    const expBtns = document.createElement('div');
    expBtns.className = 'proxy-row';
    ['txt', 'csv', 'json', 'm3u'].forEach((fmt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tonal-btn';
      b.textContent = fmt.toUpperCase();
      b.addEventListener('click', () => exportTracks(fmt, false));
      expBtns.appendChild(b);
    });
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'tonal-btn';
    copyBtn.textContent = trS('copy');
    copyBtn.addEventListener('click', () => exportTracks('txt', true));
    expBtns.appendChild(copyBtn);
    const impBtn = document.createElement('button');
    impBtn.type = 'button';
    impBtn.className = 'tonal-btn';
    impBtn.textContent = trS('imp');
    impBtn.addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.txt,.csv,.json,.m3u,.m3u8';
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0];
        if (!f || f.size > MAX_IMPORT_BYTES) return;
        try {
          const text = await f.text();
          const ids = [];
          const seen = new Set();
          const re = /(?:[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/g;
          let m;
          while ((m = re.exec(text)) !== null && ids.length < 50) {
            if (!seen.has(m[1])) { seen.add(m[1]); ids.push(m[1]); }
          }
          if (!ids.length) {
            for (const line of text.split(/\r?\n/)) {
              const t = line.trim();
              if (/^[A-Za-z0-9_-]{11}$/.test(t) && !seen.has(t) && ids.length < 50) { seen.add(t); ids.push(t); }
            }
          }
          if (ids.length) {
            queue = ids.map((id) => ({ videoId: id, title: id, artist: trUi('imported'), duration: '', artwork: '' }));
            queueIndex = 0;
            renderQueue();
            playTrack(queue[0]);
          }
        } catch (_) {}
      });
      inp.click();
    });
    expBtns.appendChild(impBtn);
    gPlayer.appendChild(makeSettingRow(trS('expT'), 'TXT, CSV, JSON, M3U.', expBtns));

    const dlFmtSeg = document.createElement('div');
    dlFmtSeg.className = 'segmented';
    const curFmt = appConfig.plugins?.downloader?.format || 'm4a';
    [
      { val: 'm4a', label: 'M4A' },
      { val: 'mp3', label: 'MP3' },
      { val: 'webm', label: 'Opus' },
    ].forEach((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `seg-btn${curFmt === opt.val ? ' active' : ''}`;
      b.textContent = opt.label;
      b.addEventListener('click', async () => {
        appConfig.plugins = appConfig.plugins || {};
        appConfig.plugins.downloader = { ...(appConfig.plugins.downloader || {}), format: opt.val };
        await invoke('ytmr_save_config', { patch: { plugins: { downloader: { format: opt.val } } } }).catch(() => {});
        renderSettings();
      });
      dlFmtSeg.appendChild(b);
    });
    gPlayer.appendChild(makeSettingRow(trS('dlFmtT'), trS('dlFmtD'), dlFmtSeg));

    const gThemes = makeGroup(trS('gThemes'));
    gThemes.append(
      buildThemesRow(),
      buildVisualizerRow(),
    );

    const gLang = makeGroup(trS('gLang'));
    const curLang = getActiveLanguage();
    LANGUAGES.forEach((lang) => {
      const active = curLang === lang.code;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `lang-row${active ? ' active' : ''}`;
      const left = document.createElement('span');
      left.className = 'lang-left';
      const flag = document.createElement('span');
      flag.className = 'lang-flag';
      flag.innerHTML = FLAG_SVG[lang.code] || lang.flag;
      const name = document.createElement('span');
      name.textContent = lang.label;
      left.append(flag, name);
      row.appendChild(left);
      if (active) row.appendChild(makeSvg(ICON.check, 20));
      row.addEventListener('click', async () => {
        appConfig.system = appConfig.system || {};
        appConfig.system.language = lang.code;
        persistBootCache({ lang: lang.code });
        const updated = await invoke('ytmr_set_system_option', { key: 'language', value: lang.code }).catch(() => null);
        if (updated) appConfig = updated;
        await loadLocale(lang.code);
        browseCache.clear();
        applyLanguageUI();
        renderSettings();
        loadHome();
        if (signedIn) {
          loadSidebarPlaylists();
          loadLibrary();
        }
      });
      gLang.appendChild(row);
    });

    // System groups
    const gAppear = makeGroup(trS('gAppear'));
    const curAccent = String(appConfig.system?.accentColor || '#eaddff').toLowerCase();
    const swatches = document.createElement('div');
    swatches.className = 'accent-swatches';
    ACCENT_PRESETS.forEach((p) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `swatch${curAccent === p.hex.toLowerCase() ? ' active' : ''}`;
      sw.style.background = p.hex;
      sw.title = p.label;
      sw.setAttribute('aria-label', p.label);
      sw.addEventListener('click', async () => {
        appConfig.system = appConfig.system || {};
        appConfig.system.accentColor = p.hex;
        if (appConfig.plugins?.themes?.dynamicAccent) {
          await savePluginField('themes', 'dynamicAccent', false);
        }
        persistBootCache({ accent: p.hex });
        applyAccent(p.hex);
        renderSettings();
        await invoke('ytmr_set_system_option', { key: 'accentColor', value: p.hex }).catch(() => {});
      });
      swatches.appendChild(sw);
    });
    const dynOn = Boolean(appConfig.plugins?.themes?.dynamicAccent);
    swatches.appendChild(makeChip(isRu ? 'Динам.' : 'Dynamic', dynOn, async () => {
      const next = !dynOn;
      await savePluginField('themes', 'dynamicAccent', next);
      if (next && currentTrack?.artwork) {
        applyDynamicAccentFromArtwork(currentTrack.artwork);
      } else {
        applyAccent(appConfig.system?.accentColor || '#eaddff');
      }
      renderSettings();
    }));
    const customWrap = document.createElement('label');
    customWrap.className = 'color-custom-btn';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = /^#[0-9a-f]{6}$/i.test(curAccent) ? curAccent : '#eaddff';
    colorInput.addEventListener('input', () => applyAccent(colorInput.value, { immediate: true }));
    colorInput.addEventListener('change', async () => {
      appConfig.system = appConfig.system || {};
      appConfig.system.accentColor = colorInput.value;
      persistBootCache({ accent: colorInput.value });
      await invoke('ytmr_set_system_option', { key: 'accentColor', value: colorInput.value }).catch(() => {});
      renderSettings();
    });
    const customTxt = document.createElement('span');
    customTxt.textContent = trS('customColor');
    customWrap.append(colorInput, customTxt);
    swatches.appendChild(customWrap);
    gAppear.appendChild(makeSettingRow(trS('accentT'), trS('accentD'), swatches));

    const gWin = makeGroup(trS('gWin'));
    const sysToggle = (key, title, desc) => {
      const val = Boolean(appConfig.system?.[key]);
      return makeSettingRow(title, desc, makeSwitch(val, title, async () => {
        const next = !val;
        appConfig.system = appConfig.system || {};
        appConfig.system[key] = next;
        const updated = await invoke('ytmr_set_system_option', { key, value: next }).catch(() => null);
        if (updated) appConfig = updated;
        renderSettings();
      }));
    };
    gWin.append(
      sysToggle('alwaysOnTop', trS('aotT'), trS('aotD')),
      sysToggle('tray', trS('trayT'), trS('trayD')),
      sysToggle('trayClickPlayPause', trS('trayClickT'), trS('trayClickD')),
      sysToggle('startAtLogin', trS('loginT'), trS('loginD')),
      sysToggle('resumeLastTrack', trS('resumeT'), trS('resumeD')),
    );

    const gNet = makeGroup(trS('gNet'));
    const proxyRow = document.createElement('div');
    proxyRow.className = 'setting-row';
    const proxyCol = document.createElement('div');
    proxyCol.className = 'setting-col';
    const curProxy = String(appConfig.system?.proxy || 'system');
    const isOff = ['off', 'none', 'direct'].includes(curProxy.toLowerCase());
    const isSys = !curProxy || curProxy.toLowerCase() === 'system';
    const isMaskedCustom = curProxy.toLowerCase() === 'custom';

    const proxyTop = document.createElement('div');
    proxyTop.className = 'setting-row-top';
    const pText = document.createElement('div');
    pText.className = 'setting-text';
    const pTitle = document.createElement('div');
    pTitle.className = 'setting-title';
    pTitle.textContent = trS('proxyT');
    const pDesc = document.createElement('div');
    pDesc.className = 'setting-desc';
    pDesc.textContent = trS('proxyD');
    pText.append(pTitle, pDesc);

    const seg = document.createElement('div');
    seg.className = 'segmented';
    [
      { val: 'system', label: trS('proxySys'), on: isSys },
      { val: 'off', label: trS('proxyOff'), on: isOff },
    ].forEach((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `seg-btn${opt.on ? ' active' : ''}`;
      b.textContent = opt.label;
      b.addEventListener('click', async () => {
        const updated = await invoke('ytmr_set_system_option', { key: 'proxy', value: opt.val }).catch(() => null);
        if (updated) appConfig = updated;
        renderSettings();
      });
      seg.appendChild(b);
    });
    proxyTop.append(pText, seg);

    const proxyInputWrap = document.createElement('div');
    proxyInputWrap.className = 'api-token-row';
    const proxyInput = document.createElement('input');
    proxyInput.type = 'text';
    proxyInput.className = 'api-token-input';
    proxyInput.placeholder = isMaskedCustom
      ? trS('proxyMasked')
      : 'socks5://127.0.0.1:1080 / http://127.0.0.1:7890';
    proxyInput.value = isSys || isOff || isMaskedCustom ? '' : curProxy;
    const proxySave = document.createElement('button');
    proxySave.type = 'button';
    proxySave.className = 'tonal-btn';
    proxySave.textContent = trS('apply');
    proxySave.addEventListener('click', async () => {
      const val = proxyInput.value.trim();
      if (!val && isMaskedCustom) return;
      const updated = await invoke('ytmr_set_system_option', { key: 'proxy', value: val || 'system' }).catch(() => null);
      if (updated) appConfig = updated;
      renderSettings();
    });
    proxyInputWrap.append(proxyInput, proxySave);
    proxyCol.append(proxyTop, proxyInputWrap);
    proxyRow.appendChild(proxyCol);
    gNet.appendChild(proxyRow);

    // Local API
    const apiRow = document.createElement('div');
    apiRow.className = 'setting-row';
    const apiCol = document.createElement('div');
    apiCol.className = 'setting-col';
    const apiOn = Boolean(appConfig.system?.localApiEnabled);
    const apiTop = document.createElement('div');
    apiTop.className = 'setting-row-top';
    const apiText = document.createElement('div');
    apiText.className = 'setting-text';
    const apiTitle = document.createElement('div');
    apiTitle.className = 'setting-title';
    apiTitle.textContent = trS('apiT');
    const apiDesc = document.createElement('div');
    apiDesc.className = 'setting-desc';
    apiDesc.textContent = trS('apiD');
    apiText.append(apiTitle, apiDesc);
    apiTop.append(apiText, makeSwitch(apiOn, trS('apiT'), async () => {
      const updated = await invoke('ytmr_set_system_option', { key: 'localApiEnabled', value: !apiOn }).catch(() => null);
      if (updated) appConfig = updated;
      renderSettings();
    }));
    apiCol.appendChild(apiTop);
    if (apiOn && appConfig.system?.localApiToken) {
      const tokRow = document.createElement('div');
      tokRow.className = 'api-token-row';
      const tokInput = document.createElement('input');
      tokInput.type = 'text';
      tokInput.readOnly = true;
      tokInput.className = 'api-token-input';
      tokInput.value = String(appConfig.system.localApiToken);
      const cpBtn = document.createElement('button');
      cpBtn.type = 'button';
      cpBtn.className = 'tonal-btn';
      cpBtn.textContent = trS('copy');
      cpBtn.addEventListener('click', () => navigator.clipboard?.writeText(tokInput.value).catch(() => {}));
      const rgBtn = document.createElement('button');
      rgBtn.type = 'button';
      rgBtn.className = 'tonal-btn';
      rgBtn.textContent = trS('refresh');
      rgBtn.addEventListener('click', async () => {
        const updated = await invoke('ytmr_set_system_option', { key: 'regenerateApiToken', value: true }).catch(() => null);
        if (updated) appConfig = updated;
        renderSettings();
      });
      tokRow.append(tokInput, cpBtn, rgBtn);
      apiCol.appendChild(tokRow);
    }
    apiRow.appendChild(apiCol);
    gNet.appendChild(apiRow);

    const cfgBtns = document.createElement('div');
    cfgBtns.className = 'proxy-row';
    const openCfgBtn = document.createElement('button');
    openCfgBtn.type = 'button';
    openCfgBtn.className = 'tonal-btn';
    openCfgBtn.textContent = trS('openFile');
    openCfgBtn.addEventListener('click', () => invoke('ytmr_set_system_option', { key: 'openConfig', value: true }).catch(() => {}));
    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'tonal-btn';
    restartBtn.textContent = trS('restart');
    restartBtn.addEventListener('click', () => invoke('ytmr_window_action', { action: 'restart' }).catch(() => {}));
    const updBtn = document.createElement('button');
    updBtn.type = 'button';
    updBtn.className = 'tonal-btn';
    updBtn.textContent = trS('update');
    updBtn.addEventListener('click', () => invoke('ytmr_install_update').catch((e) => logInfo(`update: ${e}`)));
    cfgBtns.append(openCfgBtn, restartBtn, updBtn);
    gNet.appendChild(makeSettingRow(trS('cfgT'), 'ytm-rust-config.json', cfgBtns));

    const openDlBtn = document.createElement('button');
    openDlBtn.type = 'button';
    openDlBtn.className = 'tonal-btn';
    openDlBtn.textContent = trS('openFolder');
    openDlBtn.addEventListener('click', () => invoke('ytmr_open_downloads_dir').catch(() => {}));
    gNet.appendChild(makeSettingRow(trS('dlDirT'), trS('dlDirD'), openDlBtn));

    body.append(gFilter, gPlayer, gAppear, gWin, gNet, gLang);
  };

  // Wire navigation & drawers
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  const lyricsBtn = document.getElementById('lyricsBtn');
  const setLyricsOpen = (open) => {
    lyricsPanel.classList.toggle('open', open);
    lyricsPanel.setAttribute('aria-hidden', String(!open));
    lyricsBtn?.classList.toggle('active', open);
    lyricsBtn?.setAttribute('aria-expanded', String(open));
    if (open && appConfig.plugins?.syncedLyrics?.enabled !== false) loadLyrics(currentTrack);
  };
  lyricsBtn?.addEventListener('click', () => {
    setLyricsOpen(!lyricsPanel.classList.contains('open'));
  });
  document.getElementById('lyricsCloseBtn')?.addEventListener('click', () => setLyricsOpen(false));

  // Search dropdown & history
  const searchForm = document.getElementById('searchForm');
  const searchInput = document.getElementById('searchInput');
  const searchDropdown = document.getElementById('searchDropdown');
  let sugTimer = null;
  let sugSeq = 0;

  const closeSearchDropdown = () => {
    searchDropdown.hidden = true;
    searchForm.classList.remove('open');
    searchInput.setAttribute('aria-expanded', 'false');
  };

  const renderSearchHistory = () => {
    const items = loadSearchHistory();
    searchDropdown.textContent = '';
    if (!items.length) { closeSearchDropdown(); return; }
    items.slice(0, 10).forEach((q) => {
      const row = document.createElement('div');
      row.className = 'sug-history-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sug-item';
      btn.setAttribute('role', 'option');
      const span = document.createElement('span');
      span.className = 'sug-text';
      span.textContent = q;
      btn.append(makeSvg(ICON.history, 18), span);
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        searchInput.value = q;
        closeSearchDropdown();
        runSearch(q);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'sug-del-btn';
      delBtn.setAttribute('aria-label', `${trUi('del')} ${q}`);
      delBtn.appendChild(makeSvg(ICON.delete, 17));
      delBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeSearchHistory(q);
        renderSearchHistory();
      });
      row.append(btn, delBtn);
      searchDropdown.appendChild(row);
    });
    searchDropdown.hidden = false;
    searchForm.classList.add('open');
    searchInput.setAttribute('aria-expanded', 'true');
  };

  const renderSearchDropdown = (query, suggestions, tracks) => {
    searchDropdown.textContent = '';
    if ((!suggestions || !suggestions.length) && (!tracks || !tracks.length)) { closeSearchDropdown(); return; }
    const qLower = query.toLowerCase();
    (suggestions || []).forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sug-item';
      btn.setAttribute('role', 'option');
      const span = document.createElement('span');
      span.className = 'sug-text';
      if (s.toLowerCase().startsWith(qLower)) {
        const strong = document.createElement('span');
        strong.className = 'sug-match';
        strong.textContent = s.slice(0, query.length);
        const rest = document.createElement('span');
        rest.className = 'sug-rest';
        rest.textContent = s.slice(query.length);
        span.append(strong, rest);
      } else {
        span.textContent = s;
      }
      btn.append(makeSvg(ICON.search, 16), span);
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        searchInput.value = s;
        closeSearchDropdown();
        runSearch(s);
      });
      searchDropdown.appendChild(btn);
    });
    if (suggestions?.length && tracks?.length) {
      const div = document.createElement('div');
      div.className = 'sug-divider';
      searchDropdown.appendChild(div);
    }
    (tracks || []).forEach((track) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sug-item';
      btn.setAttribute('role', 'option');
      const art = document.createElement('img');
      art.className = 'sug-track-art';
      art.alt = '';
      if (isSafeArtworkUrl(track.artwork)) {
        art.src = track.artwork;
        art.onerror = () => { art.removeAttribute('src'); art.style.visibility = 'hidden'; };
      } else {
        art.style.visibility = 'hidden';
      }
      const info = document.createElement('div');
      info.className = 'sug-track-info';
      const title = document.createElement('div');
      title.className = 'sug-track-title';
      title.textContent = track.title || '';
      const sub = document.createElement('div');
      sub.className = 'sug-track-sub';
      sub.textContent = [track.artist, track.album].filter(Boolean).join(' • ');
      info.append(title, sub);
      btn.append(art, info);
      btn.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        closeSearchDropdown();
        queue = [track];
        isMixActive = false;
        queueIndex = 0;
        playTrack(track);
      });
      btn.addEventListener('pointerdown', (e) => {
        if (e.button === 0) prefetchTrack(track);
      });
      btn.addEventListener('contextmenu', (e) => {
        closeSearchDropdown();
        openTrackCtxMenu(e, track);
      });
      searchDropdown.appendChild(btn);
    });
    searchDropdown.hidden = false;
    searchForm.classList.add('open');
    searchInput.setAttribute('aria-expanded', 'true');
  };

  searchInput.addEventListener('focus', () => {
    if (!searchInput.value.trim()) renderSearchHistory();
  });
  searchInput.addEventListener('input', () => {
    clearTimeout(sugTimer);
    const q = searchInput.value.trim();
    if (!q) { renderSearchHistory(); return; }
    const seq = ++sugSeq;
    sugTimer = setTimeout(async () => {
      try {
        const res = await invoke('ytmr_search_suggestions', { query: q });
        if (seq !== sugSeq || searchInput.value.trim() !== q) return;
        const removedHits = q.length >= 2 ? searchRemovedTracks(q, 3) : [];
        const remoteTracks = Array.isArray(res?.tracks) ? res.tracks : [];
        const mergedTracks = mergeRestoredSearchItems(
          q,
          remoteTracks,
          removedHits,
          (t) => `${normalizeText(t.artist)}|${normalizeText(t.title)}`,
          (t) => t.artist || '',
          (t) => t.title || '',
        ).slice(0, 6);
        renderSearchDropdown(q, res?.suggestions, mergedTracks);
      } catch (_) {
        if (seq !== sugSeq || searchInput.value.trim() !== q) return;
        const removedHits = q.length >= 2 ? searchRemovedTracks(q, 4) : [];
        if (removedHits.length) renderSearchDropdown(q, [], removedHits);
      }
    }, 180);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSearchDropdown();
  });
  document.addEventListener('mousedown', (e) => {
    if (!searchForm.contains(e.target)) closeSearchDropdown();
  });
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    closeSearchDropdown();
    runSearch(searchInput.value);
  });

  document.querySelectorAll('#searchTabs .settings-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      searchFilter = btn.dataset.filter || 'songs';
      if (lastSearchQuery) runSearch(lastSearchQuery, searchFilter);
    });
  });
  document.getElementById('browseBackBtn')?.addEventListener('click', goBackBrowse);
  window.addEventListener('mouseup', (e) => {
    if (e.button === 3 && document.getElementById('viewBrowse')?.classList.contains('active')) {
      e.preventDefault();
      goBackBrowse();
    }
  });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const si = document.getElementById('searchInput');
      if (si) { si.focus(); si.select(); }
      return;
    }
    if (e.key === 'Escape') {
      if (qrAuthModal && !qrAuthModal.hidden) { stopQrAuth(true); return; }
      const plModal = document.getElementById('playlistModal');
      if (plModal && !plModal.hidden) { closePlaylistModal(); return; }
      if (trackMenuEl && !trackMenuEl.hidden) {
        closeTrackMenu();
        return;
      }
      const authMenu = document.getElementById('authMenu');
      if (authMenu && !authMenu.hidden) {
        authMenu.hidden = true;
        document.getElementById('authBtn')?.setAttribute('aria-expanded', 'false');
        return;
      }
      const sugBox = document.getElementById('searchDropdown');
      if (sugBox && !sugBox.hidden) { closeSearchDropdown(); return; }
    }
    if (e.altKey && e.key === 'ArrowLeft' && document.getElementById('viewBrowse')?.classList.contains('active')) {
      e.preventDefault();
      goBackBrowse();
    }
  });
  document.getElementById('browsePlayAllBtn')?.addEventListener('click', () => {
    if (browseTracks.length) {
      queue = browseTracks.slice();
      queueIndex = 0;
      playTrack(queue[0]);
    } else if (browseMeta?.playVideoId) {
      playTrack({
        videoId: browseMeta.playVideoId,
        title: browseMeta.title || '',
        artist: browseMeta.title || '',
        artwork: isSafeArtworkUrl(browseMeta.artwork) ? browseMeta.artwork : '',
      });
    }
  });
  document.getElementById('browseShuffleBtn')?.addEventListener('click', () => {
    if (browseTracks.length) {
      const copy = browseTracks.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      queue = copy;
      queueIndex = 0;
      playTrack(queue[0]);
    }
  });
  document.getElementById('browseRadioBtn')?.addEventListener('click', async () => {
    const seed = browseMeta?.radioVideoId || browseTracks[0]?.videoId || '';
    if (!seed) return;
    if (isRemovedTrack(seed)) {
      startMixFromTrack(browseTracks[0]);
      return;
    }
    try {
      const res = await invoke('ytmr_mix', { videoId: seed });
      const items = Array.isArray(res?.tracks) ? res.tracks : [];
      if (items.length) {
        queue = items;
        queueIndex = 0;
        isMixActive = true;
        playTrack(queue[0]);
      }
    } catch (_) {
      if (browseTracks.length) {
        queue = browseTracks.slice();
        queueIndex = 0;
        playTrack(queue[0]);
      }
    }
  });

  // Wire buttons
  document.getElementById('refreshHomeBtn').addEventListener('click', () => loadHome(true));
  document.getElementById('refreshLibraryBtn').addEventListener('click', () => loadLibrary(true));
  document.getElementById('openDownloadsDirBtn').addEventListener('click', () => {
    invoke('ytmr_open_downloads_dir').catch(() => {});
  });
  const onHeroMixClick = () => {
    if (isMixActive) togglePlay();
    else startYourMix();
  };
  document.getElementById('heroPlayBtn').addEventListener('click', (e) => { e.stopPropagation(); onHeroMixClick(); });
  document.getElementById('heroMixCard').addEventListener('click', onHeroMixClick);
  document.getElementById('playPauseBtn').addEventListener('click', togglePlay);
  document.getElementById('prevBtn').addEventListener('click', playPrev);
  document.getElementById('nextBtn').addEventListener('click', () => playNext());
  document.getElementById('shuffleBtn').addEventListener('click', () => { shuffleOn = !shuffleOn; syncShuffleRepeatUI(); reportApiState(true); });
  document.getElementById('repeatBtn').addEventListener('click', () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    syncShuffleRepeatUI();
    reportApiState(true);
  });
  document.getElementById('playerDlBtn').addEventListener('click', () => startDownload(currentTrack));
  document.getElementById('playerLikeBtn').addEventListener('click', toggleLike);
  document.getElementById('playerDislikeBtn').addEventListener('click', toggleDislike);

  // Player More menu (⋮)
  const moreBtn = document.getElementById('playerMoreBtn');
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    openTrackMenu({
      track: currentTrack,
      anchorEl: moreBtn,
      mode: 'player',
    });
  });

  // Audio events (guarded so torn-down <audio> never hijacks yt-player)
  audio.addEventListener('ended', () => {
    if (playbackMode !== 'audio' || switchingBackend) return;
    reportTrackState();
    reportApiState(true);
    playNext({ fromEnded: true });
  });
  audio.addEventListener('play', () => {
    if (playbackMode !== 'audio' || switchingBackend) return;
    updatePlayIcons();
    reportTrackState();
    reportApiState(true);
    syncVisualizer();
  });
  audio.addEventListener('pause', () => {
    if (playbackMode !== 'audio' || switchingBackend) return;
    updatePlayIcons();
    reportTrackState();
    reportApiState(true);
    savePlayback(true);
  });
  audio.addEventListener('loadedmetadata', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio loadedmetadata vid=${currentTrack?.videoId} dur=${audio.duration} cur=${audio.currentTime}`);
      onPlaybackTick();
    }
  });
  audio.addEventListener('canplay', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio canplay vid=${currentTrack?.videoId} cur=${audio.currentTime.toFixed(2)} ready=${audio.readyState}`);
    }
  });
  audio.addEventListener('playing', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio playing vid=${currentTrack?.videoId} cur=${audio.currentTime.toFixed(2)} buf=${audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1).toFixed(2) : 0}`);
    }
  });
  audio.addEventListener('waiting', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio WAITING vid=${currentTrack?.videoId} cur=${audio.currentTime.toFixed(2)} ready=${audio.readyState} buf=${audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1).toFixed(2) : 0}`);
    }
  });
  audio.addEventListener('stalled', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio STALLED vid=${currentTrack?.videoId} cur=${audio.currentTime.toFixed(2)} net=${audio.networkState}`);
    }
  });
  audio.addEventListener('seeking', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio seeking vid=${currentTrack?.videoId} to=${audio.currentTime.toFixed(2)}`);
    }
  });
  audio.addEventListener('seeked', () => {
    if (playbackMode === 'audio' && !switchingBackend) {
      logInfo(`audio seeked vid=${currentTrack?.videoId} at=${audio.currentTime.toFixed(2)}`);
    }
  });
  audio.addEventListener('durationchange', () => {
    if (playbackMode === 'audio' && !switchingBackend) onPlaybackTick();
  });
  audio.addEventListener('error', () => {
    if (playbackMode !== 'audio' || switchingBackend) return;
    if (audio.src) {
      const code = audio.error?.code;
      const msg = audio.error?.message || '';
      logInfo(`audio error code=${code} msg=${msg}`);
      if (currentTrack) {
        const resumeAt = Number.isFinite(audio.currentTime) && audio.currentTime > 0.5 ? audio.currentTime : 0;
        // Re-resolve a fresh stream URL once (don't blindly replay the same failed proxy token)
        if (audioRetryTriedFor !== currentTrack.videoId) {
          audioRetryTriedFor = currentTrack.videoId;
          const retryTrack = currentTrack;
          const retryToken = playToken;
          const srcUrl = findUncutUrl(retryTrack);
          logInfo(`re-resolving <audio> stream for ${retryTrack.videoId} at ${resumeAt.toFixed(1)}s`);
          if (audioRetryTimer) clearTimeout(audioRetryTimer);
          audioRetryTimer = setTimeout(async () => {
            audioRetryTimer = null;
            if (retryToken !== playToken || playbackMode !== 'audio') return;
            try {
              const fresh = await invoke('ytmr_resolve_stream', {
                videoId: retryTrack.videoId,
                sourceUrl: srcUrl || null,
              });
              if (retryToken !== playToken || playbackMode !== 'audio') return;
              if (!fresh?.url) throw new Error('empty_retry_url');
              if (pendingSeekHandler) {
                audio.removeEventListener('loadedmetadata', pendingSeekHandler);
                pendingSeekHandler = null;
              }
              if (resumeAt > 0.5) {
                pendingSeekHandler = () => {
                  pendingSeekHandler = null;
                  if (retryToken !== playToken) return;
                  try { audio.currentTime = resumeAt; } catch (_) {}
                };
                audio.addEventListener('loadedmetadata', pendingSeekHandler, { once: true });
              }
              audio.src = fresh.url;
              audio.play().catch(() => {});
            } catch (_) {
              if (retryToken !== playToken || playbackMode !== 'audio') return;
              if (!srcUrl && ytFallbackTriedFor !== retryTrack.videoId) {
                fallbackToYtPlayer(retryTrack, resumeAt, retryToken);
              }
            }
          }, 250);
          return;
        }
        // Do NOT silently switch an uncut track to the censored YouTube player on transient error
        if (!findUncutUrl(currentTrack) && ytFallbackTriedFor !== currentTrack.videoId) {
          fallbackToYtPlayer(currentTrack, resumeAt, playToken);
          return;
        }
      }
      seeking = false;
      updatePlayIcons();
      reportTrackState();
    }
  });

  const seekRange = document.getElementById('seekRange');
  let seeking = false;
  const onPlaybackTick = () => {
    const dur = getDuration();
    const cur = getCurTime();
    if (!seeking) {
      document.getElementById('curTime').textContent = fmtTime(cur);
      document.getElementById('durTime').textContent = fmtTime(dur);
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      seekRange.value = String(pct);
      seekRange.style.setProperty('--pct', `${pct}%`);
    }
    if (!isPaused()) {
      savePlayback(false);
      reportApiState(false);
    }
    // SponsorBlock skip
    if (appConfig.plugins?.sponsorblock?.enabled && sponsorSegments.length) {
      const hit = sponsorSegments.find((s) => cur >= s.start && cur < s.end - 0.5 && lastSkippedSeg !== s.id);
      if (hit) { lastSkippedSeg = hit.id; seekActive(hit.end); }
    }
    // Synced lyrics highlight
    if (appConfig.plugins?.syncedLyrics?.enabled !== false && lyricsPanel.classList.contains('open') && lyricsLines.length) {
      let idx = -1;
      for (let i = 0; i < lyricsLines.length; i++) {
        if (lyricsLines[i].time >= 0 && cur >= lyricsLines[i].time) idx = i;
      }
      if (idx !== activeLyricIdx) {
        activeLyricIdx = idx;
        document.querySelectorAll('.lyric-line').forEach((el, i) => {
          el.classList.toggle('active', i === idx);
          if (i === idx) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
      }
    }
  };
  audio.addEventListener('timeupdate', () => {
    if (playbackMode === 'audio' && !switchingBackend) onPlaybackTick();
  });
  listen('ytmr:yt-state', (st) => {
    if (playbackMode !== 'yt' || switchingBackend || !st || !currentTrack) return;
    if (st.videoId && st.videoId !== currentTrack.videoId) return;
    const prevPaused = ytState.paused;
    ytState = {
      videoId: st.videoId || currentTrack.videoId,
      currentTime: Number(st.currentTime) || 0,
      duration: Number(st.duration) > 0 ? Number(st.duration) : (ytState.duration || trackDurationSec(currentTrack)),
      paused: Boolean(st.paused),
      ended: Boolean(st.ended),
    };
    if (prevPaused !== ytState.paused) {
      updatePlayIcons();
      reportTrackState();
      reportApiState(true);
    }
    onPlaybackTick();
    if (ytState.ended && ytEndedHandledFor !== currentTrack.videoId) {
      ytEndedHandledFor = currentTrack.videoId;
      reportTrackState();
      reportApiState(true);
      playNext({ fromEnded: true });
    }
  });
  seekRange.addEventListener('input', () => {
    seeking = true;
    const pct = Number(seekRange.value) || 0;
    seekRange.style.setProperty('--pct', `${pct}%`);
    const dur = getDuration();
    document.getElementById('curTime').textContent = fmtTime((pct / 100) * dur);
  });
  const finishSeek = () => {
    if (!seeking) return;
    const dur = getDuration();
    if (dur > 0) seekActive((Number(seekRange.value) / 100) * dur);
    seeking = false;
  };
  seekRange.addEventListener('change', finishSeek);
  window.addEventListener('pointerup', finishSeek);
  window.addEventListener('pointercancel', finishSeek);

  // Volume (persisted)
  const volRange = document.getElementById('volRange');
  const muteIcon = document.getElementById('muteIcon');
  const rawSavedVol = localStorage.getItem(VOLUME_KEY);
  const savedVol = rawSavedVol !== null && rawSavedVol !== '' ? Number(rawSavedVol) : NaN;
  const initVol = Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 100 ? savedVol : 80;
  volRange.value = String(initVol);
  volRange.style.setProperty('--pct', `${initVol}%`);
  audio.volume = initVol / 100;
  const syncVolIcon = () => {
    const shown = audio.muted ? 0 : Math.round(audio.volume * 100);
    volRange.style.setProperty('--pct', `${shown}%`);
    setSvgPath(muteIcon, audio.muted || audio.volume <= 0.001 ? ICON.volOff : ICON.volOn);
  };
  syncVolIcon();
  volRange.addEventListener('input', () => {
    const v = Number(volRange.value);
    audio.volume = v / 100;
    audio.muted = v <= 0.001;
    pushYtVolume();
    syncVolIcon();
    try { localStorage.setItem(VOLUME_KEY, String(v)); } catch (_) {}
  });
  document.getElementById('muteBtn').addEventListener('click', () => {
    audio.muted = !audio.muted;
    pushYtVolume();
    syncVolIcon();
  });
  document.getElementById('playerBar').addEventListener('wheel', (e) => {
    if (!appConfig.plugins?.preciseVolume?.enabled) return;
    e.preventDefault();
    const step = Number(appConfig.plugins?.preciseVolume?.step) || 2;
    const next = Math.max(0, Math.min(100, Number(volRange.value) + (e.deltaY < 0 ? step : -step)));
    volRange.value = String(next);
    audio.volume = next / 100;
    audio.muted = next <= 0;
    pushYtVolume();
    syncVolIcon();
    try { localStorage.setItem(VOLUME_KEY, String(next)); } catch (_) {}
  }, { passive: false });

  // Window shortcuts
  window.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const tag = active?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      searchInput.focus();
    } else if (e.code === 'Space') {
      if (tag === 'BUTTON' || tag === 'A' || active?.getAttribute?.('role') === 'button') return;
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight' && getDuration() > 0) {
      seekActive(Math.min(getDuration(), getCurTime() + 5));
    } else if (e.key === 'ArrowLeft') {
      seekActive(Math.max(0, getCurTime() - 5));
    }
  });
  window.addEventListener('pagehide', () => savePlayback(true));

  // Window controls
  document.getElementById('winMin').addEventListener('click', () => invoke('ytmr_window_action', { action: 'minimize' }));
  document.getElementById('winMax').addEventListener('click', () => invoke('ytmr_window_action', { action: 'toggle_maximize' }));
  document.getElementById('winClose').addEventListener('click', () => invoke('ytmr_window_action', { action: 'close' }));

  const syncMax = (m) => shell.classList.toggle('maximized', Boolean(m));
  invoke('ytmr_window_action', { action: 'is_maximized' }).then(syncMax).catch(() => {});
  listen('ytmr:maximized', syncMax);
  listen('ytmr:command', handleCommand);

  const playerArtistEl = document.getElementById('playerArtist');
  if (playerArtistEl) {
    playerArtistEl.classList.add('clickable');
    playerArtistEl.addEventListener('click', () => {
      if (currentTrack?.artist) {
        openArtistByName(currentTrack.artist, currentTrack.artistId);
      }
    });
  }

  // Auth
  const authBtn = document.getElementById('authBtn');
  const authMenu = document.getElementById('authMenu');
  const authLogoutBtn = document.getElementById('authLogoutBtn');
  const closeAuthMenu = () => {
    if (authMenu) authMenu.hidden = true;
    authBtn?.setAttribute('aria-expanded', 'false');
  };
  authBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (signedIn) {
      const open = Boolean(authMenu?.hidden);
      if (authMenu) authMenu.hidden = !open;
      authBtn.setAttribute('aria-expanded', String(open));
    } else {
      startQrAuth();
    }
  });
  authLogoutBtn?.addEventListener('click', async () => {
    closeAuthMenu();
    await invoke('ytmr_auth_logout').catch(() => {});
    signedIn = false;
    accountInfo = { name: '', handle: '', avatarUrl: '' };
    homeTracks = [];
    libraryTracks = [];
    userPlaylists = [];
    likedSet.clear();
    dislikedSet.clear();
    clearAccountCaches();
    renderSidebarPlaylists([]);
    syncAuthUI();
    syncLikeIcons();
    loadHome(true);
  });
  document.addEventListener('mousedown', (e) => {
    if (authMenu && !authMenu.hidden && !authMenu.contains(e.target) && !authBtn?.contains(e.target)) {
      closeAuthMenu();
    }
  });

  listen('ytmr:auth-changed', (ev) => {
    signedIn = Boolean(ev?.signedIn);
    closeAuthMenu();
    clearAccountCaches();
    accountInfo = { name: '', handle: '', avatarUrl: '' };
    homeTracks = [];
    libraryTracks = [];
    userPlaylists = [];
    likedSet.clear();
    dislikedSet.clear();
    if (!signedIn) {
      showOnboardingLogin();
    }
    syncAuthUI();
    syncLikeIcons();
    loadHome(true);
    if (signedIn) {
      persistBootCache({ signedIn: true });
      stopQrAuth(false);
      loadAccountInfo();
      loadLibrary(true);
      loadSidebarPlaylists();
      ensureYtDlpReady(true);
    } else {
      renderSidebarPlaylists([]);
    }
  });

  // Download progress
  listen('ytmr:download-progress', (ev) => {
    if (!ev?.id) return;
    const vid = dlById.get(ev.id);
    if (!vid) return;
    if (ev.status === 'starting' || ev.status === 'downloading') {
      dlStates.set(vid, { state: 'downloading', percent: Number(ev.percent) || 0 });
      refreshAllDownloadBadges();
    } else if (ev.status === 'error') {
      dlById.delete(ev.id);
      dlStates.set(vid, { state: 'error', error: ev.error || 'download_error' });
      refreshAllDownloadBadges();
    }
  });

  // Original Your Mix WebGL shader
  const startHeroShader = () => {
    const card = document.getElementById('heroMixCard');
    const canvas = document.getElementById('heroShader');
    if (!card || !canvas) return;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) return;
    const vs = 'attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }';
    const fs = `
      precision mediump float;
      uniform float u_time; uniform vec2 u_resolution; uniform vec2 u_mouse;
      uniform vec3 u_col1; uniform vec3 u_col2; uniform vec3 u_col3; uniform vec3 u_col4;
      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        float aspect = u_resolution.x / max(u_resolution.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
        vec2 mouse = (u_mouse - 0.5) * vec2(aspect, 1.0);
        float dist = length(p - mouse);
        p += (p - mouse) * exp(-dist * 3.0) * 0.22;
        float t = u_time;
        for (float i = 1.0; i < 4.0; i++) {
          p.x += 0.35 / i * sin(i * 2.4 * p.y + t + cos(t * 0.5 + i));
          p.y += 0.35 / i * cos(i * 2.4 * p.x + t + sin(t * 0.5 + i));
        }
        float m1 = 0.5 + 0.5 * sin(p.x * 2.2 + t * 0.8);
        float m2 = 0.5 + 0.5 * cos(p.y * 2.2 - t * 0.6);
        float m3 = 0.5 + 0.5 * sin((p.x + p.y) * 1.8 + t);
        vec3 color = mix(u_col1, u_col2, m1);
        color = mix(color, u_col3, m2 * 0.65);
        color = mix(color, u_col4, m3 * m3 * m3 * 0.45);
        color *= mix(0.68, 1.02, 1.0 - smoothstep(0.35, 1.25, length(uv - 0.5)));
        gl_FragColor = vec4(color, 1.0);
      }
    `;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };
    const vShader = compile(gl.VERTEX_SHADER, vs);
    const fShader = compile(gl.FRAGMENT_SHADER, fs);
    if (!vShader || !fShader) return;
    const program = gl.createProgram();
    gl.attachShader(program, vShader);
    gl.attachShader(program, fShader);
    gl.linkProgram(program);
    gl.deleteShader(vShader);
    gl.deleteShader(fShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    gl.useProgram(program);
    let contextLost = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false;
    });
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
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
    const computeCols = (hex) => {
      const primary = hexToRgb(hex);
      const [h, s] = rgbToHsv(primary[0], primary[1], primary[2]);
      const sat = Math.max(s, 0.56);
      return {
        c1: hsvToRgb(h, Math.min(1, sat * 0.9), 0.14),
        c2: hsvToRgb(h, Math.min(1, sat * 1.05), 0.54),
        c3: hsvToRgb((h + 0.04) % 1, Math.min(1, sat * 0.92), 0.72),
        c4: primary,
      };
    };
    let cols = computeCols('#eaddff');
    updateShaderAccent = (hex) => { cols = computeCols(hex); };
    const target = { x: 0.5, y: 0.5 };
    const current = { x: 0.5, y: 0.5 };
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      target.x = (e.clientX - r.left) / Math.max(r.width, 1);
      target.y = 1.0 - (e.clientY - r.top) / Math.max(r.height, 1);
    });
    card.addEventListener('pointerleave', () => { target.x = 0.5; target.y = 0.5; });
    let cw = 320; let ch = 96; let visible = true;
    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const drawFrame = (now) => {
      if (contextLost || card.offsetParent === null) return;
      current.x += (target.x - current.x) * 0.1;
      current.y += (target.y - current.y) * 0.1;
      gl.uniform1f(u.time, now * 0.001 * 0.45);
      gl.uniform2f(u.res, cw, ch);
      gl.uniform2f(u.mouse, current.x, current.y);
      gl.uniform3fv(u.c1, cols.c1);
      gl.uniform3fv(u.c2, cols.c2);
      gl.uniform3fv(u.c3, cols.c3);
      gl.uniform3fv(u.c4, cols.c4);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
    const resize = (rw, rh) => {
      if (rw <= 0 || rh <= 0) return;
      const aspect = Math.max(1, rw / Math.max(rh, 1));
      const nextW = 320;
      const nextH = Math.max(48, Math.round(nextW / aspect));
      // Only resize if aspect changed significantly, and redraw synchronously to avoid black flicker
      if (Math.abs(nextH - ch) > 2 || canvas.width !== nextW || canvas.height !== nextH) {
        cw = nextW;
        ch = nextH;
        canvas.width = cw;
        canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
        drawFrame(performance.now());
      }
    };
    canvas.width = cw;
    canvas.height = ch;
    gl.viewport(0, 0, cw, ch);
    const ir = canvas.getBoundingClientRect();
    resize(ir.width || 1050, ir.height || 290);
    if (typeof ResizeObserver === 'function') new ResizeObserver((es) => { const r = es[0]?.contentRect; if (r) resize(r.width, r.height); }).observe(canvas);
    if (typeof IntersectionObserver === 'function') new IntersectionObserver((es) => { visible = Boolean(es[0]?.isIntersecting); }, { threshold: 0.01 }).observe(card);
    let rafId = null;
    const render = (now) => {
      rafId = null;
      if (document.hidden) return;
      if (visible) drawFrame(now);
      if (!reduced) rafId = requestAnimationFrame(render);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
      else if (!document.hidden && rafId == null && !reduced) rafId = requestAnimationFrame(render);
    });
    rafId = requestAnimationFrame(render);
  };

  // Boot: synchronous SWR hydration for instant (<50ms) cold-start UI
  startHeroShader();
  const bootCache = readCache(BOOT_CACHE_KEY);
  if (bootCache && typeof bootCache === 'object') {
    if (bootCache.lang) {
      appConfig.system = { ...(appConfig.system || {}), language: bootCache.lang };
    }
    if (bootCache.accent) {
      applyAccent(bootCache.accent);
    }
    if (bootCache.signedIn) {
      signedIn = true;
      if (bootCache.accountInfo && typeof bootCache.accountInfo === 'object') {
        accountInfo = {
          name: bootCache.accountInfo.name || '',
          handle: bootCache.accountInfo.handle || '',
          avatarUrl: bootCache.accountInfo.avatarUrl || '',
        };
      }
    }
  }
  const cachedUncut = readCache(UNCUT_CACHE_KEY);
  if (cachedUncut?.entries && typeof cachedUncut.entries === 'object') {
    ingestUncutMap(cachedUncut.entries);
  }
  if (cachedUncut?.removed && typeof cachedUncut.removed === 'object') {
    ingestUncutMap(cachedUncut.removed);
  }
  rebuildUncutLookups();
  const cachedLibrary = readCache(LIBRARY_CACHE_KEY);
  if (signedIn && Array.isArray(cachedLibrary?.tracks) && cachedLibrary.tracks.length) {
    libraryTracks = mergeWithLocalLikes(cachedLibrary.tracks);
    likedSet = new Set(libraryTracks.map((t) => t.videoId));
  } else if (localLikedTracks.length) {
    libraryTracks = localLikedTracks.slice();
    likedSet = new Set(libraryTracks.map((t) => t.videoId));
  }
  const cachedHome = readCache(HOME_CACHE_KEY);
  if (Array.isArray(cachedHome?.tracks) && cachedHome.tracks.length) {
    homeTracks = cachedHome.tracks;
    renderTrackList(document.getElementById('homeTrackList'), homeTracks, trUi('homeEmpty'));
  }

  // Load active locale immediately (skip redundant en_US fetch on boot)
  const initialLang = getActiveLanguage();
  loadLocale(initialLang).then(() => {
    applyLanguageUI();
    if (document.getElementById('viewSettings')?.classList.contains('active')) renderSettings();
  });
  if (initialLang !== 'en_US') {
    setTimeout(() => loadLocale('en_US'), 2500);
  }

  syncShuffleRepeatUI();
  syncAuthUI();
  invoke('ytmr_get_config')
    .then((cfg) => {
      if (cfg && typeof cfg === 'object') {
        appConfig = cfg;
        if (!appConfig.system?.language) {
          const detected = detectSystemLanguage();
          appConfig.system = { ...(appConfig.system || {}), language: detected };
          invoke('ytmr_set_system_option', { key: 'language', value: detected }).catch(() => {});
        }
        const accent = cfg.system?.accentColor || '#eaddff';
        const activeLang = getActiveLanguage();
        persistBootCache({ accent, lang: activeLang });
        applyAccent(accent);
        loadLocale(activeLang).then(() => { applyLanguageUI(); if (document.getElementById('viewSettings')?.classList.contains('active')) renderSettings(); });
        applyLanguageUI();
        if (cfg.system?.resumeLastTrack && cfg.playback?.videoId) {
          currentTrack = {
            videoId: cfg.playback.videoId,
            title: cfg.playback.title || '',
            artist: cfg.playback.artist || '',
            artwork: cfg.playback.artwork || '',
          };
          document.getElementById('playerTitle').textContent = currentTrack.title || trUi('lastTrack');
          document.getElementById('playerArtist').textContent = currentTrack.artist || '';
          if (isSafeArtworkUrl(currentTrack.artwork)) {
            const c = document.getElementById('playerCover');
            c.src = currentTrack.artwork;
            c.hidden = false;
            document.getElementById('playerCoverFallback').style.display = 'none';
          }
          const pb = document.getElementById('playerUncutBadge');
          if (pb) pb.hidden = !findUncutUrl(currentTrack);
        }
      }
    })
    .catch(() => {});
  // First-run & self-healing onboarding overlay
  const onboardOverlay = document.getElementById('onboardingOverlay');
  const onboardTitle = document.getElementById('onboardingTitle');
  const onboardLoginBtn = document.getElementById('onboardingLoginBtn');
  const qrAuthModal = document.getElementById('qrAuthModal');
  const qrSvgContainer = document.getElementById('qrSvgContainer');
  const qrStatusText = document.getElementById('qrStatusText');
  const qrHintText = document.getElementById('qrHintText');
  const qrModalTitle = document.getElementById('qrModalTitle');
  const qrModalCloseBtn = document.getElementById('qrModalCloseBtn');
  const qrRefreshBtn = document.getElementById('qrRefreshBtn');
  const qrGoogleSignInBtn = document.getElementById('qrGoogleSignInBtn');
  const qrGoogleSignInLabel = document.getElementById('qrGoogleSignInLabel');
  const authDividerText = document.getElementById('authDividerText');
  let qrPollTimer = null;
  let qrActive = false;
  let qrSessionId = 0;

  const stopQrAuth = (cancelRemote = true) => {
    qrSessionId++;
    qrActive = false;
    if (qrPollTimer) {
      clearTimeout(qrPollTimer);
      qrPollTimer = null;
    }
    if (qrAuthModal) qrAuthModal.hidden = true;
    if (cancelRemote) invoke('ytmr_qr_auth_cancel').catch(() => {});
  };

  const isRuLocale = () => getActiveLanguage().startsWith('ru');

  const pollQrAuth = async (sessionId) => {
    if (!qrActive || sessionId !== qrSessionId) return;
    try {
      const res = await invoke('ytmr_qr_auth_poll');
      if (!qrActive || sessionId !== qrSessionId) return;
      if (res?.status === 'authenticated') {
        stopQrAuth(false);
        return;
      }
      if (res?.status === 'expired') {
        if (qrStatusText) {
          qrStatusText.textContent = isRuLocale() ? 'QR-код устарел' : 'QR expired';
          qrStatusText.hidden = false;
        }
        if (qrRefreshBtn) qrRefreshBtn.hidden = false;
        qrActive = false;
        return;
      }
    } catch (e) {
      logInfo(`qr poll: ${e}`);
    }
    if (qrActive && sessionId === qrSessionId) {
      qrPollTimer = setTimeout(() => pollQrAuth(sessionId), 1500);
    }
  };

  const startQrAuth = async () => {
    if (!qrAuthModal || !qrSvgContainer) return;
    const sessionId = ++qrSessionId;
    qrActive = false;
    if (qrPollTimer) {
      clearTimeout(qrPollTimer);
      qrPollTimer = null;
    }
    const isRu = isRuLocale();
    if (qrModalTitle) qrModalTitle.textContent = isRu ? 'Войти в βeta Music' : 'Sign in to βeta Music';
    if (qrHintText) qrHintText.textContent = isRu ? 'Настройки → Вход по QR' : 'Settings → QR Sign In';
    if (qrGoogleSignInLabel) qrGoogleSignInLabel.textContent = isRu ? 'Войти через Google' : 'Sign in with Google';
    if (authDividerText) authDividerText.textContent = isRu ? 'или' : 'or';
    if (qrStatusText) {
      qrStatusText.textContent = '';
      qrStatusText.hidden = true;
    }
    if (qrRefreshBtn) qrRefreshBtn.hidden = true;
    qrSvgContainer.replaceChildren();
    qrAuthModal.hidden = false;
    try {
      const res = await invoke('ytmr_qr_auth_start');
      if (sessionId !== qrSessionId || qrAuthModal.hidden) return;
      if (res?.svg) {
        const img = document.createElement('img');
        img.alt = 'QR code';
        const svgBytes = new TextEncoder().encode(String(res.svg));
        let bin = '';
        for (const b of svgBytes) bin += String.fromCharCode(b);
        img.src = `data:image/svg+xml;base64,${btoa(bin)}`;
        qrSvgContainer.replaceChildren(img);
      }
      qrActive = true;
      qrPollTimer = setTimeout(() => pollQrAuth(sessionId), 1500);
    } catch (e) {
      if (sessionId !== qrSessionId) return;
      if (qrStatusText) {
        qrStatusText.textContent = isRu ? `Ошибка: ${e}` : `Error: ${e}`;
        qrStatusText.hidden = false;
      }
      if (qrRefreshBtn) qrRefreshBtn.hidden = false;
    }
  };

  qrModalCloseBtn?.addEventListener('click', () => stopQrAuth(true));
  qrRefreshBtn?.addEventListener('click', () => startQrAuth());
  qrGoogleSignInBtn?.addEventListener('click', () => {
    stopQrAuth(true);
    invoke('ytmr_auth_start').catch((err) => logInfo(`auth start: ${err}`));
  });
  qrAuthModal?.addEventListener('click', (e) => {
    if (e.target === qrAuthModal) stopQrAuth(true);
  });
  const onboardProgress = document.getElementById('onboardingProgress');
  const onboardBarFill = document.getElementById('onboardingBarFill');
  const onboardPct = document.getElementById('onboardingPct');
  const onboardError = document.getElementById('onboardingError');
  let ytdlpBusy = false;

  const showOnboardingLogin = () => {
    if (!onboardOverlay) return;
    onboardOverlay.classList.remove('fade-out');
    onboardOverlay.hidden = false;
    onboardTitle.textContent = trUi('onboardLoginTitle');
    onboardLoginBtn.hidden = false;
    onboardLoginBtn.textContent = trUi('onboardLoginBtn');
    onboardProgress.hidden = true;
    onboardError.hidden = true;
    startQrAuth();
  };

  const showOnboardingPreparing = () => {
    if (!onboardOverlay) return;
    onboardOverlay.classList.remove('fade-out');
    onboardOverlay.hidden = false;
    onboardTitle.textContent = trUi('onboardPrepTitle');
    onboardLoginBtn.hidden = true;
    onboardProgress.hidden = false;
    onboardError.hidden = true;
    onboardBarFill.style.width = '0%';
    onboardPct.textContent = '0%';
  };

  const hideOnboardingSmooth = () => {
    if (!onboardOverlay || onboardOverlay.hidden) return;
    if (onboardLoginBtn) onboardLoginBtn.hidden = true;
    onboardTitle.textContent = trUi('onboardDoneTitle');
    onboardBarFill.style.width = '100%';
    onboardPct.textContent = '100%';
    setTimeout(() => {
      onboardOverlay.classList.add('fade-out');
      setTimeout(() => {
        onboardOverlay.hidden = true;
        onboardOverlay.classList.remove('fade-out');
      }, 450);
    }, 550);
  };

  onboardLoginBtn?.addEventListener('click', () => {
    if (!signedIn) {
      startQrAuth();
    } else {
      ensureYtDlpReady(true);
    }
  });

  listen('ytmr:ytdlp-progress', (ev) => {
    if (!ev || !onboardBarFill || !onboardPct) return;
    if (ev.status === 'downloading') {
      const pct = Math.max(0, Math.min(100, Number(ev.percent) || 0));
      onboardBarFill.style.width = `${pct}%`;
      onboardPct.textContent = `${pct}%`;
    } else if (ev.status === 'done') {
      onboardBarFill.style.width = '100%';
      onboardPct.textContent = '100%';
    } else if (ev.status === 'error' && onboardError && onboardLoginBtn) {
      onboardError.textContent = trUi('onboardErr');
      onboardError.hidden = false;
      onboardLoginBtn.textContent = trUi('retry');
      onboardLoginBtn.hidden = false;
    }
  });

  const ensureYtDlpReady = async (showOverlayIfMissing = true) => {
    if (ytdlpBusy) return;
    try {
      const st = await invoke('ytmr_ytdlp_status');
      if (st?.installed) {
        if (onboardOverlay && !onboardOverlay.hidden) hideOnboardingSmooth();
        return;
      }
      ytdlpBusy = true;
      if (showOverlayIfMissing) showOnboardingPreparing();
      await invoke('ytmr_ensure_ytdlp');
      ytdlpBusy = false;
      if (showOverlayIfMissing) hideOnboardingSmooth();
    } catch (e) {
      ytdlpBusy = false;
      logInfo(`ensureYtDlpReady error: ${e}`);
      if (showOverlayIfMissing && onboardError && onboardLoginBtn) {
        onboardError.textContent = trUi('onboardErr');
        onboardError.hidden = false;
        onboardLoginBtn.textContent = trUi('retry');
        onboardLoginBtn.hidden = false;
      }
    }
  };

  // Collapsible icon-only left sidebar
  const SIDEBAR_COLLAPSED_KEY = 'ytmr_sidebar_collapsed';
  const sidebarEl = document.querySelector('.sidebar');
  const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
  let sidebarCollapsed = false;
  try { sidebarCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'; } catch (_) {}
  const syncSidebarCollapse = () => {
    sidebarEl?.classList.toggle('collapsed', sidebarCollapsed);
    sidebarToggleBtn?.setAttribute('aria-expanded', String(!sidebarCollapsed));
    sidebarToggleBtn?.setAttribute('title', sidebarCollapsed ? trUi('expandMenu') : trUi('collapseMenu'));
  };
  syncSidebarCollapse();
  sidebarToggleBtn?.addEventListener('click', () => {
    sidebarCollapsed = !sidebarCollapsed;
    syncSidebarCollapse();
    try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0'); } catch (_) {}
  });

  // Sidebar collapsible playlists
  const PLAYLISTS_COLLAPSED_KEY = 'ytmr_playlists_collapsed';
  const playlistsToggleBtn = document.getElementById('playlistsToggleBtn');
  const sidebarPlaylistsEl = document.getElementById('sidebarPlaylists');
  let playlistsCollapsed = false;
  try { playlistsCollapsed = localStorage.getItem(PLAYLISTS_COLLAPSED_KEY) === '1'; } catch (_) {}
  const syncPlaylistsCollapse = () => {
    if (playlistsToggleBtn) playlistsToggleBtn.setAttribute('aria-expanded', String(!playlistsCollapsed));
    if (sidebarPlaylistsEl) sidebarPlaylistsEl.hidden = playlistsCollapsed;
  };
  syncPlaylistsCollapse();
  playlistsToggleBtn?.addEventListener('click', () => {
    playlistsCollapsed = !playlistsCollapsed;
    syncPlaylistsCollapse();
    try { localStorage.setItem(PLAYLISTS_COLLAPSED_KEY, playlistsCollapsed ? '1' : '0'); } catch (_) {}
  });
  const renderSidebarPlaylists = (items) => {
    if (!sidebarPlaylistsEl) return;
    sidebarPlaylistsEl.innerHTML = '';
    if (!signedIn) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-pl-empty';
      empty.textContent = trUi('signInPlaylists');
      sidebarPlaylistsEl.appendChild(empty);
      return;
    }
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-pl-empty';
      empty.textContent = trUi('noPlaylists');
      sidebarPlaylistsEl.appendChild(empty);
      return;
    }
    items.forEach((pl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidebar-pl-item';
      const t = document.createElement('span');
      t.className = 'sidebar-pl-title';
      t.textContent = pl.title || trUi('playlist');
      btn.appendChild(t);
      if (pl.subtitle) {
        const s = document.createElement('span');
        s.className = 'sidebar-pl-sub';
        s.textContent = pl.subtitle;
        btn.appendChild(s);
      }
      btn.addEventListener('click', () => openBrowse(pl.browseId, pl.title));
      sidebarPlaylistsEl.appendChild(btn);
    });
  };
  let userPlaylists = [];

  const closePlaylistModal = () => {
    const m = document.getElementById('playlistModal');
    if (m) m.hidden = true;
  };
  const openCreatePlaylistModal = () => {
    if (!signedIn) return;
    const m = document.getElementById('playlistModal');
    const titleEl = document.getElementById('plModalTitle');
    const createBody = document.getElementById('plModalCreateBody');
    const pickBody = document.getElementById('plModalPickBody');
    const inp = document.getElementById('plNameInput');
    if (!m || !createBody || !pickBody) return;
    if (titleEl) titleEl.textContent = trUi('newPlaylist');
    createBody.hidden = false;
    pickBody.hidden = true;
    if (inp) inp.value = '';
    m.hidden = false;
    setTimeout(() => inp?.focus(), 20);
  };
  const openAddToPlaylistModal = async (track) => {
    if (!signedIn || !track?.videoId) return;
    const m = document.getElementById('playlistModal');
    const titleEl = document.getElementById('plModalTitle');
    const createBody = document.getElementById('plModalCreateBody');
    const pickBody = document.getElementById('plModalPickBody');
    const listEl = document.getElementById('plPickList');
    if (!m || !createBody || !pickBody || !listEl) return;
    if (titleEl) titleEl.textContent = trUi('addToPlaylist');
    createBody.hidden = true;
    pickBody.hidden = false;
    listEl.textContent = '';
    if (!userPlaylists.length) {
      await loadSidebarPlaylists();
    }
    const editable = userPlaylists.filter((pl) => /^(VL)?PL/.test(String(pl?.browseId || '')));
    if (!editable.length) {
      const empty = document.createElement('div');
      empty.className = 'sidebar-pl-empty';
      empty.textContent = trUi('noUserPlaylists');
      listEl.appendChild(empty);
    } else {
      editable.forEach((pl) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'more-item';
        b.textContent = pl.title || trUi('playlist');
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            await invoke('ytmr_add_to_playlist', {
              playlistId: pl.browseId,
              videoId: track.videoId,
            });
            invalidateBrowseCache(pl.browseId);
            closePlaylistModal();
            loadSidebarPlaylists();
          } catch (e) {
            logInfo(`add_to_playlist: ${e}`);
            b.disabled = false;
          }
        });
        listEl.appendChild(b);
      });
    }
    m.hidden = false;
  };

  document.getElementById('browseDesc')?.addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('expanded');
  });
  document.getElementById('createPlaylistBtn')?.addEventListener('click', openCreatePlaylistModal);
  document.getElementById('plModalCloseBtn')?.addEventListener('click', closePlaylistModal);
  document.getElementById('plCancelBtn')?.addEventListener('click', closePlaylistModal);
  document.getElementById('playlistModal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closePlaylistModal();
  });
  const submitCreatePlaylist = async () => {
    const inp = document.getElementById('plNameInput');
    const btn = document.getElementById('plSubmitBtn');
    const name = String(inp?.value || '').trim();
    if (!name) return;
    if (btn) btn.disabled = true;
    try {
      await invoke('ytmr_create_playlist', { title: name, description: '' });
      closePlaylistModal();
      await loadSidebarPlaylists();
    } catch (e) {
      logInfo(`create_playlist: ${e}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  document.getElementById('plSubmitBtn')?.addEventListener('click', submitCreatePlaylist);
  document.getElementById('plNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitCreatePlaylist();
    if (e.key === 'Escape') closePlaylistModal();
  });

  const loadSidebarPlaylists = async () => {
    if (!signedIn) { userPlaylists = []; renderSidebarPlaylists([]); return; }
    try {
      const res = await invoke('ytmr_playlists');
      const list = Array.isArray(res?.playlists) ? res.playlists : [];
      const changed = !samePlaylistList(userPlaylists, list) || !sidebarPlaylistsEl?.children?.length;
      userPlaylists = list;
      writeCache(PLAYLISTS_CACHE_KEY, { ts: Date.now(), playlists: list.slice(0, 40) });
      if (changed) renderSidebarPlaylists(list);
    } catch (e) {
      logInfo(`loadSidebarPlaylists: ${e}`);
      if (!userPlaylists.length) renderSidebarPlaylists([]);
    }
  };

  // Hydrate cached playlists immediately if signed in
  const cachedPlaylists = readCache(PLAYLISTS_CACHE_KEY);
  if (signedIn && Array.isArray(cachedPlaylists?.playlists) && cachedPlaylists.playlists.length) {
    userPlaylists = cachedPlaylists.playlists;
    renderSidebarPlaylists(userPlaylists);
  }

  invoke('ytmr_auth_status')
    .then((st) => {
      const wasSignedIn = signedIn;
      signedIn = Boolean(st?.signedIn);
      if (signedIn) {
        persistBootCache({ signedIn: true });
        syncAuthUI();
        loadAccountInfo();
        loadSidebarPlaylists();
        loadLibrary();
        ensureYtDlpReady(true);
      } else {
        if (wasSignedIn) {
          accountInfo = { name: '', handle: '', avatarUrl: '' };
          homeTracks = [];
          libraryTracks = [];
          userPlaylists = [];
          likedSet.clear();
          clearAccountCaches();
        }
        syncAuthUI();
        renderSidebarPlaylists([]);
        showOnboardingLogin();
      }
    })
    .catch(() => {
      if (!signedIn) showOnboardingLogin();
    });
  loadHome();
  loadUncutIndex();
  try {
    const rawTr = sessionStorage.getItem(SESSION_TRACK_KEY);
    const st = rawTr ? JSON.parse(rawTr) : null;
    if (st?.track?.videoId && !currentTrack) {
      currentTrack = st.track;
      if (Array.isArray(st.queue) && st.queue.length) {
        queue = st.queue;
        queueIndex = Math.min(Math.max(0, st.queueIndex || 0), queue.length - 1);
      }
      const savedTime = Number(st.time) || 0;
      const savedDur = Number(st.duration) || trackDurationSec(currentTrack) || 0;
      ytState = { currentTime: savedTime, duration: savedDur, paused: true, ended: false, videoId: currentTrack.videoId };
      document.getElementById('playerTitle').textContent = currentTrack.title || trUi('untitled');
      document.getElementById('playerArtist').textContent = currentTrack.artist || '';
      document.getElementById('curTime').textContent = fmtTime(savedTime);
      document.getElementById('durTime').textContent = fmtTime(savedDur);
      const pct = savedDur > 0 ? Math.min(100, (savedTime / savedDur) * 100) : 0;
      seekRange.value = String(pct);
      seekRange.style.setProperty('--pct', `${pct}%`);
      if (isSafeArtworkUrl(currentTrack.artwork)) {
        const c = document.getElementById('playerCover');
        c.src = currentTrack.artwork;
        c.hidden = false;
        document.getElementById('playerCoverFallback').style.display = 'none';
      }
      applyDlStateToBtn(document.getElementById('playerDlBtn'), currentTrack);
      syncLikeIcons();
      updatePlayIcons();
    }
  } catch (_) {}
  try {
    const rawView = sessionStorage.getItem(LAST_VIEW_KEY);
    const saved = rawView ? JSON.parse(rawView) : null;
    if (saved && typeof saved === 'object') {
      if (saved.view === 'browse' && saved.browseId) {
        if (saved.prevViewName) prevViewName = saved.prevViewName;
        if (Array.isArray(saved.stack)) browseStack = saved.stack;
        openBrowse(saved.browseId, saved.title || '', saved.params || '', saved.fallbackArtwork || '', { pushHistory: false });
      } else if (saved.view === 'search' && saved.query) {
        if (searchInput) searchInput.value = saved.query;
        runSearch(saved.query, saved.filter || 'songs');
      } else if (['library', 'downloads', 'settings'].includes(saved.view)) {
        setView(saved.view);
      }
    }
  } catch (_) {}
})();
