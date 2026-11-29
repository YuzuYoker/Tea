const fmt = require('../../utils/format');

Component({
  properties: {
    show: {
      type: Boolean,
      value: false,
    },
    skus: {
      type: Array,
      value: [],
    },
    selectedId: {
      type: Number,
      value: 0,
    },
  },

  data: {
    sheetSkus: [],
    current: { id: 0, name: '', priceText: '', stock: 0, disabled: true },
    qty: 1,
    maxQty: 1,
  },

  observers: {
    'show, skus, selectedId': function onState(show, skus, selectedId) {
      if (!show) return;
      const list = (skus || []).map((sku) => Object.assign({}, sku, {
        priceText: fmt.money(sku.priceCents),
        disabled: sku.status !== 'on' || sku.stock <= 0,
      }));
      let current = list.find((sku) => sku.id === selectedId);
      if (!current) current = list.find((sku) => !sku.disabled) || list[0] || null;
      this.setData({
        sheetSkus: list,
        current: current || { id: 0, name: '', priceText: '', stock: 0, disabled: true },
        qty: 1,
        maxQty: current ? Math.max(1, Math.min(99, current.stock)) : 1,
      });
    },
  },

  methods: {
    noop() {},

    close() {
      this.triggerEvent('close');
    },

    select(event) {
      const id = Number(event.currentTarget.dataset.id);
      const item = this.data.sheetSkus.find((sku) => sku.id === id);
      if (!item || item.disabled) return;
      this.setData({
        current: item,
        qty: 1,
        maxQty: Math.max(1, Math.min(99, item.stock)),
      });
    },

    changeQty(event) {
      const delta = Number(event.currentTarget.dataset.delta);
      const current = this.data.current;
      if (!current) return;
      let qty = this.data.qty + delta;
      qty = Math.max(1, Math.min(this.data.maxQty, qty));
      this.setData({ qty });
    },

    confirm() {
      const current = this.data.current;
      if (!current || current.disabled) {
        wx.showToast({ title: '该规格暂时售罄', icon: 'none' });
        return;
      }
      this.triggerEvent('confirm', { sku: current, qty: this.data.qty });
    },
  },
});
