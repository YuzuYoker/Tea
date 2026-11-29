import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  badge,
  toast,
  openDialog,
  emptyHtml,
  icon,
  MOVEMENT_REASON,
} from '../ui.js';

export const meta = { title: '库存管理', subtitle: '可售库存与变动流水，都可追溯' };

const state = { q: '', low: false, page: 1 };

export async function render(root, ctx) {
  const [inventory, movements] = await Promise.all([
    api.get('/admin/inventory', { q: state.q, low: state.low ? '1' : '', page: state.page, page_size: 12 }),
    api.get('/admin/stock-movements', { page_size: 12 }),
  ]);
  const totalPages = Math.max(1, Math.ceil(inventory.total / inventory.pageSize));
  const rows = inventory.items.map((sku) => `
    <tr>
      <td><span class="thumb thumb--sm"><img src="${esc(sku.coverUrl)}" alt=""></span></td>
      <td>
        <strong>${esc(sku.productName)}</strong>
        <small class="cell-sub">${esc(sku.categoryName)}${sku.productStatus === 'off' ? ' · 商品已下架' : ''}</small>
      </td>
      <td>${esc(sku.name)}${sku.code ? `<small class="cell-sub mono">${esc(sku.code)}</small>` : ''}</td>
      <td>${esc(money(sku.priceCents))}</td>
      <td>
        <span class="stock-pill ${sku.stock === 0 ? 'is-out' : sku.low ? 'is-low' : ''}">${sku.stock}</span>
        ${sku.low ? badge('低库存', 'warn') : ''}
      </td>
      <td>${sku.stockWarn}</td>
      <td>${sku.status === 'on' ? badge('启用', 'ok') : badge('停用', 'muted')}</td>
      <td class="cell-actions">
        <button class="btn btn--ghost btn--xs" type="button" data-adjust="${sku.id}">调整库存</button>
      </td>
    </tr>
  `).join('');

  const movementRows = movements.items.length ? movements.items.map((item) => `
    <tr>
      <td>${esc(dateTime(item.createdAt))}</td>
      <td>${esc(item.productName)}<small class="cell-sub">${esc(item.skuName)}</small></td>
      <td>
        <span class="delta ${item.delta > 0 ? 'delta--up' : 'delta--down'}">${item.delta > 0 ? '+' : ''}${item.delta}</span>
      </td>
      <td>${esc(MOVEMENT_REASON[item.reason] || item.reason)}</td>
      <td>${item.balanceAfter}</td>
      <td class="muted">${esc(item.note || '—')}</td>
    </tr>
  `).join('') : `<tr><td colspan="6">${emptyHtml('暂无库存流水')}</td></tr>`;

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="搜索商品 / 规格 / 编码"></div>
          <label class="check-row">
            <input type="checkbox" name="low" ${state.low ? 'checked' : ''}>
            <span>只看低库存</span>
          </label>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right">
          <span class="muted">共 ${inventory.total} 个规格</span>
        </div>
      </div>

      <section class="card">
        ${inventory.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>图片</th><th>商品</th><th>规格</th><th>售价</th><th>可售库存</th><th>预警值</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${inventory.page - 1}" ${inventory.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${inventory.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${inventory.page + 1}" ${inventory.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('没有符合条件的库存记录')}
      </section>

      <section class="card">
        <div class="card-head">
          <div><h2>最近库存流水</h2><p>下单扣减、取消释放与后台调整都会留痕</p></div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>时间</th><th>商品 / 规格</th><th>变动</th><th>原因</th><th>结余</th><th>说明</th></tr></thead>
            <tbody>${movementRows}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.low = form.elements.low.checked;
    state.page = 1;
    rerender();
  });
  form.elements.low.addEventListener('change', () => {
    state.low = form.elements.low.checked;
    state.page = 1;
    rerender();
  });
  root.querySelectorAll('[data-page]').forEach((node) => {
    node.addEventListener('click', () => {
      const page = Number(node.dataset.page);
      if (page < 1 || page > totalPages) return;
      state.page = page;
      rerender();
    });
  });
  root.querySelectorAll('[data-adjust]').forEach((node) => {
    node.addEventListener('click', () => {
      const sku = inventory.items.find((item) => item.id === Number(node.dataset.adjust));
      if (!sku) return;
      openAdjustDialog(sku, rerender);
    });
  });
}

function openAdjustDialog(sku, onSaved) {
  const content = `
    <form id="stock-form" class="form-stack">
      <div class="info-strip">
        <strong>${esc(sku.productName)}</strong>
        <span>${esc(sku.name)} · 当前库存 ${sku.stock}</span>
      </div>
      <label class="field">
        <span>调整后的库存 *</span>
        <input class="input" name="stock" type="number" min="0" step="1" value="${sku.stock}" required>
      </label>
      <label class="field">
        <span>调整说明</span>
        <input class="input" name="note" placeholder="如 到货入库 / 盘点修正" maxlength="100">
      </label>
      <p class="form-hint">库存为绝对值；保存后会记录一条“后台调整”流水，并立即影响小程序可售数量。</p>
    </form>
  `;
  openDialog({
    title: '调整库存',
    subtitle: `${sku.productName} · ${sku.name}`,
    content,
    size: 'sm',
    dataTestId: 'stock-editor',
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: '保存库存', kind: 'primary', testid: 'save-stock', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#stock-form');
        const stock = Number(form.elements.stock.value);
        if (!Number.isInteger(stock) || stock < 0) throw new Error('库存必须是非负整数');
        await api.patch(`/admin/skus/${sku.id}/stock`, { stock, note: form.elements.note.value.trim() });
        toast('库存已更新', 'success');
        onSaved();
      } },
    ],
  });
}
