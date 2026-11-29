const api = require('../../utils/api');
const fmt = require('../../utils/format');
const config = require('../../config');

function token() {
  return `co-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

Page({
  data: {
    source: 'cart',
    cartIds: [],
    buyNow: null,
    address: null,
    addresses: [],
    items: [],
    itemCount: 0,
    subtotalCents: 0,
    subtotalText: '¥0',
    freightCents: 0,
    freightText: '¥0',
    totalCents: 0,
    totalText: '¥0',
    canSubmit: false,
    remark: '',
    loading: true,
    submitting: false,
    error: '',
    paymentNotice: '',
    freightRule: '',
    clientToken: '',
  },

  onLoad(options) {
    const source = options.source === 'buy_now' ? 'buy_now' : 'cart';
    const app = getApp();
    let cartIds = [];
    let buyNow = null;
    if (source === 'buy_now') {
      buyNow = {
        skuId: Number(options.sku_id),
        qty: Math.max(1, Number(options.qty) || 1),
      };
    } else {
      cartIds = (app.globalData.checkoutCartIds || []).slice();
    }
    this.setData({
      source,
      cartIds,
      buyNow,
      clientToken: token(),
      freightRule: config.freightCents ? `满 ¥${config.freeShippingThresholdCents / 100} 包邮，未满 ¥${config.freightCents / 100}` : '',
    });
    this.bootstrap();
  },

  onShow() {
    const app = getApp();
    if (app.globalData.selectedAddressId) {
      const selected = app.globalData.selectedAddressId;
      app.globalData.selectedAddressId = null;
      this.loadAddresses(selected).then(() => this.preview()).catch(api.showError);
    }
  },

  async bootstrap() {
    this.setData({ loading: true, error: '' });
    try {
      if (this.data.source === 'cart' && !this.data.cartIds.length) {
        throw new Error('购物车中没有可结算的商品');
      }
      if (this.data.source === 'buy_now' && (!this.data.buyNow || !this.data.buyNow.skuId)) {
        throw new Error('商品信息不完整，请返回重试');
      }
      await this.loadAddresses();
      await this.preview();
    } catch (error) {
      this.setData({ loading: false, error: error.message || '结算信息加载失败' });
    }
  },

  async loadAddresses(preferredId) {
    const data = await api.get('/addresses');
    const addresses = data.items || [];
    let address = null;
    if (preferredId) address = addresses.find((item) => item.id === Number(preferredId)) || null;
    if (!address) address = addresses.find((item) => item.isDefault) || addresses[0] || null;
    this.setData({ addresses, address });
    return address;
  },

  selector() {
    if (this.data.source === 'cart') {
      return { source: 'cart', cart_item_ids: this.data.cartIds };
    }
    return {
      source: 'buy_now',
      items: [{ sku_id: this.data.buyNow.skuId, qty: this.data.buyNow.qty }],
    };
  },

  async preview() {
    try {
      const data = await api.post('/orders/preview', this.selector());
      const items = (data.items || []).map((item) => Object.assign({}, item, {
        cover: api.imageUrl(item.imageUrl),
        priceText: fmt.money(item.priceCents),
        subtotalText: fmt.money(item.subtotalCents),
      }));
      this.setData({
        items,
        itemCount: data.itemCount || 0,
        subtotalCents: data.subtotalCents || 0,
        subtotalText: fmt.money(data.subtotalCents || 0),
        freightCents: data.freightCents || 0,
        freightText: data.freightCents ? fmt.money(data.freightCents) : '包邮',
        totalCents: data.totalCents || 0,
        totalText: fmt.money(data.totalCents || 0),
        canSubmit: !!data.canSubmit,
        loading: false,
        error: '',
      });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '结算预览失败' });
    }
  },

  onAddressTap() {
    wx.navigateTo({ url: '/pages/address-list/address-list?select=1' });
  },

  onAddAddress() {
    wx.navigateTo({ url: '/pages/address-edit/address-edit?from=checkout' });
  },

  onRemarkInput(event) {
    this.setData({ remark: event.detail.value });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    if (!this.data.address) {
      wx.showModal({
        title: '还差收货地址',
        content: '先填写收货人、电话和详细地址，再提交订单。',
        confirmText: '去填写',
        success: (res) => {
          if (res.confirm) this.onAddAddress();
        },
      });
      return;
    }
    if (!this.data.canSubmit) {
      wx.showToast({ title: '有商品已失效，请返回刷新', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const result = await api.post('/orders', Object.assign(this.selector(), {
        address_id: this.data.address.id,
        remark: this.data.remark.trim(),
        client_token: this.data.clientToken,
      }));
      const app = getApp();
      app.refreshSummary().catch(() => {});
      wx.redirectTo({
        url: `/pages/order-detail/order-detail?id=${result.order.id}&new=1`,
      });
    } catch (error) {
      api.showError(error);
      this.setData({ submitting: false });
      if (error.code === 'OUT_OF_STOCK' || error.code === 'PRODUCT_UNAVAILABLE' || error.code === 'INVALID_STATE') {
        this.preview();
      }
    }
  },

  onRetry() {
    this.bootstrap();
  },

  onBackHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
