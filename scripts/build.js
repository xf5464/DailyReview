const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { queryMacroOutlook } = require('./macro-outlook');
const { pruneArchiveFile } = require('./hot-news-archive');

const projectRoot = path.resolve(__dirname, '..');
const siteDirectory = path.join(projectRoot, 'site');
const outputDirectory = path.join(projectRoot, 'dist');
const dataDirectory = path.join(outputDirectory, 'data');
const chartDataDirectory = path.join(dataDirectory, 'charts');
const offlineDataDirectory = path.join(dataDirectory, 'offline');

// 总览页小图的统一观察期配置。季度图按季度数，其余普通时间序列小图按月数。
// 新增图表时自动沿用，不允许单图按 ID 写死观察期。
const overviewMiniChartPeriods = {
  monthly: 12,
  quarterly: 12,
};

function contentHash(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value) + '\n', 'utf8');
}

function applyChartPresentationOverrides() {
  const appPath = path.join(outputDirectory, 'app.js');
  let source = fs.readFileSync(appPath, 'utf8');
  const appLineEnding = source.includes('\r\n') ? '\r\n' : '\n';

  const rangesAnchor = '  var RANGES = {';
  const rangesReplacement = [
    '  var OVERVIEW_MINI_CHART_PERIODS = {',
    `    monthly: ${overviewMiniChartPeriods.monthly},`,
    `    quarterly: ${overviewMiniChartPeriods.quarterly}`,
    '  };',
    '',
    rangesAnchor,
  ].join(appLineEnding);
  if (!source.includes(rangesAnchor)) {
    throw new Error('Unable to inject overview mini chart period config: RANGES pattern changed.');
  }
  source = source.replace(rangesAnchor, rangesReplacement);

  const cardRangeSource = "    var chart = filteredChart(source, refs.range.value);";
  const cardRangeReplacement = [
    '    var chart = source ? Object.assign({}, source) : null;',
    "    var cardFrequency = chart && chart.frequency || '';",
    "    var fixedPeriodCard = chart && !['stockTable', 'wideEtfTable', 'valuationTable', 'filmFinancingTable'].includes(chart.chartType);",
    "    if (fixedPeriodCard && cardFrequency.includes('季')) {",
    '      chart.items = (source.items || []).slice(-OVERVIEW_MINI_CHART_PERIODS.quarterly);',
    '    } else if (fixedPeriodCard) {',
    '      var cardItems = (source.items || []).filter(function (item) { return item && item.date; })',
    '        .slice().sort(function (left, right) { return left.date.localeCompare(right.date); });',
    '      if (cardItems.length) {',
    "        var cardLatest = new Date(cardItems[cardItems.length - 1].date + 'T00:00:00Z');",
    '        var cardStart = shiftMonths(cardLatest, -OVERVIEW_MINI_CHART_PERIODS.monthly);',
    '        var cardStartText = cardStart.toISOString().slice(0, 10);',
    '        chart.items = cardItems.filter(function (item) { return item.date >= cardStartText; });',
    '      } else {',
    '        chart.items = [];',
    '      }',
    '    } else {',
    '      chart = filteredChart(source, refs.range.value);',
    '    }',
  ].join(appLineEnding);
  if (!source.includes(cardRangeSource)) {
    throw new Error('Unable to apply overview mini chart period rules: createCard pattern changed.');
  }
  source = source.replace(cardRangeSource, cardRangeReplacement);

  const axisLabelSource = "        label.textContent = formatDate(item.date, chart.frequency);";
  const axisLabelReplacement = [
    "        var compactQuarterlyAxis = !isDetailChart && chart.frequency && chart.frequency.includes('季');",
    '        var compactMonthlyAxis = !isDetailChart && !compactQuarterlyAxis;',
    '        if (compactMonthlyAxis || compactQuarterlyAxis) {',
    "          var itemDate = new Date(item.date + 'T00:00:00Z');",
    "          var firstLabelDate = new Date(items[xIndexes[0]].date + 'T00:00:00Z');",
    "          var lastLabelDate = new Date(items[xIndexes[xIndexes.length - 1]].date + 'T00:00:00Z');",
    '          var previousLabelDate = labelIndex > 0',
    "            ? new Date(items[xIndexes[labelIndex - 1]].date + 'T00:00:00Z')",
    '            : null;',
    '          var spansYears = firstLabelDate.getUTCFullYear() !== lastLabelDate.getUTCFullYear();',
    '          var showYear = spansYears && (labelIndex === 0 ||',
    '            !previousLabelDate || itemDate.getUTCFullYear() !== previousLabelDate.getUTCFullYear());',
    '          var compactPeriod = compactQuarterlyAxis',
    "            ? 'Q' + (Math.floor(itemDate.getUTCMonth() / 3) + 1)",
    "            : (itemDate.getUTCMonth() + 1) + '月';",
    "          label.textContent = (showYear ? itemDate.getUTCFullYear() + '年' : '') + compactPeriod;",
    '        } else {',
    '          label.textContent = formatDate(item.date, chart.frequency);',
    '        }',
  ].join(appLineEnding);
  if (!source.includes(axisLabelSource)) {
    throw new Error('Unable to apply compact overview axis labels: renderLineChart pattern changed.');
  }
  source = source.replace(axisLabelSource, axisLabelReplacement);

  const marketCapFormatterSource = [
    '  function formatMarketCap(value) {',
    '    return hasNumericValue(value)',
    "      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(Number(value)) + ' 亿元'",
    "      : '--';",
    '  }',
  ].join(appLineEnding);
  const marketCapFormatterReplacement = [
    marketCapFormatterSource,
    '',
    '  function formatWideEtfMarketCap(value) {',
    '    return hasNumericValue(value)',
    "      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(value)) + ' 亿元'",
    "      : '--';",
    '  }',
    '',
    '  function formatCinemaMarketCap(value) {',
    '    return hasNumericValue(value)',
    "      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(value)) + ' 亿元'",
    "      : '--';",
    '  }',
  ].join(appLineEnding);
  if (!source.includes(marketCapFormatterSource)) {
    throw new Error('Unable to add integer holdings formatters: formatMarketCap pattern changed.');
  }
  source = source.replace(marketCapFormatterSource, marketCapFormatterReplacement);
  source = source.replace("formatMarketCap(entry.item.value)", "formatWideEtfMarketCap(entry.item.value)");
  source = source.replace("' · 宽基合计 ' + formatMarketCap(latest.value)", "' · 宽基合计 ' + formatWideEtfMarketCap(latest.value)");
  source = source.replace("totalItem ? formatMarketCap(totalItem.value) : '--'", "totalItem ? formatWideEtfMarketCap(totalItem.value) : '--'");

  const holderCountSource = [
    '  function formatHolderCount(value) {',
    '    return hasNumericValue(value)',
    "      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(value)) + ' 户'",
    "      : '--';",
    '  }',
  ].join(appLineEnding);
  const holderCountReplacement = [
    holderCountSource,
    '',
    '  function formatHolderCountNumber(value) {',
    '    return hasNumericValue(value)',
    "      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(value))",
    "      : '--';",
    '  }',
  ].join(appLineEnding);
  if (!source.includes(holderCountSource)) {
    throw new Error('Unable to add unitless cinema holder formatter: formatHolderCount pattern changed.');
  }
  source = source.replace(holderCountSource, holderCountReplacement);

  const holderChangeSource = [
    '  function formatHolderChange(value) {',
    "    if (!Number.isFinite(Number(value))) return '--';",
    '    var numericValue = Number(value);',
    "    return (numericValue > 0 ? '+' : '') + new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(numericValue) + ' 户';",
    '  }',
  ].join(appLineEnding);
  const holderChangeReplacement = [
    holderChangeSource,
    '',
    '  function formatHolderChangeNumber(value) {',
    "    if (!Number.isFinite(Number(value))) return '--';",
    '    var numericValue = Number(value);',
    "    return (numericValue > 0 ? '+' : '') + new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(numericValue);",
    '  }',
  ].join(appLineEnding);
  if (!source.includes(holderChangeSource)) {
    throw new Error('Unable to add unitless cinema change formatter: formatHolderChange pattern changed.');
  }
  source = source.replace(holderChangeSource, holderChangeReplacement);

  source = source.replace(
    "row.append(createElement('td', stock.error || !hasNumericValue(stock.latestValue) ? 'shareholder-value-missing' : '', formatHolderCount(stock.latestValue)));",
    "row.append(createElement('td', stock.error || !hasNumericValue(stock.latestValue) ? 'shareholder-value-missing' : '', interactive ? formatHolderCountNumber(stock.latestValue) : formatHolderCount(stock.latestValue)));"
  );
  source = source.replace(
    "var changeCell = createElement('td', changeClass, formatHolderChange(change.value));",
    "var changeCell = createElement('td', changeClass, formatHolderChangeNumber(change.value));"
  );
  source = source.replace(
    "row.append(createElement('td', hasNumericValue(stock.marketCap) ? '' : 'shareholder-value-missing', formatMarketCap(stock.marketCap)));",
    "row.append(createElement('td', hasNumericValue(stock.marketCap) ? '' : 'shareholder-value-missing', formatCinemaMarketCap(stock.marketCap)));"
  );

  source = source.replace(
    "      if (!compact) tr.append(createElement('td', 'number-cell', entry.item.priceDate || '--'));",
    ''
  );
  source = source.replace(
    '      emptyCell.colSpan = compact ? 2 : 4;',
    '      emptyCell.colSpan = compact ? 2 : 3;'
  );

  const bindEventsAnchor = '  function bindEvents() {';
  const scrollLockHelpers = [
    '  var dialogBackgroundScrollY = 0;',
    '  var dialogBackgroundScrollLocked = false;',
    '  var dialogTouchStartY = 0;',
    '',
    '  function syncDialogBackgroundScrollLock() {',
    "    var hasOpenDialog = Boolean(document.querySelector('dialog[open]'));",
    '    if (hasOpenDialog && !dialogBackgroundScrollLocked) {',
    '      dialogBackgroundScrollY = window.scrollY || window.pageYOffset || 0;',
    "      document.documentElement.classList.add('dialog-background-locked');",
    "      document.body.classList.add('dialog-background-locked');",
    "      document.body.style.top = '-' + dialogBackgroundScrollY + 'px';",
    '      dialogBackgroundScrollLocked = true;',
    '      return;',
    '    }',
    '    if (!hasOpenDialog && dialogBackgroundScrollLocked) {',
    "      document.documentElement.classList.remove('dialog-background-locked');",
    "      document.body.classList.remove('dialog-background-locked');",
    "      document.body.style.removeProperty('top');",
    '      dialogBackgroundScrollLocked = false;',
    '      window.scrollTo(0, dialogBackgroundScrollY);',
    '    }',
    '  }',
    '',
    '  function dialogScrollContainer(target, dialog) {',
    '    var node = target && target.nodeType === 1 ? target : target && target.parentElement;',
    '    while (node && node !== dialog) {',
    '      var style = window.getComputedStyle(node);',
    "      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;",
    '      node = node.parentElement;',
    '    }',
    '    return dialog;',
    '  }',
    '',
    '  function guardDialogTouchStart(event) {',
    "    if (!document.querySelector('dialog[open]') || !event.touches || !event.touches.length) return;",
    '    dialogTouchStartY = event.touches[0].clientY;',
    '  }',
    '',
    '  function guardDialogTouchMove(event) {',
    "    if (!document.querySelector('dialog[open]')) return;",
    "    var target = event.target && event.target.nodeType === 1 ? event.target : event.target && event.target.parentElement;",
    "    var dialog = target && target.closest ? target.closest('dialog[open]') : null;",
    '    if (!dialog) {',
    '      event.preventDefault();',
    '      return;',
    '    }',
    '    if (!event.touches || !event.touches.length) return;',
    '    var currentY = event.touches[0].clientY;',
    '    var deltaY = currentY - dialogTouchStartY;',
    '    var scroller = dialogScrollContainer(target, dialog);',
    '    var atTop = scroller.scrollTop <= 0;',
    '    var atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;',
    '    if ((deltaY > 0 && atTop) || (deltaY < 0 && atBottom)) event.preventDefault();',
    '    dialogTouchStartY = currentY;',
    '  }',
    '',
    '  function observeDialogBackgroundScrollLock() {',
    '    var observer = new MutationObserver(syncDialogBackgroundScrollLock);',
    "    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });",
    "    document.addEventListener('touchstart', guardDialogTouchStart, { passive: true });",
    "    document.addEventListener('touchmove', guardDialogTouchMove, { passive: false });",
    "    document.querySelectorAll('dialog').forEach(function (dialog) {",
    "      dialog.addEventListener('close', syncDialogBackgroundScrollLock);",
    "      dialog.addEventListener('cancel', function () { window.setTimeout(syncDialogBackgroundScrollLock, 0); });",
    '    });',
    '    syncDialogBackgroundScrollLock();',
    '  }',
    '',
    bindEventsAnchor,
  ].join(appLineEnding);
  if (!source.includes(bindEventsAnchor)) {
    throw new Error('Unable to add dialog background scroll lock: bindEvents pattern changed.');
  }
  source = source.replace(bindEventsAnchor, scrollLockHelpers);

  const initializeAnchor = '    bindEvents();';
  if (!source.includes(initializeAnchor)) {
    throw new Error('Unable to initialize dialog background scroll lock: initialize pattern changed.');
  }
  source = source.replace(initializeAnchor, initializeAnchor + appLineEnding + '    observeDialogBackgroundScrollLock();');

  fs.writeFileSync(appPath, source, 'utf8');

  const stylesPath = path.join(outputDirectory, 'styles.css');
  const styles = fs.readFileSync(stylesPath, 'utf8');
  const responsiveCinemaTableRules = [
    '',
    '/* 影视院线总览卡：三列等分，不允许产生横向滚动。 */',
    '.shareholder-card-table-wrap {',
    '  overflow-x: hidden;',
    '  overflow-y: auto;',
    '}',
    '',
    '.shareholder-card-table-wrap .shareholder-table {',
    '  width: 100%;',
    '  min-width: 0;',
    '  table-layout: fixed;',
    '}',
    '',
    '.shareholder-card-table-wrap .shareholder-table th,',
    '.shareholder-card-table-wrap .shareholder-table td {',
    '  width: 33.333333%;',
    '  padding-left: 6px;',
    '  padding-right: 6px;',
    '  white-space: normal;',
    '  overflow-wrap: anywhere;',
    '}',
    '',
    '/* 国家队持仓详情：三列等宽，禁止横向滚动。 */',
    '.wide-etf-detail-wrap {',
    '  overflow-x: hidden;',
    '  overflow-y: auto;',
    '}',
    '',
    '.wide-etf-detail-wrap .wide-etf-table {',
    '  width: 100%;',
    '  min-width: 0;',
    '  table-layout: fixed;',
    '}',
    '',
    '.wide-etf-detail-wrap .wide-etf-table th,',
    '.wide-etf-detail-wrap .wide-etf-table td {',
    '  width: 33.333333%;',
    '  padding-left: 8px;',
    '  padding-right: 8px;',
    '  white-space: normal;',
    '  overflow-wrap: anywhere;',
    '  text-align: center;',
    '}',
    '',
    '/* 任意弹窗打开时锁住背景页面，防止 iOS/Safari 上下滑穿透。 */',
    'html.dialog-background-locked,',
    'body.dialog-background-locked {',
    '  width: 100%;',
    '  overflow: hidden !important;',
    '  overscroll-behavior: none;',
    '  touch-action: none;',
    '}',
    '',
    'body.dialog-background-locked {',
    '  position: fixed;',
    '  left: 0;',
    '  right: 0;',
    '}',
    '',
    'dialog[open] {',
    '  max-height: calc(100dvh - 24px);',
    '  overflow-x: hidden;',
    '  overflow-y: auto;',
    '  overscroll-behavior: contain;',
    '  -webkit-overflow-scrolling: touch;',
    '  touch-action: pan-y;',
    '}',
    '',
    'dialog[open] > .overall-config-card {',
    '  min-width: 0;',
    '  max-width: 100%;',
    '}',
    '',
    '/* 详情页同类操作区：优先等宽、左右边界对齐；窄控件放在等宽网格中居中。 */',
    '.shareholder-table-quarter-browser {',
    '  display: grid;',
    '  grid-template-columns: repeat(4, minmax(0, 1fr));',
    '  align-items: end;',
    '  justify-content: stretch;',
    '  gap: 12px;',
    '}',
    '',
    '.shareholder-table-quarter-browser > *,',
    '.shareholder-table-quarter-browser > label {',
    '  width: 100%;',
    '  min-width: 0;',
    '  justify-self: center;',
    '}',
    '',
    '.shareholder-table-quarter-browser > label {',
    '  display: grid;',
    '  align-content: end;',
    '}',
    '',
    '.shareholder-table-quarter-browser > label .level-select,',
    '.shareholder-table-quarter-browser > .secondary-button,',
    '.shareholder-table-quarter-browser > .primary-button {',
    '  width: 100%;',
    '  height: 34px;',
    '  min-height: 34px;',
    '  min-width: 0;',
    '  white-space: nowrap;',
    '}',
    '',
    '.overall-compare-controls,',
    '.shareholder-bars-controls {',
    '  display: grid;',
    '  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));',
    '  align-items: end;',
    '  justify-content: stretch;',
    '}',
    '',
    '.overall-compare-controls > label,',
    '.shareholder-bars-controls > label,',
    '.overall-compare-controls > .secondary-button,',
    '.overall-compare-controls > .primary-button,',
    '.shareholder-bars-controls > .secondary-button,',
    '.shareholder-bars-controls > .primary-button {',
    '  width: 100%;',
    '  min-width: 0;',
    '  justify-self: center;',
    '}',
    '',
    '.overall-compare-controls > label .level-select,',
    '.shareholder-bars-controls > label .level-select {',
    '  width: 100%;',
    '  min-width: 0;',
    '}',
    '',
    '@media (max-width: 680px) {',
    '  .shareholder-table-quarter-browser {',
    '    grid-template-columns: repeat(2, minmax(0, 1fr));',
    '  }',
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(stylesPath, styles + responsiveCinemaTableRules, 'utf8');

  const indexPath = path.join(outputDirectory, 'index.html');
  let indexSource = fs.readFileSync(indexPath, 'utf8');
  const wideEtfHeaderSource = '<thead><tr><th>宽基指数</th><th>ETF 数量</th><th>持仓总市值</th><th>行情日期</th></tr></thead>';
  const wideEtfHeaderReplacement = '<thead><tr><th>宽基指数</th><th>ETF 数量</th><th>持仓总市值</th></tr></thead>';
  if (!indexSource.includes(wideEtfHeaderSource)) {
    throw new Error('Unable to simplify national-team detail header: index pattern changed.');
  }
  indexSource = indexSource.replace(wideEtfHeaderSource, wideEtfHeaderReplacement);
  fs.writeFileSync(indexPath, indexSource, 'utf8');
}

function addAssetVersions() {
  const indexPath = path.join(outputDirectory, 'index.html');
  const versionFor = (fileName) => crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(outputDirectory, fileName)))
    .digest('hex')
    .slice(0, 12);
  const appVersion = versionFor('app.js');
  const stylesVersion = versionFor('styles.css');
  const marginThreshold = require('../site/film-margin-condition').threshold(process.env.CHINA_FILM_MARGIN_CHANGE_THRESHOLD);
  const shellVersion = contentHash([
    'index.html', 'styles.css', 'app.js', 'industry-drawdown-rules.js', 'industry-drawdown-view.js', 'film-margin-condition.js', 'forecast-gold-trend.js', 'forecast-ism-new-orders.js', 'fund-crowding-view.js', 'vendor/fflate.min.js', 'service-worker.js', 'manifest.webmanifest',
    'toy-icon-a1190c863e-180.png', 'toy-icon-a1190c863e-192.png', 'toy-icon-a1190c863e-512.png',
  ].map((fileName) => fs.readFileSync(path.join(outputDirectory, fileName))).join('\n') + ':' + marginThreshold);
  const html = fs.readFileSync(indexPath, 'utf8')
    .replace('href="styles.css"', `href="styles.css?v=${stylesVersion}"`)
    .replace('src="fund-crowding-view.js"', `src="fund-crowding-view.js?v=${versionFor('fund-crowding-view.js')}"`)
    .replace('src="industry-drawdown-rules.js"', `src="industry-drawdown-rules.js?v=${versionFor('industry-drawdown-rules.js')}"`)
    .replace('src="industry-drawdown-view.js"', `src="industry-drawdown-view.js?v=${versionFor('industry-drawdown-view.js')}"`)
    .replace('name="china-film-margin-threshold" content="2000"', `name="china-film-margin-threshold" content="${marginThreshold}"`)
    .replace('src="film-margin-condition.js"', `src="film-margin-condition.js?v=${versionFor('film-margin-condition.js')}"`)
    .replace('src="app.js"', `src="app.js?v=${appVersion}"`)
    .replace('__APP_VERSION__', shellVersion);
  fs.writeFileSync(indexPath, html, 'utf8');
  const workerPath = path.join(outputDirectory, 'service-worker.js');
  const worker = fs.readFileSync(workerPath, 'utf8').replace('__APP_VERSION__', shellVersion);
  fs.writeFileSync(workerPath, worker, 'utf8');
  writeJson(path.join(outputDirectory, 'app-version.json'), {
    version: shellVersion,
    publishedAt: new Date().toISOString(),
  });
}

async function build() {
  pruneArchiveFile(path.join(siteDirectory, 'reader', 'data', 'recent.json'));
  fs.rmSync(outputDirectory, { recursive: true, force: true });
  fs.cpSync(siteDirectory, outputDirectory, { recursive: true });
  applyChartPresentationOverrides();
  addAssetVersions();
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.mkdirSync(chartDataDirectory, { recursive: true });
  fs.mkdirSync(offlineDataDirectory, { recursive: true });
  fs.writeFileSync(path.join(outputDirectory, '.nojekyll'), '');
  const offlineDatasets = [];
  function publishDataset(id, filename, content) {
    fs.writeFileSync(path.join(dataDirectory, filename), content);
    const hash = contentHash(content);
    const relativePath = `offline/datasets/${path.basename(filename, '.json')}.${hash}.json`;
    fs.mkdirSync(path.dirname(path.join(dataDirectory, relativePath)), { recursive: true });
    fs.writeFileSync(path.join(dataDirectory, relativePath), content);
    offlineDatasets.push({ id, path: 'data/' + relativePath,
      canonicalPath: 'data/' + filename, hash, bytes: Buffer.byteLength(content) });
  }
  // Active fund crowding is deliberately manual-only. The normal deployment
  // copies a previously approved static snapshot without fetching or recalculating it.
  const crowdingSnapshot = path.join(__dirname, 'data', 'active-fund-industry-crowding.json');
  if (fs.existsSync(crowdingSnapshot)) {
    const snapshot = JSON.parse(fs.readFileSync(crowdingSnapshot, 'utf8'));
    require('./fund-crowding-snapshot').validatePublicCrowdingSnapshot(snapshot);
    publishDataset('activeFundIndustryCrowding', 'active-fund-industry-crowding.json', JSON.stringify(snapshot) + '\n');
  }
  publishDataset('filmStockMargin', 'film-stock-margin.json',
    fs.readFileSync(path.join(__dirname, 'data', 'film-stock-margin.json')));
  publishDataset('industryEtf', 'industry-etf.json',
    fs.readFileSync(path.join(__dirname, 'data', 'industry-etf.json')));


  process.stdout.write('Fetching the 30-year macro dataset...\n');
  const industryCachePath = path.join(projectRoot, '.cache', 'a-share-industry-concentration.json');
  let industryHistoryCache = null;
  try {
    const cached = JSON.parse(fs.readFileSync(industryCachePath, 'utf8'));
    if (cached.id === 'aShareIndustryConcentration' && Array.isArray(cached.industryHistories) &&
        cached.industryHistories.length >= 80 && Array.isArray(cached.items) && cached.items.length) {
      industryHistoryCache = cached;
    }
  } catch { /* First run: collect full history. */ }
  const industryBoardStore = require('./industry-board-store').createIndustryStore();
  const industrySeedSeries = industryBoardStore.baseline.map(row=>({code:row.code,name:row.name,points:row.points}));
  const macroModule = require('./macro-outlook');
  const industrySeedChart = { ...macroModule.CHART_METADATA.aShareIndustryConcentration,
    items: macroModule.calculateAShareIndustryConcentration(industrySeedSeries.map(row=>row.points.map(p=>({date:p[0],amount:p[1]*1e8,price:p[2],code:row.code,name:row.name}))),86),
    industryHistories: industrySeedSeries, error:null };
  if (!industryHistoryCache) industryHistoryCache = industrySeedChart;
  const historyCachePath = path.join(projectRoot, '.cache', 'macro-chart-history.json');
  let historicalChartCache = {};
  try {
    const previous = JSON.parse(fs.readFileSync(historyCachePath, 'utf8'));
    if (previous.schemaVersion === 1 && previous.charts && typeof previous.charts === 'object') {
      historicalChartCache = previous.charts;
    }
  } catch { /* First deployment downloads the historical baseline. */ }
  if (!historicalChartCache.aShareIndustryConcentration?.items?.length) historicalChartCache.aShareIndustryConcentration = industrySeedChart;
  const hasBaseline = Object.keys(historicalChartCache).length > 0;
  const outlook = await queryMacroOutlook({
    range: 'year30', industryHistoryCache, industryBoardStore, historicalChartCache, incrementalMode: hasBaseline,
  });
  writeJson(path.join(projectRoot, '.cache', 'data-update-report.json'), {
    updatedAt: new Date().toISOString(), charts: require('./data-update-policies').updateReport(outlook.charts, historicalChartCache)
  });
  const nextChartCache = { ...historicalChartCache };
  outlook.charts.forEach(chart => {
    if (Array.isArray(chart.items) && chart.items.length && !chart.error && !chart.dataFallback) {
      nextChartCache[chart.id] = chart;
    }
  });
  // ETF-backed drawdown is an independent dataset. Never mislabel THS rows
  // as ETFs, and never silently revert a newer ETF dataset to the THS source.
  const etfDrawdownPath=path.join(projectRoot,'scripts/data/etf-index-drawdown.json');
  const expectedDrawdownDate=outlook.charts.find(chart=>chart.id==='aShareTurnover')?.items?.at(-1)?.date;
  let drawdownChart;
  if(fs.existsSync(etfDrawdownPath)){
    const snapshot=JSON.parse(fs.readFileSync(etfDrawdownPath,'utf8'));
    const drawdown=require('./etf-index-drawdown');
    if(!drawdown.iso(snapshot.asOf)||snapshot.universe?.sourceDate!==snapshot.asOf||snapshot.chart?.sourceIdentity!==drawdown.SOURCE_ID)throw Error('ETF标的指数数据身份或日期异常');
    const displayDate=drawdown.iso(expectedDrawdownDate)&&expectedDrawdownDate>snapshot.asOf?expectedDrawdownDate:snapshot.asOf;
    drawdownChart=require('./etf-rolling-year').chart(drawdown.buildChart(snapshot.universe,snapshot.summaries,{asOf:displayDate}),snapshot.rollingSummaries);
  }else{
    drawdownChart=await require('./ths-industry-drawdown').refresh({previous:historicalChartCache.aShareIndustryDrawdown,expectedDate:expectedDrawdownDate});
  }
  nextChartCache.aShareIndustryDrawdown = drawdownChart;
  writeJson(historyCachePath, { schemaVersion: 1, charts: nextChartCache });
  outlook.charts.push(drawdownChart);
  // Financing-market charts are loaded from a separately refreshed official snapshot.
  // Missing observations remain empty instead of being fabricated or copied from
  // unrelated financing-balance statistics.
  const { METRICS: financingMetrics } = require('./refresh-financing-market');
  let financingSeries = {};
  let financingBackfill = null;
  try {
    const snapshot = JSON.parse(fs.readFileSync(path.join(projectRoot, 'scripts/data/financing-market.json'),'utf8'));
    if (snapshot.schemaVersion === 1 && snapshot.series) {
      financingSeries = snapshot.series;
      financingBackfill = snapshot.historyBackfill || null;
    }
  } catch { /* Snapshot bootstrap pending; publish unavailable charts explicitly. */ }
  financingMetrics.forEach(metric => {
    outlook.charts.push({
      id: metric.id, title: metric.title, unit: metric.unit,
      decimals: metric.decimals, frequency: '日度',
      sourceName: financingBackfill ? '中证数据（日更）；东方财富 Choice（历史回填，2023-11-01起）' : '中证数据 / 融资融券市场每日数据统计',
      historyBackfill: financingBackfill,
      sourceUrl: 'https://www.csdata.cn/cmsmc/cgfb/rzrqsj/rzrqscmrsjtj/index.html',
      items: Array.isArray(financingSeries[metric.id]) ? financingSeries[metric.id] : [],
      error: Array.isArray(financingSeries[metric.id]) && financingSeries[metric.id].length
        ? null : '官方历史数据尚未完成采集',
    });
  });
  // Forum collection runs independently: deployment only publishes its snapshot.
  let ngaSnapshot = {};
  try {
    ngaSnapshot = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/nga-daily.json'), 'utf8'));
  } catch { /* Publish explicit pending charts; never fabricate zero observations. */ }
  const shanghaiIndex = await require('./nga-shanghai-index').loadShanghaiIndex({previous: historicalChartCache.ngaShanghaiComposite || {}});
  if (shanghaiIndex.items.length) {
    nextChartCache.ngaShanghaiComposite = shanghaiIndex;
    writeJson(historyCachePath, { schemaVersion: 1, charts: nextChartCache });
  }
  const ngaCharts = require('./nga-daily').toCharts(ngaSnapshot).map(chart => ({...chart,
    comparisonIndexItems: shanghaiIndex.items,
    comparisonIndexSource: shanghaiIndex.sourceUrl || null,
    comparisonIndexFallback: shanghaiIndex.dataFallback,
  }));
  outlook.charts.push(...ngaCharts);
  outlook.charts.forEach((chart) => {
    if (chart.id === 'nationalTeamWideEtf') chart.decimals = 0;
  });
  const industryChart = outlook.charts.find((chart) => chart.id === 'aShareIndustryConcentration');
  if(industryChart)process.stdout.write('Industry concentration: '+(industryChart.sourceBoardCount??0)+'/'+(industryChart.expectedBoardCount??86)+' boards; latest='+(industryChart.items.at(-1)?.date||'missing')+'; fallback='+Boolean(industryChart.dataFallback)+'\n');
  if (industryChart && !industryChart.error && !industryChart.dataFallback &&
      Array.isArray(industryChart.industryHistories) && industryChart.industryHistories.length >= 80 &&
      industryChart.items.length) {
    writeJson(industryCachePath, industryChart);
  }
  const usableCharts = outlook.charts.filter((chart) => chart.items.length > 0);
  if (usableCharts.length === 0) {
    throw new Error('No macro chart returned usable data; refusing to publish an empty site.');
  }

  const offlineCharts = outlook.charts.map((chart) => {
    writeJson(path.join(chartDataDirectory, `${chart.id}.json`), chart);
    const chunksByYear = new Map();
    chart.items.forEach((item) => {
      const year = /^\d{4}/.test(item.date || '') ? item.date.slice(0, 4) : 'undated';
      if (!chunksByYear.has(year)) chunksByYear.set(year, []);
      chunksByYear.get(year).push(item);
    });
    const chunks = [...chunksByYear.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([year, items]) => {
      const content = JSON.stringify(items) + '\n';
      const hash = contentHash(content);
      const relativePath = `offline/${chart.id}/items-${year}.${hash}.json`;
      fs.mkdirSync(path.dirname(path.join(dataDirectory, relativePath)), { recursive: true });
      fs.writeFileSync(path.join(dataDirectory, relativePath), content, 'utf8');
      return { year, path: `data/${relativePath}`, hash, bytes: Buffer.byteLength(content) };
    });
    const { items, ...extras } = chart;
    const extrasContent = JSON.stringify(extras) + '\n';
    const extrasHash = contentHash(extrasContent);
    const extrasRelativePath = `offline/${chart.id}/extras.${extrasHash}.json`;
    fs.mkdirSync(path.dirname(path.join(dataDirectory, extrasRelativePath)), { recursive: true });
    fs.writeFileSync(path.join(dataDirectory, extrasRelativePath), extrasContent, 'utf8');
    return {
      id: chart.id,
      signature: contentHash(extrasContent + chunks.map((chunk) => chunk.hash).join(':')),
      extras: { path: `data/${extrasRelativePath}`, hash: extrasHash, bytes: Buffer.byteLength(extrasContent) },
      chunks,
    };
  });
  const payload = {
    ...outlook,
    charts: outlook.charts.map((chart) => {
      const { items, rows, industryHistories, ...metadata } = chart;
      return { ...metadata, itemCount: items.length };
    }),
    generatedBy: 'DailyReview GitHub Pages build',
  };
  fs.writeFileSync(
    path.join(dataDirectory, 'outlook.json'),
    JSON.stringify(payload) + '\n',
    'utf8',
  );
  writeJson(path.join(dataDirectory, 'offline-manifest.json'), {
    schemaVersion: 1,
    fetchedAt: outlook.fetchedAt,
    charts: offlineCharts,
    datasets: offlineDatasets,
  });

  const failedCharts = outlook.charts.filter((chart) => chart.error && chart.items.length === 0);
  process.stdout.write(
    'Built ' + usableCharts.length + '/' + outlook.charts.length + ' charts' +
    (failedCharts.length ? ' (' + failedCharts.length + ' source failures)' : '') + '.\n',
  );
  failedCharts.forEach((chart) => {
    process.stdout.write('- ' + chart.title + ': ' + chart.error + '\n');
  });
}

build().catch((error) => {
  process.stderr.write((error.stack || error.message) + '\n');
  process.exitCode = 1;
});
