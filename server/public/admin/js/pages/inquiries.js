import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  badge,
  statusBadge,
  toast,
  openDialog,
  emptyHtml,
  icon,
  tagsHtml,
  INQUIRY_STATUS,
  INQUIRY_TYPE,
  RECORD_TYPE,
} from '../ui.js';

export const meta = { title: '询价单', subtitle: '企业采购与节礼定制，逐条跟进到成交' };

const state = { q: '', status: 'all', page: 1 };

export async function render(root, ctx) {
  const data = await api.get('/admin/inquiries', {
    q: state.q,
    status: state.status,
    page: state.page,
    page_size: 10,
  });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const rows = data.items.map((item) => `
    <tr data-testid="inquiry-${item.id}">
      <td>
        <button class="cell-link mono" type="button" data-open="${item.id}">${esc(item.inquiryNo)}</button>
        <small class="cell-sub">${esc(item.createdAt ? dateTime(item.createdAt) : '')}</small>
      </td>
      <td><strong>${esc(item.enterprise.name)}</strong><small class="cell-sub">${esc(item.enterprise.level)} 级企业</small></td>
      <td>${esc(item.contact.name)}<small class="cell-sub">${esc(item.contact.phone)}</small></td>
      <td>${esc(item.typeLabel)}</td>
      <td>${item.quantityText ? esc(item.quantityText) : '—'}${item.budgetCents ? `<small class="cell-sub">预算 ${esc(money(item.budgetCents))}</small>` : ''}</td>
      <td>${statusBadge(item.status, INQUIRY_STATUS)}</td>
      <td class="cell-actions"><button class="btn btn--ghost btn--xs" type="button" data-open="${item.id}">查看跟进</button></td>
    </tr>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="询价单 / 企业 / 联系人"></div>
          <select class="select" name="status" aria-label="询价状态">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            ${Object.entries(INQUIRY_STATUS).map(([key, item]) => `<option value="${key}" ${state.status === key ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
          </select>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right"><span class="muted">共 ${data.total} 条询价</span></div>
      </div>
      <section class="card">
        ${data.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>询价单</th><th>企业</th><th>联系人</th><th>类型</th><th>数量 / 预算</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('暂无企业询价', '小程序提交企业采购或节礼定制后会出现在这里')}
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
    node.addEventListener('click', () => openInquiry(Number(node.dataset.open), rerender));
  });
}

async function openInquiry(id, onSaved) {
  let inquiry;
  try {
    inquiry = await api.get(`/admin/inquiries/${id}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const items = inquiry.items.length ? inquiry.items.map((item) => `
    <tr>
      <td>${esc(item.productName)}</td>
      <td>${esc(item.specText || '—')}</td>
      <td>${item.qty ? item.qty : '—'}</td>
    </tr>
  `).join('') : `<tr><td colspan="3" class="muted">客户未选择具体商品</td></tr>`;
  const recordList = inquiry.records.length ? inquiry.records.map((record) => `
    <li>
      <span class="record-dot"></span>
      <div>
        <div class="record-head"><strong>${esc(RECORD_TYPE[record.type] || record.type)}</strong><small>${esc(dateTime(record.createdAt))}</small></div>
        <p>${esc(record.content)}</p>
      </div>
    </li>
  `).join('') : '<li class="muted">暂无跟进记录</li>';
  const currentContact = inquiry.contact;
  const content = `
    <div class="detail-stack">
      <div class="detail-hero">
        <div>
          <p class="eyebrow">${esc(inquiry.inquiryNo)} · ${esc(INQUIRY_TYPE[inquiry.type] || inquiry.type)}</p>
          <h2>${statusBadge(inquiry.status, INQUIRY_STATUS)}</h2>
          <p class="muted">提交于 ${esc(dateTime(inquiry.createdAt))} · 来源 小程序</p>
        </div>
        <div class="detail-amount">
          <span>采购预算</span>
          <strong>${inquiry.budgetCents ? esc(money(inquiry.budgetCents)) : '未填写'}</strong>
        </div>
      </div>

      <div class="detail-grid">
        <section class="detail-section">
          <h3>企业</h3>
          <p><strong>${esc(inquiry.enterprise.name)}</strong> ${badge(`${inquiry.enterprise.level} 级企业`, 'gold')}</p>
          <div class="head-tags">${tagsHtml(inquiry.enterprise.tags)}</div>
          <p class="muted">企业 ID ${inquiry.enterprise.id}</p>
        </section>
        <section class="detail-section">
          <h3>联系人</h3>
          <p><strong>${esc(currentContact.name)}</strong>${currentContact.title ? ` · ${esc(currentContact.title)}` : ''}</p>
          <p>${esc(currentContact.phone)}${currentContact.email ? ` · ${esc(currentContact.email)}` : ''}</p>
          <p class="muted">提交人：${esc(inquiry.user.nickname)}${inquiry.user.phone ? ` · ${esc(inquiry.user.phone)}` : ''}</p>
          ${currentContact.userId ? badge('已关联个人客户', 'ok') : badge('未关联个人客户', 'muted')}
        </section>
      </div>

      <section class="detail-section">
        <h3>采购需求</h3>
        <div class="meta-grid">
          <div><span>采购类型</span><strong>${esc(inquiry.typeLabel)}</strong></div>
          <div><span>预计数量</span><strong>${esc(inquiry.quantityText || '未填写')}</strong></div>
          <div><span>期望交期</span><strong>${esc(inquiry.expectedDate || '未填写')}</strong></div>
        </div>
        ${inquiry.message ? `<p class="quote-text">${esc(inquiry.message)}</p>` : '<p class="muted">客户未填写补充说明</p>'}
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>意向商品</th><th>规格</th><th>数量</th></tr></thead>
            <tbody>${items}</tbody>
          </table>
        </div>
      </section>

      <section class="detail-section">
        <h3>跟进记录</h3>
        <ul class="record-list">${recordList}</ul>
        <div class="follow-up-box">
          <div class="form-grid form-grid--2">
            <label class="field">
              <span>更新状态</span>
              <select class="select" name="follow_status">
                ${Object.entries(INQUIRY_STATUS).map(([key, item]) => `<option value="${key}" ${inquiry.status === key ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
              </select>
            </label>
            <label class="field">
              <span>跟进内容</span>
              <textarea class="textarea" name="follow_content" rows="3" placeholder="如：已电话沟通，客户要求先寄样"></textarea>
            </label>
          </div>
          <p class="form-hint">状态变更与跟进内容会写入企业 CRM 记录；只改状态也可提交。</p>
        </div>
      </section>
    </div>
  `;
  openDialog({
    title: '询价详情',
    subtitle: `${inquiry.enterprise.name} · ${inquiry.contact.name}`,
    content,
    size: 'xl',
    dataTestId: 'inquiry-detail',
    actions: [
      { label: '关闭', kind: 'ghost' },
      { label: '保存跟进', kind: 'primary', testid: 'save-inquiry', onClick: async ({ dialog }) => {
        const status = dialog.querySelector('[name="follow_status"]').value;
        const followContent = dialog.querySelector('[name="follow_content"]').value.trim();
        if (status === inquiry.status && !followContent) throw new Error('请选择新状态或填写跟进内容');
        await api.post(`/admin/inquiries/${inquiry.id}/follow-up`, { status, content: followContent });
        toast('跟进已记录', 'success');
        onSaved();
      } },
    ],
  });
}
