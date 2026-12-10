(function (root) {
  'use strict';
  function selectRows(chart, mode, query, key, descending) {
    var text = String(query || '').trim().toLowerCase();
    return (chart && chart.rows || []).filter(function (row) {
      return (mode === 'all' || (mode === 'unavailable' ? row.status !== 'verified' :
        row.status === 'verified' && row.drawdown > 50)) &&
        (!text || (row.name + ' ' + row.code).toLowerCase().includes(text));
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
    if (row.error === 'history_quota_exceeded') return '历史行情额度不足';
    if (row.error === 'permission_denied') return '行情权限不足';
    if (row.error === 'rate_limited') return '行情请求限流';
    return row.status === 'stale' ? '非本期行情' : '行情未能核实';
  }
  function table(rows, key, descending, onSort) {
    var result = element('table', 'industry-drawdown-table');
    var head = element('thead');
    var header = element('tr');
    [['name', '行业指数'], ['close', '收盘'], ['high', '历史高点'], ['drawdown', '回撤']].forEach(function (column) {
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
      var source = element('small', '', row.code);
      name.append(source);
      if (row.status !== 'verified') name.append(element('small', 'industry-drawdown-warning', reason(row)));
      var close = element('td', '', integer(row.close));
      if (row.date) close.append(element('small', '', row.date));
      var high = element('td', '', integer(row.high));
      if (row.high !== null) {
        high.append(element('small', '', row.highDate || '日期暂缺'));
        high.title = '富途历史覆盖：' + row.coverageStart + ' 至 ' + row.coverageEnd;
      }
      tr.append(name, close, high, element('td', row.drawdown > 50 ? 'industry-drawdown-deep' : '',
        typeof row.drawdown === 'number' ? row.drawdown.toFixed(2) + '%' : '--'));
      body.append(tr);
    });
    if (!rows.length) {
      var empty = element('td', 'empty-cell', '当前筛选无符合项目');
      empty.colSpan = 4;
      var line = element('tr'); line.append(empty); body.append(line);
    }
    result.append(body); return result;
  }
  function summary(chart) {
    return '数据日期 ' + chart.asOf + ' · 已核实 ' + chart.verifiedCount + '/' + chart.totalCount +
      ' · 超过50%：' + chart.matchedCount + '个 · 未核实 ' + chart.unavailableCount + '个';
  }
  function renderCard(target, chart, onOpen) {
    target.replaceChildren(element('p', 'industry-drawdown-summary', summary(chart)));
    var rows = selectRows(chart, 'matched', '', 'drawdown', true).slice(0, 5);
    var list = element('div', 'industry-drawdown-preview');
    rows.forEach(function (row) {
      var line = element('div');
      line.append(element('span', '', row.name), element('strong', 'industry-drawdown-deep', row.drawdown.toFixed(2) + '%'));
      list.append(line);
    });
    if (!rows.length) list.append(element('p', '', '已核实指数中暂无回撤超过50%的项目'));
    var button = element('button', 'secondary-button', '查看全部行业回撤');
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
    var title = element('h2', '', '行业高点回撤'); title.id = 'industryDrawdownTitle';
    var close = element('button', 'dialog-close-button', '×');
    close.type = 'button'; close.setAttribute('aria-label', '关闭行业回撤');
    close.addEventListener('click', function () { dialog.close(); });
    header.append(title, close);
    var controls = element('div', 'industry-drawdown-controls');
    var mode = element('select'); mode.setAttribute('aria-label', '行业回撤筛选');
    [['matched', '回撤超过50%'], ['all', '全部131个指数'], ['unavailable', '未核实 / 旧数据']].forEach(function (item) {
      var option = element('option', '', item[1]); option.value = item[0]; mode.append(option);
    });
    var search = element('input'); search.type = 'search'; search.placeholder = '搜索行业或代码'; search.setAttribute('aria-label', '搜索行业或代码');
    controls.append(mode, search);
    var status = element('p', 'industry-drawdown-summary', summary(chart)); status.setAttribute('role', 'status');
    var note = element('p', 'industry-drawdown-note', '固定名单记录于' + chart.universeAsOf +
      '。回撤＝1－收盘÷历史最高盘中点位；严格超过50%才入选。高点使用富途可用全历史序列。缺失或旧行情不参与本期筛选。数据以已发布日期为准。');
    var wrap = element('div'); var sortKey = 'drawdown'; var descending = true;
    function render() {
      wrap.replaceChildren(table(selectRows(chart, mode.value, search.value, sortKey, descending), sortKey, descending, function (key) {
        descending = key === sortKey ? !descending : key !== 'name'; sortKey = key; render();
      }));
    }
    mode.addEventListener('change', render); search.addEventListener('input', render);
    panel.append(header, status, note, controls, wrap); dialog.append(panel); document.body.append(dialog);
    dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
    render(); dialog.showModal(); close.focus({ preventScroll: true });
  }
  var api = { selectRows: selectRows, summary: summary, renderCard: renderCard, open: open };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IndustryDrawdownView = api;
})(typeof window !== 'undefined' ? window : globalThis);
