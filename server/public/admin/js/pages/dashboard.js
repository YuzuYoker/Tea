import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  icon,
  statusBadge,
  ORDER_STATUS,
  emptyHtml,
} from '../ui.js';

export const meta = { title: '运营概览', subtitle: '今天的生意，一眼看清' };

function kpiCard({ label, value, hint, iconName, goto, tone = '' }) {
  return `
    <button class="kpi ${tone}" type="button" data-goto="${esc(goto)}">
      <span class="kpi-icon">${icon(iconName, 20)}</span>
      <span class="kpi-label">${esc(label)}</span>
      <strong class="kpi-value">${esc(value)}</strong>
      <span class="kpi-hint">${esc(hint)}</span>
    </button>
  `;
}

export async function render(root, ctx) {
  const data = await api.get('/admin/dashboard');
  const maxRevenue = Math.max(1, ...data.salesSeries.map((item) => item.revenueCents));
  const maxIndex = data.salesSeries.reduce((best, item, index) => (
    item.revenueCents > data.salesSeries[best].revenueCents ? index : best
  ), 0);
  const total7 = data.salesSeries.reduce((sum, item) => sum + item.revenueCents, 0);
  const lastIndex = data.salesSeries.length - 1;

  const bars = data.salesSeries.map((item, index) => {
    const ratio = item.revenueCents / maxRevenue;
    const height = item.revenueCents === 0 ? 2 : Math.max(4, Math.round(ratio * 100));
    const isMax = index === maxIndex && item.revenueCents > 0;
    const isToday = index === lastIndex;
    return `
      <div class="chart-col ${isToday ? 'is-today' : ''}">
        <div class="chart-bar-wrap">
          <div class="chart-bar ${item.revenueCents === 0 ? 'is-zero' : ''}"
               style="height:${height}%"
               tabindex="0"
               role="img"
               aria-label="${esc(item.date)}，${item.orders} 笔订单，成交 ${esc(money(item.revenueCents))}">
            ${isMax ? `<span class="bar-inline">${esc(money(item.revenueCents))}</span>` : ''}
            <span class="chart-tooltip">${esc(item.label)} · ${item.orders} 单<br><strong>${esc(money(item.revenueCents))}</strong></span>
          </div>
        </div>
        <span class="chart-label">${esc(item.label)}${isToday ? '<em>今天</em>' : ''}</span>
      </div>
    `;
  }).join('');

  const tableRows = data.salesSeries.map((item) => `
    <tr><td>${esc(item.date)}</td><td>${item.orders}</td><td>${esc(money(item.revenueCents))}</td></tr>
  `).join('');

  const lowStock = data.lowStock.length ? data.lowStock.map((item) => `
    <button class="stock-row" type="button" data-goto="inventory">
      <span class="stock-thumb"><img src="${esc(item.imageUrl)}" alt=""></span>
      <span class="stock-copy">
        <strong>${esc(item.productName)}</strong>
        <small>${esc(item.skuName)} · 预警 ${item.stockWarn}</small>
      </span>
      <span class="stock-count ${item.stock === 0 ? 'is-out' : ''}">${item.stock}</span>
    </button>
  `).join('') : emptyHtml('库存充足', '暂无低库存规格');

  const recentOrders = data.recentOrders.length ? `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>订单号</th><th>客户</th><th>金额</th><th>状态</th><th>下单时间</th></tr></thead>
        <tbody>
          ${data.recentOrders.map((order) => `
            <tr>
              <td><span class="mono">${esc(order.orderNo)}</span></td>
              <td>${esc(order.user.nickname)}${order.user.phone ? `<small class="cell-sub">${esc(order.user.phone)}</small>` : ''}</td>
              <td><strong>${esc(money(order.totalCents))}</strong></td>
              <td>${statusBadge(order.status, ORDER_STATUS)}</td>
              <td>${esc(dateTime(order.createdAt))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  ` : emptyHtml('暂无订单', '小程序下单后会出现在这里');

  root.innerHTML = `
    <div class="page-stack">
      <section class="kpi-grid">
        ${kpiCard({ label: '今日订单', value: data.todayOrders, hint: '含待付款与已支付', iconName: 'order', goto: 'orders' })}
        ${kpiCard({ label: '今日成交额', value: money(data.todayRevenueCents), hint: '演示支付口径', iconName: 'dashboard', goto: 'orders', tone: 'kpi--dark' })}
        ${kpiCard({ label: '待发货', value: data.pendingShipment, hint: '需登记物流', iconName: 'box', goto: 'orders' })}
        ${kpiCard({ label: '待处理售后', value: data.pendingAftersales, hint: '及时回复客户', iconName: 'aftersale', goto: 'aftersales' })}
        ${kpiCard({ label: '待跟进询价', value: data.openInquiries, hint: '新询价 / 已联系', iconName: 'inquiry', goto: 'inquiries' })}
        ${kpiCard({ label: '低库存 SKU', value: data.lowStockCount, hint: '低于预警值', iconName: 'inventory', goto: 'inventory', tone: data.lowStockCount ? 'kpi--warn' : '' })}
      </section>

      <div class="dash-grid">
        <section class="card chart-card">
          <div class="card-head">
            <div>
              <h2>近 7 日成交额</h2>
              <p>演示支付订单口径 · 合计 ${esc(money(total7))}</p>
            </div>
            <button class="btn btn--ghost btn--sm" type="button" data-action="toggle-chart-table">数据表</button>
          </div>
          <div class="chart" role="img" aria-label="近 7 日成交额柱状图，最高 ${esc(money(data.salesSeries[maxIndex]?.revenueCents || 0))}">
            <div class="chart-y">
              <span>${esc(money(maxRevenue))}</span>
              <span>${esc(money(Math.round(maxRevenue / 2)))}</span>
              <span>0</span>
            </div>
            <div class="chart-main">
              <div class="chart-gridlines"><span></span><span></span><span></span></div>
              <div class="chart-bars">${bars}</div>
            </div>
          </div>
          <p class="chart-note">单系列：柱高表示当日已支付订单金额；悬停或聚焦柱体查看明细。今天为最后一列。</p>
          <div class="chart-table" hidden>
            <table class="data-table">
              <thead><tr><th>日期</th><th>已支付订单</th><th>成交额</th></tr></thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div><h2>低库存提醒</h2><p>库存 ≤ 预警值</p></div>
            <button class="btn btn--ghost btn--sm" type="button" data-goto="inventory">去补货 ${icon('arrow', 14)}</button>
          </div>
          <div class="stock-list">${lowStock}</div>
          <div class="mini-stats">
            <div><span>个人客户</span><strong>${data.customers}</strong></div>
            <div><span>企业客户</span><strong>${data.enterprises}</strong></div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-head">
          <div><h2>最近订单</h2><p>按下单时间倒序</p></div>
          <button class="btn btn--ghost btn--sm" type="button" data-goto="orders">查看全部 ${icon('arrow', 14)}</button>
        </div>
        ${recentOrders}
      </section>
    </div>
  `;

  root.querySelectorAll('[data-goto]').forEach((node) => {
    node.addEventListener('click', () => ctx.navigate(node.dataset.goto));
  });
  root.querySelector('[data-action="toggle-chart-table"]').addEventListener('click', (event) => {
    const table = root.querySelector('.chart-table');
    table.hidden = !table.hidden;
    event.currentTarget.textContent = table.hidden ? '数据表' : '收起数据表';
  });
}
