import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  badge,
  statusBadge,
  paymentBadge,
  toast,
  openDialog,
  emptyHtml,
  icon,
  ORDER_STATUS,
  AFTERSALE_STATUS,
} from '../ui.js';

export const meta = { title: '订单管理', subtitle: '从付款到签收，盯住每个待办' };

const state = { q: '', status: 'all', payment: 'all', page: 1 };
let shippingCompanies = null;

async function loadCompanies() {
  if (!shippingCompanies) {
    const data = await api.get('/shipping-companies');
    shippingCompanies = data.items;
  }
  return shippingCompanies;
}

function itemsSummary(order) {
  const first = order.items[0] ? order.items[0].productName : '—';
  return `${first} · 共 ${order.itemCount} 件`;
}

export async function render(root, ctx) {
  const data = await api.get('/admin/orders', {
    q: state.q,
    status: state.status,
    payment_mode: state.payment,
    page: state.page,
    page_size: 10,
  });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const rows = data.items.map((order) => `
    <tr data-testid="admin-order-${order.id}">
      <td><button class="cell-link mono" type="button" data-open="${order.id}">${esc(order.orderNo)}</button></td>
      <td>
        <strong>${esc(order.user?.nickname || '—')}</strong>
        <small class="cell-sub">${esc(order.user?.phone || '未填写手机号')}</small>
      </td>
      <td>${esc(itemsSummary(order))}</td>
      <td><strong>${esc(money(order.totalCents))}</strong></td>
      <td>${paymentBadge(order)}</td>
      <td>${statusBadge(order.status, ORDER_STATUS)}${order.aftersaleStatus ? `<small class="cell-sub">售后：${esc(AFTERSALE_STATUS[order.aftersaleStatus]?.label || order.aftersaleStatus)}</small>` : ''}</td>
      <td>${esc(dateTime(order.createdAt))}</td>
      <td class="cell-actions">
        <button class="btn btn--ghost btn--xs" type="button" data-open="${order.id}">详情</button>
      </td>
    </tr>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="订单号 / 客户 / 收货人"></div>
          <select class="select" name="status" aria-label="订单状态">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            ${Object.entries(ORDER_STATUS).map(([key, item]) => `<option value="${key}" ${state.status === key ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
          </select>
          <select class="select" name="payment" aria-label="支付方式">
            <option value="all" ${state.payment === 'all' ? 'selected' : ''}>全部支付</option>
            <option value="demo" ${state.payment === 'demo' ? 'selected' : ''}>演示支付</option>
          </select>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right">
          <span class="muted">共 ${data.total} 笔订单</span>
        </div>
      </div>

      <section class="card">
        ${data.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>订单号</th><th>客户</th><th>商品</th><th>金额</th><th>支付</th><th>履约状态</th><th>下单时间</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('没有找到订单', '小程序下单后会出现在这里')}
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.status = form.elements.status.value;
    state.payment = form.elements.payment.value;
    state.page = 1;
    rerender();
  });
  form.elements.status.addEventListener('change', () => {
    state.status = form.elements.status.value;
    state.page = 1;
    rerender();
  });
  form.elements.payment.addEventListener('change', () => {
    state.payment = form.elements.payment.value;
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
    node.addEventListener('click', () => openOrder(Number(node.dataset.open), rerender));
  });
}

async function openOrder(id, onSaved) {
  let data;
  try {
    data = await api.get(`/admin/orders/${id}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const order = data.order;
  const companies = await loadCompanies();
  const canShip = order.status === 'pending_shipment';
  const items = order.items.map((item) => `
    <tr>
      <td><span class="thumb thumb--sm"><img src="${esc(item.imageUrl)}" alt=""></span></td>
      <td><strong>${esc(item.productName)}</strong><small class="cell-sub">${esc(item.skuName)}</small></td>
      <td>${esc(money(item.unitPriceCents))}</td>
      <td>× ${item.qty}</td>
      <td>${esc(money(item.subtotalCents))}</td>
    </tr>
  `).join('');
  const timeline = order.timeline.map((event) => `
    <li>
      <span class="timeline-dot"></span>
      <div><strong>${esc(event.label)}</strong><small>${esc(dateTime(event.at))}${event.detail ? ` · ${esc(event.detail)}` : ''}</small></div>
    </li>
  `).join('');
  const aftersale = order.aftersale ? `
    <section class="detail-section">
      <h3>售后</h3>
      <div class="info-strip">
        <strong>${esc({ refund: '仅退款', return: '退货退款', exchange: '换货', other: '其他' }[order.aftersale.type] || order.aftersale.type)} · ${esc(order.aftersale.reason)}</strong>
        <span>${statusBadge(order.aftersale.status, AFTERSALE_STATUS)}</span>
      </div>
      ${order.aftersale.description ? `<p class="quote-text">${esc(order.aftersale.description)}</p>` : ''}
      ${order.aftersale.merchantReply ? `<p class="reply-text"><strong>商家反馈：</strong>${esc(order.aftersale.merchantReply)}</p>` : '<p class="muted">尚未反馈</p>'}
    </section>
  ` : '';
  const shipment = order.shipment ? `
    <section class="detail-section">
      <h3>物流</h3>
      <div class="info-strip">
        <strong>${esc(order.shipment.company)} · <span class="mono">${esc(order.shipment.trackingNo)}</span></strong>
        <span>${esc(dateTime(order.shipment.createdAt))}</span>
      </div>
      ${order.shipment.note ? `<p class="muted">${esc(order.shipment.note)}</p>` : ''}
    </section>
  ` : '';
  const shipForm = canShip ? `
    <section class="detail-section detail-section--accent">
      <h3>登记发货</h3>
      <div class="form-grid form-grid--3">
        <label class="field">
          <span>物流公司 *</span>
          <select class="select" name="company_code">
            ${companies.map((company) => `<option value="${company.code}">${esc(company.name)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>运单号 *</span>
          <input class="input mono" name="tracking_no" placeholder="6–40 位字母数字" maxlength="40">
        </label>
        <label class="field">
          <span>备注</span>
          <input class="input" name="note" placeholder="可选" maxlength="200">
        </label>
      </div>
      <p class="form-hint">发货后客户可在小程序查看物流并确认收货。</p>
    </section>
  ` : '';

  const content = `
    <div class="detail-stack">
      <div class="detail-hero">
        <div>
          <p class="eyebrow">${esc(order.orderNo)}</p>
          <h2>${statusBadge(order.status, ORDER_STATUS)} ${paymentBadge(order)}</h2>
          <p class="muted">下单 ${esc(dateTime(order.createdAt))}${order.paidAt ? ` · 支付 ${esc(dateTime(order.paidAt))}` : ''}</p>
        </div>
        <div class="detail-amount">
          <span>应付合计</span>
          <strong>${esc(money(order.totalCents))}</strong>
        </div>
      </div>

      <div class="detail-grid">
        <section class="detail-section">
          <h3>客户与收货</h3>
          <p><strong>${esc(order.user?.nickname || '—')}</strong> <span class="muted">${esc(order.user?.phone || '未填写手机号')}</span></p>
          <p>${esc(order.receiver)} · ${esc(order.phone)}</p>
          <p class="muted">${esc(order.address.full)}</p>
          ${order.remark ? `<p class="quote-text">备注：${esc(order.remark)}</p>` : ''}
        </section>
        <section class="detail-section">
          <h3>进度</h3>
          <ol class="timeline">${timeline}</ol>
        </section>
      </div>

      <section class="detail-section">
        <h3>商品快照</h3>
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>图片</th><th>商品 / 规格</th><th>单价</th><th>数量</th><th>小计</th></tr></thead>
            <tbody>${items}</tbody>
          </table>
        </div>
        <div class="amount-lines">
          <div><span>商品小计</span><strong>${esc(money(order.subtotalCents))}</strong></div>
          <div><span>运费</span><strong>${order.freightCents ? esc(money(order.freightCents)) : '包邮'}</strong></div>
          <div class="amount-total"><span>应付合计</span><strong>${esc(money(order.totalCents))}</strong></div>
        </div>
      </section>

      ${shipment}
      ${aftersale}
      ${shipForm}
    </div>
  `;

  const actions = [{ label: '关闭', kind: 'ghost' }];
  if (canShip) {
    actions.push({
      label: '登记发货',
      kind: 'primary',
      testid: 'ship-order',
      onClick: async ({ dialog }) => {
        const companyCode = dialog.querySelector('[name="company_code"]').value;
        const trackingNo = dialog.querySelector('[name="tracking_no"]').value.trim();
        const note = dialog.querySelector('[name="note"]').value.trim();
        if (!trackingNo) throw new Error('请填写运单号');
        await api.post(`/admin/orders/${order.id}/ship`, {
          company_code: companyCode,
          tracking_no: trackingNo,
          note,
        });
        toast('已登记发货，客户可查看物流', 'success');
        onSaved();
      },
    });
  }
  openDialog({
    title: '订单详情',
    subtitle: `${order.user?.nickname || '客户'} · ${order.itemCount} 件商品`,
    content,
    size: 'xl',
    dataTestId: 'order-detail',
    actions,
  });
}
