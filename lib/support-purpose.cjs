const horseRate = 70;
const serviceFeeRate = 100 - horseRate;
const labels = Object.freeze({
  feed: '飼料・牧草代',
  health: '獣医・健康管理費',
  hooves: '装蹄・削蹄費',
  stable: '馬房・飼育環境の整備',
  care: '日々のお手入れ用品',
  other: 'その他'
});

function validCategories(values) {
  return Array.isArray(values) && values.length <= Object.keys(labels).length &&
    new Set(values).size === values.length &&
    values.every(key => typeof key === 'string' && Object.hasOwn(labels, key));
}

function estimate(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid order amount');
  const horse = Math.round(total * horseRate / 100);
  return { horse, service: total - horse };
}

module.exports = { labels, validCategories, estimate, horseRate, serviceFeeRate };
