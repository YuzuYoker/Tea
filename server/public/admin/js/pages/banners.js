import { api } from '../api.js';
import {
  esc,
  badge,
  toast,
  openDialog,
  confirmDialog,
  emptyHtml,
  icon,
} from '../ui.js';

export const meta = { title: '首页内容', subtitle: '轮播与入口，决定用户看到的第一眼' };

export async function render(root, ctx) {
  const [bannerData, productsData, categoriesData, assets] = await Promise.all([
    api.get('/admin/banners'),
    api.get('/products', { page_size: 100 }).catch(() => ({ items: [] })),
    api.get('/categories').catch(() => ({ items: [] })),
    api.get('/admin/assets').catch(() => ({ banners: [] })),
  ]);
  const banners = bannerData.items;
  const products = productsData.items || [];
  const categories = categoriesData.items || [];
  const images = assets.banners || [];

  const linkLabel = (banner) => {
    if (banner.linkType === 'product') {
      const product = products.find((item) => String(item.id) === String(banner.linkValue));
      return product ? `商品：${product.name}` : `商品 #${banner.linkValue}`;
    }
    if (banner.linkType === 'category') {
      if (String(banner.linkValue) === '0') return '分类：全部商品';
      const category = categories.find((item) => String(item.id) === String(banner.linkValue));
      return category ? `分类：${category.name}` : `分类 #${banner.linkValue}`;
    }
    if (banner.linkType === 'inquiry') return '跳转企业询价';
    return '无跳转';
  };

  const cards = banners.map((banner) => `
    <article class="banner-card" data-testid="banner-${banner.id}">
      <div class="banner-preview">
        <img src="${esc(banner.imageUrl)}" alt="${esc(banner.title)}">
        <span class="banner-sort">排序 ${banner.sort}</span>
      </div>
      <div class="banner-body">
        <div class="banner-title-row">
          <h3>${esc(banner.title)}</h3>
          ${banner.enabled ? badge('展示中', 'ok') : badge('已停用', 'muted')}
        </div>
        <p>${esc(banner.subtitle || '—')}</p>
        <small>${esc(linkLabel(banner))}</small>
        <div class="banner-actions">
          <button class="btn btn--ghost btn--xs" type="button" data-edit="${banner.id}">编辑</button>
          <button class="btn btn--ghost btn--xs" type="button" data-toggle="${banner.id}" data-enabled="${banner.enabled ? 1 : 0}">
            ${banner.enabled ? '停用' : '启用'}
          </button>
          <button class="btn btn--ghost btn--xs btn--danger-text" type="button" data-delete="${banner.id}">删除</button>
        </div>
      </div>
    </article>
  `).join('');

  root.innerHTML = `
    <div class="page-stack">
      <div class="toolbar card">
        <div class="toolbar-left">
          <p class="toolbar-note">轮播按排序值升序展示；停用后小程序首页立即隐藏。</p>
        </div>
        <div class="toolbar-right">
          <button class="btn btn--primary" type="button" data-add data-testid="add-banner">${icon('plus', 16)} 新增轮播</button>
        </div>
      </div>
      ${banners.length ? `<section class="banner-grid">${cards}</section>` : `<section class="card">${emptyHtml('还没有首页轮播', '新增一张轮播图，让首页更有茶山气息')}</section>`}
    </div>
  `;

  const rerender = () => render(root, ctx);
  root.querySelector('[data-add]').addEventListener('click', () => openEditor({
    banner: null,
    images,
    products,
    categories,
    onSaved: rerender,
  }));
  root.querySelectorAll('[data-edit]').forEach((node) => {
    node.addEventListener('click', () => {
      const banner = banners.find((item) => item.id === Number(node.dataset.edit));
      if (banner) openEditor({ banner, images, products, categories, onSaved: rerender });
    });
  });
  root.querySelectorAll('[data-toggle]').forEach((node) => {
    node.addEventListener('click', async () => {
      const banner = banners.find((item) => item.id === Number(node.dataset.toggle));
      if (!banner) return;
      const enabled = !banner.enabled;
      try {
        await api.put(`/admin/banners/${banner.id}`, { enabled });
        toast(enabled ? '轮播已启用' : '轮播已停用', 'success');
        rerender();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-delete]').forEach((node) => {
    node.addEventListener('click', async () => {
      const id = Number(node.dataset.delete);
      const ok = await confirmDialog({
        title: '删除轮播',
        message: '删除后无法恢复，确定移除这张轮播吗？',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.del(`/admin/banners/${id}`);
        toast('轮播已删除', 'success');
        rerender();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

function openEditor({ banner, images, products, categories, onSaved }) {
  const imageOptions = images.map((url) => `<option value="${esc(url)}">${esc(url.split('/').pop())}</option>`).join('');
  const currentImage = banner?.imageUrl || images[0] || '/static/images/banners/banner-hero.jpg';
  const linkType = banner?.linkType || 'none';
  const productOptions = products.map((product) => `
    <option value="${product.id}" ${String(banner?.linkValue) === String(product.id) ? 'selected' : ''}>${esc(product.name)}</option>
  `).join('');
  const categoryOptions = [
    `<option value="0" ${String(banner?.linkValue) === '0' ? 'selected' : ''}>全部商品（不筛选分类）</option>`,
    ...categories.map((category) => `
    <option value="${category.id}" ${String(banner?.linkValue) === String(category.id) ? 'selected' : ''}>${esc(category.name)}</option>
  `),
  ].join('');
  const content = `
    <form id="banner-form" class="form-stack">
      <div class="form-grid form-grid--2">
        <label class="field field--wide">
          <span>标题 *</span>
          <input class="input" name="title" value="${esc(banner?.title || '')}" maxlength="40" required>
        </label>
        <label class="field field--wide">
          <span>副标题</span>
          <input class="input" name="subtitle" value="${esc(banner?.subtitle || '')}" maxlength="80">
        </label>
        <label class="field field--wide">
          <span>图片路径 *</span>
          <div class="input-row">
            <input class="input" name="image_url" value="${esc(currentImage)}" required>
            <select class="select" data-image-picker aria-label="选择轮播素材">
              <option value="">选择素材</option>${imageOptions}
            </select>
          </div>
        </label>
        <div class="field field--wide">
          <span>预览</span>
          <div class="banner-edit-preview"><img src="${esc(currentImage)}" alt="" data-preview></div>
        </div>
        <label class="field">
          <span>跳转类型</span>
          <select class="select" name="link_type">
            <option value="none" ${linkType === 'none' ? 'selected' : ''}>无跳转</option>
            <option value="product" ${linkType === 'product' ? 'selected' : ''}>商品详情</option>
            <option value="category" ${linkType === 'category' ? 'selected' : ''}>商品分类</option>
            <option value="inquiry" ${linkType === 'inquiry' ? 'selected' : ''}>企业询价</option>
          </select>
        </label>
        <label class="field" data-target-field>
          <span>跳转目标</span>
          <select class="select" name="link_value">
            <option value="">请选择</option>
            <optgroup label="商品">${productOptions}</optgroup>
            <optgroup label="分类">${categoryOptions}</optgroup>
          </select>
        </label>
        <label class="field">
          <span>排序</span>
          <input class="input" name="sort" type="number" min="0" step="1" value="${banner?.sort ?? 0}">
        </label>
        <label class="check-row">
          <input type="checkbox" name="enabled" ${banner?.enabled !== false ? 'checked' : ''}>
          <span>在小程序首页展示</span>
        </label>
      </div>
    </form>
  `;
  openDialog({
    title: banner ? '编辑轮播' : '新增轮播',
    subtitle: '建议使用 1500 × 700 的图片，文案保持简短',
    content,
    size: 'lg',
    dataTestId: 'banner-editor',
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: '保存轮播', kind: 'primary', testid: 'save-banner', onClick: async ({ dialog }) => {
        const form = dialog.querySelector('#banner-form');
        const linkTypeValue = form.elements.link_type.value;
        const linkValue = form.elements.link_value.value;
        if ((linkTypeValue === 'product' || linkTypeValue === 'category') && !linkValue) {
          throw new Error('请选择跳转目标');
        }
        const payload = {
          title: form.elements.title.value.trim(),
          subtitle: form.elements.subtitle.value.trim(),
          image_url: form.elements.image_url.value.trim(),
          link_type: linkTypeValue,
          link_value: linkTypeValue === 'product' || linkTypeValue === 'category' ? linkValue : null,
          sort: Number.parseInt(form.elements.sort.value, 10) || 0,
          enabled: form.elements.enabled.checked,
        };
        if (banner) await api.put(`/admin/banners/${banner.id}`, payload);
        else await api.post('/admin/banners', payload);
        toast(banner ? '轮播已更新' : '轮播已创建', 'success');
        onSaved();
      } },
    ],
    onMount: ({ dialog }) => {
      const form = dialog.querySelector('#banner-form');
      const imageInput = form.elements.image_url;
      const preview = dialog.querySelector('[data-preview]');
      const targetField = dialog.querySelector('[data-target-field]');
      const syncTarget = () => {
        const type = form.elements.link_type.value;
        targetField.hidden = type !== 'product' && type !== 'category';
      };
      syncTarget();
      form.elements.link_type.addEventListener('change', syncTarget);
      dialog.querySelector('[data-image-picker]').addEventListener('change', (event) => {
        if (!event.target.value) return;
        imageInput.value = event.target.value;
        preview.src = event.target.value;
        event.target.value = '';
      });
      imageInput.addEventListener('input', () => {
        if (imageInput.value) preview.src = imageInput.value;
      });
    },
  });
}
