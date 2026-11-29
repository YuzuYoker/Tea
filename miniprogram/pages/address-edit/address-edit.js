const api = require('../../utils/api');

Page({
  data: {
    id: 0,
    loading: false,
    saving: false,
    region: [],
    regionText: '',
    form: {
      receiver: '',
      phone: '',
      province: '',
      city: '',
      district: '',
      detail: '',
      isDefault: false,
    },
  },

  onLoad(options) {
    const id = Number(options.id) || 0;
    this.setData({ id });
    if (id) this.loadAddress(id);
    else wx.setNavigationBarTitle({ title: '新增收货地址' });
  },

  async loadAddress(id) {
    this.setData({ loading: true });
    try {
      const data = await api.get('/addresses');
      const item = (data.items || []).find((address) => address.id === id);
      if (!item) throw new Error('地址不存在或已被删除');
      this.setData({
        loading: false,
        region: [item.province, item.city, item.district],
        regionText: [item.province, item.city, item.district].join(' / '),
        form: {
          receiver: item.receiver,
          phone: item.phone,
          province: item.province,
          city: item.city,
          district: item.district,
          detail: item.detail,
          isDefault: !!item.isDefault,
        },
      });
      wx.setNavigationBarTitle({ title: '编辑收货地址' });
    } catch (error) {
      this.setData({ loading: false });
      api.showError(error);
      setTimeout(() => wx.navigateBack({ delta: 1 }), 800);
    }
  },

  onFieldInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onRegionChange(event) {
    const region = event.detail.value || [];
    this.setData({
      region,
      regionText: region.join(' / '),
      'form.province': region[0] || '',
      'form.city': region[1] || '',
      'form.district': region[2] || '',
    });
  },

  onDefaultChange(event) {
    this.setData({ 'form.isDefault': event.detail.value });
  },

  async onSave() {
    if (this.data.saving) return;
    const form = this.data.form;
    const receiver = form.receiver.trim();
    const phone = form.phone.trim();
    const detail = form.detail.trim();
    if (!receiver) {
      wx.showToast({ title: '请填写收货人', icon: 'none' });
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请填写正确的手机号', icon: 'none' });
      return;
    }
    if (!form.province || !form.city || !form.district) {
      wx.showToast({ title: '请选择省市区', icon: 'none' });
      return;
    }
    if (detail.length < 3) {
      wx.showToast({ title: '请填写详细地址', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    try {
      const payload = {
        receiver,
        phone,
        province: form.province,
        city: form.city,
        district: form.district,
        detail,
        is_default: form.isDefault,
      };
      const result = this.data.id
        ? await api.put(`/addresses/${this.data.id}`, payload)
        : await api.post('/addresses', payload);
      const app = getApp();
      app.globalData.selectedAddressId = result.item.id;
      wx.showToast({ title: '地址已保存', icon: 'success' });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 350);
    } catch (error) {
      api.showError(error);
      this.setData({ saving: false });
    }
  },
});
