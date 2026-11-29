const api = require('../../utils/api');
const fmt = require('../../utils/format');

Page({
  data: {
    id: 0,
    product: null,
    loading: true,
    error: '',
    images: [],
    imageIndex: 0,
    currentSku: null,
    selectedSkuId: 0,
    showSpec: false,
    pendingAction: '',
    displayPrice: '¥0',
    displayMarket: '',
    specSummary: '请选择规格',
    soldOut: false,
    cartCount: 0,
    descParagraphs: [],
  },

  onLoad(options) {
    const id = Number(options.id);
    this.setData({ id });
    this.loadProduct();
  },

  onShow() {
    this.refreshCart();
  },

  async loadProduct() {
    this.setData({ loading: true, error: '' });
    try {
      const data = await api.get(`/products/${this.data.id}`);
      const product = data.product;
      const images = (product.images && product.images.length ? product.images : [product.coverUrl])
        .map(api.imageUrl);
      const availableSkus = (product.skus || []).filter((sku) => sku.status === 'on' && sku.stock > 0);
      const currentSku = availableSkus[0] || null;
      const soldOut = !availableSkus.length;
      const descParagraphs = String(product.description || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      this.setData({
        product,
        images,
        currentSku,
        selectedSkuId: currentSku ? currentSku.id : 0,
        soldOut,
        loading: false,
        displayPrice: fmt.money(currentSku ? currentSku.priceCents : product.priceCents),
        displayMarket: currentSku && currentSku.marketPriceCents ? fmt.money(currentSku.marketPriceCents) : '',
        specSummary: currentSku ? `已选：${currentSku.name}` : '请选择规格',
        descParagraphs,
      });
      wx.setNavigationBarTitle({ title: product.name });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '商品加载失败' });
    }
  },

  refreshCart() {
    api.getSummary()
      .then((data) => {
        const app = getApp();
        app.setCartCount(data.cartCount || 0);
        this.setData({ cartCount: data.cartCount || 0 });
      })
      .catch(() => {});
  },

  onImageChange(event) {
    this.setData({ imageIndex: event.detail.current });
  },

  onPreview(event) {
    const index = Number(event.currentTarget.dataset.index) || 0;
    const urls = this.data.images;
    if (!urls.length) return;
    wx.previewImage({ current: urls[index], urls });
  },

  onSpecRowTap() {
    this.setData({ pendingAction: '', showSpec: true });
  },

  onSpecClose() {
    this.setData({ showSpec: false, pendingAction: '' });
  },

  onAddTap() {
    if (this.data.soldOut) return;
    this.setData({ pendingAction: 'cart', showSpec: true });
  },

  onBuyTap() {
    if (this.data.soldOut) return;
    this.setData({ pendingAction: 'buy', showSpec: true });
  },

  onSpecConfirm(event) {
    const { sku, qty } = event.detail;
    const action = this.data.pendingAction;
    this.setData({
      showSpec: false,
      pendingAction: '',
      currentSku: sku,
      selectedSkuId: sku.id,
      displayPrice: fmt.money(sku.priceCents),
      displayMarket: sku.marketPriceCents ? fmt.money(sku.marketPriceCents) : '',
      specSummary: `已选：${sku.name}`,
    });
    if (action === 'cart') this.addToCart(sku, qty);
    if (action === 'buy') this.buyNow(sku, qty);
  },

  async addToCart(sku, qty) {
    try {
      const cart = await api.post('/api/cart', { sku_id: sku.id, qty });
      const app = getApp();
      app.setCartCount(cart.itemCount || 0);
      this.setData({ cartCount: cart.itemCount || 0 });
      wx.showToast({ title: '已加入购物车', icon: 'success' });
    } catch (error) {
      api.showError(error);
    }
  },

  buyNow(sku, qty) {
    wx.navigateTo({
      url: `/pages/checkout/checkout?source=buy_now&sku_id=${sku.id}&qty=${qty}`,
    });
  },

  onCartTap() {
    wx.switchTab({ url: '/pages/cart/cart' });
  },

  onContact() {
    wx.showModal({
      title: '联系茶顾问',
      content: '茶韵山林 · 0871-6888 6688\n演示小程序不发起真实通话，可在正式版接入客服能力。',
      showCancel: false,
      confirmText: '知道了',
    });
  },

  onRetry() {
    this.loadProduct();
  },
});
