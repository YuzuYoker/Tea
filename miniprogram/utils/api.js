const config = require('../config');

const TOKEN_KEY = 'cy_guest_token';
let sessionPromise = null;

function getToken() {
  try {
    return wx.getStorageSync(TOKEN_KEY) || '';
  } catch (error) {
    return '';
  }
}

function setToken(token) {
  try {
    wx.setStorageSync(TOKEN_KEY, token);
  } catch (error) {
    // storage failures are non-fatal for the current session
  }
}

function clearToken() {
  try {
    wx.removeStorageSync(TOKEN_KEY);
  } catch (error) {
    // ignore
  }
}

function networkError() {
  const error = new Error('无法连接后端服务，请先运行 node server/index.js');
  error.code = 'NETWORK';
  return error;
}

function apiPath(path) {
  const value = String(path || '');
  if (value === '/api' || value.indexOf('/api/') === 0) return value;
  return '/api' + (value.charAt(0) === '/' ? value : '/' + value);
}

function requestRaw(path, options) {
  const method = options.method || 'GET';
  const headers = Object.assign({ 'content-type': 'application/json' }, options.headers || {});
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.baseUrl + apiPath(path),
      method,
      data: options.data === undefined ? {} : options.data,
      header: headers,
      timeout: 15000,
      success(res) {
        const payload = res.data || {};
        if (res.statusCode >= 200 && res.statusCode < 300 && payload.ok) {
          resolve(payload.data);
          return;
        }
        const error = new Error((payload.error && payload.error.message) || `请求失败（${res.statusCode}）`);
        error.code = payload.error && payload.error.code;
        error.status = res.statusCode;
        error.details = payload.error && payload.error.details;
        reject(error);
      },
      fail() {
        reject(networkError());
      },
    });
  });
}

function createGuest() {
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.baseUrl + '/api/auth/guest',
      method: 'POST',
      data: {},
      header: { 'content-type': 'application/json' },
      timeout: 15000,
      success(res) {
        const payload = res.data || {};
        if (res.statusCode === 200 && payload.ok && payload.data && payload.data.token) {
          setToken(payload.data.token);
          resolve(payload.data.token);
          return;
        }
        reject(new Error('初始化访客身份失败'));
      },
      fail() {
        reject(networkError());
      },
    });
  });
}

function ensureSession(force) {
  if (force) sessionPromise = null;
  const stored = getToken();
  if (stored && !force) return Promise.resolve(stored);
  if (sessionPromise) return sessionPromise;
  sessionPromise = createGuest();
  sessionPromise.then(
    () => { sessionPromise = null; },
    () => { sessionPromise = null; },
  );
  return sessionPromise;
}

async function request(path, options = {}) {
  const token = await ensureSession(false);
  const headers = Object.assign({}, options.headers, { Authorization: `Bearer ${token}` });
  try {
    return await requestRaw(path, Object.assign({}, options, { headers }));
  } catch (error) {
    if (error.status === 401 && !options.retried) {
      clearToken();
      const newToken = await ensureSession(true);
      return requestRaw(path, Object.assign({}, options, {
        retried: true,
        headers: Object.assign({}, options.headers, { Authorization: `Bearer ${newToken}` }),
      }));
    }
    throw error;
  }
}

function imageUrl(path) {
  if (!path) return config.baseUrl + '/static/images/placeholder.jpg';
  if (/^https?:\/\//i.test(path)) return path;
  if (path.charAt(0) === '/') return config.baseUrl + path;
  return config.baseUrl + '/' + path;
}

function updateCartBadge(count) {
  const value = Number(count) || 0;
  try {
    if (value > 0) {
      wx.setTabBarBadge({
        index: 2,
        text: value > 99 ? '99+' : String(value),
        fail() {},
      });
    } else {
      wx.removeTabBarBadge({ index: 2, fail() {} });
    }
  } catch (error) {
    // tabBar may not be ready yet
  }
}

function resetIdentity() {
  clearToken();
  const app = getApp();
  if (app) {
    app.globalData.cartCount = 0;
    app.globalData.selectedAddressId = null;
    app.globalData.checkoutCartIds = [];
    app.globalData.selectedCategoryId = null;
    app.globalData.searchQuery = '';
  }
  updateCartBadge(0);
  wx.reLaunch({ url: '/pages/home/home' });
}

function showError(error, fallback = '操作失败') {
  const message = (error && error.message) || fallback;
  wx.showToast({ title: message, icon: 'none', duration: 2600 });
}

function getSummary() {
  return request('/api/me/summary');
}

module.exports = {
  TOKEN_KEY,
  ensureSession,
  request,
  get: (path, data) => request(path, { method: 'GET', data }),
  post: (path, data) => request(path, { method: 'POST', data }),
  patch: (path, data) => request(path, { method: 'PATCH', data }),
  put: (path, data) => request(path, { method: 'PUT', data }),
  del: (path, data) => request(path, { method: 'DELETE', data }),
  imageUrl,
  updateCartBadge,
  resetIdentity,
  showError,
  getSummary,
};
