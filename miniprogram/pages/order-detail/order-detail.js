const api = require('../../utils/api');
const fmt = require('../../utils/format');

Page({
  data: {
    id: 0,
    isNew: false,
    order: null,
    items: [],
    timeline: [],
    shipment: null,
    aftersale: null,
    statusInfo: null,
    loading: true,
    error: '',
    subtotalText: '¥0',
    freightText: '¥0',
    totalText: '¥0',
    createdText: '',
    paidText: '',
    paymentModeText: '',
    canPay: false,
    canCancel: false,
    canConfirm: false,
    canAftersale: false,
    hasAction: false,
  },

  onLoad(options) {
    this.setData({
      id: Number(options.id),
      isNew: options.new === '1',
    });
  },

  onShow() {
    this.loadOrder();
  },

  async loadOrder() {
    this.setData({ loading: !this.data.order, error: '' });
    try {
      const data = await api.get(`/orders/${this.data.id}`);
      const order = data.order;
      const statusInfo = fmt.orderStatus[order.status] || { label: order.status, desc: '', tone: 'muted' };
      const items = (order.items || []).map((item, index) => Object.assign({}, item, {
        cover: api.imageUrl(item.imageUrl),
        priceText: fmt.money(item.unitPriceCents),
        subtotalText: fmt.money(item.subtotalCents),
        key: index,
      }));
      const timeline = (order.timeline || []).map((event) => Object.assign({}, event, {
        atText: fmt.dateTime(event.at),
        detailText: event.detail ? ` · ${event.detail}` : '',
      }));
      const aftersale = order.aftersale ? Object.assign({}, order.aftersale, {
        typeLabel: fmt.aftersaleType[order.aftersale.type] || order.aftersale.type,
        statusLabel: (fmt.aftersaleStatus[order.aftersale.status] || {}).label || order.aftersale.status,
        tone: (fmt.aftersaleStatus[order.aftersale.status] || {}).tone || 'muted',
        createdText: fmt.dateTime(order.aftersale.createdAt),
        handledText: order.aftersale.handledAt ? fmt.dateTime(order.aftersale.handledAt) : '',
      }) : null;
      const canPay = order.status === 'pending_payment';
      const canCancel = order.status === 'pending_payment';
      const canConfirm = order.status === 'shipped';
      const canAftersale = order.status === 'completed' && !order.aftersale;
      this.setData({
        order,
        items,
        timeline,
        shipment: order.shipment ? Object.assign({}, order.shipment, { createdText: fmt.dateTime(order.shipment.createdAt) }) : null,
        aftersale,
        statusInfo,
        loading: false,
        subtotalText: fmt.money(order.subtotalCents),
        freightText: order.freightCents ? fmt.money(order.freightCents) : '包邮',
        totalText: fmt.money(order.totalCents),
        createdText: fmt.dateTime(order.createdAt),
        paidText: order.paidAt ? fmt.dateTime(order.paidAt) : '',
        paymentModeText: order.paymentMode ? (fmt.paymentMode[order.paymentMode] || order.paymentMode) : '未支付',
        canPay,
        canCancel,
        canConfirm,
        canAftersale,
        hasAction: canPay || canCancel || canConfirm || canAftersale,
      });
      wx.setNavigationBarTitle({ title: `订单 ${order.orderNo.slice(-6)}` });
      if (this.data.isNew) {
        wx.showToast({
          title: canPay ? '下单成功，请完成演示支付' : '下单成功',
          icon: 'none',
          duration: 2600,
        });
        this.setData({ isNew: false });
      }
    } catch (error) {
      this.setData({ loading: false, error: error.message || '订单加载失败' });
    }
  },

  onPay() {
    wx.showModal({
      title: '演示支付',
      content: '本次操作仅将订单标记为已支付，不会调用微信支付，也不会产生任何真实扣款。',
      confirmText: '模拟支付',
      confirmColor: '#23402e',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.post(`/orders/${this.data.id}/pay`, { mode: 'demo' });
          wx.showToast({ title: '演示支付成功', icon: 'success' });
          this.loadOrder();
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onCancel() {
    wx.showActionSheet({
      itemList: ['不想要了', '信息填写错误', '其他原因'],
      success: async (res) => {
        const reasons = ['不想要了', '信息填写错误', '其他原因'];
        try {
          await api.post(`/orders/${this.data.id}/cancel`, { reason: reasons[res.tapIndex] });
          wx.showToast({ title: '订单已取消', icon: 'success' });
          this.loadOrder();
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onConfirm() {
    wx.showModal({
      title: '确认收货',
      content: '确认已经收到茶品吗？确认后订单将变为已完成，可在完成后申请售后。',
      confirmText: '确认收货',
      confirmColor: '#23402e',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.post(`/orders/${this.data.id}/confirm`, {});
          wx.showToast({ title: '已确认收货', icon: 'success' });
          this.loadOrder();
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onAftersale() {
    if (this.data.aftersale) {
      wx.showModal({
        title: '售后进度',
        content: `${this.data.aftersale.statusLabel}${this.data.aftersale.merchantReply ? '\n商家反馈：' + this.data.aftersale.merchantReply : '\n商家还未反馈'}`,
        showCancel: false,
        confirmText: '知道了',
      });
      return;
    }
    wx.navigateTo({ url: `/pages/aftersale/aftersale?order_id=${this.data.id}` });
  },

  onRetry() {
    this.loadOrder();
  },

  onGoOrders() {
    wx.navigateTo({ url: '/pages/orders/orders' });
  },
});
