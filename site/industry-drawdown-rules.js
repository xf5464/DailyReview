(function (root) {
  'use strict';
  var thresholds = [10, 20, 30, 40, 50, 60, 70, 80, 90];
  var windows = [{ months: 6, label: '6个月' }, { months: 12, label: '1年' },
    { months: 24, label: '2年' }, { months: 36, label: '3年' }, { months: 60, label: '5年' }];
  function date(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    var result = new Date(value + 'T00:00:00Z');
    return Number.isFinite(result.getTime()) && result.toISOString().slice(0, 10) === value ? result : null;
  }
  function shiftMonths(value, months) {
    var original = date(value);
    if (!original) return null;
    var target = new Date(Date.UTC(original.getUTCFullYear(), original.getUTCMonth() + months, 1));
    var lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(original.getUTCDate(), lastDay));
    return target.toISOString().slice(0, 10);
  }
  function ageDays(highDate, tradingDate) {
    var high = date(highDate), end = date(tradingDate);
    return high && end && end >= high ? Math.round((end - high) / 86400000) : null;
  }
  function ageLabel(highDate, tradingDate) {
    var high = date(highDate), end = date(tradingDate);
    if (ageDays(highDate, tradingDate) === null) return '--';
    var months = (end.getUTCFullYear() - high.getUTCFullYear()) * 12 + end.getUTCMonth() - high.getUTCMonth();
    if (shiftMonths(highDate, months) > tradingDate) months--;
    var days = ageDays(shiftMonths(highDate, months), tradingDate);
    var years = Math.floor(months / 12), rest = months % 12;
    return (years ? years + '年' : '') + (rest ? rest + '个月' : '') + (days || !months ? days + '天' : '');
  }
  function options(threshold, months) {
    return { threshold: thresholds.includes(Number(threshold)) ? Number(threshold) : 50,
      months: windows.some(function (item) { return item.months === Number(months); }) ? Number(months) : 12 };
  }
  function matches(row, threshold, months) {
    var selected = options(threshold, months);
    var start = shiftMonths(row.date, -selected.months);
    return row.status === 'verified' && typeof row.drawdown === 'number' && Number.isFinite(row.drawdown) &&
      row.drawdown >= selected.threshold && ageDays(row.highDate, row.date) !== null &&
      row.highDate >= start;
  }
  var api = { thresholds: thresholds, windows: windows, shiftMonths: shiftMonths,
    ageDays: ageDays, ageLabel: ageLabel, options: options, matches: matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IndustryDrawdownRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
