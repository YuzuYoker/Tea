const api = require('../../utils/api');

const SHORTCUTS = [
  { key: 'pending_payment', label: '待付款', mark: '付' },
  { key: 'pending_shipment', label: '待发货', mark: '发' },
  { key: 'shipped', label: '已发货', mark: '运' },
  { key: 'completed', label: '已完成', mark: '成' },
];

Page({
  data: {
    loading: true,
    error: '',
    user: null,
    initial: '茶',
    linkedEnterprises: [],
    counts: {},
    cartCount: 0,
    shortcuts: SHORTCUTS.map((item) => Object.assign({}, item, { count: 0 })),
    editing: false,
    saving: false,
    editForm: { nickname: '', phone: '' },
  },

  onShow() {
    this.loadProfile();
  },

  async loadProfile() {
    this.setData({ loading: !this.data.user, error: '' });
    try {
      const data = await api.get('/me');
      const app = getApp();
      const summary = data.summary || {};
      app.setCartCount(summary.cartCount || 0);
      const counts = summary.counts || {};
      this.setData({
        user: data.user,
        initial: (data.user.nickname || '茶').slice(0, 1),
        linkedEnterprises: (data.linkedEnterprises || []).map((item) => Object.assign({}, item, {
          subtitle: `${item.contactName}${item.title ? ' · ' + item.title : ''} · ${item.phone}`,
        })),
        counts,
        cartCount: summary.cartCount || 0,
        shortcuts: SHORTCUTS.map((item) => Object.assign({}, item, { count: counts[item.key] || 0 })),
        loading: false,
        error: '',
      });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '个人资料加载失败' });
    }
  },

  startEdit() {
    const user = this.data.user;
    if (!user) return;
    this.setData({
      editing: true,
      editForm: { nickname: user.nickname || '', phone: user.phone || '' },
    });
  },

  cancelEdit() {
    this.setData({ editing: false });
  },

  onNicknameInput(event) {
    this.setData({ 'editForm.nickname': event.detail.value });
  },

  onPhoneInput(event) {
    this.setData({ 'editForm.phone': event.detail.value });
  },

  async saveProfile() {
    if (this.data.saving) return;
    const nickname = this.data.editForm.nickname.trim();
    const phone = this.data.editForm.phone.trim();
    if (!nickname) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' });
      return;
    }
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '手机号格式不正确', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    try {
      const data = await api.put('/me', { nickname, phone });
      this.setData({
        user: data.user,
        initial: (data.user.nickname || '茶').slice(0, 1),
        editing: false,
        saving: false,
      });
      wx.showToast({ title: '资料已保存', icon: 'success' });
    } catch (error) {
      api.showError(error);
      this.setData({ saving: false });
    }
  },

  onShortcutTap(event) {
    const status = event.currentTarget.dataset.status;
    wx.navigateTo({ url: `/pages/orders/orders?status=${status}` });
  },

  onAllOrders() {
    wx.navigateTo({ url: '/pages/orders/orders' });
  },

  onAddress() {
    wx.navigateTo({ url: '/pages/address-list/address-list' });
  },

  onInquiry() {
    wx.navigateTo({ url: '/pages/inquiry/inquiry' });
  },

  onMyInquiries() {
    wx.navigateTo({ url: '/pages/inquiries/inquiries' });
  },

  onEnterpriseTap() {
    wx.navigateTo({ url: '/pages/inquiries/inquiries' });
  },

  onContact() {
    wx.showModal({
      title: '联系茶顾问',
      content: '茶韵山林 · 0871-6888 6688\n服务时间 09:00–21:00\n演示版不发起真实通话。',
      showCancel: false,
      confirmText: '知道了',
    });
  },

  onAbout() {
    wx.showModal({
      title: '关于茶韵山林',
      content: '茶韵山林专营云南古树茶，集生产、销售于一体。\n“客来茶当酒，韵满山林古树茶。”\n本小程序为交付演示版本，商品图与数据均为演示内容。',
      showCancel: false,
      confirmText: '知道了',
    });
  },

  onDemoInfo() {
    wx.showModal({
      title: '演示访客身份',
      content: '当前使用设备访客会话，不是微信授权登录，也没有 openid。\n\n· 数据保存在本机 SQLite，刷新或重启后仍在；\n· 清除小程序缓存或换设备会生成新的访客；\n· 正式版需接入 wx.login + code2Session 与手机号验证。\n\n清除身份会生成一个新访客，当前访客的订单仍保留在后台。',
      cancelText: '保留身份',
      confirmText: '清除身份',
      confirmColor: '#b34332',
      success: (res) => {
        if (res.confirm) {
          wx.showModal({
            title: '再次确认',
            content: '清除后当前设备会生成新的访客身份，原访客的购物车与订单不会再显示。确定继续？',
            confirmText: '确定清除',
            confirmColor: '#b34332',
            success: (second) => {
              if (second.confirm) api.resetIdentity();
            },
          });
        }
      },
    });
  },

  onRetry() {
    this.loadProfile();
  },

  onGoShopping() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
