const api = require('../../utils/api');

Page({
  data: {
    items: [],
    loading: true,
    error: '',
    selectMode: false,
  },

  onLoad(options) {
    this.setData({ selectMode: options.select === '1' });
  },

  onShow() {
    if (!this.data.selectMode) {
      const app = getApp();
      app.globalData.selectedAddressId = null;
    }
    this.loadAddresses();
  },

  async loadAddresses() {
    this.setData({ loading: !this.data.items.length, error: '' });
    try {
      const data = await api.get('/addresses');
      this.setData({ items: data.items || [], loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '地址加载失败' });
    }
  },

  onAddressTap(event) {
    if (!this.data.selectMode) return;
    const id = Number(event.currentTarget.dataset.id);
    const app = getApp();
    app.globalData.selectedAddressId = id;
    wx.navigateBack({ delta: 1 });
  },

  onEdit(event) {
    const id = Number(event.currentTarget.dataset.id);
    wx.navigateTo({ url: `/pages/address-edit/address-edit?id=${id}` });
  },

  onAdd() {
    wx.navigateTo({ url: '/pages/address-edit/address-edit' });
  },

  onSetDefault(event) {
    const id = Number(event.currentTarget.dataset.id);
    api.patch(`/addresses/${id}/default`, {})
      .then(() => {
        wx.showToast({ title: '已设为默认', icon: 'success' });
        this.loadAddresses();
      })
      .catch(api.showError);
  },

  onDelete(event) {
    const id = Number(event.currentTarget.dataset.id);
    const item = this.data.items.find((address) => address.id === id);
    if (!item) return;
    wx.showModal({
      title: '删除地址',
      content: `确定删除「${item.receiver} · ${item.full}」吗？`,
      confirmText: '删除',
      confirmColor: '#b34332',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await api.del(`/addresses/${id}`);
          wx.showToast({ title: '地址已删除', icon: 'success' });
          this.loadAddresses();
        } catch (error) {
          api.showError(error);
        }
      },
    });
  },

  onRetry() {
    this.loadAddresses();
  },

  noop() {},
});
