'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { BOARD_URL, NGA_SCHEMA, normalizeSnapshot, shanghaiDay, collectionStart, readBoardDocument, collect, mergeSnapshot } = require('./nga-daily');
const OUTPUT = path.join(__dirname, 'data/nga-daily.json');

function createNgaReader(page, delayMs = 10000) {
  let pages = 0;
  async function read(url, extractor, selector) {
    if (pages++) await new Promise(resolve => setTimeout(resolve, delayMs));
    const {readBoardHealth, navigationOnlyBoard} = require('./nga-page-health');
    async function checkEmptyBoard() {
      const health = await page.evaluate(readBoardHealth);
      if (navigationOnlyBoard(health, url)) throw new Error('NGA_EMPTY_BOARD_PAGE:' + health.page);
    }
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if ([500, 502, 503, 504].includes(response?.status())) throw new Error('NGA_HTTP_' + response.status());
    // NGA can present its ordinary guest navigation on every page. Follow
    // that visible link immediately instead of paying a 30-second timeout
    // before each navigation. A page gets at most one such click.
    let guestClicked = false;
    const initialGuestLink = page.getByRole('link', { name: '如不能自动跳转 可点此链接', exact: true });
    if (await initialGuestLink.count()) {
      guestClicked = true;
      await initialGuestLink.click();
    }
    // Allow the site's ordinary guest JavaScript redirect and advertisement
    // interstitial to finish. No forged cookies, login or challenge bypass.
    try { await page.waitForSelector(selector, { timeout: 30000 }); }
    catch {
      const body = await page.locator('body').innerText();
      if (/验证码|CAPTCHA|访问过于频繁|禁止.*自动|automated traffic/i.test(body)) {
        throw new Error('NGA 要求验证或限制自动访问，已停止采集');
      }
      // The guest page exposes this ordinary navigation link when its own
      // automatic redirect does not advance. Click it at most once.
      const guestLink = page.getByRole('link', { name: '如不能自动跳转 可点此链接', exact: true });
      if (!guestClicked && await guestLink.count()) {
        await guestLink.click();
        try { await page.waitForSelector(selector, { timeout: 30000 }); }
        catch { await checkEmptyBoard(); throw new Error('NGA 访客跳转后仍不可读：' + (await page.title()) + '；' +
          (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 220)); }
      } else {
        await checkEmptyBoard();
        throw new Error('NGA 页面未返回统计字段：' + (await page.title()) + '；' +
          body.replace(/\s+/g, ' ').slice(0, 220));
      }
    }
    return page.evaluate(extractor);
  }
  return read;
}

async function openNgaBrowser() {
  const { parseNgaCookie } = require('./nga-cookie');
  const cookies = parseNgaCookie(process.env.NGA_COOKIE || '');
  const { chromium } = require('../tools/nga-collector/node_modules/playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ timezoneId: 'Asia/Shanghai', locale: 'zh-CN' });
    if (cookies.length) await context.addCookies(cookies);
    return { browser, read: createNgaReader(await context.newPage()) };
  } catch (error) { await browser.close(); throw error; }
}

async function main() {
  const previous = fs.existsSync(OUTPUT) ? JSON.parse(fs.readFileSync(OUTPUT, 'utf8')) : { days: [] };
  const now = new Date();
  if (process.env.NGA_REFRESH_IF_STALE === 'true' && previous.status === 'ok' &&
      previous.schemaVersion === NGA_SCHEMA && shanghaiDay(previous.updatedAt) === shanghaiDay(now) && now - new Date(previous.updatedAt) < 6 * 3600000) {
    console.log('当前日统计仍在6小时更新窗口内，本轮继续历史回填');
    return;
  }
  let browser;
  let next;
  try {
    const opened = await openNgaBrowser();
    browser = opened.browser;
    const read = opened.read;
    const from = collectionStart(previous, now);
    const result = await collect({
      now, from,
      readBoard: number => read(BOARD_URL + '&order_by=postdatedesc&page=' + number, readBoardDocument, 'tr.topicrow a.topic'),
      onProgress: progress => {
        console.log(JSON.stringify(progress));
        if (progress.stage === 'page' && (progress.requests === 1 || progress.requests % 100 === 0)) {
          console.log('::notice title=NGA采集进度::' + JSON.stringify(progress));
        }
      },
    });
    next = mergeSnapshot(previous, result, now);
    console.log(`NGA 完整采集 ${result.days.length} 天、${result.topicCount} 个活跃主题、${result.requests} 页`);
  } catch (error) {
    console.warn(error.message);
    const { retryableRateLimit, retryableNetworkError, deferCollectionError } = require('./backfill-nga-daily');
    const checkpoint = path.join(__dirname, 'data/nga-backfill-state.json');
    if (fs.existsSync(checkpoint) && (retryableRateLimit(error.message) || retryableNetworkError(error.message) || /验证码|CAPTCHA|禁止.*自动|automated traffic/i.test(error.message))) {
      const plan = JSON.parse(fs.readFileSync(checkpoint, 'utf8'));
      deferCollectionError(plan, error, new Date());
      fs.writeFileSync(checkpoint + '.tmp', JSON.stringify(plan) + '\n');
      fs.renameSync(checkpoint + '.tmp', checkpoint);
    }
    console.log('::warning title=NGA未更新::' + error.message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'));
    next = { ...normalizeSnapshot(previous), schemaVersion: NGA_SCHEMA, boardId: '510567', timezone: 'Asia/Shanghai',
      sourceUrl: BOARD_URL, lastAttemptAt: now.toISOString(), status: 'unavailable',
      lastError: error.message };
    // The collector reports an explicit warning without failing the site deployment.
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      '\nNGA 本次未更新，保留原快照：' + error.message + '\n');
  } finally {
    if (browser) await browser.close();
  }
  const temporary = OUTPUT + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(next) + '\n');
  fs.renameSync(temporary, OUTPUT);
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { main, createNgaReader, openNgaBrowser };
