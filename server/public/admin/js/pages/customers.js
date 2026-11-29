import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  dateOnly,
  badge,
  statusBadge,
  toast,
  openDialog,
  emptyHtml,
  icon,
  tagsHtml,
  ORDER_STATUS,
  RECORD_TYPE,
} from '../ui.js';

export const meta = { title: '个人客户', subtitle: '把每一位茶友的偏好与往来记在心里' };

const state = { q: '', tag: '', page: 1 };
const SOURCE_LABEL = { guest: '小程序访客', seed: '演示数据' };

export async function render(root, ctx) {
  const data = await api.get('/admin/customers', {
    q: state.q,
    tag: state.tag,
    page: state.page,
    page_size: 10,
  });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const rows = data.items.map((user) => `
    <tr data-testid="customer-${user.id}">
      <td>
        <div class="person-cell">
          <span class="avatar">${esc((user.nickname || '茶').slice(0, 1))}</span>
          <span><strong>${esc(user.nickname)}</strong><small class="cell-sub">${esc(user.phone || '未填写手机号')}</small></span>
        </div>
      </td>
      <td>${tagsHtml(user.tags)}</td>
      <td>${badge(SOURCE_LABEL[user.source] || user.source, user.source === 'guest' ? 'info' : 'muted')}</td>
      <td>${user.orderCount}</td>
      <td><strong>${esc(money(user.totalSpendCents))}</strong></td>
      <td>${user.linkedContactCount ? badge(`关联 ${user.linkedContactCount} 家企业`, 'gold') : '<span class="muted">—</span>'}</td>
      <td>${esc(dateTime(user.lastSeenAt))}</td>
      <td class="cell-actions"><button class="btn btn--ghost btn--xs" type="button" data-open="${user.id}">客户档案</button></td>
    </tr>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="昵称 / 手机号 / 备注"></div>
          <input class="input input--search input--tag" name="tag" value="${esc(state.tag)}" placeholder="按标签筛选">
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right"><span class="muted">共 ${data.total} 位个人客户</span></div>
      </div>

      <section class="card">
        ${data.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>客户</th><th>标签</th><th>来源</th><th>订单数</th><th>累计消费</th><th>企业关联</th><th>最近活跃</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('还没有个人客户', '访客进入小程序或下单后会自动建立客户档案')}
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.tag = form.elements.tag.value.trim();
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
    node.addEventListener('click', () => openCustomer(Number(node.dataset.open), rerender));
  });
}

async function openCustomer(id, onSaved) {
  let data;
  try {
    data = await api.get(`/admin/customers/${id}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const { user, stats, orders, addresses, records, linkedEnterprises } = data;
  const orderRows = orders.length ? orders.map((order) => `
    <tr>
      <td><span class="mono">${esc(order.orderNo)}</span></td>
      <td>${statusBadge(order.status, ORDER_STATUS)}</td>
      <td>${esc(money(order.totalCents))}</td>
      <td>${esc(dateTime(order.createdAt))}</td>
    </tr>
  `).join('') : `<tr><td colspan="4" class="muted">暂无订单</td></tr>`;
  const addressRows = addresses.length ? addresses.map((address, index) => `
    <li>
      <span class="address-index">${index + 1}</span>
      <div><strong>${esc(address.receiver)} · ${esc(address.phone)}</strong><small>${esc(address.full)}</small></div>
      ${address.isDefault ? badge('默认', 'ok') : ''}
    </li>
  `).join('') : '<li class="muted">暂无收货地址</li>';
  const linkedRows = linkedEnterprises.length ? linkedEnterprises.map((item) => `
    <li>
      <div><strong>${esc(item.enterpriseName)}</strong><small>${esc(item.contactName)}${item.title ? ` · ${esc(item.title)}` : ''} · ${esc(item.phone)}</small></div>
      ${badge(LEVEL_LABEL[item.level] || item.level, 'gold')}
    </li>
  `).join('') : '<li class="muted">尚未关联企业联系人</li>';
  const recordList = records.length ? records.map((record) => `
    <li>
      <span class="record-dot"></span>
      <div>
        <div class="record-head"><strong>${esc(RECORD_TYPE[record.type] || record.type)}</strong><small>${esc(dateTime(record.createdAt))}</small></div>
        <p>${esc(record.content)}</p>
      </div>
    </li>
  `).join('') : '<li class="muted">暂无服务记录</li>';

  const content = `
    <div class="detail-stack">
      <div class="detail-hero">
        <div class="person-hero">
          <span class="avatar avatar--lg">${esc((user.nickname || '茶').slice(0, 1))}</span>
          <div>
            <h2>${esc(user.nickname)}</h2>
            <p class="muted">${esc(user.phone || '未填写手机号')} · ${esc(SOURCE_LABEL[user.source] || user.source)} · 首次访问 ${esc(dateOnly(user.createdAt))}</p>
          </div>
        </div>
        <div class="stat-pair">
          <div><span>订单</span><strong>${stats.orderCount}</strong></div>
          <div><span>累计消费</span><strong>${esc(money(stats.totalSpendCents))}</strong></div>
        </div>
      </div>

      <div class="detail-grid">
        <section class="detail-section">
          <h3>客户资料</h3>
          <form id="customer-form" class="form-stack">
            <label class="field"><span>昵称</span><input class="input" name="nickname" value="${esc(user.nickname)}" maxlength="30"></label>
            <label class="field"><span>手机号</span><input class="input" name="phone" value="${esc(user.phone || '')}" maxlength="11" placeholder="可留空"></label>
            <label class="field"><span>标签（逗号分隔）</span><input class="input" name="tags" value="${esc(user.tags.join('，'))}" placeholder="如 高频客户，礼赠需求"></label>
            <label class="field"><span>备注</span><textarea class="textarea" name="remark" rows="3" maxlength="500">${esc(user.remark || '')}</textarea></label>
          </form>
        </section>
        <section class="detail-section">
          <h3>关联企业联系人</h3>
          <ul class="mini-list">${linkedRows}</ul>
          <h3 class="sub-heading">收货地址</h3>
          <ul class="address-list">${addressRows}</ul>
        </section>
      </div>

      <section class="detail-section">
        <h3>零售订单</h3>
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>订单号</th><th>状态</th><th>金额</th><th>下单时间</th></tr></thead>
            <tbody>${orderRows}</tbody>
          </table>
        </div>
      </section>

      <section class="detail-section">
        <h3>服务记录</h3>
        <ul class="record-list">${recordList}</ul>
        <div class="inline-form">
          <select class="select select--sm" name="record_type">
            <option value="service">服务记录</option>
            <option value="note">备注</option>
            <option value="follow_up">跟进</option>
            <option value="call">电话沟通</option>
          </select>
          <input class="input" name="record_content" placeholder="记录一次服务或沟通内容" maxlength="1000">
          <button class="btn btn--ghost btn--sm" type="button" data-add-record>添加记录</button>
        </div>
      </section>
    </div>
  `;

  const dialogRef = openDialog({
    title: '客户档案',
    subtitle: `客户 ID ${user.id} · 标签与记录会持久保存`,
    content,
    size: 'xl',
    dataTestId: 'customer-detail',
    actions: [
      { label: '关闭', kind: 'ghost' },
      { label: '保存资料', kind: 'primary', testid: 'save-customer', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#customer-form');
        const tags = form.elements.tags.value.split(/[,，\s]+/).map((tag) => tag.trim()).filter(Boolean);
        await api.put(`/admin/customers/${user.id}`, {
          nickname: form.elements.nickname.value.trim(),
          phone: form.elements.phone.value.trim(),
          tags,
          remark: form.elements.remark.value.trim(),
        });
        toast('客户资料已保存', 'success');
        onSaved();
      } },
    ],
  });

  dialogRef.dialog.querySelector('[data-add-record]').addEventListener('click', async (event) => {
    const dialog = dialogRef.dialog;
    const type = dialog.querySelector('[name="record_type"]').value;
    const contentValue = dialog.querySelector('[name="record_content"]').value.trim();
    if (!contentValue) {
      toast('请填写记录内容', 'warn');
      return;
    }
    event.currentTarget.disabled = true;
    try {
      await api.post(`/admin/customers/${user.id}/records`, { type, content: contentValue });
      toast('服务记录已添加', 'success');
      onSaved();
      dialogRef.close();
      window.setTimeout(() => openCustomer(id, onSaved), 160);
    } catch (error) {
      toast(error.message, 'error');
      event.currentTarget.disabled = false;
    }
  });
}

const LEVEL_LABEL = { A: 'A 级企业', B: 'B 级企业', C: 'C 级企业' };
