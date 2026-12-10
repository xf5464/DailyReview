'use strict';

const { createIndustryStore } = require('./industry-board-store');
const ID = 'aShareIndustryDrawdown';
const rules = require('../site/industry-drawdown-rules');
const SOURCE_URL = 'https://quote.eastmoney.com/center/boardlist.html#industry_board';
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

// Reuse exactly the frozen universe and full baseline of the concentration
// collector. Never substitute similarly named Futu/SW/ETF series or fetch again.
function buildChart(source, baseline, options = {}) {
  if (!Array.isArray(baseline) || !baseline.length || new Set(baseline.map(row => row.code)).size !== baseline.length ||
      baseline.some(row => !/^BK\d{4}$/.test(row.code) || !row.name)) throw new Error('行业基线名单无效');
  const histories = source?.industryHistories || [];
  if (!Array.isArray(histories) || new Set(histories.map(row => row.code)).size !== histories.length)
    throw new Error('行业历史列表无效或重复');
  const byCode = new Map(histories.map(row => [row.code, row]));
  const series = baseline.map(board => {
    const current = byCode.get(board.code);
    const points = new Map();
    let invalid = false;
    for (const point of [...(board.points || []), ...(current?.points || [])]) {
      if (!Array.isArray(point) || !isDate(point[0]) || typeof point[2] !== 'number' ||
          !Number.isFinite(point[2]) || point[2] <= 0) { invalid = true; continue; }
      if (options.asOf && point[0] > options.asOf) continue;
      points.set(point[0], point[2]);
    }
    return { code: board.code, name: board.name, invalid,
      points: [...points].sort((a, b) => a[0].localeCompare(b[0])) };
  });
  const dates = series.map(row => row.points.at(-1)?.[0]).filter(Boolean).sort();
  const asOf = options.asOf || dates.at(-1) || null;
  if (asOf !== null && !isDate(asOf)) throw new Error('行业行情日期无效');
  const rows = series.map(board => {
    const latest = board.points.at(-1);
    let high = null, highDate = null;
    for (const [date, price] of board.points) {
      if (high === null || price >= high) { high = price; highDate = date; }
    }
    const status = board.invalid || !latest ? 'unavailable' : latest[0] !== asOf ? 'stale' : 'verified';
    return { code: board.code, name: board.name, date: latest?.[0] || null, close: latest?.[1] ?? null,
      high, highDate, peakAgeDays: rules.ageDays(highDate, latest?.[0]), coverageStart: board.points[0]?.[0] || null, coverageEnd: latest?.[0] || null,
      sampleCount: board.points.length, drawdown: status === 'verified' ? (1 - latest[1] / high) * 100 : null,
      status, error: board.invalid ? 'invalid_history' : !latest ? 'missing_history' : null };
  });
  const verified = rows.filter(row => row.status === 'verified');
  const matched = verified.filter(row => rules.matches(row, 50, 12));
  const chart = { id: ID, title: '行业高点回撤', chartType: 'industryDrawdownTable', frequency: '日度',
    unit: '个', decimals: 0, disablePercentile: true, asOf, highBasis: 'highest-close',
    sourceName: '东方财富行业板块 / 复用行业资金集中度历史', sourceUrl: SOURCE_URL,
    threshold: 50, windowMonths: 12, totalCount: rows.length, verifiedCount: verified.length,
    unavailableCount: rows.length - verified.length, matchedCount: matched.length, rows,
    items: asOf ? [{ date: asOf, value: matched.length }] : [], error: asOf ? null : '暂无行业历史数据',
    partial: verified.length !== rows.length, dataFallback: Boolean(source?.dataFallback),
    historyNote: '历史最高收盘取现有同口径历史范围，各板块覆盖起点见明细，不是盘中最高点。' };
  const etfModule = require('./industry-etf');
  return etfModule.attach(chart, options.etfSnapshot === undefined ? etfModule.readSnapshot() : options.etfSnapshot);
}

if (require.main === module) {
  const fs = require('node:fs');
  const store = createIndustryStore();
  const source = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null;
  const chart = buildChart(source, store.baseline);
  console.log(`${chart.asOf}: ${chart.verifiedCount}/${chart.totalCount} verified, ${chart.matchedCount} at least 50% within 1 year, ${chart.unavailableCount} unavailable`);
}
module.exports = { ID, SOURCE_URL, buildChart };
