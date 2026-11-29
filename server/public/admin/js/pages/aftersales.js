import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  statusBadge,
  paymentBadge,
  toast,
  openDialog,
  emptyHtml,
  icon,
  AFTERSALE_STATUS,
  AFTERSALE_TYPE,
  ORDER_STATUS,
} from '../ui.js';

export const meta = { title: '售后管理', subtitle: '及时回应每一次疑问与不满意' };

const state = { status: 'all', q: '', page: 1 };

export async function render(root, ctx) {
  const data = await api.get('/admin/aftersales', {
    status: state.status,
    q: state.q,
    page: state.page,
    page_size: 10,
  });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const rows = data.items.map((item) => `
    <tr data-testid="aftersale-${item.id}">
      <td><button class="cell-link mono" type="button" data-open="${item.id}">${esc(item.orderNo)}</button></td>
      <td><strong>${esc(item.user.nickname)}</strong><small class="cell-sub">${esc(item.user.phone || '未填写手机号')}</small></td>
      <td>${esc(AFTERSALE_TYPE[item.type] || item.type)}</td>
      <td class="cell-ellipsis" title="${esc(item.reason)}">${esc(item.reason)}</td>
      <td>${statusBadge(item.status, AFTERSALE_STATUS)}</td>
      <td>${esc(money(item.totalCents))}</td>
      <td>${esc(dateTime(item.createdAt))}</td>
      <td class="cell-actions"><button class="btn btn--ghost btn--xs" type="button" data-open="${item.id}">查看处理</button></td>
    </tr>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="订单号 / 客户"></div>
          <select class="select" name="status" aria-label="售后状态">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            ${Object.entries(AFTERSALE_STATUS).map(([key, item]) => `<option value="${key}" ${state.status === key ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
          </select>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right"><span class="muted">共 ${data.total} 条售后</span></div>
      </div>
      <section class="card">
        ${data.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>订单号</th><th>客户</th><th>类型</th><th>原因</th><th>状态</th><th>订单金额</th><th>申请时间</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('暂无售后申请', '客户提交售后后会出现在这里')}
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.status = form.elements.status.value;
    state.page = 1;
    rerender();
  });
  form.elements.status.addEventListener('change', () => {
    state.status = form.elements.status.value;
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
  root.querySelectorAll('[data-open]').forEach((node) => {
    node.addEventListener('click', () => openAftersale(Number(node.dataset.open), rerender));
  });
}

async function openAftersale(id, onSaved) {
  let data;
  try {
    data = await api.get(`/admin/aftersales/${id}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const order = data.order;
  const aftersale = order.aftersale;
  if (!aftersale) {
    toast('售后记录不存在', 'error');
    return;
  }
  const canHandle = ['pending', 'processing'].includes(aftersale.status);
  const items = order.items.map((item) => `
    <tr>
      <td>${esc(item.productName)}<small class="cell-sub">${esc(item.skuName)}</small></td>
      <td>${esc(money(item.unitPriceCents))} × ${item.qty}</td>
      <td>${esc(money(item.subtotalCents))}</td>
    </tr>
  `).join('');
  const content = `
    <div class="detail-stack">
      <div class="detail-hero">
        <div>
          <p class="eyebrow">${esc(order.orderNo)} · 售后 #${aftersale.id}</p>
          <h2>${statusBadge(aftersale.status, AFTERSALE_STATUS)} ${paymentBadge(order)}</h2>
          <p class="muted">申请于 ${esc(dateTime(aftersale.createdAt))} · 订单状态 ${esc(ORDER_STATUS[order.status]?.label || order.status)}</p>
        </div>
        <div class="detail-amount"><span>订单金额</span><strong>${esc(money(order.totalCents))}</strong></div>
      </div>

      <div class="detail-grid">
        <section class="detail-section">
          <h3>客户与订单</h3>
          <p><strong>${esc(order.user?.nickname || '—')}</strong> <span class="muted">${esc(order.user?.phone || '未填写手机号')}</span></p>
          <p>${esc(order.receiver)} · ${esc(order.phone)}</p>
          <p class="muted">${esc(order.address.full)}</p>
        </section>
        <section class="detail-section">
          <h3>售后诉求</h3>
          <p><strong>${esc(AFTERSALE_TYPE[aftersale.type] || aftersale.type)}</strong> · ${esc(aftersale.reason)}</p>
          ${aftersale.description ? `<p class="quote-text">${esc(aftersale.description)}</p>` : '<p class="muted">客户未填写补充说明</p>'}
          ${aftersale.merchantReply ? `<p class="reply-text"><strong>已记录反馈：</strong>${esc(aftersale.merchantReply)}</p>` : ''}
        </section>
      </div>

      <section class="detail-section">
        <h3>订单商品</h3>
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>商品 / 规格</th><th>单价 × 数量</th><th>小计</th></tr></thead>
            <tbody>${items}</tbody>
          </table>
        </div>
      </section>

      ${canHandle ? `
      <section class="detail-section detail-section--accent">
        <h3>处理售后</h3>
        <div class="form-stack">
          <label class="field">
            <span>处理状态 *</span>
            <select class="select" name="status">
              <option value="processing" ${aftersale.status === 'processing' ? 'selected' : ''}>处理中</option>
              <option value="resolved">已解决</option>
              <option value="rejected">已驳回</option>
            </select>
          </label>
          <label class="field">
            <span>商家反馈 *</span>
            <textarea class="textarea" name="reply" rows="4" placeholder="说明处理方案、补发/退款安排等，客户可在小程序查看">${esc(aftersale.merchantReply || '')}</textarea>
          </label>
          <p class="form-hint">选择“处理中”时反馈可暂空；选择“已解决 / 已驳回”时必须填写反馈。</p>
        </div>
      </section>` : ''}
    </div>
  `;
  const actions = [{ label: '关闭', kind: 'ghost' }];
  if (canHandle) {
    actions.push({
      label: '保存处理结果',
      kind: 'primary',
      testid: 'handle-aftersale',
      onClick: async ({ dialog }) => {
        const status = dialog.querySelector('[name="status"]').value;
        const reply = dialog.querySelector('[name="reply"]').value.trim();
        if (status !== 'processing' && reply.length < 2) throw new Error('请填写商家反馈');
        await api.post(`/admin/aftersales/${aftersale.id}/handle`, { status, reply });
        toast('售后处理已保存', 'success');
        onSaved();
      },
    });
  }
  openDialog({
    title: '售后处理',
    subtitle: `${aftersale.reason} · ${AFTERSALE_TYPE[aftersale.type] || aftersale.type}`,
    content,
    size: 'lg',
    dataTestId: 'aftersale-detail',
    actions,
  });
}
