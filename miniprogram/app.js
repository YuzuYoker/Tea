const api = require('./utils/api');

App({
  globalData: {
    cartCount: 0,
    selectedCategoryId: null,
    searchQuery: '',
    checkoutCartIds: [],
    selectedAddressId: null,
    backendReady: false,
    bootError: '',
  },

  onLaunch() {
    api.ensureSession()
      .then(() => this.refreshSummary())
      .catch((error) => {
        this.globalData.bootError = error.message || '无法连接后端服务';
      });
  },

  refreshSummary() {
    return api.get('/me/summary')
      .then((data) => {
        this.globalData.backendReady = true;
        this.globalData.bootError = '';
        this.globalData.cartCount = data.cartCount || 0;
        api.updateCartBadge(data.cartCount || 0);
        return data;
      })
      .catch((error) => {
        this.globalData.bootError = error.message || '无法连接后端服务';
        throw error;
      });
  },

  setCartCount(count) {
    this.globalData.cartCount = Number(count) || 0;
    api.updateCartBadge(this.globalData.cartCount);
  },
});
