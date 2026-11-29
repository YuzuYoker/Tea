const api = require('../../utils/api');

Page({
  data: {
    loading: true,
    error: '',
    banners: [],
    categories: [],
    featured: [],
    bannerIndex: 0,
    searchValue: '',
    cartCount: 0,
    slogan: '客来茶当酒，韵满山林古树茶',
  },

  onLoad() {
    this.loadData();
  },

  onShow() {
    this.refreshSummary();
  },

  onPullDownRefresh() {
    this.loadData(true);
  },

  async loadData(fromPull) {
    if (!this.data.banners.length) this.setData({ loading: true, error: '' });
    try {
      const [banners, categories, products] = await Promise.all([
        api.get('/banners'),
        api.get('/categories'),
        api.get('/products', { featured: 1, page_size: 6 }),
      ]);
      this.setData({
        banners: (banners.items || []).map((item) => Object.assign({}, item, {
          imageUrl: api.imageUrl(item.imageUrl),
        })),
        categories: (categories.items || []).map((item) => Object.assign({}, item, {
          iconUrl: api.imageUrl(item.iconUrl),
        })),
        featured: products.items || [],
        loading: false,
        error: '',
      });
      const app = getApp();
      app.globalData.backendReady = true;
      app.globalData.bootError = '';
    } catch (error) {
      this.setData({
        loading: false,
        error: error.message || '加载失败，请稍后重试',
      });
    } finally {
      if (fromPull) wx.stopPullDownRefresh();
    }
  },

  refreshSummary() {
    api.getSummary()
      .then((data) => {
        const app = getApp();
        app.setCartCount(data.cartCount || 0);
        this.setData({ cartCount: data.cartCount || 0 });
      })
      .catch(() => {});
  },

  onSearchInput(event) {
    this.setData({ searchValue: event.detail.value });
  },

  onSearch() {
    const app = getApp();
    app.globalData.searchQuery = this.data.searchValue.trim();
    app.globalData.selectedCategoryId = 0;
    wx.switchTab({ url: '/pages/category/category' });
  },

  onBannerChange(event) {
    this.setData({ bannerIndex: event.detail.current });
  },

  onBannerTap(event) {
    const banner = this.data.banners[Number(event.currentTarget.dataset.index)];
    if (!banner) return;
    const hasTarget = banner.linkValue !== null
      && banner.linkValue !== undefined
      && String(banner.linkValue) !== '';
    if (banner.linkType === 'product' && hasTarget) {
      wx.navigateTo({ url: `/pages/product/product?id=${banner.linkValue}` });
    } else if (banner.linkType === 'category' && hasTarget) {
      // linkValue 0 表示“全部商品”，分类页据此展示全部商品
      const app = getApp();
      app.globalData.selectedCategoryId = Number(banner.linkValue);
      app.globalData.searchQuery = '';
      wx.switchTab({ url: '/pages/category/category' });
    } else if (banner.linkType === 'inquiry') {
      wx.navigateTo({ url: '/pages/inquiry/inquiry' });
    }
  },

  onCategoryTap(event) {
    const app = getApp();
    app.globalData.selectedCategoryId = Number(event.currentTarget.dataset.id);
    app.globalData.searchQuery = '';
    wx.switchTab({ url: '/pages/category/category' });
  },

  onAllProducts() {
    const app = getApp();
    app.globalData.selectedCategoryId = 0;
    app.globalData.searchQuery = '';
    wx.switchTab({ url: '/pages/category/category' });
  },

  onEnterpriseTap() {
    wx.navigateTo({ url: '/pages/inquiry/inquiry' });
  },

  onUserTap() {
    wx.switchTab({ url: '/pages/user/user' });
  },

  onCartTap() {
    wx.switchTab({ url: '/pages/cart/cart' });
  },

  onRetry() {
    this.loadData();
  },
});
