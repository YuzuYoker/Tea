const api = require('../../utils/api');
const fmt = require('../../utils/format');

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending_payment', label: '待付款' },
  { key: 'pending_shipment', label: '待发货' },
  { key: 'shipped', label: '已发货' },
  { key: 'completed', label: '已完成' },
  { key: 'cancelled', label: '已取消' },
];

function decorate(order) {
  const info = fmt.orderStatus[order.status] || { label: order.status, tone: 'muted' };
  const items = (order.items || []).map((item, index) => Object.assign({}, item, {
    cover: api.imageUrl(item.imageUrl),
    key: index,
  }));
  return Object.assign({}, order, {
    statusLabel: info.label,
    statusTone: info.tone,
    statusDesc: info.desc,
    totalText: fmt.money(order.totalCents),
    createdText: fmt.dateTime(order.createdAt),
    items,
    aftersaleLabel: order.aftersaleStatus ? (fmt.aftersaleStatus[order.aftersaleStatus] || {}).label : '',
    thumbText: items.length > 1 ? `等 ${order.itemCount} 件` : `${order.itemCount} 件`,
  });
}

Page({
  data: {
    tabs: TABS.map((tab) => Object.assign({}, tab, { count: 0 })),
    status: 'all',
    orders: [],
    counts: {},
    page: 1,
    pageSize: 10,
    total: 0,
    loading: true,
    loadingMore: false,
    error: '',
    hasMore: false,
  },

  onLoad(options) {
    const status = TABS.some((tab) => tab.key === options.status) ? options.status : 'all';
    this.setData({ status });
  },

  onShow() {
    this.loadSummary();
    this.loadOrders(true);
  },

  onPullDownRefresh() {
    Promise.all([this.loadSummary(), this.loadOrders(true)])
      .then(() => wx.stopPullDownRefresh(), () => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loadingMore && !this.data.loading) {
      this.loadOrders(false);
    }
  },

  async loadSummary() {
    try {
      const data = await api.get('/me/summary');
      const app = getApp();
      app.setCartCount(data.cartCount || 0);
      const counts = data.counts || {};
      this.setData({
        counts,
        tabs: TABS.map((tab) => Object.assign({}, tab, {
          count: tab.key === 'all'
            ? Object.keys(counts).reduce((sum, key) => sum + (counts[key] || 0), 0)
            : (counts[tab.key] || 0),
        })),
      });
    } catch (error) {
      // summary is non-critical
    }
  },

  async loadOrders(reset) {
    if (reset) this.setData({ loading: true, error: '', page: 1 });
    else this.setData({ loadingMore: true });
    const page = reset ? 1 : this.data.page + 1;
    try {
      const data = await api.get('/orders', {
        status: this.data.status,
        page,
        page_size: this.data.pageSize,
      });
      const mapped = (data.items || []).map(decorate);
      const orders = reset ? mapped : this.data.orders.concat(mapped);
      this.setData({
        orders,
        total: data.total || 0,
        page,
        loading: false,
        loadingMore: false,
        hasMore: orders.length < (data.total || 0),
      });
    } catch (error) {
      this.setData({
        loading: false,
        loadingMore: false,
        error: error.message || '订单加载失败',
      });
    }
  },

  onTabTap(event) {
    const status = event.currentTarget.dataset.key;
    if (status === this.data.status) return;
    this.setData({ status });
    this.loadOrders(true);
  },

  onOrderTap(event) {
    wx.navigateTo({ url: `/pages/order-detail/order-detail?id=${event.currentTarget.dataset.id}` });
  },

  onAction(event) {
    const id = Number(event.currentTarget.dataset.id);
    const action = event.currentTarget.dataset.action;
    const order = this.data.orders.find((item) => item.id === id);
    if (!order) return;
    if (action === 'detail') {
      this.onOrderTap(event);
      return;
    }
    if (action === 'pay') this.payOrder(order);
    if (action === 'cancel') this.cancelOrder(order);
    if (action === 'confirm') this.confirmOrder(order);
    if (action === 'aftersale') {
      wx.navigateTo({ url: `/pages/aftersale/aftersale?order_id=${order.id}` });
    }
  },

  payOrder(order) {
    wx.showModal({
      title: '演示支付',
      content: '本次操作仅将订单标记为已支付，不会调用微信支付，也不会产生任何真实扣款。',
      confirmText: '模拟支付',
      confirmColor: '#23402e',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.post(`/orders/${order.id}/pay`, { mode: 'demo' });
          wx.showToast({ title: '演示支付成功', icon: 'success' });
          this.loadSummary();
          this.loadOrders(true);
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  cancelOrder(order) {
    wx.showActionSheet({
      itemList: ['不想要了', '信息填写错误', '其他原因'],
      success: async (res) => {
        const reasons = ['不想要了', '信息填写错误', '其他原因'];
        try {
          await api.post(`/orders/${order.id}/cancel`, { reason: reasons[res.tapIndex] });
          wx.showToast({ title: '订单已取消', icon: 'success' });
          this.loadSummary();
          this.loadOrders(true);
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  confirmOrder(order) {
    wx.showModal({
      title: '确认收货',
      content: '确认已经收到茶品吗？确认后订单将变为已完成。',
      confirmText: '确认收货',
      confirmColor: '#23402e',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.post(`/orders/${order.id}/confirm`, {});
          wx.showToast({ title: '已确认收货', icon: 'success' });
          this.loadSummary();
          this.loadOrders(true);
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onRetry() {
    this.loadOrders(true);
  },

  onGoShopping() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
