import { api } from '../api.js';
import {
  esc,
  money,
  dateTime,
  badge,
  statusBadge,
  toast,
  openDialog,
  confirmDialog,
  emptyHtml,
  icon,
  tagsHtml,
  LEVEL,
  INQUIRY_STATUS,
  RECORD_TYPE,
} from '../ui.js';

export const meta = { title: '企业客户', subtitle: '企业、联系人与询价，统一跟进' };

const state = { q: '', level: '', page: 1 };

export async function render(root, ctx) {
  const data = await api.get('/admin/enterprises', {
    q: state.q,
    level: state.level,
    page: state.page,
    page_size: 10,
  });
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const rows = data.items.map((item) => `
    <tr data-testid="enterprise-${item.id}">
      <td>
        <button class="cell-link" type="button" data-open="${item.id}">${esc(item.name)}</button>
        <small class="cell-sub">${esc(item.industry || '行业未填写')}</small>
      </td>
      <td>${badge(LEVEL[item.level] || item.level, 'gold')}</td>
      <td>${tagsHtml(item.tags)}</td>
      <td>${item.contactCount}</td>
      <td>${item.inquiryCount}</td>
      <td>${item.latestInquiryStatus ? statusBadge(item.latestInquiryStatus, INQUIRY_STATUS) : '<span class="muted">—</span>'}</td>
      <td>${esc(dateTime(item.lastRecordAt))}</td>
      <td class="cell-actions"><button class="btn btn--ghost btn--xs" type="button" data-open="${item.id}">企业档案</button></td>
    </tr>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="企业 / 联系人 / 电话"></div>
          <select class="select" name="level" aria-label="企业等级">
            <option value="">全部等级</option>
            ${Object.entries(LEVEL).map(([key, label]) => `<option value="${key}" ${state.level === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right">
          <span class="muted">共 ${data.total} 家企业</span>
          <button class="btn btn--primary" type="button" data-add data-testid="add-enterprise">${icon('plus', 16)} 新增企业</button>
        </div>
      </div>
      <section class="card">
        ${data.items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>企业</th><th>等级</th><th>标签</th><th>联系人</th><th>询价</th><th>最近询价</th><th>最近跟进</th><th>操作</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="pager">
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.page} / ${totalPages} 页</span>
            <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>` : emptyHtml('还没有企业客户', '小程序提交企业询价后会自动建立企业档案，也可手动新增')}
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.level = form.elements.level.value;
    state.page = 1;
    rerender();
  });
  form.elements.level.addEventListener('change', () => {
    state.level = form.elements.level.value;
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
    node.addEventListener('click', () => openEnterpriseDetail(Number(node.dataset.open), rerender));
  });
  root.querySelector('[data-add]').addEventListener('click', () => {
    openEnterpriseEditor(null, (enterpriseId) => {
      rerender();
      if (enterpriseId) window.setTimeout(() => openEnterpriseDetail(enterpriseId, rerender), 160);
    });
  });
}

async function openEnterpriseDetail(id, onChanged) {
  let data;
  try {
    data = await api.get(`/admin/enterprises/${id}`);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  const { enterprise, contacts, inquiries, records, stats } = data;
  const contactRows = contacts.length ? contacts.map((contact) => `
    <tr>
      <td>
        <strong>${esc(contact.name)}</strong>${contact.isPrimary ? ' ' + badge('主联系人', 'gold') : ''}
        <small class="cell-sub">${esc(contact.title || '未填写职位')}</small>
      </td>
      <td>${esc(contact.phone)}</td>
      <td>${esc(contact.email || '—')}</td>
      <td>${contact.linkedUser
        ? `<span class="linked-user">${esc(contact.linkedUser.nickname)}<small>${esc(contact.linkedUser.phone || '')}</small></span>`
        : '<span class="muted">未关联</span>'}</td>
      <td class="cell-actions">
        <button class="btn btn--ghost btn--xs" type="button" data-edit-contact="${contact.id}">编辑</button>
        <button class="btn btn--ghost btn--xs btn--danger-text" type="button" data-delete-contact="${contact.id}">删除</button>
      </td>
    </tr>
  `).join('') : `<tr><td colspan="5" class="muted">暂无联系人</td></tr>`;
  const inquiryRows = inquiries.length ? inquiries.map((item) => `
    <tr>
      <td><span class="mono">${esc(item.inquiryNo)}</span><small class="cell-sub">${esc(item.contactName)} · ${esc(item.contactPhone)}</small></td>
      <td>${esc(item.typeLabel)}</td>
      <td>${statusBadge(item.status, INQUIRY_STATUS)}</td>
      <td>${item.budgetCents ? esc(money(item.budgetCents)) : '<span class="muted">未填预算</span>'}</td>
      <td>${esc(dateTime(item.createdAt))}</td>
    </tr>
  `).join('') : `<tr><td colspan="5" class="muted">暂无询价</td></tr>`;
  const recordList = records.length ? records.map((record) => `
    <li>
      <span class="record-dot"></span>
      <div>
        <div class="record-head"><strong>${esc(RECORD_TYPE[record.type] || record.type)}</strong><small>${esc(dateTime(record.createdAt))}</small></div>
        <p>${esc(record.content)}</p>
      </div>
    </li>
  `).join('') : '<li class="muted">暂无跟进记录</li>';

  const content = `
    <div class="detail-stack">
      <div class="detail-hero">
        <div>
          <p class="eyebrow">企业客户 · ${esc(LEVEL[enterprise.level] || enterprise.level)}</p>
          <h2>${esc(enterprise.name)}</h2>
          <p class="muted">${esc(enterprise.industry || '行业未填写')} · ${esc(enterprise.address || '地址未填写')}</p>
          <div class="head-tags">${tagsHtml(enterprise.tags)}</div>
        </div>
        <div class="stat-pair">
          <div><span>联系人</span><strong>${stats.contactCount}</strong></div>
          <div><span>询价</span><strong>${stats.inquiryCount}</strong></div>
          <div><span>关联客户</span><strong>${stats.linkedCustomerCount}</strong></div>
        </div>
      </div>
      ${enterprise.remark ? `<p class="quote-text">${esc(enterprise.remark)}</p>` : ''}

      <section class="detail-section">
        <div class="section-head">
          <h3>联系人</h3>
          <button class="btn btn--ghost btn--sm" type="button" data-add-contact>${icon('plus', 14)} 添加联系人</button>
        </div>
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>姓名 / 职位</th><th>电话</th><th>邮箱</th><th>关联个人客户</th><th>操作</th></tr></thead>
            <tbody>${contactRows}</tbody>
          </table>
        </div>
      </section>

      <section class="detail-section">
        <h3>询价单</h3>
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>询价单</th><th>类型</th><th>状态</th><th>预算</th><th>提交时间</th></tr></thead>
            <tbody>${inquiryRows}</tbody>
          </table>
        </div>
      </section>

      <section class="detail-section">
        <h3>跟进记录</h3>
        <ul class="record-list">${recordList}</ul>
        <div class="inline-form">
          <select class="select select--sm" name="record_type">
            <option value="follow_up">跟进</option>
            <option value="note">备注</option>
            <option value="call">电话沟通</option>
            <option value="service">服务记录</option>
          </select>
          <input class="input" name="record_content" placeholder="记录一次跟进或沟通内容" maxlength="1000">
          <button class="btn btn--ghost btn--sm" type="button" data-add-record>添加记录</button>
        </div>
      </section>
    </div>
  `;

  const detail = openDialog({
    title: '企业档案',
    subtitle: `企业 ID ${enterprise.id} · 联系人可关联个人客户`,
    content,
    size: 'xl',
    dataTestId: 'enterprise-detail',
    actions: [
      { label: '关闭', kind: 'ghost' },
      { label: '编辑企业', kind: 'primary', testid: 'edit-enterprise', onClick: () => {
        openEnterpriseEditor(enterprise, (enterpriseId) => {
          onChanged();
          detail.close();
          if (enterpriseId) window.setTimeout(() => openEnterpriseDetail(enterpriseId, onChanged), 160);
        });
        return false;
      } },
    ],
  });

  const refresh = () => {
    onChanged();
    detail.close();
    window.setTimeout(() => openEnterpriseDetail(id, onChanged), 160);
  };

  detail.dialog.querySelector('[data-add-contact]').addEventListener('click', () => {
    openContactEditor(enterprise.id, null, refresh);
  });
  detail.dialog.querySelectorAll('[data-edit-contact]').forEach((node) => {
    node.addEventListener('click', () => {
      const contact = contacts.find((item) => item.id === Number(node.dataset.editContact));
      if (contact) openContactEditor(enterprise.id, contact, refresh);
    });
  });
  detail.dialog.querySelectorAll('[data-delete-contact]').forEach((node) => {
    node.addEventListener('click', async () => {
      const contact = contacts.find((item) => item.id === Number(node.dataset.deleteContact));
      if (!contact) return;
      const ok = await confirmDialog({
        title: '删除联系人',
        message: `确定删除联系人「${contact.name}」吗？有关联询价的联系人不能删除。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.del(`/admin/contacts/${contact.id}`);
        toast('联系人已删除', 'success');
        refresh();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  detail.dialog.querySelector('[data-add-record]').addEventListener('click', async (event) => {
    const type = detail.dialog.querySelector('[name="record_type"]').value;
    const text = detail.dialog.querySelector('[name="record_content"]').value.trim();
    if (!text) {
      toast('请填写记录内容', 'warn');
      return;
    }
    event.currentTarget.disabled = true;
    try {
      await api.post(`/admin/enterprises/${enterprise.id}/records`, { type, content: text });
      toast('跟进记录已添加', 'success');
      refresh();
    } catch (error) {
      toast(error.message, 'error');
      event.currentTarget.disabled = false;
    }
  });
}

function openEnterpriseEditor(enterprise, onSaved) {
  const content = `
    <form id="enterprise-form" class="form-stack">
      <div class="form-grid form-grid--2">
        <label class="field field--wide">
          <span>企业名称 *</span>
          <input class="input" name="name" value="${esc(enterprise?.name || '')}" maxlength="100" required>
        </label>
        <label class="field">
          <span>等级</span>
          <select class="select" name="level">
            ${Object.entries(LEVEL).map(([key, label]) => `<option value="${key}" ${enterprise?.level === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>行业</span>
          <input class="input" name="industry" value="${esc(enterprise?.industry || '')}" maxlength="100">
        </label>
        <label class="field field--wide">
          <span>地址</span>
          <input class="input" name="address" value="${esc(enterprise?.address || '')}" maxlength="200">
        </label>
        <label class="field field--wide">
          <span>标签（逗号分隔）</span>
          <input class="input" name="tags" value="${esc((enterprise?.tags || []).join('，'))}" placeholder="如 节礼，渠道，重点客户">
        </label>
        <label class="field field--wide">
          <span>备注</span>
          <textarea class="textarea" name="remark" rows="3" maxlength="500">${esc(enterprise?.remark || '')}</textarea>
        </label>
      </div>
    </form>
  `;
  openDialog({
    title: enterprise ? '编辑企业' : '新增企业',
    subtitle: '企业资料与联系人分开维护，不混同于个人客户',
    content,
    size: 'lg',
    dataTestId: 'enterprise-editor',
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: '保存企业', kind: 'primary', testid: 'save-enterprise', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#enterprise-form');
        const payload = {
          name: form.elements.name.value.trim(),
          level: form.elements.level.value,
          industry: form.elements.industry.value.trim(),
          address: form.elements.address.value.trim(),
          tags: form.elements.tags.value,
          remark: form.elements.remark.value.trim(),
        };
        if (!payload.name) throw new Error('请填写企业名称');
        let id = enterprise?.id;
        if (enterprise) await api.put(`/admin/enterprises/${enterprise.id}`, payload);
        else {
          const result = await api.post('/admin/enterprises', payload);
          id = result.enterprise.id;
        }
        toast(enterprise ? '企业资料已更新' : '企业已创建', 'success');
        onSaved(id);
      } },
    ],
  });
}

async function openContactEditor(enterpriseId, contact, onSaved) {
  let options = [];
  try {
    const data = await api.get('/admin/customer-options');
    options = data.items;
  } catch {
    options = [];
  }
  const userOptions = options.map((user) => `
    <option value="${user.id}" ${String(contact?.userId) === String(user.id) ? 'selected' : ''}>
      ${esc(user.nickname)}${user.phone ? ` · ${esc(user.phone)}` : ''}
    </option>
  `).join('');
  const content = `
    <form id="contact-form" class="form-stack">
      <div class="form-grid form-grid--2">
        <label class="field">
          <span>姓名 *</span>
          <input class="input" name="name" value="${esc(contact?.name || '')}" maxlength="30" required>
        </label>
        <label class="field">
          <span>职位</span>
          <input class="input" name="title" value="${esc(contact?.title || '')}" maxlength="50">
        </label>
        <label class="field">
          <span>电话 *</span>
          <input class="input" name="phone" value="${esc(contact?.phone || '')}" maxlength="11" required>
        </label>
        <label class="field">
          <span>邮箱</span>
          <input class="input" name="email" type="email" value="${esc(contact?.email || '')}" maxlength="100">
        </label>
        <label class="field">
          <span>微信</span>
          <input class="input" name="wechat" value="${esc(contact?.wechat || '')}" maxlength="50">
        </label>
        <label class="field">
          <span>关联个人客户</span>
          <select class="select" name="user_id">
            <option value="">不关联</option>${userOptions}
          </select>
        </label>
        <label class="check-row">
          <input type="checkbox" name="is_primary" ${contact?.isPrimary ? 'checked' : ''}>
          <span>设为主联系人</span>
        </label>
      </div>
      <p class="form-hint">同一个人既零售又企业采购时，通过“关联个人客户”把联系人档案与零售客户档案连起来。</p>
    </form>
  `;
  openDialog({
    title: contact ? '编辑联系人' : '添加联系人',
    subtitle: contact ? `${contact.name} · ${contact.phone}` : '联系人归属当前企业',
    content,
    size: 'lg',
    dataTestId: 'contact-editor',
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: '保存联系人', kind: 'primary', testid: 'save-contact', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#contact-form');
        const payload = {
          name: form.elements.name.value.trim(),
          title: form.elements.title.value.trim(),
          phone: form.elements.phone.value.trim(),
          email: form.elements.email.value.trim(),
          wechat: form.elements.wechat.value.trim(),
          user_id: form.elements.user_id.value ? Number(form.elements.user_id.value) : null,
          is_primary: form.elements.is_primary.checked,
        };
        if (contact) await api.put(`/admin/contacts/${contact.id}`, payload);
        else await api.post(`/admin/enterprises/${enterpriseId}/contacts`, payload);
        toast(contact ? '联系人已更新' : '联系人已添加', 'success');
        onSaved();
      } },
    ],
  });
}
