const api = require('../../utils/api');
const fmt = require('../../utils/format');

const TYPES = [
  { key: 'refund', label: '仅退款' },
  { key: 'return', label: '退货退款' },
  { key: 'exchange', label: '换货' },
  { key: 'other', label: '其他' },
];

Page({
  data: {
    orderId: 0,
    order: null,
    items: [],
    existing: null,
    eligible: false,
    ineligibleText: '',
    loading: true,
    error: '',
    types: TYPES,
    type: 'refund',
    reason: '',
    description: '',
    submitting: false,
    totalText: '¥0',
  },

  onLoad(options) {
    this.setData({ orderId: Number(options.order_id) });
  },

  onShow() {
    this.loadOrder();
  },

  async loadOrder() {
    if (!this.data.orderId) {
      this.setData({ loading: false, error: '缺少订单信息' });
      return;
    }
    this.setData({ loading: !this.data.order, error: '' });
    try {
      const data = await api.get(`/orders/${this.data.orderId}`);
      const order = data.order;
      const existing = order.aftersale ? Object.assign({}, order.aftersale, {
        typeLabel: fmt.aftersaleType[order.aftersale.type] || order.aftersale.type,
        statusLabel: (fmt.aftersaleStatus[order.aftersale.status] || {}).label || order.aftersale.status,
        tone: (fmt.aftersaleStatus[order.aftersale.status] || {}).tone || 'muted',
        createdText: fmt.dateTime(order.aftersale.createdAt),
        handledText: order.aftersale.handledAt ? fmt.dateTime(order.aftersale.handledAt) : '',
      }) : null;
      const eligible = ['pending_shipment', 'shipped', 'completed'].includes(order.status)
        && order.paymentStatus === 'paid'
        && !existing;
      let ineligibleText = '';
      if (existing) ineligibleText = '该订单已提交过售后，每单仅可提交一条。';
      else if (order.paymentStatus !== 'paid') ineligibleText = '仅已付款订单可以申请售后。';
      else if (!['pending_shipment', 'shipped', 'completed'].includes(order.status)) ineligibleText = '当前订单状态不支持申请售后。';
      const items = (order.items || []).map((item, index) => Object.assign({}, item, {
        cover: api.imageUrl(item.imageUrl),
        key: index,
      }));
      this.setData({
        order,
        items,
        existing,
        eligible,
        ineligibleText,
        loading: false,
        totalText: fmt.money(order.totalCents),
      });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '订单加载失败' });
    }
  },

  onTypeTap(event) {
    this.setData({ type: event.currentTarget.dataset.key });
  },

  onReasonInput(event) {
    this.setData({ reason: event.detail.value });
  },

  onDescInput(event) {
    this.setData({ description: event.detail.value });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    if (!this.data.eligible) {
      wx.showToast({ title: this.data.ineligibleText || '当前不可申请售后', icon: 'none' });
      return;
    }
    const reason = this.data.reason.trim();
    if (reason.length < 2) {
      wx.showToast({ title: '请填写售后原因', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      await api.post(`/orders/${this.data.orderId}/aftersale`, {
        type: this.data.type,
        reason,
        description: this.data.description.trim(),
      });
      wx.showToast({ title: '售后已提交', icon: 'success' });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
    } catch (error) {
      api.showError(error);
      this.setData({ submitting: false });
    }
  },

  onRetry() {
    this.loadOrder();
  },

  onBackOrder() {
    wx.navigateBack({ delta: 1 });
  },
});
