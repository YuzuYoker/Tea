const api = require('../../utils/api');
const fmt = require('../../utils/format');

const STATUS_TONE = {
  new: 'warn',
  contacted: 'info',
  quoted: 'gold',
  won: 'ok',
  lost: 'muted',
};

function decorate(item) {
  const status = item.status || 'new';
  const items = (item.items || []).map((line, index) => Object.assign({}, line, {
    key: index,
    label: [
      line.productName,
      line.specText,
      line.qty ? `× ${line.qty}` : '',
    ].filter(Boolean).join(' · '),
  }));
  return Object.assign({}, item, {
    statusLabel: fmt.inquiryStatus[status] || status,
    statusTone: STATUS_TONE[status] || 'muted',
    typeText: item.typeLabel || fmt.inquiryType[item.type] || item.type,
    createdText: fmt.dateTime(item.createdAt),
    budgetText: item.budgetCents === null || item.budgetCents === undefined
      ? '待沟通'
      : fmt.money(item.budgetCents),
    items,
  });
}

Page({
  data: {
    loading: true,
    error: '',
    items: [],
    total: 0,
  },

  onShow() {
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(
      () => wx.stopPullDownRefresh(),
      () => wx.stopPullDownRefresh(),
    );
  },

  async load() {
    this.setData({ loading: !this.data.items.length, error: '' });
    try {
      const data = await api.get('/inquiries/mine');
      const items = (data.items || []).map(decorate);
      this.setData({ items, total: items.length, loading: false, error: '' });
    } catch (error) {
      this.setData({
        loading: false,
        error: error.message || '询价单加载失败',
      });
    }
  },

  onRetry() {
    this.load();
  },

  onGoInquiry() {
    wx.navigateTo({ url: '/pages/inquiry/inquiry' });
  },

  onGoHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
