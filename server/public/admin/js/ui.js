export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function money(cents) {
  const value = Number(cents || 0) / 100;
  const fraction = Number.isInteger(value) ? 0 : 2;
  return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: fraction, maximumFractionDigits: 2 })}`;
}

export function yuan(cents) {
  return (Number(cents || 0) / 100).toFixed(2).replace(/\.00$/, '');
}

export function dateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function dateOnly(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const ORDER_STATUS = {
  pending_payment: { label: '待付款', kind: 'warn' },
  pending_shipment: { label: '待发货', kind: 'info' },
  shipped: { label: '已发货', kind: 'teal' },
  completed: { label: '已完成', kind: 'ok' },
  cancelled: { label: '已取消', kind: 'muted' },
};

export const AFTERSALE_STATUS = {
  pending: { label: '待处理', kind: 'warn' },
  processing: { label: '处理中', kind: 'info' },
  resolved: { label: '已解决', kind: 'ok' },
  rejected: { label: '已驳回', kind: 'danger' },
};

export const AFTERSALE_TYPE = {
  refund: '仅退款',
  return: '退货退款',
  exchange: '换货',
  other: '其他',
};

export const INQUIRY_STATUS = {
  new: { label: '新询价', kind: 'warn' },
  contacted: { label: '已联系', kind: 'info' },
  quoted: { label: '已报价', kind: 'teal' },
  won: { label: '已成交', kind: 'ok' },
  lost: { label: '已流失', kind: 'muted' },
};

export const INQUIRY_TYPE = { bulk: '批量采购', gift: '节礼定制', other: '其他需求' };
export const RECORD_TYPE = { note: '备注', service: '服务记录', follow_up: '跟进', call: '电话沟通', inquiry: '询价', system: '系统' };
export const LEVEL = { A: 'A 级', B: 'B 级', C: 'C 级' };
export const MOVEMENT_REASON = {
  order_created: '下单扣减',
  order_cancelled: '取消释放',
  admin_adjust: '后台调整',
  initial_stock: '初始入库',
};

export function badge(text, kind = 'neutral') {
  return `<span class="badge badge--${esc(kind)}">${esc(text)}</span>`;
}

export function statusBadge(value, map) {
  const item = map[value];
  return badge(item ? item.label : value || '—', item ? item.kind : 'neutral');
}

export function paymentBadge(order) {
  if (order.paymentMode === 'demo') return badge('演示支付', 'gold');
  if (order.paymentStatus === 'paid') return badge('已支付', 'ok');
  return badge('未支付', 'muted');
}

export function tagsHtml(tags) {
  if (!Array.isArray(tags) || !tags.length) return '<span class="muted">暂无标签</span>';
  return `<span class="tags">${tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</span>`;
}

export function loadingHtml(text = '正在加载…') {
  return `<div class="loading"><span class="spinner"></span>${esc(text)}</div>`;
}

export function emptyHtml(title = '暂无数据', desc = '') {
  return `<div class="empty"><div class="empty-mark">茶</div><h3>${esc(title)}</h3>${desc ? `<p>${esc(desc)}</p>` : ''}</div>`;
}

export function icon(name, size = 18) {
  const paths = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    product: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
    inventory: '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M3 14.5 12 19l9-4.5M3 12l9 4.5 9-4.5"/>',
    banner: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m4 18 5.5-5.5 4 4 3-3L20 17"/>',
    order: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2-1-.7V4a1 1 0 0 1 1-1z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    aftersale: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/><path d="M12 8v4l3 2"/>',
    inquiry: '<path d="M21 12a8 8 0 0 1-8 8H6l-3 2 1.2-4.2A8 8 0 1 1 21 12z"/><path d="M8 11h8M8 15h5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    building: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M8 8h3M8 12h3M8 16h3M18 13h.01M18 17h.01M2 21h20"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    arrow: '<path d="M7 17 17 7M8 7h9v9"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    box: '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M3 14.5 12 19l9-4.5M12 13v7"/>',
  };
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.box}</svg>`;
}

export function toast(message, type = 'info') {
  const root = document.querySelector('#toast-root');
  if (!root) return;
  const item = document.createElement('div');
  item.className = `toast toast--${type}`;
  item.innerHTML = `<span class="toast-dot"></span><span>${esc(message)}</span>`;
  root.appendChild(item);
  window.setTimeout(() => {
    item.classList.add('is-leaving');
    window.setTimeout(() => item.remove(), 220);
  }, 3200);
}

export function openDialog({ title, subtitle = '', content = '', actions = [], size = 'md', onMount = null, dataTestId = '' }) {
  const root = document.querySelector('#dialog-root');
  const dialog = document.createElement('dialog');
  dialog.className = `modal modal--${size}`;
  if (dataTestId) dialog.dataset.testid = dataTestId;
  dialog.innerHTML = `
    <div class="modal-card">
      <header class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('close', 18)}</button>
      </header>
      <div class="modal-body"></div>
      ${actions.length ? '<footer class="modal-actions"></footer>' : ''}
    </div>
  `;
  const body = dialog.querySelector('.modal-body');
  if (typeof content === 'string') body.innerHTML = content;
  else if (content instanceof Node) body.appendChild(content);
  const footer = dialog.querySelector('.modal-actions');
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    dialog.classList.add('is-closing');
    window.setTimeout(() => {
      if (dialog.open) dialog.close();
      dialog.remove();
    }, 120);
  };
  dialog.addEventListener('close', () => {
    if (!closed) {
      closed = true;
      dialog.remove();
    }
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.querySelector('[data-close]')?.addEventListener('click', close);

  actions.forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn--${action.kind || 'ghost'}`;
    button.textContent = action.label;
    if (action.testid) button.dataset.testid = action.testid;
    button.addEventListener('click', async () => {
      if (!action.onClick) {
        close();
        return;
      }
      try {
        button.disabled = true;
        const result = await action.onClick({ close, dialog, body, button });
        button.disabled = false;
        if (result !== false) close();
      } catch (error) {
        button.disabled = false;
        toast(error.message || '操作失败', 'error');
      }
    });
    footer.appendChild(button);
  });

  root.appendChild(dialog);
  dialog.showModal();
  if (onMount) onMount({ close, dialog, body, footer });
  return { close, dialog, body, footer };
}

export function confirmDialog({ title, message, confirmText = '确认', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const { dialog, close } = openDialog({
      title,
      content: `<p class="confirm-text">${esc(message)}</p>`,
      size: 'sm',
      actions: [
        { label: cancelText, kind: 'ghost', onClick: () => { finish(false); } },
        { label: confirmText, kind: danger ? 'danger' : 'primary', onClick: () => { finish(true); } },
      ],
    });
    dialog.addEventListener('close', () => finish(false));
    // Ensure X/backdrop also resolves false.
    const closeButton = dialog.querySelector('[data-close]');
    closeButton?.addEventListener('click', () => finish(false), { once: true });
    void close;
  });
}

export function debounce(fn, wait = 260) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function formValue(form, name) {
  const el = form.elements[name];
  return el ? el.value : '';
}

export function formChecked(form, name) {
  const el = form.elements[name];
  return !!el?.checked;
}

export function escapeAttr(value) {
  return esc(value);
}

export function linkTo(view, key) {
  return `<a class="text-link" href="#/${esc(view)}">${esc(key)}</a>`;
}
