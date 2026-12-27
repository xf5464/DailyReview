(function (root) {
  'use strict';
  var rules = typeof module !== 'undefined' && module.exports ? require('./industry-drawdown-rules') : root.IndustryDrawdownRules;
  function selectRows(chart, mode, query, key, descending, threshold, months) {
    var text = String(query || '').trim().toLowerCase();
    return (chart && chart.rows || []).map(function (row) {
      return Object.assign({}, row, { peakAgeDays: rules.ageDays(row.highDate, row.date) });
    }).filter(function (row) {
      return (mode === 'all' || (mode === 'unavailable' ? row.status !== 'verified' :
        rules.matches(row, threshold, months))) &&
        (!text || (row.name + ' ' + row.code + ' ' + (row.etf ? row.etf.name + ' ' + row.etf.code + ' ' + row.etf.indexName : '')).toLowerCase().includes(text));
    }).slice().sort(function (a, b) {
      var left = a[key], right = b[key];
      var leftMissing = left === null || left === undefined;
      var rightMissing = right === null || right === undefined;
      if (leftMissing !== rightMissing) return leftMissing ? 1 : -1;
      var value = typeof left === 'number' && typeof right === 'number' ? left - right :
        String(left || '').localeCompare(String(right || ''), 'zh-CN');
      return (descending ? -value : value) || a.code.localeCompare(b.code);
    });
  }
  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function integer(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 0 }) : '--';
  }
  function reason(row) {
    if (row.error === 'invalid_history') return '历史数据异常';
    if (row.error === 'missing_history') return '历史数据缺失';
    return row.status === 'stale' ? '非本期行情' : '行情未能核实';
  }
  function table(rows, key, descending, onSort, threshold, months, direct, rolling) {
    var result = element('table', 'industry-drawdown-table');
    var head = element('thead');
    var header = element('tr');
    (direct ? [['name', '大主题 / 标的指数'], ['etfMarketCap', '直接跟踪ETF'], ['date', '行情日期'], ['highDate', rolling ? '近一年高点日期' : '历史高点日期'], ['drawdown', '回撤'], ['peakAgeDays', '距高点时间']] : [['name', '行业指数'], ['etfMarketCap', '对应ETF'], ['close', '收盘'], ['high', '最高收盘'], ['drawdown', '回撤'], ['peakAgeDays', '距高点时间']]).forEach(function (column) {
      var th = element('th');
      th.scope = 'col';
      if (key === column[0]) th.setAttribute('aria-sort', descending ? 'descending' : 'ascending');
      var button = element('button', 'industry-drawdown-sort', column[1] +
        (key === column[0] ? descending ? ' ↓' : ' ↑' : ''));
      button.type = 'button';
      button.addEventListener('click', function () { onSort(column[0]); });
      th.append(button); header.append(th);
    });
    head.append(header); result.append(head);
    var body = element('tbody');
    rows.forEach(function (row) {
      var tr = element('tr');
      var name = element('th', '', row.name);
      name.scope = 'row';
      var source = element('small', '', row.representativeIndex ? row.representativeIndex.name + ' · ' + row.representativeIndex.code : row.code);
      name.append(source);
      if (row.historyBasis === 'public-five-year') name.append(element('small','','近5年高点'));
      if (row.status !== 'verified') name.append(element('small', 'industry-drawdown-warning', reason(row)));
      var etfCell = element('td', 'industry-drawdown-etf');
      if (row.etf) {
        var etfLink = element('a', '', row.etf.name);
        etfLink.href = row.etf.profileUrl; etfLink.target = '_blank'; etfLink.rel = 'noopener noreferrer';
        etfCell.append(etfLink, element('small', '', row.etf.code),
          element('small', row.etf.matchKind === 'similar-industry' ? 'industry-drawdown-similar' : '',
            row.etf.matchKind === 'direct-tracker' ? '直接跟踪' : row.etf.matchKind === 'similar-industry' ? '相近行业' : '同行业'),
          element('small', '', '市值 ' + (row.etf.marketCap / 1e8).toFixed(2) + '亿元'),
          element('small', '', '跟踪：' + row.etf.indexName), element('small', '', row.etf.date));
        if (row.etf.similarity) {
          var evidence = row.etf.similarity;
          etfCell.append(element('small', '', '板块覆盖 ' + (evidence.boardCoverage * 100).toFixed(1) + '%（' + evidence.overlapCount + '/' + evidence.boardCount + '）'),
            element('small', '', '指数权重覆盖 ' + (evidence.weightCoverage * 100).toFixed(1) + '%'));
          var proof = element('details', 'industry-drawdown-proof');
          proof.append(element('summary', '', '匹配依据'));
          proof.append(element('small', '', '成分交并比 ' + (evidence.jaccard * 100).toFixed(1) + '%；板块成分日 ' + evidence.boardDate + '；指数成分日 ' + evidence.indexMembersDate + '；权重日 ' + evidence.indexDate));
          if (row.etf.comparisonPartial) proof.append(element('small', '', '部分候选数据未核实，仅比较已核实候选'));
          var evidenceLink = element('a', '', '指数官方权重'); evidenceLink.href = evidence.indexSourceUrl; evidenceLink.target = '_blank'; evidenceLink.rel = 'noopener noreferrer'; proof.append(evidenceLink);
          etfCell.append(proof);
        }
        if (row.etfStale) etfCell.append(element('small', 'industry-drawdown-warning', '历史快照'));
      } else {
        etfCell.textContent = row.etfStatus === 'no_verified_match' ? '暂无已核实匹配' : '待核实';
        etfCell.title = row.etfError || '尚未核实到符合行业匹配规则的A股场内ETF，不以无关行业或商品ETF替代';
      }
      var close = element('td', '', direct ? row.date || '--' : integer(row.close));
      if (!direct && row.date) close.append(element('small', '', row.date));
      var high = element('td', '', direct ? row.highDate || '--' : integer(row.high));
      if (!direct && row.high !== null) {
        high.append(element('small', '', row.highDate || '日期暂缺'));
        high.title = '行业历史覆盖：' + row.coverageStart + ' 至 ' + row.coverageEnd;
      }
      var age = element('td', 'industry-drawdown-age', rules.ageLabel(row.highDate, row.date));
      if (row.peakAgeDays !== null) age.title = row.highDate + ' 至 ' + row.date + '，共' + row.peakAgeDays + '天';
      tr.append(name, etfCell, close, high, element('td', rules.matches(row, threshold, months) ? 'industry-drawdown-deep' : '',
        typeof row.drawdown === 'number' ? row.drawdown.toFixed(2) + '%' : '--'), age);
      body.append(tr);
    });
    if (!rows.length) {
      var empty = element('td', 'empty-cell', '当前筛选无符合项目');
      empty.colSpan = 6;
      var line = element('tr'); line.append(empty); body.append(line);
    }
    result.append(body); return result;
  }
  function summary(chart, threshold, months) {
    var selected = rules.options(threshold, months);
    var windowLabel = rules.windows.find(function (item) { return item.months === selected.months; }).label;
    var count = selectRows(chart, 'matched', '', 'drawdown', true, selected.threshold, selected.months).length;
    if (chart.highBasis === 'rolling-one-year-highest-close') return '数据日期 ' + chart.asOf + ' · 近一年高点 · 已核实 ' + chart.verifiedCount + '/' + chart.totalCount + '类 · 匹配 ' + count + '类' + (chart.unclassifiedIndexCount ? ' · 待归类标的 ' + chart.unclassifiedIndexCount + '个' : '') + (chart.complete ? '' : ' · 数据尚不完整');
    if (chart.groupingBasis === 'broad-theme-largest-etf') return '数据日期 ' + chart.asOf + ' · 大主题已核实 ' + chart.verifiedCount + '/' + chart.totalCount + ' · 匹配 ' + count + '个' + (chart.unclassifiedIndexCount ? ' · 待归类标的 ' + chart.unclassifiedIndexCount + '个' : '') + (chart.complete ? '' : ' · 数据尚不完整');
    if (chart.sourceIdentity === 'etf-tracked-index') return '数据日期 ' + chart.asOf + ' · 已确认标的 ' + chart.confirmedTargetCount + '个 · 历史已核实 ' + chart.historyVerifiedCount + '个 · 完整核实 ' + chart.verifiedCount + '/' + chart.totalCount + ' · 匹配 ' + count + '个' + (chart.complete ? '' : ' · 数据尚不完整');
    return '数据日期 ' + chart.asOf + ' · 已核实 ' + chart.verifiedCount + '/' + chart.totalCount +
      ' · 回撤≥' + selected.threshold + '%且距高点≤' + windowLabel + '：' + count + '个 · 未核实 ' + chart.unavailableCount + '个' +
      ' · ETF已匹配 ' + (chart.etfMatchedCount || 0) + '/' + chart.totalCount + '（相近行业 ' + (chart.etfSimilarCount || 0) + '个）';
  }
  function benchmarkList(chart) {
    var box=element('div','industry-drawdown-preview');
    (chart.benchmarks || []).forEach(function(row){
      var line=element('div'),name=element('span','',row.name);
      name.append(element('small','',row.status==='verified' ? (chart.benchmarkHighBasis==='rolling-three-year-highest-close'?'距近3年高点 ':'距历史高点 ')+rules.ageLabel(row.highDate,row.date) : '行情待核实'));
      line.append(name,element('strong','industry-drawdown-deep',row.status==='verified' ? row.drawdown.toFixed(2)+'%' : '--'));box.append(line);
    });return box;
  }
  function renderCard(target, chart, onOpen) {
    target.replaceChildren();
    if (chart.sourceIdentity === 'etf-tracked-index') target.append(benchmarkList(chart));
    target.append(element('p', 'industry-drawdown-summary', summary(chart)));
    var rows = selectRows(chart, 'matched', '', 'drawdown', true).slice(0, 5);
    var list = element('div', 'industry-drawdown-preview');
    rows.forEach(function (row) {
      var line = element('div');
      var industryName = element('span', '', row.name);
      industryName.append(element('small', '', row.etf ? (row.etf.matchKind === 'similar-industry' ? '相近行业：' : '') + row.etf.name + ' · ' + row.etf.code : row.etfStatus === 'no_verified_match' ? '暂无已核实匹配ETF' : 'ETF待核实'));
      line.append(industryName, element('strong', 'industry-drawdown-deep', row.drawdown.toFixed(2) + '%'));
      list.append(line);
    });
    if (!rows.length) list.append(element('p', '', '已核实指数中暂无回撤≥50%且距高点≤1年的项目'));
    var button = element('button', 'secondary-button', chart.groupingBasis === 'broad-theme-largest-etf' ? '查看全部大主题回撤' : chart.sourceIdentity === 'etf-tracked-index' ? '查看全部ETF标的回撤' : '查看全部行业回撤');
    button.type = 'button'; button.addEventListener('click', onOpen);
    target.append(list, button);
  }
  function open(chart) {
    var existing = document.getElementById('industryDrawdownDialog');
    if (existing) existing.remove();
    var dialog = element('dialog', 'industry-drawdown-dialog');
    dialog.id = 'industryDrawdownDialog'; dialog.setAttribute('aria-labelledby', 'industryDrawdownTitle');
    var panel = element('div', 'industry-drawdown-panel');
    var header = element('div', 'industry-detail-header');
    var direct = chart.sourceIdentity === 'etf-tracked-index';
    var rolling = chart.highBasis === 'rolling-one-year-highest-close';
    var title = element('h2', '', rolling ? 'ETF行业主题近一年回撤' : chart.groupingBasis === 'broad-theme-largest-etf' ? 'ETF大主题高点回撤' : direct ? 'ETF标的指数高点回撤' : '行业高点回撤'); title.id = 'industryDrawdownTitle';
    var close = element('button', 'dialog-close-button', '×');
    close.type = 'button'; close.setAttribute('aria-label', '关闭行业回撤');
    close.addEventListener('click', function () { dialog.close(); });
    header.append(title, close);
    var controls = element('div', 'industry-drawdown-controls');
    var mode = element('select'); mode.setAttribute('aria-label', '行业回撤筛选');
    [['matched', '符合筛选条件'], ['all', '全部' + chart.totalCount + (chart.groupingBasis === 'broad-theme-largest-etf' ? '个大主题' : direct ? '个指数' : '个板块')], ['unavailable', '未核实 / 旧数据']].forEach(function (item) {
      var option = element('option', '', item[1]); option.value = item[0]; mode.append(option);
    });
    var search = element('input'); search.type = 'search'; search.placeholder = '搜索行业或代码'; search.setAttribute('aria-label', '搜索行业或代码');
    var thresholdLabel = element('label', '', '最小回撤');
    var threshold = element('select'); threshold.setAttribute('aria-label', '最小回撤');
    rules.thresholds.forEach(function (value) {
      var option = element('option', '', value + '%'); option.value = String(value); threshold.append(option);
    });
    threshold.value = '50'; thresholdLabel.append(threshold);
    var windowLabel = element('label', '', '距高点不超过');
    var windowSelect = element('select'); windowSelect.setAttribute('aria-label', '距高点时间范围');
    rules.windows.forEach(function (item) {
      var option = element('option', '', item.label); option.value = String(item.months); windowSelect.append(option);
    });
    windowSelect.value = '12'; windowLabel.append(windowSelect);
    controls.append(mode, search, thresholdLabel);
    if (!rolling) controls.append(windowLabel);
    var status = element('p', 'industry-drawdown-summary', summary(chart)); status.setAttribute('role', 'status');
    var note = element('p', 'industry-drawdown-note', rolling ? '先按主题归类，按当日规模选最大ETF；计算实际跟踪指数的滚动近一年最高收盘回撤。沪深300、科创50固定按滚动近三年最高收盘。' : chart.groupingBasis === 'broad-theme-largest-etf' ? '先按大主题归类，再在每类全部候选中选当日场内总市值最大的ETF，按它实际跟踪指数的完整历史最高收盘计算。主题名不是独立指数，实际指数在表内注明。综合跨行业、地区、所有制、风格类不计入独立主题。沪深300与科创50固定显示，恒生两项若为代表指数则按近5年。' : direct ? '行业及产业主题的实际ETF标的指数；相同指数仅保留当日场内总市值最大且核实全部候选的一只ETF。历史最高收盘用于计算回撤，时间窗口只筛选高点日期。沪深300和科创50固定显示、不参与行业统计。旧行情、未验证行情或基金规模不参与筛选。恒生A股电网设备与专精特新企业使用官方近5年历史（已标注）；不公开底层行情历史。' : '使用同花顺固定' + chart.totalCount +
      '个板块与历史缓存。回撤＝1－收盘÷历史最高收盘；大于等于所选跌幅且高点日期距该行行情日不超过所选时长才入选。时间窗口不会重算历史高点。高点取现有完整历史范围，覆盖起点见高点提示。缺失或旧行情不参与筛选。对应ETF按相关行业候选中的场内总市值选最大一只，并非直接跟踪同花顺行业指数；同行业优先；相近行业须按同花顺完整成分与指数权重重新核实，显示覆盖率与证据日期。实际跟踪指数与市值日期单独列出。');
    var wrap = element('div'); var sortKey = 'drawdown'; var descending = true;
    function render() {
      var rows = selectRows(chart, mode.value, search.value, sortKey, descending, threshold.value, rolling ? 12 : windowSelect.value);
      status.textContent = summary(chart, threshold.value, windowSelect.value) + ' · 当前显示 ' + rows.length + '个';
      threshold.disabled = windowSelect.disabled = mode.value !== 'matched';
      wrap.replaceChildren(table(rows, sortKey, descending, function (key) {
        descending = key === sortKey ? !descending : key !== 'name'; sortKey = key; render();
      }, threshold.value, rolling ? 12 : windowSelect.value, direct, rolling));
    }
    mode.addEventListener('change', render); search.addEventListener('input', render);
    threshold.addEventListener('change', render); windowSelect.addEventListener('change', render);
    panel.append(header); if (direct) panel.append(benchmarkList(chart)); panel.append(status, note, controls, wrap); dialog.append(panel); document.body.append(dialog);
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    render(); dialog.showModal(); close.focus({ preventScroll: true });
  }
  var api = { selectRows: selectRows, summary: summary, renderCard: renderCard, open: open };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IndustryDrawdownView = api;
})(typeof window !== 'undefined' ? window : globalThis);
