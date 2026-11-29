const api = require('../../utils/api');
const fmt = require('../../utils/format');

function decorate(cart, previousChecked) {
  const items = (cart.items || []).map((item) => {
    const wasChecked = previousChecked && previousChecked[item.id];
    return Object.assign({}, item, {
      cover: api.imageUrl(item.imageUrl),
      priceText: fmt.money(item.priceCents),
      subtotalText: fmt.money(item.subtotalCents),
      checked: item.available && (wasChecked === undefined ? true : !!wasChecked),
    });
  });
  return items;
}

function summaryOf(items) {
  const valid = items.filter((item) => item.available);
  const checked = valid.filter((item) => item.checked);
  const subtotalCents = checked.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  return {
    items,
    checkedCount: checked.length,
    checkedQty: checked.reduce((sum, item) => sum + item.qty, 0),
    subtotalCents,
    subtotalText: fmt.money(subtotalCents),
    allChecked: valid.length > 0 && checked.length === valid.length,
    hasInvalid: items.some((item) => !item.available),
    checkoutLabel: checked.length ? `去结算(${checked.length})` : '去结算',
  };
}

Page({
  data: {
    items: [],
    loading: true,
    error: '',
    checkedCount: 0,
    checkedQty: 0,
    subtotalCents: 0,
    subtotalText: '¥0',
    allChecked: false,
    hasInvalid: false,
    checkoutLabel: '去结算',
    cartCount: 0,
  },

  onShow() {
    this.loadCart();
  },

  onPullDownRefresh() {
    this.loadCart(true);
  },

  async loadCart(fromPull) {
    if (!this.data.items.length) this.setData({ loading: true, error: '' });
    try {
      const cart = await api.get('/cart');
      this.applyCart(cart);
    } catch (error) {
      this.setData({ loading: false, error: error.message || '购物车加载失败' });
    } finally {
      if (fromPull) wx.stopPullDownRefresh();
    }
  },

  applyCart(cart) {
    const previous = {};
    this.data.items.forEach((item) => {
      previous[item.id] = item.checked;
    });
    const items = decorate(cart, previous);
    const summary = summaryOf(items);
    const app = getApp();
    app.setCartCount(cart.itemCount || 0);
    this.setData(Object.assign(summary, {
      loading: false,
      error: '',
      cartCount: cart.itemCount || 0,
    }));
  },

  toggleItem(event) {
    const id = Number(event.currentTarget.dataset.id);
    const items = this.data.items.map((item) => {
      if (item.id !== id || !item.available) return item;
      return Object.assign({}, item, { checked: !item.checked });
    });
    this.setData(summaryOf(items));
  },

  toggleAll() {
    const next = !this.data.allChecked;
    const items = this.data.items.map((item) => (
      item.available ? Object.assign({}, item, { checked: next }) : item
    ));
    this.setData(summaryOf(items));
  },

  async changeQty(event) {
    const id = Number(event.currentTarget.dataset.id);
    const delta = Number(event.currentTarget.dataset.delta);
    const item = this.data.items.find((entry) => entry.id === id);
    if (!item || !item.available) return;
    const nextQty = Math.max(1, Math.min(Math.min(99, item.stock), item.qty + delta));
    if (nextQty === item.qty) {
      if (delta > 0) wx.showToast({ title: '已达到可购上限', icon: 'none' });
      return;
    }
    try {
      const cart = await api.patch(`/cart/${id}`, { qty: nextQty });
      this.applyCart(cart);
    } catch (error) {
      api.showError(error);
    }
  },

  deleteItem(event) {
    const id = Number(event.currentTarget.dataset.id);
    const item = this.data.items.find((entry) => entry.id === id);
    if (!item) return;
    wx.showModal({
      title: '移出购物车',
      content: `确定移出「${item.productName} · ${item.skuName}」吗？`,
      confirmText: '移出',
      confirmColor: '#b34332',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const cart = await api.del(`/cart/${id}`);
          this.applyCart(cart);
          wx.showToast({ title: '已移出', icon: 'success' });
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onCheckout() {
    const ids = this.data.items.filter((item) => item.available && item.checked).map((item) => item.id);
    if (!ids.length) {
      wx.showToast({ title: '请先选择要结算的茶品', icon: 'none' });
      return;
    }
    const app = getApp();
    app.globalData.checkoutCartIds = ids;
    wx.navigateTo({ url: '/pages/checkout/checkout?source=cart' });
  },

  onShopping() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  onRetry() {
    this.loadCart();
  },
});
