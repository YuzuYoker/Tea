function money(cents) {
  const value = (Number(cents) || 0) / 100;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return '¥' + text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function priceRange(product) {
  if (!product) return '¥0';
  if (product.maxPriceCents && product.maxPriceCents > product.priceCents) {
    return `${money(product.priceCents)} 起`;
  }
  return money(product.priceCents);
}

function dateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = (n) => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dateOnly(iso) {
  return dateTime(iso).slice(0, 10);
}

const orderStatus = {
  pending_payment: { label: '待付款', desc: '请完成演示支付，商家将尽快备货。', tone: 'warn' },
  pending_shipment: { label: '待发货', desc: '已付款，商家正在为你准备茶品。', tone: 'info' },
  shipped: { label: '已发货', desc: '茶品已在路上，收到后请确认收货。', tone: 'teal' },
  completed: { label: '已完成', desc: '感谢品饮，期待下一次山野相遇。', tone: 'ok' },
  cancelled: { label: '已取消', desc: '订单已取消，库存已释放。', tone: 'muted' },
};

const paymentMode = {
  demo: '演示支付（模拟）',
  wechat: '微信支付',
};

const aftersaleStatus = {
  pending: { label: '待处理', tone: 'warn' },
  processing: { label: '处理中', tone: 'info' },
  resolved: { label: '已解决', tone: 'ok' },
  rejected: { label: '已驳回', tone: 'danger' },
};

const aftersaleType = {
  refund: '仅退款',
  return: '退货退款',
  exchange: '换货',
  other: '其他',
};

const inquiryStatus = {
  new: '新询价',
  contacted: '已联系',
  quoted: '已报价',
  won: '已成交',
  lost: '已流失',
};

const inquiryType = {
  bulk: '批量采购',
  gift: '节礼定制',
  other: '其他需求',
};

function formatTags(tags) {
  return Array.isArray(tags) ? tags.join(' · ') : '';
}

function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone || '';
  return phone.slice(0, 3) + '****' + phone.slice(-4);
}

function discountText(product) {
  if (!product || !product.marketPriceCents || product.marketPriceCents <= product.priceCents) return '';
  return money(product.marketPriceCents);
}

module.exports = {
  money,
  priceRange,
  dateTime,
  dateOnly,
  orderStatus,
  paymentMode,
  aftersaleStatus,
  aftersaleType,
  inquiryStatus,
  inquiryType,
  formatTags,
  maskPhone,
  discountText,
};
