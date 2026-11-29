const api = require('../../utils/api');
const fmt = require('../../utils/format');

Page({
  data: {
    categories: [],
    activeCategoryId: 0,
    activeCategoryName: '全部茶品',
    q: '',
    searchValue: '',
    sort: 'default',
    priceAsc: true,
    products: [],
    total: 0,
    page: 1,
    pageSize: 10,
    loading: true,
    loadingMore: false,
    error: '',
    bodyHeight: 600,
    scrollTop: 0,
    captionSub: '一山一味，慢慢挑',
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const rpx = info.windowWidth / 750;
    this.setData({
      bodyHeight: Math.max(320, info.windowHeight - 196 * rpx),
    });
    this.init();
  },

  onShow() {
    const app = getApp();
    let changed = false;
    if (app.globalData.selectedCategoryId !== null && app.globalData.selectedCategoryId !== undefined) {
      this.setData({ activeCategoryId: Number(app.globalData.selectedCategoryId) || 0 });
      app.globalData.selectedCategoryId = null;
      if (!app.globalData.searchQuery) this.setData({ q: '', searchValue: '' });
      changed = true;
    }
    if (app.globalData.searchQuery) {
      this.setData({ q: app.globalData.searchQuery, searchValue: app.globalData.searchQuery });
      app.globalData.searchQuery = '';
      changed = true;
    }
    if (changed) {
      this.loadProducts(true);
    } else if (!this.data.categories.length && !this._initializing) {
      this.init();
    }
    api.getSummary()
      .then((data) => {
        app.setCartCount(data.cartCount || 0);
      })
      .catch(() => {});
  },

  async init() {
    if (this._initializing) return;
    this._initializing = true;
    try {
      await this.loadCategories();
      await this.loadProducts(true);
    } finally {
      this._initializing = false;
    }
  },

  async loadCategories() {
    try {
      const data = await api.get('/categories');
      const categories = (data.items || []).map((item) => Object.assign({}, item, {
        iconUrl: api.imageUrl(item.iconUrl),
      }));
      const active = categories.find((item) => item.id === this.data.activeCategoryId);
      this.setData({
        categories,
        activeCategoryName: active ? active.name : '全部茶品',
        captionSub: this.data.q ? '搜索「' + this.data.q + '」' : '一山一味，慢慢挑',
      });
    } catch (error) {
      this.setData({ error: error.message || '分类加载失败' });
    }
  },

  async loadProducts(reset) {
    if (reset) {
      this.setData({ loading: true, error: '', page: 1, scrollTop: 0 });
    } else {
      this.setData({ loadingMore: true });
    }
    const page = reset ? 1 : this.data.page + 1;
    try {
      const data = await api.get('/products', {
        category: this.data.activeCategoryId || '',
        q: this.data.q,
        sort: this.data.sort,
        page,
        page_size: this.data.pageSize,
      });
      const mapped = (data.items || []).map((item) => Object.assign({}, item, {
        cover: api.imageUrl(item.coverUrl),
        priceText: fmt.priceRange(item),
        soldOut: item.available === false,
      }));
      const categories = this.data.categories;
      const active = categories.find((item) => item.id === this.data.activeCategoryId);
      this.setData({
        products: reset ? mapped : this.data.products.concat(mapped),
        total: data.total || 0,
        page,
        loading: false,
        loadingMore: false,
        activeCategoryName: active ? active.name : '全部茶品',
        captionSub: this.data.q ? '搜索「' + this.data.q + '」' : '一山一味，慢慢挑',
      });
    } catch (error) {
      this.setData({
        loading: false,
        loadingMore: false,
        error: error.message || '商品加载失败',
      });
    }
  },

  onCategoryTap(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (id === this.data.activeCategoryId) return;
    const active = this.data.categories.find((item) => item.id === id);
    this.setData({
      activeCategoryId: id,
      activeCategoryName: active ? active.name : '全部茶品',
    });
    this.loadProducts(true);
  },

  onSortTap(event) {
    const value = event.currentTarget.dataset.sort;
    if (value === 'price') {
      const nextAsc = this.data.sort.indexOf('price') === 0 ? !this.data.priceAsc : true;
      this.setData({ priceAsc: nextAsc, sort: nextAsc ? 'price_asc' : 'price_desc' });
    } else if (this.data.sort === value) {
      return;
    } else {
      this.setData({ sort: value });
    }
    this.loadProducts(true);
  },

  onSearchInput(event) {
    this.setData({ searchValue: event.detail.value });
  },

  onSearchConfirm() {
    const q = this.data.searchValue.trim();
    this.setData({ q });
    this.loadProducts(true);
  },

  onClearSearch() {
    this.setData({ q: '', searchValue: '' });
    this.loadProducts(true);
  },

  onLoadMore() {
    if (this.data.loading || this.data.loadingMore) return;
    if (this.data.products.length >= this.data.total) return;
    this.loadProducts(false);
  },

  onProductTap(event) {
    wx.navigateTo({ url: `/pages/product/product?id=${event.currentTarget.dataset.id}` });
  },

  onRetry() {
    this.init();
  },

  onGoHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
