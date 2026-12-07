const SOURCE_URL = 'https://www.sse.com.cn/aboutus/publication/monthly/investor/';
const QUERY_URL = 'https://query.sse.com.cn/commonQuery.do?sqlId=COMMON_SSE_TZZ_M_ALL_ACCT_C&isPagination=false&MDATE=';
const snapshot = require('./data/a-share-new-accounts-snapshot.json');

function parseSseNewAccounts(text) {
  const payload = JSON.parse(text);
  if (!Array.isArray(payload.result)) throw new Error('上交所开户数返回格式异常');
  const items = new Map();
  for (const row of payload.result) {
    // TERM is the observation month. MDATE is the report vintage for ALL rows.
    const match = /^(\d{4})[.-](0?[1-9]|1[0-2])$/.exec(String(row.TERM || '').trim());
    const value = Number(String(row.A_ACCT ?? '').replaceAll(',', ''));
    if (!match || !Number.isFinite(value) || value <= 0 || value > 2000) continue;
    items.set(`${match[1]}-${match[2].padStart(2, '0')}-01`, value);
  }
  return [...items].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

async function queryNewAccounts({ fetchText, now, startDate, cachedItems = [] }) {
  const items = new Map([...snapshot.items, ...cachedItems].map(item => [item.date, item]));
  const errors = [];
  async function read(month) {
    try {
      const rows = parseSseNewAccounts(await fetchText(QUERY_URL + month));
      if (!rows.length) throw new Error('上交所开户数暂无有效月度数据');
      rows.forEach(item => items.set(item.date, item));
    } catch (error) { errors.push(error.message); }
  }
  // Empty MDATE selects the latest published report, even across the year boundary.
  await read('');
  const firstYear = Math.max(2022, Number(startDate.slice(0, 4)));
  for (let year = firstYear; year < now.getUTCFullYear(); year += 1) {
    if (!items.has(`${year}-01-01`) || !items.has(`${year}-12-01`)) await read(`${year}12`);
  }
  const sorted = [...items.values()].filter(item => item.date < now.toISOString().slice(0, 7) + '-01').sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted.at(-1)?.date;
  const expected = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (now.getUTCDate() >= 16 ? 1 : 2), 1)).toISOString().slice(0, 10);
  const stale = !latest || latest < expected;
  return {
    items: sorted,
    dataFallback: errors.length > 0,
    sourceError: errors.length ? errors.join('；') : null,
    dataStale: stale,
    activityNote: `沪市A股账户，个人＋机构；非去重新增投资者。数据截至 ${latest?.slice(0, 7) || '未知'}。` +
      (stale ? ' 数据更新滞后，暂保留上次有效值。' : '') +
      (errors.length ? ' 来源暂不可用，使用已核验数据及历史缓存。' : ''),
  };
}
module.exports = { SOURCE_URL, QUERY_URL, parseSseNewAccounts, queryNewAccounts };
