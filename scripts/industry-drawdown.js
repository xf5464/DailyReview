'use strict';

const fs = require('node:fs');
const path = require('node:path');
const UNIVERSE = require('./data/industry-drawdown-universe.json');
const SNAPSHOT = path.join(__dirname, 'data/industry-drawdown.json');
const ID = 'aShareIndustryDrawdown';
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

function validateSnapshot(snapshot) {
  if (snapshot?.schemaVersion !== 1 || snapshot.source !== 'futu' || !isDate(snapshot.asOf) ||
      snapshot.universeAsOf !== UNIVERSE.recordedAt || !Array.isArray(snapshot.rows) ||
      snapshot.rows.length !== UNIVERSE.members.length) throw new Error('行业回撤快照结构或固定名单版本无效');
  const names = new Map(UNIVERSE.members.map(row => [row.code, row.name]));
  const seen = new Set();
  for (const row of snapshot.rows) {
    if (!names.has(row.code) || names.get(row.code) !== row.name || seen.has(row.code))
      throw new Error('行业回撤快照存在重复、遗漏或未知指数');
    seen.add(row.code);
    const point = row.observation;
    const ref = row.reference;
    if (point && (!isDate(point.date) || point.date > snapshot.asOf || !positive(point.close) ||
        !positive(point.high) || point.high < point.close)) throw new Error(row.code + ' 收盘记录无效');
    if (ref && (!positive(ref.value) || ref.complete !== true || !isDate(ref.coverageStart) ||
        !isDate(ref.coverageEnd) || ref.coverageStart > ref.coverageEnd || ref.coverageEnd > snapshot.asOf ||
        (ref.date !== null && (!isDate(ref.date) || ref.date < ref.coverageStart || ref.date > ref.coverageEnd))))
      throw new Error(row.code + ' 历史高点覆盖或日期无效');
    if (point && ref && (ref.coverageEnd < point.date || ref.value < point.high))
      throw new Error(row.code + ' 高点必须覆盖最新行情且不小于当日最高');
    if (ref?.yearlyHighs) {
      if (!Array.isArray(ref.yearlyHighs) || !ref.yearlyHighs.length ||
          ref.yearlyHighs.some(item => !Number.isInteger(item.year) || !positive(item.high) ||
            item.year < Number(ref.coverageStart.slice(0, 4)) || item.year > Number(ref.coverageEnd.slice(0, 4))) ||
          new Set(ref.yearlyHighs.map(item => item.year)).size !== ref.yearlyHighs.length ||
          Math.max(...ref.yearlyHighs.map(item => item.high)) !== ref.value)
        throw new Error(row.code + ' 年线高点证据与基准不一致');
    }
    if ((!point || !ref) && !row.error) throw new Error(row.code + ' 缺失数据必须说明原因');
  }
  return snapshot;
}

function buildChart(snapshot) {
  validateSnapshot(snapshot);
  const rows = snapshot.rows.map(row => {
    const current = row.observation?.date === snapshot.asOf && row.reference?.coverageEnd === snapshot.asOf && !row.error;
    return { code: row.code, name: row.name, date: row.observation?.date || null,
      close: row.observation?.close ?? null, high: row.reference?.value ?? null,
      highDate: row.reference?.date ?? null, coverageStart: row.reference?.coverageStart || null,
      coverageEnd: row.reference?.coverageEnd || null,
      drawdown: current ? (1 - row.observation.close / row.reference.value) * 100 : null,
      status: current ? 'verified' : row.error ? 'unavailable' : 'stale', error: row.error || null };
  });
  const verified = rows.filter(row => row.status === 'verified');
  const matched = verified.filter(row => row.drawdown > 50);
  return { id: ID, title: '行业高点回撤', chartType: 'industryDrawdownTable', frequency: '日度',
    unit: '个', decimals: 0, disablePercentile: true, asOf: snapshot.asOf,
    sourceName: '富途行业指数 / 固定131个名单', sourceUrl: 'https://www.futunn.com/',
    universeAsOf: snapshot.universeAsOf, threshold: 50, totalCount: rows.length,
    verifiedCount: verified.length, unavailableCount: rows.length - verified.length,
    matchedCount: matched.length, rows, items: [{ date: snapshot.asOf, value: matched.length }],
    error: null, partial: verified.length !== rows.length };
}

function readChart(filename = SNAPSHOT) {
  return buildChart(JSON.parse(fs.readFileSync(filename, 'utf8')));
}

if (require.main === module) {
  const chart = readChart(process.argv[2] || SNAPSHOT);
  console.log(`${chart.asOf}: ${chart.verifiedCount}/${chart.totalCount} verified, ${chart.matchedCount} above 50%, ${chart.unavailableCount} unavailable`);
}
module.exports = { ID, UNIVERSE, SNAPSHOT, validateSnapshot, buildChart, readChart };
