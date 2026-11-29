const api = require('../../utils/api');

const TYPES = [
  { key: 'bulk', label: '批量采购', desc: '渠道、企业自用' },
  { key: 'gift', label: '节礼定制', desc: '中秋、新春、员工礼赠' },
  { key: 'other', label: '其他需求', desc: '联名、活动、茶席合作' },
];

function newToken() {
  return `inq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

Page({
  data: {
    loading: true,
    productsLoading: true,
    error: '',
    types: TYPES,
    form: {
      enterpriseName: '',
      contactName: '',
      phone: '',
      email: '',
      type: 'bulk',
      quantityText: '',
      budget: '',
      expectedDate: '',
      message: '',
    },
    products: [],
    selectedIds: [],
    selectedCount: 0,
    selectionHint: '未选择也可以提交，茶顾问会按需求推荐',
    today: '',
    submitting: false,
    clientToken: '',
    linkedEnterprises: [],
  },

  onLoad() {
    const now = new Date();
    const pad = (n) => (n < 10 ? '0' + n : String(n));
    this.setData({
      clientToken: newToken(),
      today: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    });
    this.loadProfile();
    this.loadProducts();
  },

  async loadProfile() {
    try {
      const data = await api.get('/me');
      const user = data.user || {};
      this.setData({
        loading: false,
        linkedEnterprises: data.linkedEnterprises || [],
        'form.contactName': user.nickname || '',
        'form.phone': user.phone || '',
      });
    } catch (error) {
      this.setData({ loading: false, error: error.message || '' });
    }
  },

  async loadProducts() {
    try {
      const data = await api.get('/products', { page_size: 50, sort: 'default' });
      this.setData({
        products: (data.items || []).map((item) => Object.assign({}, item, {
          selected: false,
        })),
        productsLoading: false,
      });
    } catch (error) {
      this.setData({ productsLoading: false });
    }
  },

  onFieldInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onTypeTap(event) {
    this.setData({ 'form.type': event.currentTarget.dataset.key });
  },

  onDateChange(event) {
    this.setData({ 'form.expectedDate': event.detail.value });
  },

  onProductTap(event) {
    const id = Number(event.currentTarget.dataset.id);
    const selectedIds = this.data.selectedIds.slice();
    const index = selectedIds.indexOf(id);
    if (index >= 0) selectedIds.splice(index, 1);
    else selectedIds.push(id);
    this.setData({
      selectedIds,
      selectedCount: selectedIds.length,
      selectionHint: selectedIds.length ? `已选择 ${selectedIds.length} 款茶品` : '未选择也可以提交，茶顾问会按需求推荐',
      products: this.data.products.map((item) => Object.assign({}, item, {
        selected: selectedIds.indexOf(item.id) >= 0,
      })),
    });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    const form = this.data.form;
    const enterpriseName = form.enterpriseName.trim();
    const contactName = form.contactName.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    if (enterpriseName.length < 2) {
      wx.showToast({ title: '请填写企业名称', icon: 'none' });
      return;
    }
    if (contactName.length < 2) {
      wx.showToast({ title: '请填写联系人', icon: 'none' });
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请填写正确的手机号', icon: 'none' });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      wx.showToast({ title: '邮箱格式不正确', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    try {
      const budget = form.budget ? Math.round(Number(form.budget) * 100) : null;
      const result = await api.post('/inquiries', {
        enterprise_name: enterpriseName,
        contact_name: contactName,
        phone,
        email,
        type: form.type,
        quantity_text: form.quantityText.trim(),
        budget_cents: budget,
        expected_date: form.expectedDate,
        message: form.message.trim(),
        items: this.data.selectedIds.map((id) => {
          const product = this.data.products.find((item) => item.id === id);
          return { product_id: id, spec_text: product ? product.subtitle : '' };
        }),
        client_token: this.data.clientToken,
      });
      wx.redirectTo({
        url: `/pages/inquiry-success/inquiry-success?no=${encodeURIComponent(result.inquiry.inquiryNo)}&enterprise=${encodeURIComponent(result.inquiry.enterpriseName)}`,
      });
    } catch (error) {
      api.showError(error);
      this.setData({ submitting: false });
    }
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  },
});
