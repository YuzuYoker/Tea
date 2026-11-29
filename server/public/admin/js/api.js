const TOKEN_KEY = 'cy_admin_token';
let token = localStorage.getItem(TOKEN_KEY) || '';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'ERROR' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getToken() {
  return token;
}

export function setToken(value) {
  token = value || '';
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearToken() {
  setToken('');
}

function queryString(query) {
  if (!query) return '';
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, value);
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function request(path, { method = 'GET', body, query } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`/api${path}${queryString(query)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('无法连接后端服务，请确认 node server/index.js 正在运行');
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // non-JSON response
  }
  if (!response.ok) {
    const message = payload?.error?.message || `请求失败（${response.status}）`;
    const error = new ApiError(message, { status: response.status, code: payload?.error?.code });
    if (response.status === 401 && token) {
      clearToken();
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw error;
  }
  return payload?.data;
}

export const api = {
  get: (path, query) => request(path, { query }),
  post: (path, body) => request(path, { method: 'POST', body: body ?? {} }),
  put: (path, body) => request(path, { method: 'PUT', body: body ?? {} }),
  patch: (path, body) => request(path, { method: 'PATCH', body: body ?? {} }),
  del: (path) => request(path, { method: 'DELETE' }),
};

export async function login(username, password) {
  const data = await request('/admin/auth/login', { method: 'POST', body: { username, password } });
  setToken(data.token);
  return data.admin;
}

export async function me() {
  return request('/admin/me');
}

export async function logout() {
  try {
    await request('/admin/auth/logout', { method: 'POST', body: {} });
  } catch {
    // local token is cleared regardless
  }
  clearToken();
}
