const api = require('../../utils/api');
const fmt = require('../../utils/format');

Component({
  properties: {
    product: {
      type: Object,
      value: {},
    },
  },

  data: {
    cover: '',
    priceText: '¥0',
    soldOut: false,
  },

  observers: {
    product(product) {
      if (!product || !product.id) return;
      this.setData({
        cover: api.imageUrl(product.coverUrl),
        priceText: fmt.priceRange(product),
        soldOut: product.available === false,
      });
    },
  },

  methods: {
    onTap() {
      const product = this.data.product;
      if (!product || !product.id) return;
      wx.navigateTo({ url: `/pages/product/product?id=${product.id}` });
    },

    onImageError() {
      this.setData({ cover: '/images/placeholder.png' });
    },
  },
});
