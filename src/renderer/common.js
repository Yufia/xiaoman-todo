/* 小满待办 · 公共渲染工具（图标、转义、轻提示） */
(function () {
  'use strict';

  const ICONS = {
    sprout:
      '<path d="M12 21v-8"/><path d="M12 14c0-4.2 2.8-6.8 7.2-7.2C18.8 11 16.2 13.8 12 14Z"/><path d="M12 16.5C12 13.2 9.8 11 6 10.5c.2 3.6 2.4 5.8 6 6Z"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="3.2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    note:
      '<path d="M5.5 4h13A2.5 2.5 0 0 1 21 6.5V14l-5.5 6h-10A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4Z"/><path d="M15.5 20v-4.5H21M7.5 9h9M7.5 13h5"/>',
    pin: '<path d="M9 3.5h6l-.9 5.7 3.9 3.8H6l3.9-3.8L9 3.5Z"/><path d="M12 13v7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    bell:
      '<path d="M18 8.5a6 6 0 0 0-12 0c0 6.5-2.8 6.8-2.8 8.5h17.6c0-1.7-2.8-2-2.8-8.5Z"/><path d="M10.2 20.5a2.1 2.1 0 0 0 3.6 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.2V12l3.2 2"/>',
    repeat:
      '<path d="M3.5 4.5v5h5"/><path d="M4.2 14.8a8.5 8.5 0 1 0 1.6-7.8L3.5 9.5"/>',
    pencil: '<path d="M4 20h4.2L20 8.2 15.8 4 4 15.8V20Z"/><path d="M13.8 6l4.2 4.2"/>',
    trash:
      '<path d="M4 7h16M9.2 7V4.8h5.6V7M6.4 7l.9 12.2h9.4L17.6 7M10 11v5M14 11v5"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronLeft: '<path d="M14.5 6L8.5 12l6 6"/>',
    chevronRight: '<path d="M9.5 6l6 6-6 6"/>',
    moon: '<path d="M20.5 15.2A8.7 8.7 0 0 1 8.8 3.5a8.7 8.7 0 1 0 11.7 11.7Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>',
    eyeOff:
      '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.3 6.3A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
    sparkle:
      '<path d="M12 3.2l1.7 4.9 4.9 1.7-4.9 1.7L12 16.4l-1.7-4.9-4.9-1.7 4.9-1.7L12 3.2Z"/><path d="M18.6 15.4l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    sliders:
      '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="8.5" cy="17" r="2.2"/>',
    leaf: '<path d="M5 19c-.5-8 4.5-13.2 14-14 0 9.5-5.2 14.5-13.2 14"/><path d="M5 19c3.2-4 6.5-6.6 10.5-8.5"/>',
    heart:
      '<path d="M12 20.2S3.8 15 3.8 9.2A4.4 4.4 0 0 1 12 6.7a4.4 4.4 0 0 1 8.2 2.5c0 5.8-8.2 11-8.2 11Z"/>',
    clockSmall: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
    inbox: '<path d="M4 13.5l2.6-7.2A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.3L20 13.5v4a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 17.5v-4Z"/><path d="M4 13.5h4.3l1.2 2.2h5l1.2-2.2H20"/>',
    palette:
      '<path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.5 0 2.4-.9 2.4-2 0-.6-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1 .9-1.8 2-1.8h1.6a3.9 3.9 0 0 0 3.8-3.9c0-4-3.9-6.8-8.8-6.8Z"/><circle cx="7.9" cy="11.7" r="1"/><circle cx="10.3" cy="7.9" r="1"/><circle cx="14.6" cy="7.8" r="1"/>',
    play: '<path d="M8 5.2v13.6L19.5 12 8 5.2Z"/>',
    actStanding:
      '<circle cx="12" cy="4.6" r="2.1"/><path d="M12 7.4v6.2M8.2 10.2 12 8.4l3.8 1.8M9.2 20.8 12 13.8l2.8 7"/>',
    actJumping:
      '<circle cx="12" cy="4.2" r="2.1"/><path d="M12 7.2v5.2M8.4 9.4 12 7.6l3.6 1.8M9 20.8l3-5.6 3 5.6"/>',
    actPlaying:
      '<circle cx="12" cy="12" r="8.2"/><path d="M4.7 9.3c4.2 1 8.5 4 10.5 9.2M7.2 17.3c1-4 4.1-8.2 9.3-10.4M9.5 5.2c2.8 2.4 4.6 6.2 5 11.6"/>',
    actBird:
      '<path d="M3.2 13.6c3.8-.2 5.8-2 7.6-5.1 1.1 3 3.7 4.9 7.4 4.6-1.8 3.8-4.7 5.8-8.3 5.8-3 0-5.1-1.8-6.7-5.3Z"/><path d="M12.8 9.1 16 4.9"/>',
    actWandering:
      '<circle cx="13" cy="4.6" r="2.1"/><path d="M12.2 7.4l2.8-.8 2 3.6M13.2 9.4l-2.2 4.6 3.4 3.4M11.4 13.6l-2.6 6.4"/>',
    actRoaming:
      '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.8 2.6 2.8 14.6 0 17.2M12 3.4c-2.8 2.6-2.8 14.6 0 17.2"/>'
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function icon(name, size, extraClass) {
    const body = ICONS[name] || '';
    const cls = `icon${extraClass ? ` ${extraClass}` : ''}`;
    const s = size || 18;
    return `<svg class="${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function toast(options) {
    const host = document.getElementById('toast-host');
    if (!host) return null;
    const opts = typeof options === 'string' ? { text: options } : options || {};
    const tone = opts.tone || 'dark';
    const duration = opts.duration == null ? 3200 : opts.duration;
    const node = document.createElement('div');
    node.className = `toast toast-${tone}`;
    node.setAttribute('role', 'status');
    node.innerHTML = `
      <span class="toast-icon">${icon(opts.icon || 'bell', 16)}</span>
      <span class="toast-text">${escapeHtml(opts.text || '')}</span>
      ${opts.action && opts.action.label ? `<button type="button" class="toast-action">${escapeHtml(opts.action.label)}</button>` : ''}
    `;
    const remove = () => {
      if (!node.isConnected) return;
      node.classList.remove('is-show');
      node.classList.add('is-leaving');
      setTimeout(() => node.remove(), 240);
    };
    if (opts.action && opts.action.label) {
      node.querySelector('.toast-action').addEventListener('click', () => {
        try { opts.action.onClick && opts.action.onClick(); } finally { remove(); }
      });
    }
    while (host.children.length >= 3) host.firstElementChild.remove();
    host.appendChild(node);
    requestAnimationFrame(() => node.classList.add('is-show'));
    let timer = duration > 0 ? setTimeout(remove, duration) : null;
    return { remove, node, setDuration(ms) { if (timer) clearTimeout(timer); if (ms > 0) timer = setTimeout(remove, ms); } };
  }

  function priorityClass(level) {
    return `prio-${Number(level)}`;
  }

  function skinOptions(skins, current, withHint) {
    return (skins || []).map((skin) => {
      const active = skin.id === current;
      return `<button type="button" class="skin-opt${active ? ' is-active' : ''}" data-skin-opt="${escapeHtml(skin.id)}" role="menuitemradio" aria-checked="${active ? 'true' : 'false'}" title="${escapeHtml(skin.hint || skin.name)}">` +
        `<span class="skin-swatch" data-sw="${escapeHtml(skin.id)}" aria-hidden="true"></span>` +
        `<span class="skin-opt-text"><b>${escapeHtml(skin.name)}</b>${withHint ? `<small>${escapeHtml(skin.hint || '')}</small>` : ''}</span>` +
        '</button>';
    }).join('');
  }

  window.XM = {
    icon,
    escapeHtml,
    toast,
    priorityClass,
    skinOptions,
    PRIORITIES: {
      3: { label: '重要且紧急', short: '立刻去做', color: 'coral' },
      2: { label: '重要不紧急', short: '排进日程', color: 'sage' },
      1: { label: '不重要但紧急', short: '尽快处理', color: 'amber' },
      0: { label: '不重要不紧急', short: '有空再说', color: 'stone' }
    }
  };
})();
