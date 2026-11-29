import { api } from '../api.js';
import {
  esc,
  money,
  yuan,
  badge,
  toast,
  openDialog,
  confirmDialog,
  emptyHtml,
  icon,
} from '../ui.js';

export const meta = { title: '商品管理', subtitle: '商品、规格与价格，一处维护' };

const state = {
  q: '',
  category: '',
  status: 'all',
  page: 1,
  categories: null,
  assets: null,
};

async function loadLookups() {
  if (!state.categories) {
    const data = await api.get('/categories');
    state.categories = data.items;
  }
  if (!state.assets) {
    state.assets = await api.get('/admin/assets');
  }
}

function priceRange(product) {
  if (product.maxPriceCents > product.priceCents) {
    return `${money(product.priceCents)} <small>起</small>`;
  }
  return money(product.priceCents);
}

function skuRowHtml(sku = null) {
  const current = sku || {
    name: '', priceCents: 0, marketPriceCents: null, stock: 0, stockWarn: 5, status: 'on',
  };
  return `
    <tr class="sku-row" data-sku-id="${sku?.id || ''}">
      <td><input class="input input--sm" data-sku="name" value="${esc(current.name)}" placeholder="如 357g/饼"></td>
      <td><input class="input input--sm" data-sku="price" type="number" min="0" step="0.01" value="${esc(yuan(current.priceCents))}"></td>
      <td><input class="input input--sm" data-sku="market" type="number" min="0" step="0.01" value="${current.marketPriceCents ? esc(yuan(current.marketPriceCents)) : ''}" placeholder="可选"></td>
      <td><input class="input input--sm" data-sku="stock" type="number" min="0" step="1" value="${current.stock}"></td>
      <td><input class="input input--sm" data-sku="warn" type="number" min="0" step="1" value="${current.stockWarn}"></td>
      <td>
        <select class="select select--sm" data-sku="status">
          <option value="on" ${current.status === 'on' ? 'selected' : ''}>启用</option>
          <option value="off" ${current.status === 'off' ? 'selected' : ''}>停用</option>
        </select>
      </td>
      <td><button class="icon-btn icon-btn--danger" type="button" data-remove-sku aria-label="删除规格">${icon('trash', 15)}</button></td>
    </tr>
  `;
}

function openEditor(product, onSaved) {
  const categories = state.categories || [];
  const assets = state.assets || { products: [] };
  const imageOptions = [...new Set(assets.products || [])];
  const images = product?.images?.length ? product.images : (product?.coverUrl ? [product.coverUrl] : []);
  const cover = product?.coverUrl || imageOptions[0] || '/static/images/placeholder.jpg';
  const skus = product?.skus?.length ? product.skus : [null];
  const categoryOptions = categories.map((category) => `
    <option value="${category.id}" ${product?.categoryId === category.id ? 'selected' : ''}>${esc(category.name)}</option>
  `).join('');
  const coverOptions = imageOptions.map((url) => `<option value="${esc(url)}">${esc(url.split('/').pop())}</option>`).join('');
  const content = `
    <form id="product-form" class="form-stack">
      <div class="form-grid form-grid--2">
        <label class="field field--wide">
          <span>商品名称 *</span>
          <input class="input" name="name" value="${esc(product?.name || '')}" placeholder="如 冰岛古树生普 2023" required>
        </label>
        <label class="field">
          <span>分类 *</span>
          <select class="select" name="category_id" required>
            <option value="">请选择分类</option>
            ${categoryOptions}
          </select>
        </label>
        <label class="field">
          <span>状态</span>
          <select class="select" name="status">
            <option value="on" ${product?.status !== 'off' ? 'selected' : ''}>上架</option>
            <option value="off" ${product?.status === 'off' ? 'selected' : ''}>下架</option>
          </select>
        </label>
        <label class="field field--wide">
          <span>副标题</span>
          <input class="input" name="subtitle" value="${esc(product?.subtitle || '')}" placeholder="如山头、年份、风味">
        </label>
        <label class="field field--wide">
          <span>商品描述</span>
          <textarea class="textarea" name="description" rows="5" placeholder="产地、工艺、香气、冲泡建议…">${esc(product?.description || '')}</textarea>
        </label>
      </div>

      <section class="form-section">
        <h3>图片</h3>
        <div class="form-grid form-grid--2">
          <label class="field field--wide">
            <span>封面路径 *</span>
            <div class="input-row">
              <input class="input" name="cover_url" value="${esc(cover)}" placeholder="/static/images/products/xxx.jpg">
              <select class="select" data-cover-picker aria-label="选择封面素材">
                <option value="">选择素材</option>
                ${coverOptions}
              </select>
            </div>
          </label>
          <div class="field field--wide">
            <span>图片列表（每行一张，最多 8 张）</span>
            <textarea class="textarea" name="images_text" rows="3">${esc(images.join('\n'))}</textarea>
            <div class="input-row">
              <select class="select" data-image-picker aria-label="选择图片素材">
                <option value="">选择素材追加</option>
                ${coverOptions}
              </select>
            </div>
          </div>
        </div>
      </section>

      <section class="form-section">
        <div class="section-head">
          <h3>规格与库存</h3>
          <button class="btn btn--ghost btn--sm" type="button" data-add-sku>${icon('plus', 14)} 添加规格</button>
        </div>
        <div class="sku-table-wrap">
          <table class="data-table data-table--compact">
            <thead><tr><th>规格名称</th><th>售价（元）</th><th>划线价</th><th>库存</th><th>预警值</th><th>状态</th><th></th></tr></thead>
            <tbody id="sku-rows">${skus.map(skuRowHtml).join('')}</tbody>
          </table>
        </div>
        <p class="form-hint">库存修改会写入库存流水；停用的规格不会在小程序展示。</p>
      </section>

      <div class="form-grid form-grid--3">
        <label class="field">
          <span>排序</span>
          <input class="input" name="sort" type="number" min="0" step="1" value="${product?.sort ?? 0}">
        </label>
        <label class="check-row">
          <input type="checkbox" name="is_featured" ${product?.isFeatured ? 'checked' : ''}>
          <span>首页精选</span>
        </label>
      </div>
    </form>
  `;

  openDialog({
    title: product ? '编辑商品' : '新增商品',
    subtitle: product ? `商品 ID ${product.id} · ${product.slug}` : '创建后会立即出现在上架商品列表中',
    content,
    size: 'xl',
    dataTestId: 'product-editor',
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: '保存商品', kind: 'primary', testid: 'save-product', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#product-form');
        const rows = [...dialog.querySelectorAll('.sku-row')];
        if (!rows.length) throw new Error('至少需要保留一个规格');
        const imagesText = form.elements.images_text.value.trim();
        const imageList = imagesText ? imagesText.split(/\n|,/).map((item) => item.trim()).filter(Boolean) : [];
        const coverUrl = form.elements.cover_url.value.trim();
        const skuPayload = rows.map((row, index) => {
          const name = row.querySelector('[data-sku="name"]').value.trim();
          const price = Number(row.querySelector('[data-sku="price"]').value);
          const market = row.querySelector('[data-sku="market"]').value;
          const stock = row.querySelector('[data-sku="stock"]').value;
          const warn = row.querySelector('[data-sku="warn"]').value;
          if (!name) throw new Error(`第 ${index + 1} 个规格缺少名称`);
          if (!Number.isFinite(price) || price < 0) throw new Error(`第 ${index + 1} 个规格售价不合法`);
          const id = row.dataset.skuId;
          return {
            ...(id ? { id: Number(id) } : {}),
            name,
            price_cents: Math.round(price * 100),
            market_price_cents: market === '' ? null : Math.round(Number(market) * 100),
            stock: Number.parseInt(stock, 10) || 0,
            stock_warn: Number.parseInt(warn, 10) || 0,
            status: row.querySelector('[data-sku="status"]').value,
            sort: index,
          };
        });
        const payload = {
          name: form.elements.name.value.trim(),
          category_id: Number(form.elements.category_id.value),
          subtitle: form.elements.subtitle.value.trim(),
          description: form.elements.description.value.trim(),
          cover_url: coverUrl,
          images: imageList.length ? imageList : (coverUrl ? [coverUrl] : []),
          status: form.elements.status.value,
          is_featured: form.elements.is_featured.checked,
          sort: Number.parseInt(form.elements.sort.value, 10) || 0,
          skus: skuPayload,
        };
        if (!payload.name) throw new Error('请填写商品名称');
        if (!payload.category_id) throw new Error('请选择商品分类');
        if (product) await api.put(`/admin/products/${product.id}`, payload);
        else await api.post('/admin/products', payload);
        toast(product ? '商品已更新' : '商品已创建', 'success');
        onSaved();
      } },
    ],
    onMount: ({ dialog }) => {
      const form = dialog.querySelector('#product-form');
      const tbody = dialog.querySelector('#sku-rows');
      const coverInput = form.elements.cover_url;
      const imagesArea = form.elements.images_text;
      dialog.querySelector('[data-cover-picker]').addEventListener('change', (event) => {
        if (event.target.value) coverInput.value = event.target.value;
        event.target.value = '';
      });
      dialog.querySelector('[data-image-picker]').addEventListener('change', (event) => {
        if (!event.target.value) return;
        const lines = imagesArea.value.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
        if (!lines.includes(event.target.value)) {
          lines.push(event.target.value);
          imagesArea.value = lines.join('\n');
        }
        event.target.value = '';
      });
      dialog.querySelector('[data-add-sku]').addEventListener('click', () => {
        tbody.insertAdjacentHTML('beforeend', skuRowHtml(null));
      });
      tbody.addEventListener('click', (event) => {
        const button = event.target.closest('[data-remove-sku]');
        if (!button) return;
        if (tbody.querySelectorAll('.sku-row').length <= 1) {
          toast('至少保留一个规格', 'warn');
          return;
        }
        button.closest('.sku-row').remove();
      });
    },
  });
}

export async function render(root, ctx) {
  await loadLookups();
  const query = {
    q: state.q,
    category: state.category,
    status: state.status,
    page: state.page,
    page_size: 10,
  };
  const data = await api.get('/admin/products', query);
  const categories = state.categories || [];
  const categoryOptions = categories.map((category) => `
    <option value="${category.id}" ${String(state.category) === String(category.id) ? 'selected' : ''}>${esc(category.name)}</option>
  `).join('');
  const rows = data.items.map((product) => `
    <tr data-testid="product-row-${product.id}">
      <td><span class="thumb thumb--sm"><img src="${esc(product.coverUrl)}" alt=""></span></td>
      <td>
        <button class="cell-link" type="button" data-edit="${product.id}">${esc(product.name)}</button>
        <small class="cell-sub">${esc(product.subtitle || '—')}</small>
      </td>
      <td>${esc(product.category.name)}</td>
      <td><strong>${priceRange(product)}</strong></td>
      <td>${product.totalStock}${product.totalStock === 0 ? ' ' + badge('售罄', 'muted') : ''}</td>
      <td>${statusBadgeForProduct(product.status)}</td>
      <td>${product.isFeatured ? badge('精选', 'gold') : '<span class="muted">—</span>'}</td>
      <td>${product.sort}</td>
      <td class="cell-actions">
        <button class="btn btn--ghost btn--xs" type="button" data-edit="${product.id}">编辑</button>
        <button class="btn btn--ghost btn--xs" type="button" data-toggle="${product.id}" data-status="${product.status}">
          ${product.status === 'on' ? '下架' : '上架'}
        </button>
      </td>
    </tr>
  `).join('');
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <form class="toolbar-left" data-filter-form>
          <div class="search-box">${icon('search', 16)}<input class="input input--search" name="q" value="${esc(state.q)}" placeholder="搜索商品名称 / 副标题"></div>
          <select class="select" name="category" aria-label="按分类筛选">
            <option value="">全部分类</option>${categoryOptions}
          </select>
          <select class="select" name="status" aria-label="按状态筛选">
            <option value="all" ${state.status === 'all' ? 'selected' : ''}>全部状态</option>
            <option value="on" ${state.status === 'on' ? 'selected' : ''}>已上架</option>
            <option value="off" ${state.status === 'off' ? 'selected' : ''}>已下架</option>
          </select>
          <button class="btn btn--ghost btn--sm" type="submit">筛选</button>
        </form>
        <div class="toolbar-right">
          <span class="muted">共 ${data.total} 个商品</span>
          <button class="btn btn--primary" type="button" data-add data-testid="add-product">${icon('plus', 16)} 新增商品</button>
        </div>
      </div>

      <section class="card">
        ${data.items.length ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>图片</th><th>商品</th><th>分类</th><th>售价</th><th>可售库存</th><th>状态</th><th>首页</th><th>排序</th><th>操作</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="pager">
          <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
          <span>第 ${data.page} / ${totalPages} 页</span>
          <button class="btn btn--ghost btn--sm" type="button" data-page="${data.page + 1}" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
        </div>` : emptyHtml('没有找到商品', '调整筛选条件，或新增一个商品')}
      </section>
    </div>
  `;

  const rerender = () => render(root, ctx);
  const form = root.querySelector('[data-filter-form]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.q = form.elements.q.value.trim();
    state.category = form.elements.category.value;
    state.status = form.elements.status.value;
    state.page = 1;
    rerender();
  });
  form.elements.category.addEventListener('change', () => {
    state.category = form.elements.category.value;
    state.page = 1;
    rerender();
  });
  form.elements.status.addEventListener('change', () => {
    state.status = form.elements.status.value;
    state.page = 1;
    rerender();
  });
  root.querySelector('[data-add]').addEventListener('click', () => openEditor(null, rerender));
  root.querySelectorAll('[data-edit]').forEach((node) => {
    node.addEventListener('click', () => {
      const product = data.items.find((item) => item.id === Number(node.dataset.edit));
      if (product) openEditor(product, rerender);
    });
  });
  root.querySelectorAll('[data-toggle]').forEach((node) => {
    node.addEventListener('click', async () => {
      const id = Number(node.dataset.toggle);
      const next = node.dataset.status === 'on' ? 'off' : 'on';
      const ok = await confirmDialog({
        title: next === 'off' ? '下架商品' : '上架商品',
        message: next === 'off' ? '下架后将立即从小程序商品列表消失，确定继续？' : '上架后小程序将立即可见，确定继续？',
        confirmText: next === 'off' ? '确认下架' : '确认上架',
        danger: next === 'off',
      });
      if (!ok) return;
      try {
        await api.patch(`/admin/products/${id}/status`, { status: next });
        toast(next === 'off' ? '商品已下架' : '商品已上架', 'success');
        rerender();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-page]').forEach((node) => {
    node.addEventListener('click', () => {
      const page = Number(node.dataset.page);
      if (page < 1 || page > totalPages) return;
      state.page = page;
      rerender();
    });
  });
}

function statusBadgeForProduct(status) {
  return status === 'on' ? badge('已上架', 'ok') : badge('已下架', 'muted');
}
