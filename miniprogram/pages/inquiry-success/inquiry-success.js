function decode(value) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch (error) {
    return value;
  }
}

Page({
  data: {
    inquiryNo: '',
    enterpriseName: '',
  },

  onLoad(options) {
    this.setData({
      inquiryNo: decode(options.no),
      enterpriseName: decode(options.enterprise),
    });
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },

  goInquiry() {
    wx.redirectTo({ url: '/pages/inquiry/inquiry' });
  },
});
