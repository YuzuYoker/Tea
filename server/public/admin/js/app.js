import { login, me, logout, getToken } from './api.js';
import { esc, icon, toast, loadingHtml } from './ui.js';
import * as dashboard from './pages/dashboard.js';
import * as products from './pages/products.js';
import * as inventory from './pages/inventory.js';
import * as banners from './pages/banners.js';
import * as orders from './pages/orders.js';
import * as aftersales from './pages/aftersales.js';
import * as inquiries from './pages/inquiries.js';
import * as customers from './pages/customers.js';
import * as enterprises from './pages/enterprises.js';

const NAV_GROUPS = [
  {
    label: '商城运营',
    items: [
      { key: 'dashboard', label: '概览', icon: 'dashboard', page: dashboard },
      { key: 'products', label: '商品管理', icon: 'product', page: products },
      { key: 'inventory', label: '库存管理', icon: 'inventory', page: inventory },
      { key: 'banners', label: '首页内容', icon: 'banner', page: banners },
    ],
  },
  {
    label: '交易履约',
    items: [
      { key: 'orders', label: '订单管理', icon: 'order', page: orders },
      { key: 'aftersales', label: '售后管理', icon: 'aftersale', page: aftersales },
      { key: 'inquiries', label: '询价单', icon: 'inquiry', page: inquiries },
    ],
  },
  {
    label: '客户 CRM',
    roles: ['super'],
    items: [
      { key: 'customers', label: '个人客户', icon: 'user', page: customers },
      { key: 'enterprises', label: '企业客户', icon: 'building', page: enterprises },
    ],
  },
];

const ROLE_LABEL = { super: '超级管理员', operator: '运营专员' };
const state = { admin: null, currentKey: 'dashboard' };

const el = {
  login: document.querySelector('#login-screen'),
  loginForm: document.querySelector('#login-form'),
  loginError: document.querySelector('#login-error'),
  loginSubmit: document.querySelector('#login-submit'),
  shell: document.querySelector('#app-shell'),
  nav: document.querySelector('#nav'),
  sidebar: document.querySelector('#sidebar'),
  sidebarMask: document.querySelector('#sidebar-mask'),
  sidebarAdmin: document.querySelector('#sidebar-admin'),
  adminChip: document.querySelector('#admin-chip'),
  pageTitle: document.querySelector('#page-title'),
  pageSubtitle: document.querySelector('#page-subtitle'),
  view: document.querySelector('#view'),
  refresh: document.querySelector('#refresh-btn'),
  logout: document.querySelector('#logout-btn'),
  menuToggle: document.querySelector('#menu-toggle'),
};

function visibleItems() {
  const role = state.admin?.role;
  return NAV_GROUPS
    .filter((group) => !group.roles || group.roles.includes(role))
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(role)),
    }));
}

function findPage(key) {
  for (const group of visibleItems()) {
    const item = group.items.find((entry) => entry.key === key);
    if (item) return item;
  }
  return null;
}

function renderNav() {
  el.nav.innerHTML = visibleItems().map((group) => `
    <div class="nav-group">
      <p class="nav-label">${esc(group.label)}</p>
      ${group.items.map((item) => `
        <a class="nav-item" href="#/${esc(item.key)}" data-nav="${esc(item.key)}">
          ${icon(item.icon, 18)}<span>${esc(item.label)}</span>
        </a>
      `).join('')}
    </div>
  `).join('');
}

function renderAdminIdentity() {
  const admin = state.admin;
  if (!admin) return;
  const roleLabel = ROLE_LABEL[admin.role] || admin.role;
  const initial = admin.displayName ? admin.displayName.slice(0, 1) : '茶';
  el.adminChip.innerHTML = `
    <span class="admin-avatar">${esc(initial)}</span>
    <span class="admin-chip-text"><strong>${esc(admin.displayName)}</strong><small>${esc(roleLabel)}</small></span>
  `;
  el.sidebarAdmin.innerHTML = `
    <div class="sidebar-admin">
      <span class="admin-avatar admin-avatar--sm">${esc(initial)}</span>
      <div><strong>${esc(admin.displayName)}</strong><span>${esc(roleLabel)} · ${esc(admin.username)}</span></div>
    </div>
  `;
}

function setActiveNav(key) {
  el.nav.querySelectorAll('[data-nav]').forEach((node) => {
    node.classList.toggle('is-active', node.dataset.nav === key);
  });
}

function showLogin(message = '') {
  state.admin = null;
  el.shell.hidden = true;
  el.login.hidden = false;
  el.loginError.hidden = !message;
  el.loginError.textContent = message;
  document.title = '茶韵山林 · 运营登录';
  window.setTimeout(() => el.loginForm.elements.username?.focus(), 60);
}

function showApp() {
  el.login.hidden = true;
  el.shell.hidden = false;
  renderNav();
  renderAdminIdentity();
  route();
}

function closeSidebar() {
  el.sidebar.classList.remove('is-open');
  el.sidebarMask.hidden = true;
}

function currentRouteKey() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return raw || 'dashboard';
}

function navigate(key) {
  if (currentRouteKey() === key) {
    renderRoute(key);
    return;
  }
  window.location.hash = `#/${key}`;
}

async function renderRoute(key) {
  if (!state.admin) return;
  let item = findPage(key);
  if (!item) {
    if (key !== 'dashboard') toast('该页面不存在或当前角色无权访问', 'warn');
    item = findPage('dashboard');
    if (!item) return;
    if (currentRouteKey() !== 'dashboard') {
      window.location.hash = '#/dashboard';
      return;
    }
  }
  state.currentKey = item.key;
  setActiveNav(item.key);
  closeSidebar();
  const meta = item.page.meta || { title: item.label, subtitle: '' };
  el.pageTitle.textContent = meta.title;
  el.pageSubtitle.textContent = meta.subtitle || '';
  document.title = `${meta.title} · 茶韵山林运营后台`;
  el.view.innerHTML = loadingHtml();
  window.scrollTo({ top: 0, behavior: 'auto' });
  try {
    await item.page.render(el.view, {
      admin: state.admin,
      navigate,
      refresh: () => renderRoute(item.key),
    });
  } catch (error) {
    el.view.innerHTML = `
      <div class="error-panel">
        <div class="empty-mark">!</div>
        <h3>页面加载失败</h3>
        <p>${esc(error.message || '未知错误')}</p>
        <button class="btn btn--primary" type="button" data-retry>重试</button>
      </div>
    `;
    el.view.querySelector('[data-retry]')?.addEventListener('click', () => renderRoute(item.key));
  }
}

function route() {
  if (!state.admin) return;
  const key = currentRouteKey();
  renderRoute(key);
}

el.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = el.loginForm.elements.username.value.trim();
  const password = el.loginForm.elements.password.value;
  el.loginError.hidden = true;
  el.loginSubmit.disabled = true;
  el.loginSubmit.textContent = '正在登录…';
  try {
    state.admin = await login(username, password);
    el.loginForm.reset();
    showApp();
    toast('已进入运营后台', 'success');
  } catch (error) {
    el.loginError.hidden = false;
    el.loginError.textContent = error.message || '登录失败';
  } finally {
    el.loginSubmit.disabled = false;
    el.loginSubmit.textContent = '进入后台';
  }
});

el.refresh.addEventListener('click', () => renderRoute(state.currentKey));
el.logout.addEventListener('click', async () => {
  await logout();
  showLogin();
});
el.menuToggle.addEventListener('click', () => {
  const open = el.sidebar.classList.toggle('is-open');
  el.sidebarMask.hidden = !open;
});
el.sidebarMask.addEventListener('click', closeSidebar);
window.addEventListener('hashchange', route);
window.addEventListener('auth:expired', () => {
  showLogin('登录已过期，请重新登录');
});

(async function boot() {
  if (!getToken()) {
    showLogin();
    return;
  }
  try {
    const data = await me();
    state.admin = data.admin;
    showApp();
  } catch {
    showLogin();
  }
})();
