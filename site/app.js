(function () {
  'use strict';

  var MARKET_API_URL = 'https://dailyreview-reader.xf5464.workers.dev/market-api';
  var MARKET_CACHE_KEY = 'daily-review.market-overview-cache.v1';
  var MARKET_COLUMNS_KEY = 'daily-review.market-overview-columns.v1';
  var MARKET_REFRESH_INTERVAL = 60000;
  var A_SHARE_PE_API_URL = 'https://dailyreview-reader.xf5464.workers.dev/a-share-pe-api';
  var aSharePeRefreshPromise = null;
  var aSharePeLastAttempt = 0;
  var peHistoryData = null;
  var peHistoryController = null;
  var peHistoryRequestId = 0;
  var peHistoryLoading = false;
  var peHistoryError = '';
  var pePercentileHistories = new Map();
  var pePercentileLoads = new Map();

  var CHART_IDS = [
    'aShareIndustryDrawdown',
    'ngaDailyTopics', 'ngaDailyReplies',
    'marginTradeInvestors', 'marginAverageGuarantee', 'marginMarketCapRatio', 'marginTotalBalance', 'marginTradeRatio', 'marginDebtInvestors',
    'aSharePe', 'shTurnoverRate', 'szTurnoverRate',
    'usEconomicCalendar', 'treasuryYield', 'treasuryYield30', 'federalFundsRate', 'cpi', 'pce', 'gold', 'silver', 'centralBankGoldPurchases', 'bitcoin',
    'federalDebt', 'jpyUsd', 'brentOil', 'wtiOil', 'copper', 'naturalGas', 'aShareTurnover', 'aShareMarginBalance', 'aShareActiveMarketValueThs', 'aShareIndustryConcentration', 'aShareSentimentThs', 'aShareNewAccountsThs', 'filmCinemaShareholders', 'filmFinancing', 'nationalTeamWideEtf',
    'nasdaq100Pe', 'ndx', 'sp500', 'vix', 'treasurySpread',
    'highYieldSpread', 'broadDollar', 'ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders',
    'initialClaims', 'unemploymentRate', 'consumerConfidence', 'financialConditions', 'etfOfficialPremium159941', 'etfPremium159941'
  ];

  var TITLES = {
    aShareIndustryDrawdown: '行业高点回撤',
    ngaDailyTopics: 'NGA 每日新帖',
    ngaDailyReplies: 'NGA 新帖累计回复',
    marginTradeInvestors: '参与交易的投资者数量',
    marginAverageGuarantee: '融资融券平均维持担保比例',
    marginMarketCapRatio: '两融余额占A股流通市值比重',
    marginTotalBalance: '融资融券余额',
    marginTradeRatio: '两融交易额占A股交易额比重',
    marginDebtInvestors: '有融资融券负债的投资者数量',
    shTurnoverRate: '沪市A股换手率',
    szTurnoverRate: '深市A股换手率',
    aSharePe: 'A股 PE',
    usEconomicCalendar: '未来12个月美国经济日历',
    treasuryYield: '美国 10 年期国债收益率',
    treasuryYield30: '美国 30 年期国债收益率',
    federalFundsRate: '美联储有效联邦基金利率',
    cpi: '美国 CPI 同比',
    pce: '美国 PCE 同比',
    gold: '黄金价格',
    silver: '全球白银价格',
    centralBankGoldPurchases: '全球央行净购金量',
    bitcoin: '比特币价格',
    federalDebt: '美国联邦债务总额',
    jpyUsd: '日元兑美元汇率',
    brentOil: '布伦特原油价格',
    wtiOil: 'WTI 原油价格',
    copper: '全球铜价',
    naturalGas: 'Henry Hub 天然气价格',
    aShareTurnover: 'A股全A成交额',
    aShareMarginBalance: 'A股融资余额（三市）',
    aShareActiveMarketValueThs: 'A股活跃市值（同花顺公式版）',
    aShareIndustryConcentration: 'A股行业资金集中度',
    aShareSentimentThs: '同花顺情绪指数',
    aShareNewAccountsThs: 'A股每月新增开户数',
    filmCinemaShareholders: '影视院线成分股股东人数',
    filmFinancing: '电影融资',
    nationalTeamWideEtf: '国家队宽基 ETF 持仓市值',
    nasdaq100Pe: '纳斯达克100市盈率（NDX）',
    ndx: 'NDX（纳斯达克100指数）',
    sp500: '标普500指数（SPX）',
    vix: 'VIX恐慌指数',
    treasurySpread: '美国10年-2年国债利差',
    highYieldSpread: '美国高收益债信用利差',
    broadDollar: '美元指数（DXY）',
    ismManufacturingPmi: '美国 ISM 制造业 PMI',
    ismSupplierDeliveries: '美国 ISM 供应商交付指数',
    ismNewOrders: '美国 ISM 新订单指数',
    ismBacklogOrders: '美国 ISM 订单积压指数',
    initialClaims: '美国初次申请失业金人数',
    unemploymentRate: '美国失业率',
    consumerConfidence: '美国消费者信心指数',
    etfOfficialPremium159941: '159941 官方净值溢价率',
    etfPremium159941: '159941 IOPV参考溢价率',
    financialConditions: '美国金融状况指数'
  };

  var CATEGORIES = {
    aShareIndustryDrawdown: 'A股行业',
    ngaDailyTopics: '论坛活跃度',
    ngaDailyReplies: '论坛活跃度',
    shTurnoverRate: '市场交易热度',
    szTurnoverRate: '市场交易热度',
    aSharePe: 'A股估值',
    usEconomicCalendar: '经济日历',
    treasuryYield: '利率',
    treasuryYield30: '长期利率',
    federalFundsRate: '政策利率',
    cpi: '通胀',
    pce: '通胀',
    gold: '避险资产',
    silver: '贵金属',
    centralBankGoldPurchases: '官方黄金需求',
    bitcoin: '数字资产',
    federalDebt: '财政',
    jpyUsd: '外汇',
    brentOil: '能源',
    wtiOil: '能源',
    copper: '工业金属',
    naturalGas: '能源',
    aShareTurnover: 'A股市场',
    aShareMarginBalance: 'A股杠杆资金',
    aShareActiveMarketValueThs: 'A股市场活跃度',
    aShareIndustryConcentration: 'A股行业资金',
    aShareSentimentThs: 'A股市场情绪',
    aShareNewAccountsThs: 'A股投资者参与',
    filmCinemaShareholders: '影视院线',
    filmFinancing: '影视院线',
    nationalTeamWideEtf: 'A股机构持仓',
    nasdaq100Pe: '美股估值',
    ndx: '美股指数',
    sp500: '美股指数',
    vix: '风险偏好',
    treasurySpread: '利率曲线',
    highYieldSpread: '信用风险',
    broadDollar: '美元流动性',
    ismManufacturingPmi: '制造业景气',
    ismSupplierDeliveries: '供应链',
    ismNewOrders: '制造业订单',
    ismBacklogOrders: '制造业订单',
    initialClaims: '就业',
    unemploymentRate: '就业',
    consumerConfidence: '消费者信心',
    etfOfficialPremium159941: '官方净值溢价',
    etfPremium159941: 'IOPV参考溢价',
    financialConditions: '金融压力'
  };

  var DESCRIPTIONS = {
    aShareIndustryDrawdown: '复用东方财富86个行业板块已有历史。以最新收盘相对现有历史范围最高收盘计算回撤，默认回撤≥50%且高点距行情日不超过1年，可调整跌幅和时间；未核实与旧行情单独展示。',
    ngaDailyTopics: 'NGA 杂谈版（fid=510567）按北京时间统计每日新建主题数。今天为当日累计；缺失日期不补零；仅统计公开可见内容。',
    ngaDailyReplies: 'NGA 杂谈版（fid=510567）按发帖日分组，汇总这些新帖在采集时的累计回复数，含后续日期回复、不含首帖。历史值会更新；仅统计公开可见内容。',
    shTurnoverRate: '沪市主板A股与科创板成交额合计除以总市值合计，乘100%；不含B股，不是自由流通换手率。默认近三年中秩百分位，详情可改年数。',
    szTurnoverRate: '深市主板A股与创业板A股成交额合计除以总市值合计，乘100%；不含B股，不是自由流通换手率。默认近三年中秩百分位，详情可改年数。',
    aSharePe: 'A50 按中证A50（非富时A50），全A按中证全指；创业板、科创板为全板平均PE，科创50为指数PE。打开时联网获取来源最新交易日估值，并非逐秒盘中PE；各项分别标明口径、数据日期与缓存状态。',
    usEconomicCalendar: '按美国官方已公布日程汇总未来 12 个月的 CPI、PCE、非农就业和美联储议息会议。CPI 与非农取自美国劳工统计局，PCE 取自美国经济分析局，美联储会议取自 FOMC 官方日历；尚未正式公布的月份不推测日期。',
    treasuryYield: '美国 10 年期国债的市场收益率，是长期无风险利率和资产定价的重要基准。上升通常意味着融资成本与估值折现率提高。',
    treasuryYield30: '美国 30 年期国债的市场收益率，反映更长期的利率、通胀和期限风险预期，对长期资产的利率变化更敏感。',
    federalFundsRate: '美国存款类机构隔夜无担保联邦基金交易的成交量加权中位利率，由纽约联储计算。本图使用日度有效联邦基金利率（EFFR），用于观察美联储政策利率实际运行水平。',
    cpi: '美国消费者价格指数（CPI）的同比涨幅，衡量居民购买的一篮子商品和服务相对一年前的价格变化。',
    pce: '美国个人消费支出价格指数（PCE）的同比涨幅。本图为总体 PCE，而非核心 PCE。',
    gold: '伦敦现货黄金的美元价格，单位为美元/盎司，常受实际利率、美元、通胀预期和避险需求影响。',
    silver: 'IMF 全球白银基准价的月度平均值，单位为美元/盎司。白银同时具有贵金属与工业原料属性，价格会受到美元、实际利率和工业需求影响。',
    centralBankGoldPurchases: '世界黄金协会按季度统计的全球央行及其他官方机构净购金量，即买入量减去卖出量，剔除互换与 Delta 对冲影响。正值表示净买入，负值表示净卖出，单位为吨。',
    bitcoin: '比特币兑美元的市场价格。该资产全天候交易、波动较大，通常受流动性、风险偏好、监管和资金流入影响。',
    federalDebt: '美国财政部记录的联邦债务总额，包括公众持有债务和政府内部持有债务，单位换算为万亿美元。',
    jpyUsd: '一美元可兑换的日元数量。数值上升表示美元兑日元走强、日元贬值；数值下降表示日元升值。',
    brentOil: '主序列为 EIA 布伦特原油日度现货价。现货数据尚未发布的最近日期，使用 Brent 近月期货相对最后重叠日的涨跌幅推算临时值，以虚线显示；EIA 发布后自动替换。',
    wtiOil: '主序列为 EIA WTI 原油日度现货价。现货数据尚未发布的最近日期，使用 WTI 近月期货相对最后重叠日的涨跌幅推算临时值，以虚线显示；EIA 发布后自动替换。',
    copper: 'IMF 全球铜基准价的月度平均值，单位为美元/吨。铜对制造业、建筑、电网和新能源需求较敏感，常用于观察全球工业周期。',
    naturalGas: '美国路易斯安那州 Henry Hub 天然气日度现货价格，单位为美元/MMBtu，由美国能源信息署 EIA 发布。',
    aShareTurnover: 'A 股全市场当日成交金额，单位为亿元。它主要反映市场交易活跃度和资金参与度，不直接代表指数涨跌方向。',
    aShareMarginBalance: '沪、深、北三市融资余额合计，单位为亿元，表示投资者尚未偿还的融资买入金额。余额上升通常代表杠杆资金净流入，但不等同于市场一定上涨。',
    aShareActiveMarketValueThs: '按同花顺指标平台公开用户公式计算：上证指数与深证综指成交额之和，再取 SMA(10,1)，单位为亿元。它是可复现的成交活跃度平滑指标，并非指南针原版 0AMV，也不是同花顺官方统一指数。',
    aShareIndustryConcentration: '以东方财富行业板块日成交额计算。主图 C5 为成交额最高的 5 个行业占全部行业成交额的比例；HHI 为各行业成交额占比平方和（0–10000）。数值升高表示资金更集中在少数行业，降低表示行业间更分散。FRED 没有匹配的日度 A 股行业成交额序列。',
    aShareSentimentThs: '同花顺官方情绪指数（883404）的日度收盘点位，用于观察 A 股市场情绪变化。该指数历史自 2022 年 8 月开始，点位高低应结合自身历史区间比较。',
    aShareNewAccountsThs: '上交所统计月报的沪市 A 股新开户数，包含个人和机构账户，单位为万户；不是全市场去重新增投资者。',
    filmFinancing: '电影列表中有融资余额记录的股票。N日变化为截至该股票数据日期的融资余额减去N个交易日前余额，单位亿。缺少对比日数据时显示--，点击列标题切换升降序。',
    filmCinemaShareholders: '同花顺影视院线（881274）全部成分股的季度股东人数和当前流通市值。总表支持季度翻页与排序；点击股票可查看股东人数及连续周线收盘价双轴历史。',
    nationalTeamWideEtf: '合并中央汇金与中央证金公开披露的宽基 ETF 持仓，按报告期最近可用 ETF 价格估算总持仓市值。详情可逐报告季度翻页，并按总额或宽基指数查看可选时间段曲线。',
    nasdaq100Pe: '纳斯达克 100 指数的滚动市盈率（TTM），即指数市值相对过去 12 个月盈利的倍数，用于观察估值高低。',
    ndx: '纳斯达克 100 指数点位，覆盖纳斯达克上市的主要非金融公司，科技和成长型公司的权重较高。',
    sp500: '标普 500 指数点位，覆盖美国约 500 家大型上市公司，是衡量美国大盘股表现的核心基准之一。',
    vix: '由标普 500 期权价格推算的未来约 30 天预期波动率。数值越高，通常表示市场不确定性和避险情绪越强。',
    treasurySpread: '美国 10 年期与 2 年期国债收益率之差。负值代表收益率曲线倒挂。',
    highYieldSpread: '美国高收益债相对同期限美国国债的期权调整利差。利差扩大通常表示信用风险和融资压力上升。',
    broadDollar: 'ICE 美元指数（DXY），由欧元、日元、英镑、加元、瑞典克朗和瑞士法郎六种货币构成，不含人民币。本图使用 FRED H.10 双边汇率按 ICE 固定权重公式重建，数值上升表示美元相对该货币篮子走强。',
    ismManufacturingPmi: '美国供应管理协会（ISM）制造业采购经理人综合扩散指数。高于 50 通常表示制造业活动扩张，低于 50 表示收缩。',
    ismSupplierDeliveries: '美国 ISM 制造业供应商交付扩散指数。该分项方向与一般速度指标相反：高于 50 表示交付变慢，低于 50 表示交付加快。',
    ismNewOrders: '美国 ISM 制造业新订单扩散指数，衡量受访企业新订单相对上月的变化。高于 50 表示新订单总体增加，低于 50 表示减少。',
    ismBacklogOrders: '美国 ISM 制造业订单积压扩散指数，衡量尚未完成订单相对上月的变化。高于 50 表示积压增加，低于 50 表示积压减少。',
    initialClaims: '美国每周首次申请失业保险的人数，是观察裁员和劳动力市场转弱的高频领先指标。',
    unemploymentRate: '美国劳工统计局按月公布的季节调整失业率，表示失业人口占劳动力人口的比例。上升通常意味着劳动力市场走弱。',
    consumerConfidence: '密歇根大学消费者调查指数，FRED 序列 UMCSENT，月度发布；与谘商会 CCI 不同。',
    etfOfficialPremium159941: '广发纳斯达克100 ETF（159941）的场内未复权收盘价 ÷ 同一净值归属日官方单位净值 − 1；历史序列不能与 IOPV 参考溢价混用。',
    etfPremium159941: '广发纳斯达克100 ETF（159941）的同一收盘时点参考溢价率：收盘价 ÷ IOPV − 1。不是滞后基金净值溢价；仅显示可核验的数据日期。',
    financialConditions: '芝加哥联储金融状况指数（NFCI）。零值附近代表历史平均，正值偏紧，负值偏松。'
  };

  var COLORS = {
    usEconomicCalendar: '#1f5fd2',
    treasuryYield: '#1f5fd2',
    treasuryYield30: '#1685a9',
    federalFundsRate: '#7048a8',
    cpi: '#c23b3b',
    pce: '#7c3aed',
    gold: '#b7791f',
    silver: '#64748b',
    centralBankGoldPurchases: '#9a6a16',
    bitcoin: '#e67e00',
    federalDebt: '#256f5b',
    jpyUsd: '#b3336f',
    brentOil: '#52606d',
    wtiOil: '#8a5a2b',
    copper: '#b05a2a',
    naturalGas: '#2d7d5f',
    aShareTurnover: '#b84f16',
    aShareMarginBalance: '#0f766e',
    aShareActiveMarketValueThs: '#c2410c',
    aShareIndustryConcentration: '#9333ea',
    aShareSentimentThs: '#d9465f',
    aShareNewAccountsThs: '#2563eb',
    filmCinemaShareholders: '#7c3aed',
    filmFinancing: '#0f766e',
    nationalTeamWideEtf: '#b45309',
    nasdaq100Pe: '#6a42c2',
    ndx: '#335cc7',
    sp500: '#16806a',
    vix: '#d14343',
    treasurySpread: '#5b66c9',
    highYieldSpread: '#9a5c1f',
    broadDollar: '#367493',
    ismManufacturingPmi: '#7c3aed',
    ismSupplierDeliveries: '#0f766e',
    ismNewOrders: '#2563eb',
    ismBacklogOrders: '#c2410c',
    initialClaims: '#7e57a6',
    unemploymentRate: '#b45309',
    consumerConfidence: '#0e7490',
    etfOfficialPremium159941: '#b45309',
    etfPremium159941: '#b45309',
    financialConditions: '#246b5e'
  };

  var RANGES = {
    day1: { label: '1天', days: 1 },
    week1: { label: '1周', days: 7 },
    week2: { label: '2周', days: 14 },
    week4: { label: '4周', days: 28 },
    month1: { label: '1个月', months: 1 },
    month3: { label: '3个月', months: 3 },
    month6: { label: '6个月', months: 6 },
    year1: { label: '1年', months: 12 },
    year2: { label: '2年', months: 24 },
    year3: { label: '3年', months: 36 },
    year5: { label: '5年', months: 60 },
    year7: { label: '7年', months: 84 },
    year10: { label: '10年', months: 120 },
    year15: { label: '15年', months: 180 },
    year20: { label: '20年', months: 240 },
    year25: { label: '25年', months: 300 },
    year30: { label: '30年', months: 360 }
  };

  var STORAGE_KEY = 'daily-review.overall-situation-config.v2';
  var GROUP_ORDER_VERSION = 5;
  var LINE_WIDTH_STORAGE_KEY = 'daily-review.chart-line-width.v1';
  var QUARTER_POINT_SIZE_STORAGE_KEY = 'daily-review.quarter-point-size.v1';
  var DEFAULT_LINE_WIDTH = 1;
  var DEFAULT_QUARTER_POINT_SIZE = 4.5;
  var ECONOMIC_CALENDAR_TYPES = [
    { id: 'cpi', label: 'CPI', color: '#c23b3b' },
    { id: 'pce', label: 'PCE', color: '#7c3aed' },
    { id: 'payrolls', label: '非农就业', color: '#16806a' },
    { id: 'fomc', label: '美联储议息', color: '#1f5fd2' }
  ];
  var DEFAULT_ECONOMIC_CALENDAR_TYPES = ECONOMIC_CALENDAR_TYPES.map(function (item) { return item.id; });
  var OFFLINE_DATA_CACHE = 'daily-review-data-v1';
  var OFFLINE_STATE_PATH = 'data/offline-state.json';
  var DEFAULT_FORECAST_CONDITIONS = {
    ndxDrawdownPercent: 30,
    vixLevel: 30,
    unemploymentRatePercent: 6,
    sahmRulePoints: 0.5
  };
  var FORECAST_DATA_OPTIONS = [
    { kind: 'ndx', chartId: 'ndx', label: 'NDX 距历史最高点回撤', decimals: 2, unit: '%' },
    { kind: 'vix', chartId: 'vix', label: 'VIX 恐慌指数', decimals: 2, unit: ' 点' },
    { kind: 'unemployment', chartId: 'unemploymentRate', label: '美国失业率', decimals: 1, unit: '%' },
    { kind: 'chinaFilmMargin', label: '中国电影融资余额变动绝对值', decimals: 2, unit: ' 万元' },
    { kind: 'sahm', chartId: 'sahmRule', label: '萨姆规则衰退指标', decimals: 2, unit: ' 个百分点' }
  ];
  var FORECAST_DATA_PAGE_SIZE = 200;
  var forecastDataRows = [];
  var forecastDataKinds = [];
  var forecastDataRenderedCount = 0;
  var quarterlyPointSize = DEFAULT_QUARTER_POINT_SIZE;
  var DEFAULT_CONFIG = {
    groupOrderVersion: GROUP_ORDER_VERSION,
    chartsPerRow: 4,
    forecastConditions: clone(DEFAULT_FORECAST_CONDITIONS),
    economicCalendarTypes: DEFAULT_ECONOMIC_CALENDAR_TYPES.slice(),
    chartOrder: [
      'ngaDailyTopics', 'ngaDailyReplies',
      'aSharePe', 'shTurnoverRate', 'szTurnoverRate',
      'usEconomicCalendar', 'treasuryYield30', 'jpyUsd', 'gold', 'aShareTurnover', 'aShareMarginBalance', 'aShareActiveMarketValueThs', 'aShareIndustryConcentration',
      'federalDebt', 'cpi', 'pce', 'bitcoin', 'brentOil', 'wtiOil', 'nasdaq100Pe', 'ndx', 'sp500', 'vix',
      'treasurySpread', 'highYieldSpread', 'broadDollar', 'initialClaims', 'financialConditions', 'treasuryYield',
      'centralBankGoldPurchases', 'silver', 'copper', 'naturalGas', 'federalFundsRate',
      'ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders',
      'aShareSentimentThs', 'unemploymentRate', 'consumerConfidence', 'aShareNewAccountsThs', 'filmCinemaShareholders', 'filmFinancing', 'nationalTeamWideEtf'
    ],
    groupChartOrder: {
      group_financing: ['marginTradeInvestors', 'marginAverageGuarantee', 'marginMarketCapRatio', 'marginTotalBalance', 'marginTradeRatio', 'marginDebtInvestors'],
      default: [
        'aSharePe', 'shTurnoverRate', 'szTurnoverRate',
        'usEconomicCalendar', 'treasuryYield30', 'jpyUsd', 'gold', 'aShareTurnover', 'aShareMarginBalance', 'aShareActiveMarketValueThs', 'aShareIndustryConcentration',
        'federalDebt', 'cpi', 'pce', 'bitcoin', 'brentOil', 'wtiOil', 'nasdaq100Pe', 'ndx', 'sp500', 'vix',
        'treasurySpread', 'highYieldSpread', 'broadDollar', 'initialClaims', 'financialConditions', 'treasuryYield',
        'centralBankGoldPurchases', 'silver', 'copper', 'naturalGas', 'federalFundsRate',
        'ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders',
        'aShareSentimentThs', 'unemploymentRate', 'consumerConfidence', 'aShareNewAccountsThs', 'filmCinemaShareholders', 'filmFinancing', 'nationalTeamWideEtf'
      ],
      group_mt432xl1_kz1mx7: [
        'treasuryYield30', 'vix', 'ndx', 'sp500', 'nasdaq100Pe', 'federalDebt', 'cpi', 'pce',
        'treasurySpread', 'highYieldSpread', 'initialClaims', 'broadDollar', 'financialConditions', 'treasuryYield',
        'federalFundsRate', 'ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders',
        'unemploymentRate', 'consumerConfidence'
      ],
      group_mt49f5yl_pctlb6: ['gold', 'brentOil', 'wtiOil', 'centralBankGoldPurchases', 'silver', 'copper', 'naturalGas'],
      group_a_share: ['etfOfficialPremium159941', 'aSharePe', 'shTurnoverRate', 'szTurnoverRate', 'aShareTurnover', 'aShareMarginBalance', 'aShareActiveMarketValueThs', 'aShareIndustryConcentration', 'aShareSentimentThs', 'aShareNewAccountsThs', 'filmCinemaShareholders', 'filmFinancing', 'nationalTeamWideEtf', 'ngaDailyTopics', 'ngaDailyReplies'],
      group_primary: ['usEconomicCalendar', 'treasuryYield30', 'consumerConfidence', 'broadDollar', 'cpi', 'pce', 'unemploymentRate', 'vix', 'brentOil', 'gold', 'sp500', 'federalFundsRate', 'copper', 'centralBankGoldPurchases'],
      group_us_manufacturing: ['ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders']
    },
    visibleChartIds: [
      'ngaDailyTopics', 'ngaDailyReplies',
      'marginTradeInvestors', 'marginAverageGuarantee', 'marginMarketCapRatio', 'marginTotalBalance', 'marginTradeRatio', 'marginDebtInvestors',
      'usEconomicCalendar',
      'aSharePe', 'shTurnoverRate', 'szTurnoverRate',
      'treasuryYield30', 'federalFundsRate', 'jpyUsd', 'gold', 'silver', 'centralBankGoldPurchases', 'aShareTurnover', 'aShareMarginBalance', 'aShareActiveMarketValueThs', 'aShareIndustryConcentration', 'aShareSentimentThs', 'aShareNewAccountsThs', 'filmCinemaShareholders', 'filmFinancing', 'nationalTeamWideEtf', 'federalDebt',
      'cpi', 'pce', 'ismManufacturingPmi', 'ismSupplierDeliveries', 'ismNewOrders', 'ismBacklogOrders',
      'bitcoin', 'brentOil', 'wtiOil', 'naturalGas', 'copper', 'nasdaq100Pe', 'ndx',
      'sp500', 'vix', 'treasurySpread', 'highYieldSpread', 'broadDollar',
      'initialClaims', 'unemploymentRate', 'consumerConfidence', 'financialConditions', 'etfPremium159941'
    ],
    groups: [
      { id: 'group_primary', name: '主要' },
      { id: 'group_us_manufacturing', name: '美国制造' },
      { id: 'default', name: '默认' },
      { id: 'group_mt432xl1_kz1mx7', name: '美国' },
      { id: 'group_mt49f5yl_pctlb6', name: '资源' },
      { id: 'group_a_share', name: 'A股' },
      { id: 'group_financing', name: '融资' }
    ],
    chartGroups: {
      ngaDailyTopics: ['group_a_share'],
      ngaDailyReplies: ['group_a_share'],
      marginTradeInvestors: ['group_financing'],
      marginAverageGuarantee: ['group_financing'],
      marginMarketCapRatio: ['group_financing'],
      marginTotalBalance: ['group_financing'],
      marginTradeRatio: ['group_financing'],
      marginDebtInvestors: ['group_financing'],
      usEconomicCalendar: ['default', 'group_primary'],
      treasuryYield: ['default', 'group_mt432xl1_kz1mx7'],
      treasuryYield30: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      federalFundsRate: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      cpi: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      pce: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      gold: ['default', 'group_mt49f5yl_pctlb6', 'group_primary'],
      silver: ['default', 'group_mt49f5yl_pctlb6'],
      centralBankGoldPurchases: ['default', 'group_mt49f5yl_pctlb6', 'group_primary'],
      bitcoin: ['default'],
      federalDebt: ['default', 'group_mt432xl1_kz1mx7'],
      jpyUsd: ['default'],
      brentOil: ['default', 'group_mt49f5yl_pctlb6', 'group_primary'],
      wtiOil: ['default', 'group_mt49f5yl_pctlb6'],
      copper: ['default', 'group_mt49f5yl_pctlb6', 'group_primary'],
      naturalGas: ['default', 'group_mt49f5yl_pctlb6'],
      shTurnoverRate: ['group_a_share'],
    szTurnoverRate: ['group_a_share'],
    aSharePe: ['default', 'group_a_share'],
      aShareTurnover: ['default', 'group_a_share'],
      aShareMarginBalance: ['default', 'group_a_share'],
      aShareActiveMarketValueThs: ['default', 'group_a_share'],
      aShareIndustryConcentration: ['default', 'group_a_share'],
      aShareIndustryDrawdown: ['default', 'group_a_share'],
      aShareSentimentThs: ['default', 'group_a_share'],
      aShareNewAccountsThs: ['default', 'group_a_share'],
      filmCinemaShareholders: ['default', 'group_a_share'],
      filmFinancing: ['group_a_share'],
      nationalTeamWideEtf: ['default', 'group_a_share'],
      nasdaq100Pe: ['default', 'group_mt432xl1_kz1mx7'],
      ndx: ['default', 'group_mt432xl1_kz1mx7'],
      sp500: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      vix: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      treasurySpread: ['default', 'group_mt432xl1_kz1mx7'],
      highYieldSpread: ['default', 'group_mt432xl1_kz1mx7'],
      broadDollar: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      ismManufacturingPmi: ['default', 'group_mt432xl1_kz1mx7', 'group_us_manufacturing'],
      ismSupplierDeliveries: ['default', 'group_mt432xl1_kz1mx7', 'group_us_manufacturing'],
      ismNewOrders: ['default', 'group_mt432xl1_kz1mx7', 'group_us_manufacturing'],
      ismBacklogOrders: ['default', 'group_mt432xl1_kz1mx7', 'group_us_manufacturing'],
      initialClaims: ['default', 'group_mt432xl1_kz1mx7'],
      unemploymentRate: ['default', 'group_mt432xl1_kz1mx7', 'group_primary'],
      consumerConfidence: ['group_primary', 'group_mt432xl1_kz1mx7'],
      financialConditions: ['default', 'group_mt432xl1_kz1mx7'],
      etfOfficialPremium159941: ['group_a_share'],
      etfPremium159941: []
    },
    selectedGroupId: 'group_mt432xl1_kz1mx7'
  };

  var data = null;
  var chartLoadPromises = new Map();
  var config = loadConfig();
  var viewMode = 'table';
  var activeDetailId = null;
  var activeShareholderCode = null;
  var activeIndustryCode = null;
  var activeShareholderTableQuarterDate = null;
  var activeWideEtfQuarterDate = null;
  var activeForecastBacktest = null;
  var shareholderSortKey = null;
  var shareholderSortDirection = null;
  var draggedChartId = null;
  var draggedGroupId = null;
  var tooltip = null;
  var sharedConfigAvailable = false;
  var sharedConfigSaveQueue = Promise.resolve();
  var marketRefreshTimer = null;
  var marketRequestController = null;

  var refs = {
    meta: document.querySelector('#overallPageMeta'),
    rangeKicker: document.querySelector('#overallRangeKicker'),
    group: document.querySelector('#overallGroupSelect'),
    range: document.querySelector('#overallRangeSelect'),
    columns: document.querySelector('#overallColumnsSelect'),
    refresh: document.querySelector('#overallRefreshButton'),
    viewToggle: document.querySelector('#overallViewToggleButton'),
    compareButton: document.querySelector('#overallCompareButton'),
    marketOverviewButton: document.querySelector('#marketOverviewButton'),
    marketOverviewDialog: document.querySelector('#marketOverviewDialog'),
    marketOverviewStatus: document.querySelector('#marketOverviewStatus'),
    marketOverviewRefresh: document.querySelector('#marketOverviewRefreshButton'),
    marketOverviewClose: document.querySelector('#marketOverviewCloseButton'),
    marketOverviewColumns: document.querySelector('#marketOverviewColumnsSelect'),
    marketSessionTimeline: document.querySelector('#marketSessionTimeline'),
    marketOverviewGroups: document.querySelector('#marketOverviewGroups'),
    forecastButton: document.querySelector('#forecastButton'),
    offlineDataButton: document.querySelector('#offlineDataButton'),
    offlineDataDialog: document.querySelector('#offlineDataDialog'),
    offlineDataClose: document.querySelector('#offlineDataCloseButton'),
    offlineDataState: document.querySelector('#offlineDataState'),
    offlineDataVersion: document.querySelector('#offlineDataVersion'),
    offlineDataProgress: document.querySelector('#offlineDataProgress'),
    offlineDataMessage: document.querySelector('#offlineDataMessage'),
    offlineDataDownloadButton: document.querySelector('#offlineDataDownloadButton'),
    appUpdateDialog: document.querySelector('#appUpdateDialog'),
    appUpdateMessage: document.querySelector('#appUpdateMessage'),
    forecastDialog: document.querySelector('#forecastDialog'),
    forecastSummary: document.querySelector('#forecastSummary'),
    forecastNdxCondition: document.querySelector('#forecastNdxCondition'),
    forecastNdxDetail: document.querySelector('#forecastNdxDetail'),
    forecastNdxStatus: document.querySelector('#forecastNdxStatus'),
    forecastNdxThreshold: document.querySelector('#forecastNdxThreshold'),
    forecastNdxEditButton: document.querySelector('#forecastNdxEditButton'),
    forecastVixCondition: document.querySelector('#forecastVixCondition'),
    forecastVixDetail: document.querySelector('#forecastVixDetail'),
    forecastVixStatus: document.querySelector('#forecastVixStatus'),
    forecastVixThreshold: document.querySelector('#forecastVixThreshold'),
    forecastVixEditButton: document.querySelector('#forecastVixEditButton'),
    forecastUnemploymentCondition: document.querySelector('#forecastUnemploymentCondition'),
    forecastUnemploymentDetail: document.querySelector('#forecastUnemploymentDetail'),
    forecastUnemploymentStatus: document.querySelector('#forecastUnemploymentStatus'),
    forecastUnemploymentThreshold: document.querySelector('#forecastUnemploymentThreshold'),
    forecastUnemploymentEditButton: document.querySelector('#forecastUnemploymentEditButton'),
    forecastSahmCondition: document.querySelector('#forecastSahmCondition'),
    forecastSahmDetail: document.querySelector('#forecastSahmDetail'),
    forecastSahmStatus: document.querySelector('#forecastSahmStatus'),
    forecastSahmThreshold: document.querySelector('#forecastSahmThreshold'),
    forecastSahmEditButton: document.querySelector('#forecastSahmEditButton'),
    forecastMessage: document.querySelector('#forecastMessage'),
    forecastNdxBacktestButton: document.querySelector('#forecastNdxBacktestButton'),
    forecastVixBacktestButton: document.querySelector('#forecastVixBacktestButton'),
    forecastUnemploymentBacktestButton: document.querySelector('#forecastUnemploymentBacktestButton'),
    forecastSahmBacktestButton: document.querySelector('#forecastSahmBacktestButton'),
    forecastDataButton: document.querySelector('#forecastDataButton'),
    forecastDataDialog: document.querySelector('#forecastDataDialog'),
    forecastDataClose: document.querySelector('#forecastDataCloseButton'),
    forecastDataOptions: document.querySelectorAll('input[name="forecastDataCondition"]'),
    forecastDataThresholdInputs: document.querySelectorAll('input[name="forecastDataThreshold"]'),
    forecastDataRun: document.querySelector('#forecastDataRunButton'),
    forecastDataMore: document.querySelector('#forecastDataMoreButton'),
    forecastDataMessage: document.querySelector('#forecastDataMessage'),
    forecastDataResults: document.querySelector('#forecastDataResults'),
    forecastBacktestDialog: document.querySelector('#forecastBacktestDialog'),
    forecastBacktestClose: document.querySelector('#forecastBacktestCloseButton'),
    forecastBacktestTitle: document.querySelector('#forecastBacktestTitle'),
    forecastBacktestRange: document.querySelector('#forecastBacktestRangeSelect'),
    forecastBacktestMessage: document.querySelector('#forecastBacktestMessage'),
    forecastBacktestChart: document.querySelector('#forecastBacktestChart'),
    forecastBacktestLineLabel: document.querySelector('#forecastBacktestLineLabel'),
    forecastBacktestSourceKey: document.querySelector('#forecastBacktestSourceKey'),
    forecastBacktestSourceLabel: document.querySelector('#forecastBacktestSourceLabel'),
    displayButton: document.querySelector('#displayControlsButton'),
    groupsButton: document.querySelector('#overallManageGroupsButton'),
    manageButton: document.querySelector('#overallManageButton'),
    grid: document.querySelector('#overallChartGrid'),
    tableView: document.querySelector('#overallTableView'),
    tableBody: document.querySelector('#overallTableBody'),
    configDialog: document.querySelector('#overallConfigDialog'),
    configList: document.querySelector('#overallConfigList'),
    configMessage: document.querySelector('#overallConfigMessage'),
    configFile: document.querySelector('#overallConfigFileInput'),
    compareDialog: document.querySelector('#overallCompareDialog'),
    compareRange: document.querySelector('#overallCompareRangeSelect'),
    compareFirst: document.querySelector('#overallCompareFirstSelect'),
    compareSecond: document.querySelector('#overallCompareSecondSelect'),
    compareMessage: document.querySelector('#overallCompareMessage'),
    compareChart: document.querySelector('#overallCompareChart'),
    detailDialog: document.querySelector('#overallDetailDialog'),
    detailClose: document.querySelector('#overallDetailCloseButton'),
    detailTitle: document.querySelector('#overallDetailTitle'),
    detailHelp: document.querySelector('#overallDetailHelpTooltip'),
    detailRangeControl: document.querySelector('#overallDetailRangeControl'),
    detailRange: document.querySelector('#overallDetailRangeSelect'),
    ngaPeriodControl: document.querySelector('#overallNgaPeriodControl'),
    ngaPeriod: document.querySelector('#overallNgaPeriodSelect'),
    detailMessage: document.querySelector('#overallDetailMessage'),
    detailHighValue: document.querySelector('#overallDetailHighValue'),
    detailHighDate: document.querySelector('#overallDetailHighDate'),
    detailLowValue: document.querySelector('#overallDetailLowValue'),
    detailLowDate: document.querySelector('#overallDetailLowDate'),
    detailExtremes: document.querySelector('#overallDetailExtremes'),
    detailStockTableWrap: document.querySelector('#overallDetailStockTableWrap'),
    detailPeWrap: document.querySelector('#overallDetailPeWrap'),
    detailPeTable: document.querySelector('#overallDetailPeTable'),
    peHistoryDialog: document.querySelector('#peHistoryDialog'),
    peHistoryClose: document.querySelector('#peHistoryCloseButton'),
    peHistoryTitle: document.querySelector('#peHistoryTitle'),
    peHistoryRange: document.querySelector('#peHistoryRangeSelect'),
    pePercentileYears: document.querySelector('#pePercentileYearsSelect'),
    pePercentileValue: document.querySelector('#pePercentileValue'),
    peHistoryMessage: document.querySelector('#peHistoryMessage'),
    peHistorySource: document.querySelector('#peHistorySourceLink'),
    peHistoryChart: document.querySelector('#peHistoryChart'),
    detailStockTableBody: document.querySelector('#overallDetailStockTableBody'),
    detailWideEtfTableWrap: document.querySelector('#overallDetailWideEtfTableWrap'),
    detailEconomicCalendarWrap: document.querySelector('#overallDetailEconomicCalendarWrap'),
    detailIndustryConcentrationWrap: document.querySelector('#overallDetailIndustryConcentrationWrap'),
    industryConcentrationC5: document.querySelector('#industryConcentrationC5'),
    industryConcentrationHhi: document.querySelector('#industryConcentrationHhi'),
    industryConcentrationCount: document.querySelector('#industryConcentrationCount'),
    industryConcentrationTableBody: document.querySelector('#industryConcentrationTableBody'),
    industryHistoryDialog: document.querySelector('#industryHistoryDialog'),
    industryHistoryClose: document.querySelector('#industryHistoryCloseButton'),
    industryHistoryTitle: document.querySelector('#industryHistoryTitle'),
    industryHistoryRange: document.querySelector('#industryHistoryRangeSelect'),
    industryHistoryMessage: document.querySelector('#industryHistoryMessage'),
    industryHistoryChart: document.querySelector('#industryHistoryChart'),
    economicCalendarList: document.querySelector('#economicCalendarList'),
    economicCalendarFilters: Array.from(document.querySelectorAll('[name="economicCalendarType"]')),
    wideEtfQuarter: document.querySelector('#wideEtfQuarterSelect'),
    wideEtfPreviousQuarter: document.querySelector('#wideEtfPreviousQuarterButton'),
    wideEtfNextQuarter: document.querySelector('#wideEtfNextQuarterButton'),
    wideEtfCurveButton: document.querySelector('#wideEtfCurveButton'),
    wideEtfTotalValue: document.querySelector('#wideEtfTotalValue'),
    wideEtfTableBody: document.querySelector('#wideEtfTableBody'),
    wideEtfCurveDialog: document.querySelector('#wideEtfCurveDialog'),
    wideEtfCurveClose: document.querySelector('#wideEtfCurveCloseButton'),
    wideEtfCurveTitle: document.querySelector('#wideEtfCurveTitle'),
    wideEtfCurveSeries: document.querySelector('#wideEtfCurveSeriesSelect'),
    wideEtfCurveRange: document.querySelector('#wideEtfCurveRangeSelect'),
    wideEtfCurveMessage: document.querySelector('#wideEtfCurveMessage'),
    wideEtfCurveChart: document.querySelector('#wideEtfCurveChart'),
    shareholderTableQuarter: document.querySelector('#shareholderTableQuarterSelect'),
    shareholderTablePreviousQuarter: document.querySelector('#shareholderTablePreviousQuarterButton'),
    shareholderTableNextQuarter: document.querySelector('#shareholderTableNextQuarterButton'),
    shareholderBarChartsButton: document.querySelector('#shareholderBarChartsButton'),
    shareholderSortHeader: document.querySelector('#shareholderCountSortHeader'),
    shareholderSortButton: document.querySelector('#shareholderCountSortButton'),
    shareholderChangeSortHeader: document.querySelector('#shareholderChangeSortHeader'),
    shareholderChangeSortButton: document.querySelector('#shareholderChangeSortButton'),
    shareholderMarketCapSortHeader: document.querySelector('#shareholderMarketCapSortHeader'),
    shareholderMarketCapSortButton: document.querySelector('#shareholderMarketCapSortButton'),
    detailChart: document.querySelector('#overallDetailChart'),
    detailSource: document.querySelector('#overallDetailSourceLink'),
    shareholderDialog: document.querySelector('#shareholderHistoryDialog'),
    shareholderClose: document.querySelector('#shareholderHistoryCloseButton'),
    shareholderTitle: document.querySelector('#shareholderHistoryTitle'),
    shareholderRange: document.querySelector('#shareholderHistoryRangeSelect'),
    shareholderHoldersButton: document.querySelector('#shareholderHistoryHoldersButton'),
    shareholderMarginButton: document.querySelector('#shareholderHistoryMarginButton'),
    shareholderMarginDailySection: document.querySelector('#shareholderMarginDailySection'),
    shareholderMarginDailyRows: document.querySelector('#shareholderMarginDailyRows'),
    shareholderMarginDailyMore: document.querySelector('#shareholderMarginDailyMore'),
    shareholderMarginLatest: document.querySelector('#shareholderMarginLatest'),
    shareholderMarginLatestDate: document.querySelector('#shareholderMarginLatestDate'),
    shareholderMarginLatestBalance: document.querySelector('#shareholderMarginLatestBalance'),
    shareholderMarginLatestPrice: document.querySelector('#shareholderMarginLatestPrice'),
    shareholderMarginCapRatio: document.querySelector('#shareholderMarginCapRatio'),
    shareholderMarginCapNote: document.querySelector('#shareholderMarginCapNote'),
    shareholderMarginPercentileNote: document.querySelector('#shareholderMarginPercentileNote'),
    shareholderMarginRankWeek: document.querySelector('#shareholderMarginRankWeek'),
    shareholderMarginRankWeekNote: document.querySelector('#shareholderMarginRankWeekNote'),
    shareholderMarginRankMonth: document.querySelector('#shareholderMarginRankMonth'),
    shareholderMarginRankMonthNote: document.querySelector('#shareholderMarginRankMonthNote'),
    shareholderMarginRankQuarter: document.querySelector('#shareholderMarginRankQuarter'),
    shareholderMarginRankQuarterNote: document.querySelector('#shareholderMarginRankQuarterNote'),
    shareholderMarginRankHalf: document.querySelector('#shareholderMarginRankHalf'),
    shareholderMarginRankHalfNote: document.querySelector('#shareholderMarginRankHalfNote'),
    shareholderMarginRank1: document.querySelector('#shareholderMarginRank1'),
    shareholderMarginRank1Note: document.querySelector('#shareholderMarginRank1Note'),
    shareholderMarginRank3: document.querySelector('#shareholderMarginRank3'),
    shareholderMarginRank3Note: document.querySelector('#shareholderMarginRank3Note'),
    shareholderMessage: document.querySelector('#shareholderHistoryMessage'),
    shareholderChart: document.querySelector('#shareholderHistoryChart'),
    shareholderBarsDialog: document.querySelector('#shareholderBarChartsDialog'),
    shareholderBarsClose: document.querySelector('#shareholderBarChartsCloseButton'),
    shareholderBarsSort: document.querySelector('#shareholderBarChartsSortSelect'),
    shareholderBarsColumns: document.querySelector('#shareholderBarChartsColumnsSelect'),
    shareholderBarsMessage: document.querySelector('#shareholderBarChartsMessage'),
    shareholderBarsGrid: document.querySelector('#shareholderBarChartsGrid'),
    groupsDialog: document.querySelector('#overallGroupsDialog'),
    groupsList: document.querySelector('#overallGroupsList'),
    groupsMessage: document.querySelector('#overallGroupsMessage'),
    newGroupName: document.querySelector('#overallNewGroupName'),
    groupOrderDialog: document.querySelector('#overallGroupOrderDialog'),
    groupOrderList: document.querySelector('#overallGroupOrderList'),
    displayDialog: document.querySelector('#displayControlsDialog'),
    lineWidth: document.querySelector('#chartLineWidthInput'),
    lineWidthOutput: document.querySelector('#chartLineWidthOutput'),
    quarterPointSize: document.querySelector('#quarterPointSizeInput'),
    quarterPointSizeOutput: document.querySelector('#quarterPointSizeOutput'),
    displayFile: document.querySelector('#displayControlsConfigFileInput'),
    displayMessage: document.querySelector('#displayControlsMessage')
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeLineWidth(value) {
    if (value === null || value === undefined || value === '') return DEFAULT_LINE_WIDTH;
    var parsed = Number(value);
    if (!Number.isFinite(parsed)) return DEFAULT_LINE_WIDTH;
    return Math.min(6, Math.max(1, Math.round(parsed * 2) / 2));
  }

  function applyLineWidth(value, persist) {
    var width = normalizeLineWidth(value);
    document.documentElement.style.setProperty('--chart-line-width', width + 'px');
    refs.lineWidth.value = String(width);
    refs.lineWidthOutput.value = width + ' px';
    refs.lineWidthOutput.textContent = width + ' px';
    if (persist !== false) {
      localStorage.setItem(LINE_WIDTH_STORAGE_KEY, String(width));
      persistSharedConfig();
    }
  }

  function normalizeQuarterPointSize(value) {
    if (value === null || value === undefined || value === '') return DEFAULT_QUARTER_POINT_SIZE;
    var parsed = Number(value);
    if (!Number.isFinite(parsed)) return DEFAULT_QUARTER_POINT_SIZE;
    return Math.min(10, Math.max(2, Math.round(parsed * 2) / 2));
  }

  function applyQuarterPointSize(value, persist) {
    quarterlyPointSize = normalizeQuarterPointSize(value);
    refs.quarterPointSize.value = String(quarterlyPointSize);
    refs.quarterPointSizeOutput.value = quarterlyPointSize + ' px';
    refs.quarterPointSizeOutput.textContent = quarterlyPointSize + ' px';
    if (activeDetailId && refs.detailDialog.open) renderDetail();
    if (persist !== false) {
      localStorage.setItem(QUARTER_POINT_SIZE_STORAGE_KEY, String(quarterlyPointSize));
      persistSharedConfig();
    }
  }

  function uniqueKnown(values) {
    var seen = new Set();
    return (Array.isArray(values) ? values : []).filter(function (id) {
      if (!CHART_IDS.includes(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  function normalizeEconomicCalendarTypes(values) {
    var known = new Set(DEFAULT_ECONOMIC_CALENDAR_TYPES);
    return Array.from(new Set((Array.isArray(values) ? values : []).filter(function (id) {
      return known.has(id);
    })));
  }

  function normalizeForecastThreshold(value, fallback, maximum, minimum) {
    var parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(maximum, Math.max(minimum === undefined ? 1 : minimum, Math.round(parsed * 10) / 10));
  }

  function sanitizeConfig(value) {
    var source = value && value.overallSituation ? value.overallSituation : value || {};
    var groupIdAliases = {};
    (Array.isArray(source.groups) ? source.groups : []).forEach(function (group) {
      var id = String(group && group.id || '').trim();
      var name = String(group && group.name || '').trim();
      var matchingBuiltIn = DEFAULT_CONFIG.groups.find(function (item) { return item.name === name; });
      if (id && matchingBuiltIn && id !== matchingBuiltIn.id) {
        groupIdAliases[id] = matchingBuiltIn.id;
      }
    });
    var groups = [];
    var groupIds = new Set();
    var addedDefaultGroupIds = new Set();
    (Array.isArray(source.groups) ? source.groups : []).forEach(function (group) {
      var originalId = String(group && group.id || '').trim();
      var id = groupIdAliases[originalId] || originalId;
      var name = String(group && group.name || '').trim().slice(0, 40);
      if (!id || groupIds.has(id) || !name) return;
      var builtIn = DEFAULT_CONFIG.groups.find(function (item) { return item.id === id; });
      groups.push({ id: id, name: builtIn ? builtIn.name : name });
      groupIds.add(id);
    });
    if (!groupIds.has('default')) {
      groups.unshift({ id: 'default', name: '默认' });
      groupIds.add('default');
    }
    DEFAULT_CONFIG.groups.forEach(function (group) {
      if (groupIds.has(group.id)) return;
      var hasSameName = groups.some(function (item) { return item.name === group.name; });
      if (hasSameName) return;
      groups.push({ id: group.id, name: group.name });
      groupIds.add(group.id);
      addedDefaultGroupIds.add(group.id);
    });
    var groupOrderNeedsMigration = Number(source.groupOrderVersion) !== GROUP_ORDER_VERSION;
    if (groupOrderNeedsMigration) {
      var defaultGroupIds = DEFAULT_CONFIG.groups.map(function (group) { return group.id; });
      var groupById = new Map(groups.map(function (group) { return [group.id, group]; }));
      groups = defaultGroupIds.map(function (id) { return groupById.get(id); }).filter(Boolean)
        .concat(groups.filter(function (group) { return !defaultGroupIds.includes(group.id); }));
    }

    var chartOrder = uniqueKnown(source.chartOrder);
    var newlyAddedChartIds = CHART_IDS.filter(function (id) { return !chartOrder.includes(id); });
    CHART_IDS.forEach(function (id) {
      if (!chartOrder.includes(id)) chartOrder.push(id);
    });

    var visible = uniqueKnown(source.visibleChartIds);
    if (!Array.isArray(source.visibleChartIds)) visible = CHART_IDS.slice();
    else newlyAddedChartIds.forEach(function (id) {
      if (!visible.includes(id)) visible.push(id);
    });

    var chartGroups = {};
    CHART_IDS.forEach(function (id) {
      var memberships = Array.isArray(source.chartGroups && source.chartGroups[id])
        ? source.chartGroups[id].map(function (groupId) { return groupIdAliases[groupId] || groupId; })
          .filter(function (groupId) { return groupIds.has(groupId); })
        : ['default'];
      var migratedMemberships = (DEFAULT_CONFIG.chartGroups[id] || []).filter(function (groupId) {
        return groupIds.has(groupId) && (newlyAddedChartIds.includes(id) || addedDefaultGroupIds.has(groupId));
      });
      chartGroups[id] = Array.from(new Set(['default'].concat(memberships, migratedMemberships)));
    });

    var groupChartOrder = {};
    groups.forEach(function (group) {
      var legacyGroupId = Object.keys(groupIdAliases).find(function (id) { return groupIdAliases[id] === group.id; });
      var sourceOrder = source.groupChartOrder && (source.groupChartOrder[group.id] || source.groupChartOrder[legacyGroupId]);
      var useDefaultOrder = addedDefaultGroupIds.has(group.id) || (groupOrderNeedsMigration && group.id === 'group_primary');
      var order = uniqueKnown(useDefaultOrder
        ? DEFAULT_CONFIG.groupChartOrder[group.id]
        : sourceOrder);
      var members = chartOrder.filter(function (id) { return chartGroups[id].includes(group.id); });
      members.forEach(function (id) {
        if (!order.includes(id)) order.push(id);
      });
      groupChartOrder[group.id] = order.filter(function (id) { return members.includes(id); });
    });

    var columns = Number(source.chartsPerRow);
    if (![1, 2, 3, 4].includes(columns)) columns = 3;
    var requestedGroupId = groupIdAliases[source.selectedGroupId] || source.selectedGroupId;
    var selectedGroupId = groupIds.has(requestedGroupId) ? requestedGroupId : 'default';
    var forecastSource = source.forecastConditions || {};
    var economicCalendarTypes = Array.isArray(source.economicCalendarTypes)
      ? normalizeEconomicCalendarTypes(source.economicCalendarTypes)
      : DEFAULT_ECONOMIC_CALENDAR_TYPES.slice();

    return {
      groupOrderVersion: GROUP_ORDER_VERSION,
      chartsPerRow: columns,
      chartOrder: chartOrder,
      groupChartOrder: groupChartOrder,
      visibleChartIds: visible,
      groups: groups,
      chartGroups: chartGroups,
      selectedGroupId: selectedGroupId,
      economicCalendarTypes: economicCalendarTypes,
      forecastConditions: {
        ndxDrawdownPercent: normalizeForecastThreshold(
          forecastSource.ndxDrawdownPercent,
          DEFAULT_FORECAST_CONDITIONS.ndxDrawdownPercent,
          100
        ),
        vixLevel: normalizeForecastThreshold(
          forecastSource.vixLevel,
          DEFAULT_FORECAST_CONDITIONS.vixLevel,
          200
        ),
        unemploymentRatePercent: normalizeForecastThreshold(
          forecastSource.unemploymentRatePercent,
          DEFAULT_FORECAST_CONDITIONS.unemploymentRatePercent,
          30
        ),
        sahmRulePoints: normalizeForecastThreshold(
          forecastSource.sahmRulePoints,
          DEFAULT_FORECAST_CONDITIONS.sahmRulePoints,
          10,
          0.1
        )
      }
    };
  }

  function loadConfig() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      return sanitizeConfig(stored ? JSON.parse(stored) : clone(DEFAULT_CONFIG));
    } catch (error) {
      return sanitizeConfig(clone(DEFAULT_CONFIG));
    }
  }

  function persistConfig() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    persistSharedConfig();
  }

  function sharedConfigPayload() {
    return {
      overallSituation: config,
      displayControls: {
        chartLineWidth: normalizeLineWidth(refs.lineWidth && refs.lineWidth.value),
        quarterPointSize: normalizeQuarterPointSize(refs.quarterPointSize && refs.quarterPointSize.value)
      }
    };
  }

  function persistSharedConfig() {
    if (!sharedConfigAvailable) return;
    var body = JSON.stringify(sharedConfigPayload());
    sharedConfigSaveQueue = sharedConfigSaveQueue.catch(function () {}).then(function () {
      return fetch('api/local-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body
      });
    }).catch(function () {
      // GitHub Pages 等纯静态环境继续使用当前浏览器的 localStorage。
    });
  }

  function offlineDataSupported() {
    return 'serviceWorker' in navigator && 'caches' in window;
  }

  function absoluteAppUrl(path) {
    return new URL(path, document.baseURI).href;
  }

  async function readOfflineState(cache) {
    var response = await cache.match(absoluteAppUrl(OFFLINE_STATE_PATH));
    if (!response) return null;
    try {
      return await response.json();
    } catch (error) {
      return null;
    }
  }

  function formatOfflineVersion(value) {
    var date = new Date(value);
    return Number.isNaN(date.getTime()) ? '--' : new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      timeZone: 'Asia/Shanghai'
    }).format(date);
  }

  async function refreshOfflineDataStatus(options) {
    if (!offlineDataSupported()) {
      refs.offlineDataState.textContent = '当前浏览器不支持';
      refs.offlineDataVersion.textContent = '--';
      refs.offlineDataDownloadButton.disabled = true;
      refs.offlineDataMessage.textContent = '请在 iPhone Safari 或支持 PWA 的现代浏览器中使用。';
      return;
    }
    var cache = await caches.open(OFFLINE_DATA_CACHE);
    var state = await readOfflineState(cache);
    refs.offlineDataState.textContent = state ? '全部数据可离线使用' : '尚未下载';
    refs.offlineDataVersion.textContent = state ? formatOfflineVersion(state.fetchedAt) : '--';
    refs.offlineDataDownloadButton.textContent = state ? '检查并增量更新' : '下载全部离线数据';
    refs.offlineDataDownloadButton.disabled = false;
  }

  function offlineManifestNeedsUpdate(state, manifest) {
    if (!state || state.schemaVersion !== manifest.schemaVersion) return true;
    var localCharts = Array.isArray(state.charts) ? state.charts : [];
    if (localCharts.length !== manifest.charts.length) return true;
    var localSignatures = new Map(localCharts.map(function (chart) {
      return [chart.id, chart.signature];
    }));
    var datasets = manifest.datasets || [], localDatasets = state.datasets || [];
    if (datasets.length !== localDatasets.length) return true;
    if (datasets.some(function (file) { return !localDatasets.some(function (local) {
      return local.path === file.path && local.hash === file.hash;
    }); })) return true;
    return manifest.charts.some(function (chart) {
      return localSignatures.get(chart.id) !== chart.signature;
    });
  }

  async function checkOfflineDataUpdateOnLaunch() {
    if (!offlineDataSupported() || !isMobileDevice() || !navigator.onLine) return;
    try {
      await waitForPageVisible();
      var manifestResponse = await fetch('data/offline-manifest.json?v=' + Date.now(), { cache: 'no-store' });
      if (!manifestResponse.ok) return;
      var manifest = await manifestResponse.json();
      if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.charts)) return;
      var cache = await caches.open(OFFLINE_DATA_CACHE);
      var state = await readOfflineState(cache);
      if (!offlineManifestNeedsUpdate(state, manifest)) return;
      var dialogShown = await showOfflineData(state
        ? '检测到离线数据有更新，正在自动下载变化部分...'
        : '首次使用，正在自动下载全部离线数据...');
      if (!dialogShown) return;
      await downloadAllOfflineData();
    } catch (error) {
      // 启动检测失败时保持安静，避免弱网或离线状态打断正常使用。
    }
  }

  async function responseMatchesHash(response, expectedHash) {
    if (!response || !response.ok || !window.crypto || !window.crypto.subtle) return Boolean(response && response.ok);
    var bytes = await response.clone().arrayBuffer();
    return arrayBufferMatchesHash(bytes, expectedHash);
  }

  async function arrayBufferMatchesHash(bytes, expectedHash) {
    if (!window.crypto || !window.crypto.subtle) return true;
    var digest = await window.crypto.subtle.digest('SHA-256', bytes);
    var actual = Array.from(new Uint8Array(digest)).map(function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('').slice(0, expectedHash.length);
    return actual === expectedHash;
  }

  async function downloadOfflineBundle(manifest, files, cache, onProgress) {
    var bundle = manifest && manifest.bundle;
    if (!bundle || bundle.format !== 'zip' || !bundle.path || !bundle.hash) {
      throw new Error('服务器未提供全量 ZIP');
    }
    if (!window.fflate || typeof window.fflate.unzipSync !== 'function') {
      throw new Error('当前浏览器无法解压 ZIP');
    }
    var response = await fetch(absoluteAppUrl(bundle.path), { cache: 'no-store' });
    if (!response.ok) throw new Error('全量 ZIP 下载失败（HTTP ' + response.status + '）');
    var archive = await response.arrayBuffer();
    if (!(await arrayBufferMatchesHash(archive, bundle.hash))) {
      throw new Error('全量 ZIP 校验失败');
    }
    var entries;
    try {
      entries = window.fflate.unzipSync(new Uint8Array(archive));
    } catch (error) {
      throw new Error('全量 ZIP 解压失败');
    }
    for (var index = 0; index < files.length; index += 1) {
      var file = files[index];
      var entry = entries[file.path];
      if (!entry || !(await arrayBufferMatchesHash(entry, file.hash))) {
        throw new Error('ZIP 内文件校验失败：' + file.path);
      }
      await cache.put(absoluteAppUrl(file.path), new Response(entry, {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }));
      onProgress(index + 1, files.length);
    }
    if (entries['data/outlook.json']) {
      await cache.put(absoluteAppUrl('data/outlook.json'), new Response(entries['data/outlook.json'], {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }));
    }
    return { bytes: archive.byteLength, files: files.length };
  }

  async function readOfflineCachePaths(cache) {
    var requests = await cache.keys();
    return new Set(requests.map(function (request) {
      return new URL(request.url).pathname;
    }));
  }

  async function downloadOfflineFiles(files, cache, onProgress) {
    var nextIndex = 0;
    var completed = 0;
    var downloadedBytes = 0;
    var cachedPaths = await readOfflineCachePaths(cache);
    async function worker() {
      while (nextIndex < files.length) {
        var file = files[nextIndex];
        nextIndex += 1;
        var url = absoluteAppUrl(file.path);
        var pathname = new URL(url).pathname;
        if (file.canonicalPath && cachedPaths.has(pathname)) {
          var datasetResponse = await cache.match(url);
          if (!(await responseMatchesHash(datasetResponse, file.hash))) cachedPaths.delete(pathname);
        }
        if (!cachedPaths.has(pathname)) {
          var response = await fetch(url, { cache: 'no-store' });
          if (!response.ok || !(await responseMatchesHash(response, file.hash))) {
            throw new Error('离线分块校验失败：' + file.path);
          }
          await cache.put(url, response.clone());
          cachedPaths.add(pathname);
          downloadedBytes += Number(file.bytes) || 0;
        }
        completed += 1;
        onProgress(completed, files.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(6, Math.max(1, files.length)) }, worker));
    return downloadedBytes;
  }

  async function assembleOfflineChart(chartEntry, cache) {
    var extrasResponse = await cache.match(absoluteAppUrl(chartEntry.extras.path));
    if (!extrasResponse) throw new Error('缺少 ' + chartEntry.id + ' 元数据');
    var extras = await extrasResponse.json();
    var items = [];
    for (var index = 0; index < chartEntry.chunks.length; index += 1) {
      var chunkResponse = await cache.match(absoluteAppUrl(chartEntry.chunks[index].path));
      if (!chunkResponse) throw new Error('缺少 ' + chartEntry.id + ' 历史分块');
      items = items.concat(await chunkResponse.json());
    }
    var canonicalUrl = absoluteAppUrl('data/charts/' + chartEntry.id + '.json');
    await cache.put(canonicalUrl, new Response(JSON.stringify(Object.assign({}, extras, { items: items })) + '\n', {
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    }));
  }

  async function assembleOfflineDatasets(manifest, cache) {
    for (var file of manifest.datasets || []) {
      var response = await cache.match(absoluteAppUrl(file.path));
      if (!response || !(await responseMatchesHash(response, file.hash))) {
        throw new Error('离线季度数据校验失败：' + file.path);
      }
      await cache.put(absoluteAppUrl(file.canonicalPath), response.clone());
    }
  }

  async function downloadAllOfflineData() {
    if (!offlineDataSupported()) return;
    refs.offlineDataDownloadButton.disabled = true;
    refs.offlineDataProgress.hidden = false;
    refs.offlineDataProgress.value = 0;
    refs.offlineDataMessage.textContent = '正在读取增量更新清单...';
    try {
      await navigator.serviceWorker.ready;
      var manifestResponse = await fetch('data/offline-manifest.json?v=' + Date.now(), { cache: 'no-store' });
      if (!manifestResponse.ok) throw new Error('无法读取离线数据清单');
      var manifest = await manifestResponse.json();
      if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.charts)) {
        throw new Error('离线数据清单格式无效');
      }
      var cache = await caches.open(OFFLINE_DATA_CACHE);
      var previousState = await readOfflineState(cache);
      var previousSignatures = new Map((previousState && previousState.charts || []).map(function (chart) {
        return [chart.id, chart.signature];
      }));
      var files = manifest.charts.flatMap(function (chart) { return [chart.extras].concat(chart.chunks); }).concat(manifest.datasets || []);
      var downloadedBytes = await downloadOfflineFiles(files, cache, function (completed, total) {
        refs.offlineDataProgress.value = total ? completed / total * 75 : 75;
        refs.offlineDataMessage.textContent = '正在下载或校验数据分块：' + completed + '/' + total;
      });
      var versionedChartRequests = (await cache.keys()).filter(function (request) {
        var url = new URL(request.url);
        return url.pathname.includes('/data/charts/') && Boolean(url.search);
      });
      await Promise.all(versionedChartRequests.map(function (request) { return cache.delete(request); }));
      var changedCharts = 0;
      for (var index = 0; index < manifest.charts.length; index += 1) {
        var chartEntry = manifest.charts[index];
        var canonicalUrl = absoluteAppUrl('data/charts/' + chartEntry.id + '.json');
        var canonical = await cache.match(canonicalUrl);
        if (!canonical || previousSignatures.get(chartEntry.id) !== chartEntry.signature) {
          await assembleOfflineChart(chartEntry, cache);
          changedCharts += 1;
        }
        refs.offlineDataProgress.value = 75 + (index + 1) / manifest.charts.length * 24;
        refs.offlineDataMessage.textContent = '正在生成本地图表：' + (index + 1) + '/' + manifest.charts.length;
      }
      await assembleOfflineDatasets(manifest, cache);
      changedCharts += (manifest.datasets || []).filter(function (file) {
        return !(previousState && previousState.datasets || []).some(function (local) {
          return local.path === file.path && local.hash === file.hash;
        });
      }).length;
      await cache.put(absoluteAppUrl('data/offline-manifest.json'), new Response(JSON.stringify(manifest) + '\n', {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }));
      var outlookResponse = await fetch('data/outlook.json?v=' + Date.now(), { cache: 'no-store' });
      if (outlookResponse.ok) await cache.put(absoluteAppUrl('data/outlook.json'), outlookResponse.clone());
      var state = {
        schemaVersion: 1,
        fetchedAt: manifest.fetchedAt,
        updatedAt: new Date().toISOString(),
        charts: manifest.charts.map(function (chart) { return { id: chart.id, signature: chart.signature }; }),
        datasets: (manifest.datasets || []).map(function (file) { return { path: file.path, hash: file.hash }; })
      };
      await cache.put(absoluteAppUrl(OFFLINE_STATE_PATH), new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }));
      var requiredPaths = new Set(files.map(function (file) { return new URL(absoluteAppUrl(file.path)).pathname; }));
      var cacheKeys = await cache.keys();
      await Promise.all(cacheKeys.filter(function (request) {
        var pathname = new URL(request.url).pathname;
        return pathname.includes('/data/offline/') && !requiredPaths.has(pathname);
      }).map(function (request) { return cache.delete(request); }));
      refs.offlineDataProgress.value = 100;
      refs.offlineDataMessage.textContent = downloadedBytes
        ? '增量更新完成：下载 ' + (downloadedBytes / 1024 / 1024).toFixed(2) + ' MB，更新 ' + changedCharts + ' 个指标。'
        : '已是最新版本，无需下载新的数据分块。';
      await refreshOfflineDataStatus();
    } catch (error) {
      refs.offlineDataMessage.textContent = '离线数据更新失败，旧版缓存仍可继续使用：' + error.message;
      refs.offlineDataDownloadButton.disabled = false;
    } finally {
      refs.offlineDataProgress.hidden = false;
    }
  }

  function waitForUiPaint() {
    return new Promise(function (resolve) {
      var settled = false;
      var timeout = window.setTimeout(finish, 160);
      function finish() {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        resolve();
      }
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(finish);
      });
    });
  }

  function waitForPageVisible() {
    if (document.visibilityState !== 'hidden') return Promise.resolve();
    return new Promise(function (resolve) {
      function finish() {
        if (document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', finish);
        window.removeEventListener('pageshow', finish);
        resolve();
      }
      document.addEventListener('visibilitychange', finish);
      window.addEventListener('pageshow', finish);
    });
  }

  async function showOfflineData(message) {
    var automatic = typeof message === 'string' && Boolean(message);
    if (automatic) await waitForPageVisible();
    if (!refs.offlineDataDialog.open) {
      if (automatic) {
        refs.offlineDataDialog.classList.add('is-background-update');
        refs.offlineDataDialog.show();
      } else {
        refs.offlineDataDialog.classList.remove('is-background-update');
        if (refs.appUpdateDialog.open) refs.appUpdateDialog.close();
        refs.offlineDataDialog.showModal();
      }
    }
    refs.offlineDataClose.focus({ preventScroll: true });
    if (typeof message === 'string' && message) refs.offlineDataMessage.textContent = message;
    await waitForUiPaint();
    await refreshOfflineDataStatus({ skipCacheSize: Boolean(message) });
    if (typeof message === 'string' && message) refs.offlineDataMessage.textContent = message;
    return true;
  }

  function isMobileDevice() {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
      if (navigator.userAgentData.mobile) return true;
    }
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) return true;
    // iPadOS 的 Safari 可能使用 macOS UA；“请求桌面网站”的手机也可能去掉 Mobile 标记。
    if (navigator.maxTouchPoints > 1 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    return Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches && navigator.maxTouchPoints > 0);
  }

  function waitForUpdatedServiceWorker(registration) {
    return new Promise(function (resolve) {
      var settled = false;
      var timeout = window.setTimeout(finish, 15000);
      function finish() {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        resolve();
      }
      navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
      var worker = registration.installing || registration.waiting;
      if (!worker) {
        finish();
        return;
      }
      if (worker.state === 'activated') {
        finish();
        return;
      }
      worker.addEventListener('statechange', function () {
        if (worker.state === 'activated') finish();
      });
    });
  }

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      var registration = await navigator.serviceWorker.register('service-worker.js');
      await registration.update();
      return registration;
    } catch (error) {
      // 不支持或注册失败时仍保留普通在线网页功能。
      return null;
    }
  }

  async function checkMobileAppUpdateOnLaunch() {
    if (!('serviceWorker' in navigator) || !isMobileDevice() || !navigator.onLine) {
      await registerServiceWorker();
      return false;
    }
    var currentVersion = document.querySelector('meta[name="daily-review-version"]');
    currentVersion = currentVersion && currentVersion.content;
    try {
      var response = await fetch('app-version.json?v=' + Date.now(), { cache: 'no-store' });
      if (!response.ok) throw new Error('无法读取应用版本');
      var latest = await response.json();
      if (!latest || !latest.version || !currentVersion || currentVersion === '__APP_VERSION__' || latest.version === currentVersion) {
        await registerServiceWorker();
        return false;
      }
      await waitForPageVisible();
      refs.appUpdateDialog.show();
      refs.appUpdateMessage.textContent = '发现新版本，正在下载应用文件...';
      await waitForUiPaint();
      var registration = await registerServiceWorker();
      if (!registration) throw new Error('浏览器无法启动自动更新');
      await waitForUpdatedServiceWorker(registration);
      refs.appUpdateMessage.textContent = '应用文件已更新，下次打开自动使用新版；正在继续检查离线数据...';
      await waitForUiPaint();
      if (refs.appUpdateDialog.open) refs.appUpdateDialog.close();
      return false;
    } catch (error) {
      if (refs.appUpdateDialog.open) {
        refs.appUpdateMessage.textContent = '自动更新暂时失败，将继续使用当前版本；下次打开时会重试。';
        window.setTimeout(function () { refs.appUpdateDialog.close(); }, 2200);
      }
      await registerServiceWorker();
      return false;
    }
  }

  async function syncSharedLocalConfig() {
    try {
      var response = await fetch('api/local-config', { cache: 'no-store' });
      if (!response.ok) return;
      var payload = await response.json();
      sharedConfigAvailable = true;
      if (!payload || !payload.config) {
        persistSharedConfig();
        return;
      }
      var storedConfig = payload.config;
      if (storedConfig.overallSituation) {
        config = sanitizeConfig(storedConfig.overallSituation);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      }
      var storedWidth = storedConfig.displayControls && storedConfig.displayControls.chartLineWidth;
      if (storedWidth !== undefined) {
        applyLineWidth(storedWidth, false);
        localStorage.setItem(LINE_WIDTH_STORAGE_KEY, String(normalizeLineWidth(storedWidth)));
      }
      var storedPointSize = storedConfig.displayControls && storedConfig.displayControls.quarterPointSize;
      if (storedPointSize !== undefined) {
        applyQuarterPointSize(storedPointSize, false);
        localStorage.setItem(QUARTER_POINT_SIZE_STORAGE_KEY, String(normalizeQuarterPointSize(storedPointSize)));
      }
      syncGroups();
      refs.columns.value = String(config.chartsPerRow);
      await loadCharts(activeChartIds());
      renderAll();
    } catch (error) {
      // 未提供本机配置接口时保持浏览器本地配置。
    }
  }

  function createElement(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function createSvg(tag, attributes) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attributes || {}).forEach(function (key) {
      node.setAttribute(key, String(attributes[key]));
    });
    return node;
  }

  function chartById(id) {
    if (id === 'filmFinancing') return filmFinancingChart();
    if (id === 'activeFundTopFive') return activeFundTopFiveChart();
    return data && Array.isArray(data.charts)
      ? data.charts.find(function (chart) { return chart.id === id; })
      : null;
  }

  function chartCatalogById(id) {
    var catalog = data && Array.isArray(data.chartCatalog) ? data.chartCatalog : [];
    return catalog.find(function (chart) { return chart.id === id; }) || null;
  }

  function storeLoadedChart(chart) {
    if (!data || !chart || !chart.id) return;
    var index = data.charts.findIndex(function (item) { return item.id === chart.id; });
    if (index >= 0) data.charts[index] = chart;
    else data.charts.push(chart);
  }

  function loadChartById(id) {
    if (id === 'filmFinancing') {
      return Promise.all([loadChartById('filmCinemaShareholders'), loadStockMargin()]).then(filmFinancingChart);
    }
    var loaded = chartById(id);
    if (loaded) return Promise.resolve(loaded);
    if (!data || !Array.isArray(data.chartCatalog)) return Promise.resolve(null);
    if (chartLoadPromises.has(id)) return chartLoadPromises.get(id);

    var metadata = chartCatalogById(id) || { id: id, title: TITLES[id] || id };
    var version = encodeURIComponent(data.fetchedAt || 'latest');
    var promise = fetch('data/charts/' + encodeURIComponent(id) + '.json?v=' + version)
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (chart) {
        if (!chart || chart.id !== id || !Array.isArray(chart.items)) throw new Error('数据格式无效');
        storeLoadedChart(chart);
        return chart;
      })
      .catch(function (error) {
        var failedChart = Object.assign({}, metadata, {
          items: [],
          error: '指标数据加载失败：' + error.message
        });
        storeLoadedChart(failedChart);
        return failedChart;
      })
      .finally(function () { chartLoadPromises.delete(id); });
    chartLoadPromises.set(id, promise);
    return promise;
  }

  function loadCharts(ids) {
    return Promise.all(Array.from(new Set(ids || [])).map(loadChartById)).then(function (charts) {
      if ((ids || []).includes('aSharePe')) { refreshASharePe(false); loadPePercentiles(); }
      return charts;
    });
  }

  function refreshASharePe(force) {
    if (!data) return Promise.resolve();
    if (aSharePeRefreshPromise) return aSharePeRefreshPromise;
    if (!force && Date.now() - aSharePeLastAttempt < 60000) return Promise.resolve();
    aSharePeLastAttempt = Date.now();
    var previous = chartById('aSharePe');
    aSharePeRefreshPromise = fetch(A_SHARE_PE_API_URL, {
      cache: 'no-store', signal: AbortSignal.timeout(20000)
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (payload) {
      if (payload.id !== 'aSharePe' || !Array.isArray(payload.rows) || payload.rows.length !== 8 || !Array.isArray(payload.items)) {
        throw new Error('估值数据格式无效');
      }
      payload.rows = payload.rows.map(function (row) {
        var old = previous && (previous.rows || []).find(function (item) { return item.id === row.id; });
        return !hasNumericValue(row.pe) && old && hasNumericValue(old.pe)
          ? Object.assign({}, old, { stale: true, error: row.error || '来源刷新失败' }) : row;
      });
      payload.items[0].value = payload.rows.filter(function (row) { return hasNumericValue(row.pe); }).length;
      var chart = Object.assign({}, previous || chartCatalogById('aSharePe'), payload, { error: null });
      storeLoadedChart(chart);
      try { localStorage.setItem('daily-review.a-share-pe.v1', JSON.stringify(chart)); } catch (error) { /* Storage optional. */ }
    }).catch(function () {
      var cached = previous;
      try { if (!cached || !(cached.rows || []).some(function (row) { return hasNumericValue(row.pe); })) cached = JSON.parse(localStorage.getItem('daily-review.a-share-pe.v1') || 'null'); } catch (error) { /* Use published data. */ }
      if (cached && Array.isArray(cached.rows)) {
        storeLoadedChart(Object.assign({}, cached, {
          notice: '联网刷新失败，显示上次数据；请核对各项数据日期。',
          rows: cached.rows.map(function (row) { return Object.assign({}, row, { stale: true }); })
        }));
      }
    }).finally(function () {
      aSharePeRefreshPromise = null;
      loadPePercentiles();
      renderAll();
    });
    return aSharePeRefreshPromise;
  }

  function pePercentile(items, value, endDate, years, includeNonPositive, startOverride) {
    if (!hasNumericValue(value) || !endDate || !items || !items.length) return null;
    var start = startOverride || shiftMonths(new Date(endDate + 'T00:00:00Z'), -12 * Number(years)).toISOString().slice(0, 10);
    var samples = items.filter(function (item) { return item.date >= start && item.date <= endDate && hasNumericValue(item.value) && (includeNonPositive || Number(item.value) > 0); });
    if (!samples.length) return null;
    var below = samples.filter(function (item) { return Number(item.value) < Number(value); }).length;
    var equal = samples.filter(function (item) { return Number(item.value) === Number(value); }).length;
    return { value: (below + equal / 2) / samples.length * 100, count: samples.length,
      start: samples[0].date, end: samples.at(-1).date, short: items[0].date > start };
  }

  function pePercentileTip(items, item, years) {
    var percentile = pePercentile(items, item.value, item.date, years);
    return percentile ? ' · 过去' + years + '年百分位 ' + percentile.value.toFixed(1) + '%' +
      (percentile.short ? '（历史不足，按实际覆盖）' : '') : ' · 百分位暂无数据';
  }

  function loadPePercentiles() {
    var chart = chartById('aSharePe');
    (chart && chart.rows || []).forEach(function (row) {
      if (pePercentileLoads.has(row.id)) return;
      var key = 'daily-review.a-share-pe-history.v1.' + row.id;
      try {
        var cached = JSON.parse(localStorage.getItem(key) || 'null');
        if (validPeHistory(cached, row.id)) pePercentileHistories.set(row.id, cached);
      } catch (error) { /* Cache optional. */ }
      var history = pePercentileHistories.get(row.id);
      if (history && Date.now() - Date.parse(history.generatedAt) < 3600000) return;
      pePercentileLoads.set(row.id, fetch('https://dailyreview-reader.xf5464.workers.dev/a-share-pe-history-api?id=' + encodeURIComponent(row.id), {
        signal: AbortSignal.timeout(40000), cache: 'no-store'
      }).then(function (response) { if (!response.ok) throw new Error('历史加载失败'); return response.json(); })
        .then(function (payload) {
          if (!validPeHistory(payload, row.id)) throw new Error('历史格式无效');
          pePercentileHistories.set(row.id, payload);
          try { localStorage.setItem(key, JSON.stringify(payload)); } catch (error) { /* Storage optional. */ }
        }).catch(function () { /* Keep cached history; unavailable percentiles stay blank. */ })
        .finally(function () { pePercentileLoads.delete(row.id); renderAll(); }));
    });
  }

  function renderASharePeTable(container, chart) {
    container.replaceChildren();
    var note = createElement('p', 'overall-chart-summary', (chart && chart.notice || '正在加载最新交易日估值…') + ' · 百分位默认近三年，* 表示历史不足三年。');
    container.append(note);
    var table = createElement('table', 'shareholder-table a-share-pe-table');
    var head = createElement('thead');
    var headings = createElement('tr');
    ['指数 / 板块', 'PE（倍）', '数据日期'].forEach(function (name) { headings.append(createElement('th', '', name)); });
    head.append(headings);
    var body = createElement('tbody');
    (chart && chart.rows || []).forEach(function (row) {
      var tr = createElement('tr');
      var name = createElement('th');
      name.scope = 'row';
      var link = createElement('button', 'a-share-pe-series-button', row.name);
      link.type = 'button';
      link.title = row.methodology;
      name.append(link);
      var pe = createElement('td', '', hasNumericValue(row.pe) ? Number(row.pe).toFixed(2) : '--');
      var history = pePercentileHistories.get(row.id);
      var percentile = history && pePercentile(history.items, row.pe, row.date, 3);
      var rank = createElement('small', 'pe-percentile-label', percentile ? '三年 ' + percentile.value.toFixed(1) + '%' + (percentile.short ? '*' : '') : '三年 --');
      rank.title = percentile ? '中秩百分位：(低于当前PE的交易日 + 相同PE交易日的一半) / 有效交易日；' +
        percentile.start + ' 至 ' + percentile.end + '，' + percentile.count + ' 个样本' + (percentile.short ? '；历史不足三年' : '') +
        (history.stale ? '；缓存历史' : '') : '历史数据尚未获取，无法计算百分位';
      pe.append(rank);
      var date = createElement('td', '', (row.date || '--') + (row.stale ? ' · 缓存' : ''));
      pe.title = row.error || row.methodology;
      tr.append(name, pe, date);
      tr.className = 'a-share-pe-history-row';
      tr.addEventListener('click', function () { showPeHistory(row.id); });
      body.append(tr);
    });
    table.append(head, body);
    container.append(table);
  }

  function validPeHistory(payload, seriesId) {
    return payload && payload.seriesId === seriesId && Array.isArray(payload.items) && payload.items.length &&
      payload.items.every(function (item) { return /^\d{4}-\d{2}-\d{2}$/.test(item.date) && hasNumericValue(item.value) && Number(item.value) > 0; });
  }

  function renderPeHistory() {
    refs.pePercentileValue.textContent = '--';
    if (!peHistoryData || !peHistoryData.items.length) {
      refs.peHistoryMessage.textContent = peHistoryLoading ? '正在读取历史 PE…' : peHistoryError || '暂无历史 PE 数据';
      renderEmpty(refs.peHistoryChart, peHistoryLoading ? '加载中…' : '暂无可绘制的数据');
      return;
    }
    var chart = filteredChart(peHistoryData, refs.peHistoryRange.value);
    var latest = peHistoryData.items.at(-1);
    var row = (chartById('aSharePe') && chartById('aSharePe').rows || []).find(function (entry) { return entry.id === peHistoryData.seriesId; });
    var years = Number(refs.pePercentileYears.value) || 3;
    var pointTips = new Map();
    chart.pointTooltip = function (item) {
      if (!pointTips.has(item.date)) pointTips.set(item.date, pePercentileTip(peHistoryData.items, item, years));
      return pointTips.get(item.date);
    };
    var percentile = pePercentile(peHistoryData.items, row && hasNumericValue(row.pe) ? row.pe : latest.value,
      row && row.date || latest.date, years);
    if (percentile) refs.pePercentileValue.textContent = percentile.value.toFixed(1) + '% · ' + percentile.count +
      ' 个交易日 · ' + percentile.start + ' 至 ' + percentile.end + (percentile.short ? '（历史不足' + years + '年，按实际覆盖）' : '') +
      (peHistoryData.stale ? ' · 缓存历史' : '');
    if (!chart.items.length) {
      refs.peHistoryMessage.textContent = '当前时间跨度暂无数据，请选择更长时间跨度。';
      renderEmpty(refs.peHistoryChart, '所选时间段暂无数据');
      return;
    }
    refs.peHistoryMessage.textContent = RANGES[refs.peHistoryRange.value].label + ' · ' +
      peHistoryData.methodology + ' · ' + chart.items[0].date + ' 至 ' + chart.items.at(-1).date +
      ' · ' + chart.items.length + ' 个数据点 · ' +
      (peHistoryLoading ? '正在联网刷新' : peHistoryData.stale ? '缓存数据' : peHistoryData.sourceName) +
      ' · 历史起点 ' + peHistoryData.items[0].date;
    renderLineChart(refs.peHistoryChart, chart);
  }

  async function showPeHistory(seriesId) {
    var row = (chartById('aSharePe') && chartById('aSharePe').rows || []).find(function (item) { return item.id === seriesId; });
    if (!row) return;
    if (peHistoryController) peHistoryController.abort();
    var requestId = ++peHistoryRequestId;
    peHistoryData = null;
    peHistoryError = '';
    peHistoryLoading = true;
    var cacheKey = 'daily-review.a-share-pe-history.v1.' + seriesId;
    try {
      var cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (validPeHistory(cached, seriesId)) peHistoryData = Object.assign({}, cached, { stale: true });
    } catch (error) { /* History cache is optional. */ }
    refs.peHistoryTitle.textContent = row.name + '历史 PE';
    refs.peHistoryChart.setAttribute('aria-label', row.name + '历史PE曲线');
    refs.peHistorySource.href = row.sourceUrl;
    refs.peHistoryRange.value = 'year1';
    refs.pePercentileYears.value = '3';
    if (!refs.peHistoryDialog.open) refs.peHistoryDialog.showModal();
    refs.peHistoryClose.focus({ preventScroll: true });
    renderPeHistory();
    peHistoryController = new AbortController();
    var controller = peHistoryController;
    var timeout = setTimeout(function () { controller.abort(); }, 40000);
    try {
      var response = await fetch('https://dailyreview-reader.xf5464.workers.dev/a-share-pe-history-api?id=' + encodeURIComponent(seriesId), {
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      var payload = await response.json();
      if (!validPeHistory(payload, seriesId)) throw new Error('历史估值数据格式无效');
      if (requestId !== peHistoryRequestId) return;
      peHistoryData = payload;
      pePercentileHistories.set(seriesId, payload);
      try { localStorage.setItem(cacheKey, JSON.stringify(payload)); } catch (error) { /* Storage may be full. */ }
    } catch (error) {
      if (requestId !== peHistoryRequestId) return;
      peHistoryError = '历史 PE 加载失败，请稍后重新打开。';
      if (peHistoryData) peHistoryData.stale = true;
    } finally {
      clearTimeout(timeout);
      if (requestId === peHistoryRequestId) {
        peHistoryLoading = false;
        peHistoryController = null;
        if (refs.peHistoryDialog.open) renderPeHistory();
      }
    }
  }

  function selectedGroupOrder() {
    var id = config.selectedGroupId;
    return (config.groupChartOrder[id] || []).filter(function (chartId) {
      if (chartId === 'etfPremium159941') return false;
      return config.chartGroups[chartId] && config.chartGroups[chartId].includes(id);
    });
  }

  function activeChartIds() {
    return selectedGroupOrder().filter(function (id) {
      return config.visibleChartIds.includes(id);
    });
  }

  function shiftMonths(date, offset) {
    var value = new Date(date.getTime());
    var day = value.getUTCDate();
    value.setUTCDate(1);
    value.setUTCMonth(value.getUTCMonth() + offset);
    var lastDay = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
    value.setUTCDate(Math.min(day, lastDay));
    return value;
  }

  function filterItems(chart, rangeKey) {
    var items = (chart && Array.isArray(chart.items) ? chart.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .map(function (item) { return Object.assign({}, item, { value: Number(item.value) }); })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
    if (!items.length) return [];

    var range = RANGES[rangeKey] || RANGES.month3;
    var frequency = chart.frequency || '';
    if (frequency.includes('月')) {
      return Number.isInteger(range.months) ? items.slice(-range.months) : items.slice(-1);
    }
    if (frequency.includes('季')) {
      return Number.isInteger(range.months)
        ? items.slice(-(Math.ceil(range.months / 3) + 1))
        : items.slice(-2);
    }

    var latest = new Date(items[items.length - 1].date + 'T00:00:00Z');
    var start;
    if (rangeKey === 'month1') {
      start = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth(), 1));
    } else if (Number.isInteger(range.months)) {
      start = shiftMonths(latest, -range.months);
    } else {
      start = new Date(latest.getTime() - range.days * 86400000);
    }
    var startText = start.toISOString().slice(0, 10);
    return items.filter(function (item) { return item.date >= startText; });
  }

  function filteredChart(chart, rangeKey) {
    if (!chart) return null;
    var result = Object.assign({}, chart);
    result.items = filterItems(chart, rangeKey);
    if (Array.isArray(chart.rightAxisItems)) {
      result.rightAxisItems = filterItems({ items: chart.rightAxisItems, frequency: '周度' }, rangeKey);
    }
    return result;
  }

  function aggregateNgaActivity(source, mode) {
    if (!source || !['ngaDailyTopics', 'ngaDailyReplies'].includes(source.id)) return source;
    var byDate = new Map();
    (source.items || []).forEach(function (item) {
      if (item && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.value) && item.value >= 0) byDate.set(item.date, item);
    });
    var daily = Array.from(byDate.values()).sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (!['week', 'month'].includes(mode)) return Object.assign({}, source, { items: daily });
    var groups = new Map();
    var asOf = daily.at(-1) && daily.at(-1).date;
    daily.forEach(function (item) {
      var date = new Date(item.date + 'T00:00:00Z');
      var start = new Date(date.getTime());
      if (mode === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
      else start.setUTCDate(1);
      var end = mode === 'week' ? new Date(start.getTime() + 6 * 86400000)
        : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
      var key = start.toISOString().slice(0, 10);
      if (!groups.has(key)) groups.set(key, { date: key, periodStart: key, periodEnd: end.toISOString().slice(0, 10), value: 0, coveredDays: 0, hasPartialDay: false });
      var group = groups.get(key);
      group.value += item.value;
      group.coveredDays++;
      group.hasPartialDay = group.hasPartialDay || Boolean(item.partial);
    });
    var items = Array.from(groups.values()).map(function (group) {
      var expected = Math.round((Date.parse(group.periodEnd) - Date.parse(group.periodStart)) / 86400000) + 1;
      var elapsedEnd = group.periodEnd < asOf ? group.periodEnd : asOf;
      var elapsed = Math.round((Date.parse(elapsedEnd) - Date.parse(group.periodStart)) / 86400000) + 1;
      group.expectedDays = expected;
      group.missingDays = Math.max(0, elapsed - group.coveredDays);
      group.partial = group.hasPartialDay || group.coveredDays < expected;
      group.partialLabel = group.periodEnd >= asOf ? '当期累计' : '周期不完整';
      return group;
    });
    return Object.assign({}, source, {
      items: items, frequency: mode === 'week' ? '周度' : '月度',
      activityNote: (mode === 'week' ? '自然周（周一至周日）' : '自然月') + '求和；缺日不补零，不完整周期有标注。' + (source.activityNote || ''),
      pointTooltip: function (item) { return ' · ' + item.periodStart + ' 至 ' + item.periodEnd + ' · ' + item.coveredDays + '/' + item.expectedDays + '天有数据' + (item.missingDays ? '，缺' + item.missingDays + '天' : ''); }
    });
  }

  function ngaIndexComparisonItems(source, mode, asOf) {
    var groups = new Map();
    (source.comparisonIndexItems || []).slice().sort(function (a,b) { return String(a.date).localeCompare(String(b.date)); }).forEach(function (point) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(point.date) || !Number.isFinite(point.value) || point.value <= 0 || point.date > asOf) return;
      var date = new Date(point.date + 'T00:00:00Z');
      if (mode === 'week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
      else if (mode === 'month') date.setUTCDate(1);
      groups.set(date.toISOString().slice(0,10), {date: date.toISOString().slice(0,10), value: point.value, priceDate: point.date});
    });
    return Array.from(groups.values());
  }

  function ngaActivityDetailChart(source, mode, rangeKey) {
    var visible = filteredChart(source, rangeKey);
    var chart = aggregateNgaActivity(source, mode);
    if (!chart || !visible || !visible.items.length) return chart ? Object.assign({}, chart, { items: [] }) : null;
    var first = visible.items[0].date;
    var last = visible.items.at(-1).date;
    chart.items = chart.items.filter(function (item) { return (item.periodEnd || item.date) >= first && (item.periodStart || item.date) <= last; });
    var start = chart.items[0] && chart.items[0].date;
    var end = chart.items.at(-1) && (chart.items.at(-1).periodEnd || chart.items.at(-1).date);
    chart.rightAxisItems = ngaIndexComparisonItems(source, mode, last).filter(function (point) { return start && point.date >= start && point.date <= end; });
    chart.rightAxisLabel = '上证指数（点）';
    chart.rightAxisName = '上证指数';
    chart.rightAxisUnit = '点';
    chart.rightAxisDecimals = 2;
    chart.ngaIndexComparison = true;
    chart.activityNote = (chart.activityNote || '') + (chart.rightAxisItems.length ? ' 右轴：上证指数；周/月取周期内最后交易日收盘。' : ' 上证指数暂无可用同期数据。') + (source.comparisonIndexFallback ? ' 指数来源暂不可用，保留上次有效数据。' : '');
    return chart;
  }

  function formatDate(dateText, frequency) {
    if (!dateText) return '--';
    var date = new Date(dateText + 'T00:00:00Z');
    if (Number.isNaN(date.getTime())) return dateText;
    if (frequency && frequency.includes('季')) {
      return date.getUTCFullYear() + '年第' + (Math.floor(date.getUTCMonth() / 3) + 1) + '季度';
    }
    var options = frequency && frequency.includes('月')
      ? { year: 'numeric', month: '2-digit', timeZone: 'UTC' }
      : { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' };
    return new Intl.DateTimeFormat('zh-CN', options).format(date);
  }

  function formatValue(chart, value, compact) {
    if (!chart || !Number.isFinite(Number(value))) return '--';
    var number = Number(value);
    var digits = Number.isInteger(chart.decimals) ? chart.decimals : 2;
    var options = {
      minimumFractionDigits: compact ? 0 : digits,
      maximumFractionDigits: digits
    };
    if (compact && Math.abs(number) >= 10000) options.notation = 'compact';
    return number.toLocaleString('zh-CN', options) + (chart.unit || '');
  }

  function axisValue(value, decimals) {
    if (decimals === 0) {
      return Number(value).toLocaleString('zh-CN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      });
    }
    var absolute = Math.abs(value);
    if (absolute >= 1000000) return (value / 1000000).toFixed(1) + 'm';
    if (absolute >= 1000) return (value / 1000).toFixed(1) + 'k';
    if (absolute >= 100) return value.toFixed(0);
    if (absolute >= 10) return value.toFixed(1);
    return value.toFixed(2);
  }

  function rangeSummary(chart) {
    if (!chart) return '等待数据';
    if (chart.activityNote) return chart.activityNote;
    if (chart.error && !chart.items.length) return chart.error;
    if (!chart.items.length) return '当前时间范围暂无数据';
    var first = chart.items[0];
    var latest = chart.items[chart.items.length - 1];
    var provisionalSuffix = chart.items.some(function (item) { return item.provisional; })
      ? ' · 含期货推算临时值'
      : '';
    if (chart.items.length === 1 || first.value === 0) {
      return formatDate(latest.date, chart.frequency) + ' · 最近可用值' + provisionalSuffix;
    }
    if (chart.changeMode === 'difference') {
      var difference = latest.value - first.value;
      var differenceSign = difference > 0 ? '+' : '';
      var differenceDigits = Number.isInteger(chart.decimals) ? chart.decimals : 1;
      return formatDate(first.date, chart.frequency) + ' 至 ' +
        formatDate(latest.date, chart.frequency) + ' · 区间 ' + differenceSign +
        difference.toFixed(differenceDigits) + ' 点' + provisionalSuffix;
    }
    var change = (latest.value / first.value - 1) * 100;
    var sign = change > 0 ? '+' : '';
    return formatDate(first.date, chart.frequency) + ' 至 ' +
      formatDate(latest.date, chart.frequency) + ' · 区间 ' + sign + change.toFixed(2) + '%' + provisionalSuffix;
  }

  function hexToRgba(hex, alpha) {
    var match = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!match) return 'rgba(31, 95, 210, ' + alpha + ')';
    var raw = match[1];
    return 'rgba(' + parseInt(raw.slice(0, 2), 16) + ', ' +
      parseInt(raw.slice(2, 4), 16) + ', ' + parseInt(raw.slice(4, 6), 16) + ', ' + alpha + ')';
  }

  function extent(values) {
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    if (min === max) {
      var offset = Math.abs(min || 1) * 0.06;
      return [min - offset, max + offset];
    }
    var padding = (max - min) * 0.08;
    return [min - padding, max + padding];
  }

  function linePath(items, box, domainX, domainY) {
    var start = domainX[0];
    var spanX = Math.max(1, domainX[1] - start);
    var minY = domainY[0];
    var spanY = Math.max(Number.EPSILON, domainY[1] - minY);
    return items.map(function (item, index) {
      var timestamp = Date.parse(item.date + 'T00:00:00Z');
      var x = box.left + (timestamp - start) / spanX * box.width;
      var y = box.top + (1 - (item.value - minY) / spanY) * box.height;
      return (index ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
    }).join(' ');
  }

  function renderEmpty(svg, message) {
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 520 270');
    var label = createSvg('text', {
      x: 260, y: 138, class: 'overall-chart-empty', 'text-anchor': 'middle'
    });
    label.textContent = message;
    svg.append(label);
  }

  function economicCalendarType(typeId) {
    return ECONOMIC_CALENDAR_TYPES.find(function (item) { return item.id === typeId; }) || null;
  }

  function selectedEconomicCalendarItems(chart) {
    return (chart && Array.isArray(chart.items) ? chart.items : []).filter(function (item) {
      return item && item.date && config.economicCalendarTypes.includes(item.eventType);
    }).slice().sort(function (left, right) {
      return left.date.localeCompare(right.date) ||
        String(left.dateTime || '').localeCompare(String(right.dateTime || '')) ||
        DEFAULT_ECONOMIC_CALENDAR_TYPES.indexOf(left.eventType) - DEFAULT_ECONOMIC_CALENDAR_TYPES.indexOf(right.eventType);
    });
  }

  function economicCalendarDateLabel(item) {
    var end = new Date(item.date + 'T00:00:00Z');
    var start = new Date((item.startDate || item.date) + 'T00:00:00Z');
    if (Number.isNaN(end.getTime()) || Number.isNaN(start.getTime())) return item.date || '--';
    var endLabel = end.getUTCFullYear() + '/' + String(end.getUTCMonth() + 1).padStart(2, '0') + '/' +
      String(end.getUTCDate()).padStart(2, '0');
    if (item.startDate && item.startDate !== item.date) {
      if (start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth()) {
        return start.getUTCFullYear() + '/' + String(start.getUTCMonth() + 1).padStart(2, '0') + '/' +
          String(start.getUTCDate()).padStart(2, '0') + '–' + String(end.getUTCDate()).padStart(2, '0');
      }
      return start.getUTCFullYear() + '/' + String(start.getUTCMonth() + 1).padStart(2, '0') + '/' +
        String(start.getUTCDate()).padStart(2, '0') + '–' + endLabel;
    }
    return endLabel;
  }

  function economicCalendarWeekday(dateText) {
    var date = new Date(dateText + 'T00:00:00Z');
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' }).format(date);
  }

  function economicCalendarLocalTimeLabel(item) {
    return String(item && item.timeLabel || '').replace(/\s*（东八区）\s*$/, '');
  }

  function economicCalendarDaysUntil(dateText) {
    var target = new Date(dateText + 'T00:00:00');
    var today = new Date();
    target.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    var days = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (days === 0) return '今天';
    if (days === 1) return '明天';
    return days > 1 ? days + '天后' : '已公布';
  }

  function economicCalendarTooltipText(item) {
    return economicCalendarDateLabel(item) + ' · ' + (item.label || item.eventType) +
      (item.referencePeriod ? ' · ' + item.referencePeriod : '') +
      (item.projections ? ' · 含经济预测' : '');
  }

  function renderEconomicCalendarTimeline(svg, chart) {
    var items = selectedEconomicCalendarItems(chart);
    var selectedTypes = ECONOMIC_CALENDAR_TYPES.filter(function (type) {
      return config.economicCalendarTypes.includes(type.id);
    });
    if (!items.length || !selectedTypes.length) {
      renderEmpty(svg, selectedTypes.length ? '暂无已公布日程' : '请在详情中勾选显示项目');
      return;
    }
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 520 270');
    var width = 520;
    var height = 270;
    var box = { left: 82, right: 16, top: 18, bottom: 38 };
    box.width = width - box.left - box.right;
    box.height = height - box.top - box.bottom;
    var startText = chart.windowStart || items[0].date;
    var endText = chart.windowEnd || items[items.length - 1].date;
    var startTime = Date.parse(startText + 'T00:00:00Z');
    var endTime = Date.parse(endText + 'T00:00:00Z');
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
      renderEmpty(svg, '日程时间范围无效');
      return;
    }
    for (var monthOffset = 0; monthOffset <= 12; monthOffset += 2) {
      var tickDate = shiftMonths(new Date(startTime), monthOffset);
      var tickTime = Math.min(endTime, tickDate.getTime());
      var tickX = box.left + (tickTime - startTime) / (endTime - startTime) * box.width;
      var tick = createSvg('line', {
        x1: tickX, x2: tickX, y1: box.top, y2: box.top + box.height,
        class: 'economic-calendar-grid-line'
      });
      var tickLabel = createSvg('text', {
        x: tickX, y: height - 12, class: 'economic-calendar-axis-label', 'text-anchor': monthOffset ? 'middle' : 'start'
      });
      tickLabel.textContent = monthOffset === 0 || tickDate.getUTCMonth() === 0
        ? tickDate.getUTCFullYear() + '年' + (tickDate.getUTCMonth() + 1) + '月'
        : (tickDate.getUTCMonth() + 1) + '月';
      svg.append(tick, tickLabel);
    }
    selectedTypes.forEach(function (type, laneIndex) {
      var y = box.top + box.height * (laneIndex + 0.5) / selectedTypes.length;
      var lane = createSvg('line', {
        x1: box.left, x2: box.left + box.width, y1: y, y2: y,
        class: 'economic-calendar-lane'
      });
      var laneLabel = createSvg('text', {
        x: box.left - 10, y: y + 4, class: 'economic-calendar-lane-label', 'text-anchor': 'end'
      });
      laneLabel.textContent = type.label;
      svg.append(lane, laneLabel);
      items.filter(function (item) { return item.eventType === type.id; }).forEach(function (item) {
        var itemTime = Date.parse(item.date + 'T00:00:00Z');
        var x = box.left + (itemTime - startTime) / (endTime - startTime) * box.width;
        var marker = createSvg('circle', {
          cx: x, cy: y, r: 6, class: 'economic-calendar-marker', tabindex: 0,
          role: 'img', 'aria-label': economicCalendarTooltipText(item)
        });
        marker.style.fill = type.color;
        var nativeTitle = createSvg('title');
        nativeTitle.textContent = economicCalendarTooltipText(item);
        marker.append(nativeTitle);
        marker.addEventListener('pointermove', function (event) {
          var tip = ensureTooltip(svg);
          tip.textContent = economicCalendarTooltipText(item);
          tip.style.left = Math.min(window.innerWidth - 12, event.clientX + 12) + 'px';
          tip.style.top = Math.max(12, event.clientY - 38) + 'px';
          tip.hidden = false;
        });
        marker.addEventListener('pointerleave', function () { if (tooltip) tooltip.hidden = true; });
        marker.addEventListener('focus', function () {
          var rect = marker.getBoundingClientRect();
          var tip = ensureTooltip(svg);
          tip.textContent = economicCalendarTooltipText(item);
          tip.style.left = Math.min(window.innerWidth - 12, rect.left + rect.width + 8) + 'px';
          tip.style.top = Math.max(12, rect.top - 34) + 'px';
          tip.hidden = false;
        });
        marker.addEventListener('blur', function () { if (tooltip) tooltip.hidden = true; });
        svg.append(marker);
      });
    });
  }

  function renderEconomicCalendarDetail(chart) {
    refs.economicCalendarFilters.forEach(function (input) {
      input.checked = config.economicCalendarTypes.includes(input.value);
    });
    var items = selectedEconomicCalendarItems(chart);
    refs.economicCalendarList.replaceChildren();
    items.forEach(function (item) {
      var type = economicCalendarType(item.eventType) || { label: item.label || item.eventType, color: '#52617a' };
      var row = createElement('li', 'economic-calendar-row');
      row.style.setProperty('--event-color', type.color);
      var dateBlock = createElement('div', 'economic-calendar-row-date');
      var date = createElement('time', '', economicCalendarDateLabel(item));
      date.dateTime = item.date;
      var dateMeta = createElement('div', 'economic-calendar-row-date-meta');
      dateMeta.append(createElement('span', '', economicCalendarWeekday(item.date)));
      var localTime = economicCalendarLocalTimeLabel(item);
      if (localTime) dateMeta.append(createElement('span', 'economic-calendar-row-time', localTime));
      dateBlock.append(date, dateMeta);
      var body = createElement('div', 'economic-calendar-row-body');
      var heading = createElement('div', 'economic-calendar-row-heading');
      heading.append(createElement('span', 'economic-calendar-type-badge', type.label));
      heading.append(createElement('strong', '', item.eventType === 'fomc' ? '美联储利率会议' : type.label + ' 数据公布'));
      body.append(heading);
      var details = [];
      if (item.referencePeriod) details.push(item.referencePeriod);
      if (item.eventType === 'fomc' && item.officialDate) {
        details.push('美国当地会议 ' + economicCalendarDateLabel({
          date: item.officialDate,
          startDate: item.officialStartDate || item.officialDate
        }));
      }
      if (item.projections) details.push('含经济预测');
      body.append(createElement('p', '', details.join(' · ')));
      var source = createElement('a', 'economic-calendar-source-link', '官方日程 ↗');
      source.href = item.sourceUrl || '#';
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      row.append(dateBlock, body, source);
      refs.economicCalendarList.append(row);
    });
    if (!items.length) {
      refs.economicCalendarList.append(createElement('li', 'economic-calendar-empty', config.economicCalendarTypes.length
        ? '所选类别在未来12个月暂无官方已公布日期。'
        : '请至少勾选一个要显示的项目。'));
    }
    var allCount = chart && Array.isArray(chart.items) ? chart.items.length : 0;
    var fallbackLabels = (chart && chart.fallbackTypes || []).map(function (id) {
      var type = economicCalendarType(id);
      return type ? type.label : id;
    });
    refs.detailMessage.textContent = '日期和时间均为东八区 · 未来12个月 · 当前显示 ' + items.length + '/' + allCount +
      ' 项官方已公布日程；尚未公布的月份会在官网更新后自动补充。' +
      (fallbackLabels.length ? ' ' + fallbackLabels.join('、') + ' 本次使用 ' + (chart.snapshotDate || '') + ' 已核验快照。' : '');
  }

  function nearestItem(items, timestamp) {
    var best = items[0];
    var distance = Math.abs(Date.parse(best.date + 'T00:00:00Z') - timestamp);
    for (var index = 1; index < items.length; index += 1) {
      var nextDistance = Math.abs(Date.parse(items[index].date + 'T00:00:00Z') - timestamp);
      if (nextDistance >= distance) break;
      best = items[index];
      distance = nextDistance;
    }
    return best;
  }

  function ensureTooltip(anchor) {
    var dialogHost = anchor && anchor.closest ? anchor.closest('dialog[open]') : null;
    var host = dialogHost || document.body;
    if (!tooltip) {
      tooltip = createElement('div', 'floating-chart-tooltip');
      tooltip.hidden = true;
    }
    if (tooltip.parentNode !== host) host.append(tooltip);
    return tooltip;
  }

  function showPinnedFundQuarter(chart, date) {
    if (!chart || chart.id !== 'activeFundTopFive') return;
    var svg = refs.detailChart;
    var panel = document.getElementById('activeFundPinnedQuarter');
    if (!panel) {
      panel = createElement('section', 'active-fund-pinned-quarter');
      panel.id = 'activeFundPinnedQuarter';
      svg.parentNode.insertBefore(panel, svg);
    }
    var items = chart.items || [];
    var item = items.find(function (point) { return point.date === date; }) || items.at(-1);
    panel.replaceChildren();
    if (!item) { panel.hidden = true; return; }
    panel.hidden = false;
    var selectedIndex = items.indexOf(item);
    var controls = createElement('div', 'active-fund-quarter-controls');
    var previous = createElement('button', 'secondary-button active-fund-quarter-arrow', '‹');
    previous.setAttribute('aria-label', '上一季度');
    previous.title = '上一季度';
    previous.type = 'button';
    previous.disabled = selectedIndex <= 0;
    var next = createElement('button', 'secondary-button active-fund-quarter-arrow', '›');
    next.setAttribute('aria-label', '下一季度');
    next.title = '下一季度';
    next.type = 'button';
    next.disabled = selectedIndex >= items.length - 1;
    var yearSelect = document.createElement('select');
    yearSelect.setAttribute('aria-label', '选择年份');
    var quarterSelect = document.createElement('select');
    quarterSelect.setAttribute('aria-label', '选择季度');
    var years = Array.from(new Set(items.map(function (point) { return point.date.slice(0, 4); })));
    years.forEach(function (year) { yearSelect.append(new Option(year + '年', year)); });
    function populateQuarters(year, preferredDate) {
      quarterSelect.replaceChildren();
      items.filter(function (point) { return point.date.slice(0, 4) === year; }).forEach(function (point) {
        var quarter = Math.floor((Number(point.date.slice(5, 7)) - 1) / 3) + 1;
        quarterSelect.append(new Option('第' + quarter + '季度', point.date));
      });
      if (preferredDate && items.some(function (point) { return point.date === preferredDate && point.date.slice(0,4) === year; })) {
        quarterSelect.value = preferredDate;
      }
    }
    yearSelect.value = item.date.slice(0, 4);
    populateQuarters(yearSelect.value, item.date);
    yearSelect.addEventListener('change', function () {
      populateQuarters(yearSelect.value, '');
      if (quarterSelect.value) showPinnedFundQuarter(chart, quarterSelect.value);
    });
    quarterSelect.addEventListener('change', function () { showPinnedFundQuarter(chart, quarterSelect.value); });
    previous.addEventListener('click', function () { showPinnedFundQuarter(chart, items[selectedIndex - 1].date); });
    next.addEventListener('click', function () { showPinnedFundQuarter(chart, items[selectedIndex + 1].date); });
    controls.append(previous, yearSelect, quarterSelect, next);
    panel.append(controls);
    panel.append(createElement('strong', '', formatDate(item.date, '季度') + ' · 前五行业合计 ' + item.value.toFixed(2) + '%'));
    var list = createElement('ol', 'active-fund-quarter-list');
    (item.topFive || []).forEach(function (entry) {
      list.append(createElement('li', '', entry.industry + '：' + entry.share.toFixed(2) + '%'));
    });
    panel.append(list);
    try { localStorage.setItem('daily-review.active-fund-top-five-selected-quarter', item.date); } catch (error) { /* Optional persistence */ }
  }

  function renderLineChart(svg, chart) {
    if (!chart || !chart.items || !chart.items.length) {
      renderEmpty(svg, chart && chart.error ? '数据源暂不可用' : '暂无可绘制的数据');
      return;
    }

    var items = chart.items;
    var width = 520;
    var height = 270;
    var denseRightAxis = Array.isArray(chart.rightAxisItems);
    var rightAxisItems = (denseRightAxis ? chart.rightAxisItems : items.filter(function (item) {
      return hasNumericValue(item.priceValue);
    }).map(function (item) {
      return { date: item.date, value: Number(item.priceValue), priceDate: item.priceDate };
    })).filter(function (item) { return item && item.date && hasNumericValue(item.value); });
    var hasRightAxis = rightAxisItems.length > 0;
    var box = { left: 58, top: 28, width: hasRightAxis ? 382 : 438, height: 198 };
    var values = items.map(function (item) { return item.value; });
    var referenceValue = Number(chart.referenceValue);
    if (Number.isFinite(referenceValue)) values.push(referenceValue);
    var domainY = extent(values);
    var rightDomainY = hasRightAxis ? extent(rightAxisItems.map(function (item) { return item.value; })) : null;
    var singleItem = items.length === 1;
    var firstTimestamp = Date.parse(items[0].date + 'T00:00:00Z');
    var allTimestamps = items.concat(rightAxisItems).map(function (item) { return Date.parse(item.date + 'T00:00:00Z'); });
    var domainX = [Math.min.apply(null, allTimestamps), Math.max.apply(null, allTimestamps)];
    if (singleItem) domainX = [firstTimestamp - 86400000, firstTimestamp + 86400000];
    var color = COLORS[chart.id] || '#1f5fd2';
    var path = linePath(items, box, domainX, domainY);
    var firstProvisionalIndex = items.findIndex(function (item) { return item.provisional; });
    var solidItems = firstProvisionalIndex > 0 ? items.slice(0, firstProvisionalIndex) : items;
    var provisionalItems = firstProvisionalIndex > 0 ? items.slice(firstProvisionalIndex - 1) : [];
    var solidPath = linePath(solidItems, box, domainX, domainY);
    var baseline = box.top + box.height;

    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('aria-label', chart.title + '，' + rangeSummary(chart));

    for (var gridIndex = 0; gridIndex <= 4; gridIndex += 1) {
      var ratio = gridIndex / 4;
      var y = box.top + ratio * box.height;
      var value = domainY[1] - ratio * (domainY[1] - domainY[0]);
      svg.append(createSvg('line', {
        x1: box.left, y1: y, x2: box.left + box.width, y2: y, class: 'chart-grid'
      }));
      var yLabel = createSvg('text', {
        x: box.left - 9, y: y + 4, class: 'chart-label', 'text-anchor': 'end'
      });
      yLabel.textContent = axisValue(value, chart.decimals);
      svg.append(yLabel);
      if (hasRightAxis) {
        var rightValue = rightDomainY[1] - ratio * (rightDomainY[1] - rightDomainY[0]);
        var rightLabel = createSvg('text', {
          x: box.left + box.width + 9, y: y + 4, class: 'chart-label shareholder-price-axis-label', 'text-anchor': 'start'
        });
        rightLabel.textContent = axisValue(rightValue, 2);
        svg.append(rightLabel);
      }
    }

    var unit = createSvg('text', { x: box.left, y: 16, class: 'overall-chart-unit' });
    unit.textContent = chart.unit || '';
    svg.append(unit);
    if (hasRightAxis) {
      var rightUnit = createSvg('text', {
        x: box.left + box.width, y: 16, class: 'overall-chart-unit shareholder-price-axis-label', 'text-anchor': 'end'
      });
      rightUnit.textContent = chart.rightAxisLabel || '股价（元）';
      svg.append(rightUnit);
    }

    var isDetailChart = svg === refs.detailChart || svg === refs.shareholderChart ||
      svg === refs.industryHistoryChart || svg === refs.wideEtfCurveChart || svg === refs.peHistoryChart;
    var longDetailRange = isDetailChart && domainX[1] - domainX[0] >= 365 * 86400000 * 2.75;
    if (longDetailRange) {
      var firstYear = new Date(domainX[0]).getUTCFullYear();
      var lastYear = new Date(domainX[1]).getUTCFullYear();
      var availableYears = [];
      for (var year = firstYear; year <= lastYear; year += 1) {
        var yearTimestamp = Date.UTC(year, 0, 1);
        if (yearTimestamp >= domainX[0] && yearTimestamp <= domainX[1]) availableYears.push(year);
      }
      var rawYearStep = Math.max(2, Math.ceil(availableYears.length / 8));
      var yearStep = [1, 2, 5, 10, 20, 50].find(function (step) { return step >= rawYearStep; }) || rawYearStep;
      availableYears.filter(function (year) { return year % yearStep === 0; }).forEach(function (year) {
        var yearTimestamp = Date.UTC(year, 0, 1);
        var x = box.left + (yearTimestamp - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        svg.append(createSvg('line', {
          x1: x, y1: baseline, x2: x, y2: baseline + 5, class: 'overall-chart-year-tick'
        }));
        var yearLabel = createSvg('text', {
          x: x + 3,
          y: height - 7,
          class: 'chart-label overall-chart-year-label',
          'text-anchor': 'start',
          transform: 'rotate(-90 ' + (x + 3) + ' ' + (height - 7) + ')'
        });
        yearLabel.textContent = year + '年';
        svg.append(yearLabel);
      });
    } else {
      var xIndexes = Array.from(new Set([0, Math.floor((items.length - 1) / 2), items.length - 1]));
      xIndexes.forEach(function (itemIndex, labelIndex) {
        var item = items[itemIndex];
        var timestamp = Date.parse(item.date + 'T00:00:00Z');
        var x = box.left + (timestamp - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        var label = createSvg('text', {
          x: x,
          y: height - 15,
          class: 'chart-label',
          'text-anchor': xIndexes.length === 1 ? 'middle' : labelIndex === 0 ? 'start' : labelIndex === xIndexes.length - 1 ? 'end' : 'middle'
        });
        label.textContent = formatDate(item.date, chart.frequency);
        svg.append(label);
      });
    }

    if (!singleItem) {
      var area = createSvg('path', {
        d: path + ' L' + (box.left + box.width) + ' ' + baseline + ' L' + box.left + ' ' + baseline + ' Z',
        class: 'overall-chart-area'
      });
      area.style.fill = hexToRgba(color, 0.12);
      svg.append(area);
    }

    if (Number.isFinite(referenceValue)) {
      var referenceY = box.top + (1 - (referenceValue - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
      svg.append(createSvg('line', {
        x1: box.left, y1: referenceY, x2: box.left + box.width, y2: referenceY,
        class: 'overall-chart-reference-line'
      }));
      var referenceLabel = createSvg('text', {
        x: box.left + box.width - 4, y: referenceY - 5,
        class: 'overall-chart-reference-label', 'text-anchor': 'end'
      });
      referenceLabel.textContent = chart.referenceLabel || axisValue(referenceValue, chart.decimals);
      svg.append(referenceLabel);
    }

    var line = createSvg('path', { d: solidPath, class: 'overall-chart-line' });
    line.style.stroke = color;
    svg.append(line);
    if (provisionalItems.length > 1) {
      var provisionalLine = createSvg('path', {
        d: linePath(provisionalItems, box, domainX, domainY),
        class: 'overall-chart-line overall-chart-provisional-line'
      });
      provisionalLine.style.stroke = color;
      svg.append(provisionalLine);
      provisionalItems.slice(1).forEach(function (item) {
        var provisionalTime = Date.parse(item.date + 'T00:00:00Z');
        var provisionalX = box.left + (provisionalTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        var provisionalY = box.top + (1 - (item.value - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
        var provisionalPoint = createSvg('circle', {
          cx: provisionalX, cy: provisionalY, r: 3.5, class: 'overall-chart-provisional-point'
        });
        provisionalPoint.style.fill = color;
        svg.append(provisionalPoint);
      });
    }
    var showQuarterlyPoints = chart.frequency && chart.frequency.includes('季') && isDetailChart;
    if (showQuarterlyPoints) {
      items.forEach(function (item) {
        var itemTime = Date.parse(item.date + 'T00:00:00Z');
        var pointX = box.left + (itemTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        var pointY = box.top + (1 - (item.value - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
        var dataPoint = createSvg('circle', {
          cx: pointX, cy: pointY, r: quarterlyPointSize, class: 'overall-chart-data-point'
        });
        dataPoint.style.fill = color;
        svg.append(dataPoint);
      });
    } else if (singleItem) {
      var singleY = box.top + (1 - (items[0].value - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
      var singlePoint = createSvg('circle', {
        cx: box.left + box.width / 2, cy: singleY, r: 4.5, class: 'overall-chart-tip-point'
      });
      singlePoint.style.fill = color;
      svg.append(singlePoint);
    }

    if (hasRightAxis) {
      var priceColor = '#ea580c';
      var priceLine = createSvg('path', {
        d: linePath(rightAxisItems, box, domainX, rightDomainY), class: 'shareholder-price-line'
      });
      priceLine.style.stroke = priceColor;
      svg.append(priceLine);
      if (showQuarterlyPoints && !denseRightAxis) {
        rightAxisItems.forEach(function (item) {
          var priceTime = Date.parse(item.date + 'T00:00:00Z');
          var priceX = box.left + (priceTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
          var priceY = box.top + (1 - (item.value - rightDomainY[0]) / (rightDomainY[1] - rightDomainY[0])) * box.height;
          var pricePoint = createSvg('circle', {
            cx: priceX, cy: priceY, r: Math.max(2.5, quarterlyPointSize - 1), class: 'shareholder-price-point'
          });
          pricePoint.style.fill = priceColor;
          svg.append(pricePoint);
        });
      }
    }

    var guide = createSvg('line', {
      y1: box.top, y2: box.top + box.height, stroke: color,
      'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0
    });
    var point = createSvg('circle', {
      r: 4.5, class: 'overall-chart-tip-point', opacity: 0
    });
    point.style.fill = color;
    var rightPoint = hasRightAxis ? createSvg('circle', {
      r: 4.5, class: 'overall-chart-tip-point shareholder-price-tip-point', opacity: 0
    }) : null;
    if (rightPoint) rightPoint.style.fill = '#ea580c';
    svg.append(guide, point);
    if (rightPoint) svg.append(rightPoint);

    var overlay = createSvg('rect', {
      x: box.left, y: box.top, width: box.width, height: box.height,
      fill: 'transparent'
    });
    overlay.style.cursor = 'crosshair';
    overlay.addEventListener('pointermove', function (event) {
      var rect = svg.getBoundingClientRect();
      var localX = (event.clientX - rect.left) / rect.width * width;
      var ratio = Math.max(0, Math.min(1, (localX - box.left) / box.width));
      var target = domainX[0] + ratio * (domainX[1] - domainX[0]);
      var item = nearestItem(items, target);
      var itemTime = Date.parse(item.date + 'T00:00:00Z');
      var x = box.left + (itemTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
      var y = box.top + (1 - (item.value - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
      guide.setAttribute('x1', x);
      guide.setAttribute('x2', x);
      guide.setAttribute('opacity', '0.55');
      point.setAttribute('cx', x);
      point.setAttribute('cy', y);
      point.setAttribute('opacity', '1');
      var hoveredPriceItem = hasRightAxis ? nearestItem(rightAxisItems, target) : null;
      if (chart.ngaIndexComparison) hoveredPriceItem = rightAxisItems.filter(function (point) { return point.date <= item.date; }).at(-1) || null;
      if (rightPoint && hoveredPriceItem) {
        var hoveredPriceTime = Date.parse(hoveredPriceItem.date + 'T00:00:00Z');
        var rightX = box.left + (hoveredPriceTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        var rightY = box.top + (1 - (Number(hoveredPriceItem.value) - rightDomainY[0]) / (rightDomainY[1] - rightDomainY[0])) * box.height;
        rightPoint.setAttribute('cx', rightX);
        rightPoint.setAttribute('cy', rightY);
        rightPoint.setAttribute('opacity', '1');
      } else if (rightPoint) {
        rightPoint.setAttribute('opacity', '0');
      }
      var tip = ensureTooltip(svg);
      var rightAxisTip = hoveredPriceItem && chart.rightAxisName
        ? ' · ' + formatDate(hoveredPriceItem.priceDate || hoveredPriceItem.date, '日度') + ' ' + chart.rightAxisName + ' ' +
          Number(hoveredPriceItem.value).toFixed(chart.rightAxisDecimals === undefined ? 2 : chart.rightAxisDecimals) +
          (chart.rightAxisUnit ? ' ' + chart.rightAxisUnit : '')
        : hoveredPriceItem ? ' · ' + formatDate(hoveredPriceItem.date, '周度') + ' 股价 ¥' + Number(hoveredPriceItem.value).toFixed(2) : '';
      tip.style.whiteSpace = chart.id === 'activeFundTopFive' ? 'pre-line' : 'normal';
      tip.textContent = formatDate(item.date, chart.frequency) + ' · ' + formatValue(chart, item.value) + rightAxisTip +
        (chart.pointTooltip ? chart.pointTooltip(item) : '') +
        (item.partial ? ' · ' + (item.partialLabel || '当日累计') : '') +
        (item.provisional ? ' · 期货涨跌幅推算临时值' : '');
      tip.style.left = Math.min(window.innerWidth - 12, event.clientX + 12) + 'px';
      tip.style.top = Math.max(12, event.clientY - 38) + 'px';
      tip.hidden = false;
    });
    if (chart.id === 'activeFundTopFive' && svg === refs.detailChart) {
      overlay.addEventListener('click', function (event) {
        var rect = svg.getBoundingClientRect();
        var localX = (event.clientX - rect.left) / rect.width * width;
        var ratio = Math.max(0, Math.min(1, (localX - box.left) / box.width));
        var target = domainX[0] + ratio * (domainX[1] - domainX[0]);
        showPinnedFundQuarter(chart, nearestItem(items, target).date);
        if (tooltip) tooltip.hidden = true;
      });
    }
    overlay.addEventListener('pointerleave', function () {
      guide.setAttribute('opacity', '0');
      point.setAttribute('opacity', '0');
      if (rightPoint) rightPoint.setAttribute('opacity', '0');
      if (tooltip) tooltip.hidden = true;
    });
    svg.append(overlay);
  }

  function wideEtfItemAt(row, date) {
    return (row && row.quarterlyItems || []).find(function (item) { return item.date === date; }) || null;
  }

  function renderWideEtfRows(target, chart, date, compact) {
    var rows = (chart && chart.rows || []).map(function (row) {
      return { row: row, item: wideEtfItemAt(row, date) };
    }).filter(function (entry) { return entry.item && hasNumericValue(entry.item.value); })
      .sort(function (left, right) { return Number(right.item.value) - Number(left.item.value); });
    if (compact) rows = rows.slice(0, 6);
    var body = target.tagName === 'TBODY' ? target : document.createElement('tbody');
    body.replaceChildren();
    rows.forEach(function (entry) {
      var tr = document.createElement('tr');
      tr.append(createElement('th', '', entry.row.broadIndex));
      if (!compact) tr.append(createElement('td', 'number-cell', String(entry.item.etfCount || 0)));
      tr.append(createElement('td', 'number-cell', formatMarketCap(entry.item.value)));
      if (!compact) tr.append(createElement('td', 'number-cell', entry.item.priceDate || '--'));
      body.append(tr);
    });
    if (!rows.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = createElement('td', 'empty-cell', '该报告期暂无宽基 ETF 持仓');
      emptyCell.colSpan = compact ? 2 : 4;
      emptyRow.append(emptyCell);
      body.append(emptyRow);
    }
    if (target.tagName !== 'TBODY') {
      var table = createElement('table', 'wide-etf-card-table');
      table.append(body);
      target.replaceChildren(table);
    }
  }

  function createCard(chartId) {
    var source = chartById(chartId);
    var chart = filteredChart(source, refs.range.value);
    if (source && ['economicCalendar', 'industryDrawdownTable'].includes(source.chartType)) chart = Object.assign({}, source);
    var economicCalendarChart = chart && chart.chartType === 'economicCalendar';
    var calendarItems = economicCalendarChart ? selectedEconomicCalendarItems(chart) : [];
    var card = createElement('article', 'overall-chart-card');
    card.dataset.chartId = chartId;
    card.draggable = true;
    if (chart && chart.error && !chart.items.length) card.classList.add('has-error');

    var header = createElement('div', 'overall-chart-card-header');
    var heading = createElement('div');
    heading.append(createElement('p', '', CATEGORIES[chartId] || '市场指标'));
    var title = createElement('h3', '', (chart && chart.title) || TITLES[chartId]);
    title.tabIndex = 0;
    title.setAttribute('role', 'button');
    title.addEventListener('click', function () { showDetail(chartId); });
    title.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showDetail(chartId);
      }
    });
    var titleRow = createElement('div', 'overall-detail-title-row overall-chart-title-row');
    var help = createElement('span', 'overall-detail-help');
    var helpButton = createElement('button', 'overall-detail-help-button', '?');
    helpButton.type = 'button';
    helpButton.setAttribute('aria-label', '查看' + TITLES[chartId] + '说明');
    var helpTooltip = createElement('span', 'overall-detail-help-tooltip', DESCRIPTIONS[chartId] || '暂无说明。');
    helpTooltip.id = 'overallCardHelp_' + chartId;
    helpTooltip.setAttribute('role', 'tooltip');
    helpButton.setAttribute('aria-describedby', helpTooltip.id);
    help.append(helpButton, helpTooltip);
    titleRow.append(title, help);
    heading.append(titleRow);

    var actions = createElement('div', 'overall-chart-card-header-actions');
    var latest = economicCalendarChart ? calendarItems[0]
      : chart && chart.items.length ? chart.items[chart.items.length - 1] : null;
    var latestBlock = createElement('div', 'overall-chart-latest');
    latestBlock.append(createElement('strong', '', economicCalendarChart && latest
      ? economicCalendarDaysUntil(latest.date)
      : latest ? formatValue(chart, latest.value, false) : '--'));
    if (latest && latest.provisional) latestBlock.append(createElement('span', 'overall-chart-provisional-badge', '临时补点'));
    if (latest && latest.partial) latestBlock.append(createElement('span', 'overall-chart-provisional-badge', '当日累计'));
    var latestDate = createElement('time', 'overall-chart-latest-date', latest
      ? economicCalendarChart ? formatDate(latest.date, '日度') + ' · ' + latest.label : formatDate(latest.date, chart.frequency)
      : '暂无日期');
    if (latest) latestDate.dateTime = latest.date;
    latestBlock.append(latestDate);
    actions.append(latestBlock);
    var refresh = createElement('button', 'overall-chart-refresh-button', '↻');
    refresh.type = 'button';
    refresh.title = '刷新已发布数据';
    refresh.setAttribute('aria-label', '刷新' + TITLES[chartId]);
    refresh.addEventListener('click', function () {
      if (chartId === 'aSharePe') refreshASharePe(true);
      else loadData(true, refresh);
    });
    if (chartId === 'aSharePe') {
      refresh.title = '联网刷新最新估值';
    }
    actions.append(refresh);
    header.append(heading, actions);

    var filmFinancing = chartId === 'filmFinancing';
    var stockTableChart = chart && chart.chartType === 'stockTable';
    var wideEtfTableChart = chart && chart.chartType === 'wideEtfTable';
    var valuationTableChart = chartId === 'aSharePe';
    var industryDrawdown = chartId === 'aShareIndustryDrawdown';
    var availableStockRows = stockTableChart ? (chart.rows || []).filter(function (row) {
      return hasNumericValue(row.latestValue);
    }) : [];
    var summary = createElement('p', 'overall-chart-summary', economicCalendarChart
      ? config.economicCalendarTypes.length
        ? '未来12个月 · 显示 ' + calendarItems.length + '/' + (chart.items || []).length + ' 项已公布日程'
        : '尚未选择要显示的日程类别'
      : filmFinancing ? '1、3、5、10、20、30日融资余额变化 · 单位亿'
      : valuationTableChart ? '8 项宽基 / 板块估值 · 单位：倍 · 点击标题查看详情'
      : stockTableChart
      ? availableStockRows.length + '/' + (chart.rows || []).length + ' 只成分股已有最新披露'
      : wideEtfTableChart && latest ? formatDate(latest.date, '季度') + ' · 宽基合计 ' + formatMarketCap(latest.value)
      : rangeSummary(chart));
    if ((chartId === 'shTurnoverRate' || chartId === 'szTurnoverRate') && latest) {
      var fullHistory = chartById(chartId);
      var rank = pePercentile(fullHistory.items, latest.value, latest.date, 3);
      summary.textContent = (rank ? '近三年百分位 ' + rank.value.toFixed(1) + '%' + (rank.short ? '（历史不足三年）' : '') : '百分位暂无数据') + ' · 总市值口径' + (fullHistory.stale ? ' · 缓存' : '');
    }
    var svg = createSvg('svg', {
      class: 'overall-chart', role: 'img', 'aria-label': TITLES[chartId] + '曲线'
    });
    var cardStockTable = null;
    if (industryDrawdown) {
      cardStockTable = createElement('div', 'industry-drawdown-card');
      if (chart && Array.isArray(chart.rows)) {
        summary.textContent = '默认回撤≥50% · 距历史最高收盘不超过1年';
        window.IndustryDrawdownView.renderCard(cardStockTable, chart, function () { showDetail(chartId); });
      } else {
        cardStockTable.textContent = chart && chart.error || '行业回撤数据尚未加载';
      }
    } else if (filmFinancing) {
      cardStockTable = createElement('div', 'film-financing-card');
      var openFinancing = createElement('button', 'secondary-button', '查看电影融资');
      openFinancing.type = 'button';
      openFinancing.addEventListener('click', function () { showDetail('filmFinancing'); });
      cardStockTable.append(openFinancing);
    } else if (valuationTableChart) {
      cardStockTable = createElement('div', 'shareholder-table-wrap');
      renderASharePeTable(cardStockTable, chart);
    } else if (stockTableChart) {
      cardStockTable = createElement('div', 'shareholder-table-wrap shareholder-card-table-wrap');
      renderShareholderTable(cardStockTable, chart.rows || [], false);
    } else if (wideEtfTableChart) {
      cardStockTable = createElement('div', 'shareholder-table-wrap wide-etf-card-wrap');
      renderWideEtfRows(cardStockTable, chart, latest && latest.date, true);
    } else if (economicCalendarChart) {
      renderEconomicCalendarTimeline(svg, chart);
    } else {
      renderLineChart(svg, chart);
    }
    var sourceLine = createElement('p', 'overall-chart-source');
    sourceLine.append(document.createTextNode('数据源：'));
    if (chart && Array.isArray(chart.sourceLinks) && chart.sourceLinks.length) {
      chart.sourceLinks.forEach(function (sourceLink, index) {
        if (index) sourceLine.append(document.createTextNode(' / '));
        var sourceAnchor = createElement('a', '', sourceLink.name || '查看来源');
        sourceAnchor.href = sourceLink.url;
        sourceAnchor.target = '_blank';
        sourceAnchor.rel = 'noopener noreferrer';
        sourceLine.append(sourceAnchor);
      });
    } else if (chart && chart.sourceUrl) {
      var link = createElement('a', '', chart.sourceName || '查看来源');
      link.href = chart.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      sourceLine.append(link);
    } else {
      sourceLine.append(document.createTextNode(chart && chart.sourceName || '--'));
    }
    if (chart && chart.supplementSourceUrl) {
      sourceLine.append(document.createTextNode('；补点：'));
      var supplementLink = createElement('a', '', chart.supplementSourceName || '查看补点来源');
      supplementLink.href = chart.supplementSourceUrl;
      supplementLink.target = '_blank';
      supplementLink.rel = 'noopener noreferrer';
      sourceLine.append(supplementLink);
    }
    card.append(header, summary, industryDrawdown || filmFinancing || stockTableChart || wideEtfTableChart || valuationTableChart ? cardStockTable : svg, sourceLine);

    card.addEventListener('dragstart', function (event) {
      draggedChartId = chartId;
      card.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', function () {
      draggedChartId = null;
      card.classList.remove('is-dragging');
      document.querySelectorAll('.is-drop-target').forEach(function (node) {
        node.classList.remove('is-drop-target');
      });
    });
    card.addEventListener('dragover', function (event) {
      if (!draggedChartId || draggedChartId === chartId) return;
      event.preventDefault();
      card.classList.add('is-drop-target');
    });
    card.addEventListener('dragleave', function () { card.classList.remove('is-drop-target'); });
    card.addEventListener('drop', function (event) {
      event.preventDefault();
      card.classList.remove('is-drop-target');
      moveChartBefore(draggedChartId, chartId);
    });
    return card;
  }

  function renderCards() {
    refs.grid.style.setProperty('--overall-columns', String(config.chartsPerRow));
    var ids = activeChartIds();
    refs.grid.replaceChildren();
    if (!ids.length) {
      var empty = createElement('div', 'placeholder-panel');
      empty.append(createElement('p', '', '当前分组没有可显示的图表，请在“管理图表”或“管理分组”中添加。'));
      refs.grid.append(empty);
      return;
    }
    ids.forEach(function (id) { refs.grid.append(createCard(id)); });
  }

  function overviewPercentilePair(items, value, date, includeNonPositive) {
    var labels = [1, 3].map(function (years) {
      var rank = pePercentile(items, value, date, years, includeNonPositive);
      return rank && rank.count > 1 ? rank.value.toFixed(1) + '%' + (rank.short ? '*' : '') : '--';
    });
    return labels.every(function (label) { return label === '--'; }) ? '' : labels.join(' | ');
  }

  function percentileBand(label) {
    var values = String(label).split(' | ').map(function (part) { return parseFloat(part); });
    if (values.length !== 2 || !Number.isFinite(values[1])) return '';
    if (values.every(function (value) { return value <= 10; })) return 'percentile-both-low';
    if (values.every(function (value) { return value >= 90; })) return 'percentile-both-high';
    if (values[1] <= 10) return 'percentile-low';
    if (values[1] >= 90) return 'percentile-high';
    return '';
  }

  function percentileBackground(text) {
    var band = percentileBand(text);
    if (band === 'percentile-both-high') return 'rgb(233, 213, 255)';
    if (band === 'percentile-both-low') return 'rgb(254, 240, 138)';
    var value = parseFloat(String(text).split(' | ')[1]);
    var low = band === 'percentile-low';
    if (!low && band !== 'percentile-high') return '';
    var strength = Math.max(0, Math.min(1, low ? (10 - value) / 10 : (value - 90) / 10));
    var light = low ? [220, 252, 231] : [254, 226, 226];
    var dark = low ? [34, 197, 94] : [239, 68, 68];
    return 'rgb(' + light.map(function (channel, index) {
      return Math.round(channel + (dark[index] - channel) * strength);
    }).join(', ') + ')';
  }

  function etfPremiumRowBackground(value) {
    if (!Number.isFinite(value)) return '';
    var low = value <= 3;
    if (!low && value < 10) return '';
    var strength = Math.min(1, Math.max(0, low ? (3 - value) / 3 : (value - 10) / 10));
    var light = low ? [220, 252, 231] : [254, 226, 226];
    var dark = low ? [34, 197, 94] : [239, 68, 68];
    return 'rgb(' + light.map(function (channel, index) { return Math.round(channel + (dark[index] - channel) * strength); }).join(', ') + ')';
  }

  function createPercentileLabel(text) {
    var label = createElement('small', 'overall-table-percentile');
    if (text) text.split(' | ').forEach(function (part, index) {
      if (index) label.append(document.createTextNode(' | '));
      var chip = createElement('span', 'percentile-value', part);
      label.append(chip);
    });
    return label;
  }

  function overviewPercentileLabel(chart) {
    if (chart && chart.disablePercentile) return '';
    if (chart && ['valuationTable', 'stockTable', 'economicCalendar'].includes(chart.chartType)) return '';
    var items = chart && chart.items || [];
    var latest = items.at(-1);
    return latest ? overviewPercentilePair(items, latest.value, latest.date, true) : '';
  }

  function renderTable() {
    refs.tableBody.replaceChildren();
    activeChartIds().forEach(function (id) {
      var sourceChart = chartById(id);
      var economicCalendarChart = sourceChart && sourceChart.chartType === 'economicCalendar';
      var chart = sourceChart;
      var calendarItems = economicCalendarChart ? selectedEconomicCalendarItems(chart) : [];
      var latest = economicCalendarChart ? calendarItems[0]
        : chart && chart.items.length ? chart.items[chart.items.length - 1] : null;
      var row = document.createElement('tr');
      var rowColors = [(id === 'etfPremium159941' || id === 'etfOfficialPremium159941') ? etfPremiumRowBackground(latest && Number(latest.value)) : percentileBackground(overviewPercentileLabel(sourceChart))];
      var name = createElement('th', '', TITLES[id]);
      name.scope = 'row';
      row.append(name);
      var valueCell = createElement('td', chart && chart.error && !latest ? 'overall-table-error' : '', economicCalendarChart
        ? calendarItems.length + '项'
        : latest ? formatValue(chart, latest.value) : '--');
      if (chart && chart.activityNote) valueCell.title = chart.activityNote;
      if (latest && latest.partial) valueCell.append(createElement('small', 'overall-table-percentile', ' 当日累计'));
      var percentileLabel = createPercentileLabel(overviewPercentileLabel(sourceChart));
      percentileLabel.title = '百分位顺序：过去一年 | 过去三年。以最新数据日期为截止日，不受顶部时间选择影响；* 表示历史不足对应年限，按实际覆盖计算。';
      if (id !== 'etfPremium159941') valueCell.append(document.createTextNode(' '), percentileLabel);
      if (id === 'aSharePe') {
        rowColors = [];
        valueCell.replaceChildren();
        var peList = createElement('div', 'overall-table-pe-list');
        ['csi-000985', 'csi-000688'].forEach(function (seriesId) {
          var entry = (sourceChart && sourceChart.rows || []).find(function (item) { return item.id === seriesId; });
          var line = createElement('div', 'overall-table-pe-entry');
          line.append(createElement('span', 'overall-table-pe-name', seriesId === 'csi-000985' ? '全A' : '科创50'),
            createElement('span', 'overall-table-pe-value', entry && hasNumericValue(entry.pe) ? Math.trunc(Number(entry.pe)) + '倍' : '--'));
          var history = pePercentileHistories.get(seriesId);
          var pair = entry && history && overviewPercentilePair(history.items, entry.pe, entry.date, false);
          rowColors.push(percentileBackground(pair || ''));
          var label = createPercentileLabel(pair || '');
          label.title = percentileLabel.title;
          line.append(label);
          peList.append(line);
        });
        valueCell.append(peList);
      }
      row.append(valueCell);
      row.append(createElement('td', '', latest ? formatDate(latest.date, economicCalendarChart ? '日度' : chart.frequency) : '--'));
      row.append(createElement('td', '', chart && chart.frequency || '--'));
      var actionCell = document.createElement('td');
      var button = createElement('button', 'secondary-button', economicCalendarChart ? '查看日历' : '查看图表');
      button.type = 'button';
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        showDetail(id);
      });
      actionCell.append(button);
      row.append(actionCell);
      if (rowColors.some(Boolean)) {
        row.classList.add('has-percentile-background');
        row.style.setProperty('--percentile-row-background', rowColors.length === 1 ? rowColors[0] :
          'linear-gradient(to bottom, ' + (rowColors[0] || 'transparent') + ' 0%, ' + (rowColors[0] || 'transparent') +
          ' 50%, ' + (rowColors[1] || 'transparent') + ' 50%, ' + (rowColors[1] || 'transparent') + ' 100%)');
      }
      row.addEventListener('click', function () { showDetail(id); });
      refs.tableBody.append(row);
    });
    appendActiveFundTopFiveRow();
  }

  function renderMeta() {
    refs.rangeKicker.textContent = '最近 ' + RANGES[refs.range.value].label;
    if (!data) return;
    var fetched = new Date(data.fetchedAt);
    var fetchedLabel = Number.isNaN(fetched.getTime())
      ? '--'
      : new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai'
      }).format(fetched);
    var catalog = Array.isArray(data.chartCatalog) ? data.chartCatalog : data.charts;
    var failed = data.charts.filter(function (chart) { return chart.error && !chart.items.length; }).length;
    refs.meta.textContent = '数据更新时间：' + fetchedLabel +
      (failed ? ' · ' + failed + ' 个已加载指标暂不可用' : ' · 已按需加载 ' + data.charts.length + '/' + catalog.length + ' 个指标');
  }

  var activeFundCrowdingLoaded = false;
  var activeFundCrowdingSnapshot = null;
  function renderActiveFundCrowding() {
    if (activeFundCrowdingLoaded) return;
    activeFundCrowdingLoaded = true;
    fetch('data/active-fund-industry-crowding.json').then(function (response) {
      if (!response.ok) throw new Error('no snapshot');
      return response.json();
    }).then(function (snapshot) {
      if (snapshot.schemaVersion !== 2 || !Array.isArray(snapshot.rows) || !snapshot.rows.length ||
          !snapshot.latestQuarter || !snapshot.source || !Number.isFinite(snapshot.coverage) ||
          snapshot.coverage < 0.9 || snapshot.coverage > 1 || snapshot.disclosureBasis !== 'quarterly-top10' ||
          snapshot.taxonomy !== 'eastmoney-level2') throw new Error('invalid snapshot');
      activeFundCrowdingSnapshot = snapshot;
      if (config.selectedGroupId === 'group_a_share' && viewMode === 'table') renderTable();
    }).catch(function () {
      activeFundCrowdingSnapshot = null;
      if (config.selectedGroupId === 'group_a_share' && viewMode === 'table') renderTable();
    });
  }

  function activeFundTopFiveItems(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.quarters) || !Array.isArray(snapshot.industries)) return [];
    return snapshot.quarters.map(function (quarter) {
      if (!Array.isArray(quarter.shares) || quarter.shares.length !== snapshot.industries.length ||
          !Number.isFinite(quarter.coverage) || quarter.coverage < 0.9) return null;
      var shares = quarter.shares.map(function (value, index) {
        return { industry: snapshot.industries[index], share: value };
      }).filter(function (item) { return Number.isFinite(item.share) && item.share >= 0 && item.industry; })
        .sort(function (a,b) { return b.share-a.share; });
      if (shares.length < 5) return null;
      var topFive = shares.slice(0,5);
      var quarterEnd = {'1':'03-31','2':'06-30','3':'09-30','4':'12-31'}[quarter.quarter.slice(-1)];
      if (!quarterEnd) return null;
      return {date:quarter.quarter.slice(0,4)+'-'+quarterEnd,
        value:topFive.reduce(function (sum,item) { return sum+item.share; },0), topFive:topFive};
    }).filter(Boolean).sort(function (a,b) { return a.date.localeCompare(b.date); });
  }

  function activeFundTopFiveChart() {
    var snapshot = activeFundCrowdingSnapshot;
    return {id:'activeFundTopFive', title:'主动公募行业前五集中度', frequency:'季度', unit:'%', decimals:2,
      sourceName:snapshot && snapshot.source || '主动公募季度持仓快照',
      items:activeFundTopFiveItems(snapshot), error:snapshot ? null : '尚无经过验证的静态快照',
      pointTooltip:function (item) {
        return item.topFive && item.topFive.length === 5
          ? '\n' + item.topFive.map(function (entry, index) {
              return (index+1) + '. ' + entry.industry + '：' + entry.share.toFixed(2) + '%';
            }).join('\n') : '';
      }};
  }

  function appendActiveFundTopFiveRow() {
    if (config.selectedGroupId !== 'group_a_share') return;
    var snapshot = activeFundCrowdingSnapshot;
    var chart = activeFundTopFiveChart();
    var latest = chart.items.at(-1);
    var row = document.createElement('tr');
    var name = createElement('th', '', '主动公募行业前五集中度');
    name.scope = 'row'; row.append(name);
    var cell = createElement('td', '', latest ? latest.value.toFixed(2) + '%' : '--');
    var pair = latest ? overviewPercentilePair(chart.items, latest.value, latest.date, true) : '';
    cell.append(document.createTextNode(' '), createPercentileLabel(pair));
    row.append(cell);
    row.append(createElement('td', '', snapshot ? snapshot.latestQuarter : '--'));
    row.append(createElement('td', '', '季度'));
    var action = document.createElement('td');
    var button = createElement('button', 'secondary-button', '查看图表');
    button.type = 'button';
    button.addEventListener('click', function (event) { event.stopPropagation(); showDetail('activeFundTopFive'); });
    action.append(button); row.append(action);
    var color = percentileBackground(pair);
    if (color) {row.classList.add('has-percentile-background');row.style.setProperty('--percentile-row-background',color);}
    row.addEventListener('click', function () { showDetail('activeFundTopFive'); });
    refs.tableBody.append(row);
  }

  function renderAll() {
    renderMeta();
    renderCards();
    renderTable();
    renderActiveFundCrowding();
    if (activeDetailId && refs.detailDialog.open) renderDetail();
  }

  function syncGroups() {
    refs.group.replaceChildren();
    config.groups.forEach(function (group) {
      refs.group.append(new Option(group.name, group.id));
    });
    refs.group.value = config.selectedGroupId;
  }

  function syncView() {
    var showTable = viewMode === 'table';
    refs.grid.hidden = showTable;
    refs.tableView.hidden = !showTable;
    refs.viewToggle.textContent = showTable ? '图表视图' : '表格视图';
    if (showTable) renderTable();
  }

  function moveChartBefore(sourceId, targetId) {
    if (!sourceId || sourceId === targetId) return;
    var groupId = config.selectedGroupId;
    var order = (config.groupChartOrder[groupId] || []).slice();
    var sourceIndex = order.indexOf(sourceId);
    var targetIndex = order.indexOf(targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    order.splice(sourceIndex, 1);
    targetIndex = order.indexOf(targetId);
    order.splice(targetIndex, 0, sourceId);
    config.groupChartOrder[groupId] = order;
    if (groupId === 'default') config.chartOrder = order.slice();
    persistConfig();
    renderAll();
  }

  function moveChart(id, offset) {
    var groupId = config.selectedGroupId;
    var order = (config.groupChartOrder[groupId] || []).slice();
    var index = order.indexOf(id);
    var target = index + offset;
    if (index < 0 || target < 0 || target >= order.length) return;
    var temp = order[index];
    order[index] = order[target];
    order[target] = temp;
    config.groupChartOrder[groupId] = order;
    if (groupId === 'default') config.chartOrder = order.slice();
    persistConfig();
    renderConfigList();
    renderAll();
  }

  function renderConfigList() {
    refs.configList.replaceChildren();
    var order = selectedGroupOrder();
    order.forEach(function (id, index) {
      var item = createElement('li');
      item.draggable = true;
      item.dataset.chartId = id;
      item.tabIndex = 0;
      if (!config.visibleChartIds.includes(id)) item.classList.add('is-hidden-chart');
      item.append(createElement('span', 'overall-config-drag-handle', '⠿'));
      item.append(createElement('span', 'overall-config-chart-name', TITLES[id]));

      var up = createElement('button', 'config-order-button', '↑');
      up.type = 'button';
      up.title = '上移';
      up.disabled = index === 0;
      up.addEventListener('click', function () { moveChart(id, -1); });
      var down = createElement('button', 'config-order-button', '↓');
      down.type = 'button';
      down.title = '下移';
      down.disabled = index === order.length - 1;
      down.addEventListener('click', function () { moveChart(id, 1); });
      item.append(up, down);

      var label = createElement('label', 'overall-config-visibility');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = config.visibleChartIds.includes(id);
      checkbox.addEventListener('change', async function () {
        config.visibleChartIds = checkbox.checked
          ? Array.from(new Set(config.visibleChartIds.concat(id)))
          : config.visibleChartIds.filter(function (chartId) { return chartId !== id; });
        persistConfig();
        if (checkbox.checked) await loadChartById(id);
        renderConfigList();
        renderAll();
      });
      label.append(checkbox, document.createTextNode('显示'));
      item.append(label);

      item.addEventListener('dragstart', function () {
        draggedChartId = id;
        item.classList.add('is-dragging');
      });
      item.addEventListener('dragend', function () {
        draggedChartId = null;
        item.classList.remove('is-dragging');
      });
      item.addEventListener('dragover', function (event) { event.preventDefault(); });
      item.addEventListener('drop', function (event) {
        event.preventDefault();
        moveChartBefore(draggedChartId, id);
        renderConfigList();
      });
      refs.configList.append(item);
    });
  }

  function populateRangeSelect(select, selected) {
    select.replaceChildren();
    Object.keys(RANGES).forEach(function (key) {
      select.append(new Option(RANGES[key].label, key));
    });
    select.value = selected;
  }

  function showDetail(id) {
    if (id === 'aShareIndustryDrawdown') {
      loadChartById(id).then(function (chart) {
        if (chart && Array.isArray(chart.rows)) window.IndustryDrawdownView.open(chart);
        else window.alert(chart && chart.error || '行业回撤数据尚未加载');
      });
      return;
    }
    if (id === 'shTurnoverRate' || id === 'szTurnoverRate') {
      if (peHistoryController) peHistoryController.abort();
      ++peHistoryRequestId;
      peHistoryData = Object.assign({items:[]}, chartById(id), {seriesId:id});
      peHistoryLoading = false;
      peHistoryError = '';
      refs.peHistoryTitle.textContent = TITLES[id] + '历史';
      refs.peHistoryChart.setAttribute('aria-label', TITLES[id] + '历史曲线');
      refs.peHistorySource.href = peHistoryData.sourceUrl;
      refs.peHistoryRange.value = 'year1';
      refs.pePercentileYears.value = '3';
      renderPeHistory();
      refs.peHistoryDialog.showModal();
      refs.peHistoryClose.focus({preventScroll:true});
      return;
    }
    activeDetailId = id;
    refs.ngaPeriod.value = ['ngaDailyTopics', 'ngaDailyReplies'].includes(id) ? 'week' : 'day';
    refs.detailDialog.classList.toggle('film-financing-landscape', id === 'filmFinancing');
    activeShareholderTableQuarterDate = null;
    activeWideEtfQuarterDate = null;
    var chart = chartById(id);
    shareholderSortKey = chart && chart.chartType === 'stockTable' ? 'count' : null;
    shareholderSortDirection = shareholderSortKey ? 'descending' : null;
    refs.detailTitle.textContent = chart && chart.title || TITLES[id];
    refs.detailHelp.textContent = id === 'activeFundTopFive' ? '每个季度按主动权益公募披露的前十大A股重仓行业占比排序，取当期前五行业占比之和。历史按季度显示，非全部基金股票仓位。' : DESCRIPTIONS[id] || '暂无说明。';
    refs.detailSource.href = chart && chart.sourceUrl || '#';
    refs.detailSource.hidden = !(chart && chart.sourceUrl);
    refs.detailRange.value = id === 'activeFundTopFive' ? 'year10' : refs.range.value;
    renderDetail();
    refs.detailDialog.showModal();
    refs.detailClose.focus({ preventScroll: true });
    if (id === 'aSharePe') refreshASharePe(false);
  }

  function renderIndustryConcentrationDetail(item) {
    var rows = item && Array.isArray(item.topIndustries) ? item.topIndustries : [];
    refs.industryConcentrationC5.textContent = item && hasNumericValue(item.value)
      ? Number(item.value).toFixed(2) + '%'
      : '--';
    refs.industryConcentrationHhi.textContent = item && hasNumericValue(item.hhi)
      ? Number(item.hhi).toFixed(0)
      : '--';
    refs.industryConcentrationCount.textContent = item && hasNumericValue(item.industryCount)
      ? String(item.industryCount)
      : '--';
    refs.industryConcentrationTableBody.replaceChildren();
    rows.forEach(function (row, index) {
      var tr = document.createElement('tr');
      tr.tabIndex = 0;
      tr.setAttribute('role', 'button');
      tr.title = '查看' + (row.name || row.code || '该行业') + '成交额与行业指数';
      tr.append(createElement('td', 'number-cell', String(index + 1)));
      tr.append(createElement('td', '', row.name || row.code || '--'));
      tr.append(createElement('td', 'number-cell', hasNumericValue(row.turnover)
        ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(row.turnover)) + ' 亿元'
        : '--'));
      tr.append(createElement('td', 'number-cell', hasNumericValue(row.share)
        ? Number(row.share).toFixed(2) + '%'
        : '--'));
      var open = function () { showIndustryHistory(row.code); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      });
      refs.industryConcentrationTableBody.append(tr);
    });
  }

  function industryHistoryByCode(code) {
    var chart = chartById('aShareIndustryConcentration');
    return chart && (chart.industryHistories || []).find(function (row) { return row.code === code; });
  }

  function renderIndustryHistory() {
    var history = industryHistoryByCode(activeIndustryCode);
    if (!history) {
      refs.industryHistoryTitle.textContent = '--';
      refs.industryHistoryMessage.textContent = '未找到该行业的历史数据。';
      renderEmpty(refs.industryHistoryChart, '暂无可绘制的数据');
      return;
    }
    refs.industryHistoryTitle.textContent = history.name + '（' + history.code + '）';
    var points = (history.points || []).map(function (point) {
      return { date: point[0], value: Number(point[1]), priceValue: Number(point[2]) };
    }).filter(function (point) {
      return point.date && hasNumericValue(point.value) && hasNumericValue(point.priceValue);
    });
    var historyChart = filteredChart({
      id: 'aShareIndustryConcentration',
      title: history.name + '成交额与行业指数',
      unit: '亿元',
      decimals: 0,
      frequency: '日度',
      items: points.map(function (point) { return { date: point.date, value: point.value }; }),
      rightAxisItems: points.map(function (point) { return { date: point.date, value: point.priceValue }; }),
      rightAxisLabel: '行业指数（点）',
      rightAxisName: '行业指数',
      rightAxisUnit: '点',
      rightAxisDecimals: 2,
    }, refs.industryHistoryRange.value);
    if (!historyChart.items.length) {
      refs.industryHistoryMessage.textContent = '当前时间跨度暂无数据，请选择更长时间跨度。';
      renderEmpty(refs.industryHistoryChart, '暂无可绘制的数据');
      return;
    }
    refs.industryHistoryMessage.textContent = RANGES[refs.industryHistoryRange.value].label + ' · ' +
      formatDate(historyChart.items[0].date, '日度') + ' 至 ' +
      formatDate(historyChart.items.at(-1).date, '日度') + ' · 紫线为成交额，橙线为行业指数';
    renderLineChart(refs.industryHistoryChart, historyChart);
  }

  function showIndustryHistory(code) {
    activeIndustryCode = code;
    refs.industryHistoryRange.value = 'year1';
    renderIndustryHistory();
    refs.industryHistoryDialog.showModal();
    refs.industryHistoryClose.focus({ preventScroll: true });
  }

  function renderDetail() {
    var sourceChart = chartById(activeDetailId);
    var ngaActivity = ['ngaDailyTopics', 'ngaDailyReplies'].includes(activeDetailId);
    refs.ngaPeriodControl.hidden = !ngaActivity;
    var stockTableChart = sourceChart && sourceChart.chartType === 'stockTable';
    var wideEtfTableChart = sourceChart && sourceChart.chartType === 'wideEtfTable';
    var economicCalendarChart = sourceChart && sourceChart.chartType === 'economicCalendar';
    var industryConcentrationChart = sourceChart && sourceChart.id === 'aShareIndustryConcentration';
    var filmFinancing = activeDetailId === 'filmFinancing';
    var financingWrap = document.getElementById('filmFinancingTableWrap');
    financingWrap.hidden = !filmFinancing;
    var orientationButton = document.getElementById('filmFinancingOrientationButton');
    var landscape = refs.detailDialog.classList.contains('film-financing-landscape');
    orientationButton.hidden = !filmFinancing;
    orientationButton.textContent = landscape ? '切换竖屏' : '切换横屏';
    orientationButton.setAttribute('aria-pressed', String(landscape));
    var viewButton = document.getElementById('filmFinancingViewButton');
    viewButton.hidden = !filmFinancing;
    viewButton.textContent = filmFinancingView === 'percentiles' ? '融资变化' : '余额百分位';
    viewButton.setAttribute('aria-pressed', String(filmFinancingView === 'percentiles'));
    var customTableChart = filmFinancing || stockTableChart || wideEtfTableChart || economicCalendarChart;
    var valuationTableChart = activeDetailId === 'aSharePe';
    customTableChart = customTableChart || valuationTableChart;
    refs.detailPeWrap.hidden = !valuationTableChart;
    refs.detailRangeControl.hidden = Boolean(customTableChart);
    refs.detailExtremes.hidden = Boolean(customTableChart);
    refs.detailChart.toggleAttribute('hidden', Boolean(customTableChart));
    refs.detailStockTableWrap.hidden = !stockTableChart;
    refs.detailWideEtfTableWrap.hidden = !wideEtfTableChart;
    refs.detailEconomicCalendarWrap.hidden = !economicCalendarChart;
    refs.detailIndustryConcentrationWrap.hidden = !industryConcentrationChart;
    if (filmFinancing) {
      renderFilmFinancingTable(financingWrap, sourceChart.rows);
      refs.detailMessage.textContent = stockMarginState && stockMarginState.error ||
        sourceChart.rows.length + (filmFinancingView === 'percentiles'
          ? '只股票 · 融资余额金额百分位（%）· 最低0，最高100 · *历史不足 · 点击列标题排序'
          : '只股票 · N日变化＝数据日期余额－N个交易日前余额 · 单位亿 · 点击列标题排序');
      return;
    }
    if (valuationTableChart) {
      renderASharePeTable(refs.detailPeTable, sourceChart);
      refs.detailMessage.textContent = '最新交易日估值 · 各项按来源口径显示 · 非盘中实时PE';
      return;
    }
    if (economicCalendarChart) {
      renderEconomicCalendarDetail(sourceChart);
      return;
    }
    if (stockTableChart) {
      var rows = sourceChart.rows || [];
      var quarterDates = Array.from(new Set(rows.flatMap(function (row) {
        return (row.quarterlyItems || []).map(function (item) { return item.date; });
      }))).sort();
      if (!quarterDates.includes(activeShareholderTableQuarterDate)) {
        activeShareholderTableQuarterDate = quarterDates.at(-1) || null;
      }
      syncShareholderTableQuarterSelect(quarterDates);
      var displayedRows = rows.map(function (row) {
        var quarterItem = (row.quarterlyItems || []).find(function (item) {
          return item.date === activeShareholderTableQuarterDate;
        });
        return Object.assign({}, row, {
          latestDate: activeShareholderTableQuarterDate,
          latestValue: quarterItem ? quarterItem.value : null,
        });
      });
      if (shareholderSortKey && shareholderSortDirection) {
        displayedRows.sort(function (left, right) {
          var leftValue = shareholderSortKey === 'change'
            ? shareholderQuarterChange(left).value
            : shareholderSortKey === 'marketCap' && hasNumericValue(left.marketCap) ? Number(left.marketCap)
            : hasNumericValue(left.latestValue) ? Number(left.latestValue) : Number.NaN;
          var rightValue = shareholderSortKey === 'change'
            ? shareholderQuarterChange(right).value
            : shareholderSortKey === 'marketCap' && hasNumericValue(right.marketCap) ? Number(right.marketCap)
            : hasNumericValue(right.latestValue) ? Number(right.latestValue) : Number.NaN;
          var leftAvailable = Number.isFinite(leftValue);
          var rightAvailable = Number.isFinite(rightValue);
          if (leftAvailable !== rightAvailable) return leftAvailable ? -1 : 1;
          if (!leftAvailable) return 0;
          return shareholderSortDirection === 'ascending' ? leftValue - rightValue : rightValue - leftValue;
        });
      }
      updateShareholderSortHeader('count', refs.shareholderSortHeader, refs.shareholderSortButton);
      updateShareholderSortHeader('change', refs.shareholderChangeSortHeader, refs.shareholderChangeSortButton);
      updateShareholderSortHeader('marketCap', refs.shareholderMarketCapSortHeader, refs.shareholderMarketCapSortButton);
      renderShareholderTable(refs.detailStockTableBody, displayedRows, true);
      var availableCount = displayedRows.filter(function (row) { return hasNumericValue(row.latestValue); }).length;
      refs.detailMessage.textContent = (activeShareholderTableQuarterDate ? formatDate(activeShareholderTableQuarterDate, '季度') + ' · ' : '') +
        availableCount + '/' + rows.length + ' 只成分股已有数据；成分范围：' +
        (sourceChart.constituentSource || '同花顺影视院线（881274）实时成分股') +
        '；可选择或左右翻季度，点击股票查看单股历史。';
      return;
    }
    if (wideEtfTableChart) {
      var periodDates = (sourceChart.periods || []).map(function (period) { return period.reportDate; });
      if (!periodDates.includes(activeWideEtfQuarterDate)) activeWideEtfQuarterDate = periodDates.at(-1) || null;
      refs.wideEtfQuarter.replaceChildren();
      (sourceChart.periods || []).forEach(function (period) {
        refs.wideEtfQuarter.append(new Option(period.label, period.reportDate));
      });
      refs.wideEtfQuarter.value = activeWideEtfQuarterDate || '';
      var selectedIndex = periodDates.indexOf(activeWideEtfQuarterDate);
      refs.wideEtfPreviousQuarter.disabled = selectedIndex <= 0;
      refs.wideEtfNextQuarter.disabled = selectedIndex < 0 || selectedIndex >= periodDates.length - 1;
      var totalItem = (sourceChart.items || []).find(function (item) { return item.date === activeWideEtfQuarterDate; });
      refs.wideEtfTotalValue.textContent = totalItem ? formatMarketCap(totalItem.value) : '--';
      renderWideEtfRows(refs.wideEtfTableBody, sourceChart, activeWideEtfQuarterDate, false);
      refs.detailMessage.textContent = (totalItem ? formatDate(totalItem.date, '季度') : '所选报告期') +
        ' · 合并中央汇金与中央证金 · 已匹配 ' + (sourceChart.pricedEtfs || 0) + '/' +
        (sourceChart.totalEtfs || 0) + ' 只宽基 ETF 报告期行情；正式披露仅有 Q2、Q4。' +
        (sourceChart.dataFallback ? ' 本次构建行情源限流，当前显示最近一次成功估算快照。' : '');
      return;
    }
    var chart = ngaActivity ? ngaActivityDetailChart(sourceChart, refs.ngaPeriod.value, refs.detailRange.value)
      : filteredChart(sourceChart, refs.detailRange.value);
    if (!chart || !chart.items.length) {
      refs.detailMessage.textContent = chart && chart.error || '当前时间范围暂无数据。';
      refs.detailHighValue.textContent = '--';
      refs.detailHighDate.textContent = '--';
      refs.detailLowValue.textContent = '--';
      refs.detailLowDate.textContent = '--';
      renderEmpty(refs.detailChart, '暂无可绘制的数据');
      if (industryConcentrationChart) renderIndustryConcentrationDetail(null);
      return;
    }
    var highest = chart.items.reduce(function (best, item) { return item.value > best.value ? item : best; });
    var lowest = chart.items.reduce(function (best, item) { return item.value < best.value ? item : best; });
    refs.detailMessage.textContent = rangeSummary(chart);
    refs.detailHighValue.textContent = formatValue(chart, highest.value);
    refs.detailHighDate.textContent = formatDate(highest.date, chart.frequency);
    refs.detailLowValue.textContent = formatValue(chart, lowest.value);
    refs.detailLowDate.textContent = formatDate(lowest.date, chart.frequency);
    renderLineChart(refs.detailChart, chart);
    var pinnedPanel = document.getElementById('activeFundPinnedQuarter');
    if (activeDetailId === 'activeFundTopFive') {
      var selectedDate = '';
      try { selectedDate = localStorage.getItem('daily-review.active-fund-top-five-selected-quarter') || ''; } catch (error) { /* Optional persistence */ }
      showPinnedFundQuarter(chart, selectedDate);
    } else if (pinnedPanel) pinnedPanel.hidden = true;
    if (industryConcentrationChart) {
      var latestItem = chart.items.at(-1);
      renderIndustryConcentrationDetail(latestItem);
      refs.detailMessage.textContent += ' · 明细为 ' + formatDate(latestItem.date, chart.frequency) + ' 前五行业';
    }
  }

  function moveWideEtfQuarter(offset) {
    var chart = chartById('nationalTeamWideEtf');
    var dates = (chart && chart.periods || []).map(function (period) { return period.reportDate; });
    var index = dates.indexOf(activeWideEtfQuarterDate);
    var target = index + offset;
    if (target < 0 || target >= dates.length) return;
    activeWideEtfQuarterDate = dates[target];
    renderDetail();
  }

  function selectedWideEtfCurveChart() {
    var source = chartById('nationalTeamWideEtf');
    if (!source) return null;
    var key = refs.wideEtfCurveSeries.value;
    var row = (source.rows || []).find(function (item) { return item.broadIndex === key; });
    return Object.assign({}, source, {
      chartType: 'line',
      title: row ? row.broadIndex + '持仓总市值' : '国家队宽基 ETF 持仓总市值',
      items: row ? row.quarterlyItems : source.items,
    });
  }

  function renderWideEtfCurve() {
    var source = selectedWideEtfCurveChart();
    var chart = source ? Object.assign({}, source) : null;
    if (chart && chart.items.length) {
      var rangeConfig = RANGES[refs.wideEtfCurveRange.value];
      var latestDate = new Date(chart.items.at(-1).date + 'T00:00:00Z');
      var startDate = new Date(latestDate);
      if (rangeConfig.days) startDate.setUTCDate(startDate.getUTCDate() - rangeConfig.days);
      if (rangeConfig.months) startDate.setUTCMonth(startDate.getUTCMonth() - rangeConfig.months);
      var startText = startDate.toISOString().slice(0, 10);
      chart.items = chart.items.filter(function (item) { return item.date >= startText; });
      if (!chart.items.length && source.items.length) chart.items = [source.items.at(-1)];
    }
    refs.wideEtfCurveTitle.textContent = source ? source.title + '曲线' : '持仓市值曲线';
    if (!chart || !chart.items.length) {
      refs.wideEtfCurveMessage.textContent = '所选时间段暂无数据，请选择更长时间跨度。';
      renderEmpty(refs.wideEtfCurveChart, '暂无可绘制的数据');
      return;
    }
    refs.wideEtfCurveMessage.textContent = RANGES[refs.wideEtfCurveRange.value].label + ' · ' +
      formatDate(chart.items[0].date, '季度') + ' 至 ' + formatDate(chart.items.at(-1).date, '季度') +
      ' · 共 ' + chart.items.length + ' 个正式报告期 · 单位：亿元';
    renderLineChart(refs.wideEtfCurveChart, chart);
  }

  function showWideEtfCurve() {
    var chart = chartById('nationalTeamWideEtf');
    if (!chart) return;
    refs.wideEtfCurveSeries.replaceChildren(new Option('全部宽基合计', 'total'));
    (chart.rows || []).forEach(function (row) {
      refs.wideEtfCurveSeries.append(new Option(row.broadIndex, row.broadIndex));
    });
    refs.wideEtfCurveSeries.value = 'total';
    refs.wideEtfCurveRange.value = 'year5';
    renderWideEtfCurve();
    refs.wideEtfCurveDialog.showModal();
    refs.wideEtfCurveClose.focus({ preventScroll: true });
  }

  function hasNumericValue(value) {
    return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  }

  function formatHolderCount(value) {
    return hasNumericValue(value)
      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Number(value)) + ' 户'
      : '--';
  }

  function shareholderQuarterChange(stock) {
    var latestValue = hasNumericValue(stock && stock.latestValue) ? Number(stock.latestValue) : Number.NaN;
    var latestDate = stock && stock.latestDate;
    var previous = (stock && stock.quarterlyItems || []).filter(function (item) {
      return item.date < latestDate;
    }).at(-1);
    return Number.isFinite(latestValue) && previous
      ? { value: latestValue - Number(previous.value), previousDate: previous.date }
      : { value: Number.NaN, previousDate: null };
  }

  function formatHolderChange(value) {
    if (!Number.isFinite(Number(value))) return '--';
    var numericValue = Number(value);
    return (numericValue > 0 ? '+' : '') + new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(numericValue) + ' 户';
  }

  function formatMarketCap(value) {
    return hasNumericValue(value)
      ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(Number(value)) + ' 亿元'
      : '--';
  }

  function updateShareholderSortHeader(key, header, button) {
    var active = shareholderSortKey === key ? shareholderSortDirection : null;
    header.setAttribute('aria-sort', active || 'none');
    button.querySelector('span').textContent = active === 'ascending' ? '↑' : active === 'descending' ? '↓' : '↕';
  }

  function toggleShareholderSort(key) {
    shareholderSortDirection = shareholderSortKey === key && shareholderSortDirection === 'descending'
      ? 'ascending' : 'descending';
    shareholderSortKey = key;
    renderDetail();
  }

  function syncShareholderTableQuarterSelect(quarterDates) {
    var currentOptions = Array.from(refs.shareholderTableQuarter.options).map(function (option) { return option.value; });
    if (currentOptions.join('|') !== quarterDates.join('|')) {
      refs.shareholderTableQuarter.replaceChildren();
      quarterDates.forEach(function (date) {
        refs.shareholderTableQuarter.append(new Option(formatDate(date, '季度'), date));
      });
    }
    refs.shareholderTableQuarter.value = activeShareholderTableQuarterDate || '';
    var index = quarterDates.indexOf(activeShareholderTableQuarterDate);
    refs.shareholderTablePreviousQuarter.disabled = index <= 0;
    refs.shareholderTableNextQuarter.disabled = index < 0 || index >= quarterDates.length - 1;
    refs.shareholderTablePreviousQuarter.title = refs.shareholderTablePreviousQuarter.disabled ? '已经是最早季度' : '查看上一季度';
    refs.shareholderTableNextQuarter.title = refs.shareholderTableNextQuarter.disabled ? '已经是最新季度' : '查看下一季度';
  }

  function moveShareholderTableQuarter(offset) {
    var chart = chartById('filmCinemaShareholders');
    var quarterDates = Array.from(new Set((chart && chart.rows || []).flatMap(function (row) {
      return (row.quarterlyItems || []).map(function (item) { return item.date; });
    }))).sort();
    var index = quarterDates.indexOf(activeShareholderTableQuarterDate);
    var target = Math.min(quarterDates.length - 1, Math.max(0, index + offset));
    if (target >= 0 && quarterDates[target]) activeShareholderTableQuarterDate = quarterDates[target];
    renderDetail();
  }

  function shareholderValueAtQuarter(stock, quarterDate) {
    var item = (stock && stock.quarterlyItems || []).find(function (entry) { return entry.date === quarterDate; });
    return item && hasNumericValue(item.value) ? Number(item.value) : Number.NaN;
  }

  function compactHolderValue(value) {
    return new Intl.NumberFormat('zh-CN', {
      notation: 'compact', maximumFractionDigits: 1,
    }).format(Number(value));
  }

  function renderShareholderMiniBarChart(stock) {
    var card = createElement('article', 'shareholder-bar-card');
    var title = createElement('div', 'shareholder-bar-card-title');
    title.append(createElement('strong', '', stock.name), createElement('span', '', stock.code));
    card.append(title);
    var items = (stock.quarterlyItems || []).filter(function (item) {
      return !activeShareholderTableQuarterDate || item.date <= activeShareholderTableQuarterDate;
    }).slice(-4);
    if (!items.length) {
      card.append(createElement('p', 'shareholder-bar-empty', '所选季度前暂无数据'));
      return card;
    }
    var svg = createSvg('svg', {
      class: 'shareholder-mini-bar-chart', viewBox: '0 0 360 220', role: 'img',
      'aria-label': stock.name + '最近四季度股东人数条状图',
    });
    var maximum = Math.max.apply(null, items.map(function (item) { return Number(item.value); }));
    var chartTop = 30;
    var baseline = 172;
    var chartHeight = baseline - chartTop;
    var slotWidth = 82;
    var barWidth = 52;
    items.forEach(function (item, index) {
      var value = Number(item.value);
      var height = maximum > 0 ? value / maximum * chartHeight : 0;
      var x = 18 + index * slotWidth + (slotWidth - barWidth) / 2;
      var y = baseline - height;
      var bar = createSvg('rect', {
        x: x, y: y, width: barWidth, height: Math.max(1, height), rx: 5, class: 'shareholder-mini-bar',
      });
      var valueLabel = createSvg('text', {
        x: x + barWidth / 2, y: Math.max(16, y - 7), class: 'shareholder-mini-bar-value', 'text-anchor': 'middle',
      });
      valueLabel.textContent = compactHolderValue(value);
      var date = new Date(item.date + 'T00:00:00Z');
      var quarterLabel = createSvg('text', {
        x: x + barWidth / 2, y: 197, class: 'shareholder-mini-bar-quarter', 'text-anchor': 'middle',
      });
      quarterLabel.textContent = date.getUTCFullYear() + ' Q' + (Math.floor(date.getUTCMonth() / 3) + 1);
      svg.append(bar, valueLabel, quarterLabel);
    });
    svg.append(createSvg('line', { x1: 18, y1: baseline, x2: 346, y2: baseline, class: 'shareholder-mini-bar-axis' }));
    card.append(svg);
    return card;
  }

  function renderShareholderBarCharts() {
    var chart = chartById('filmCinemaShareholders');
    var rows = (chart && chart.rows || []).slice();
    var sortDirection = refs.shareholderBarsSort.value;
    if (sortDirection !== 'default') {
      rows.sort(function (left, right) {
        var leftValue = shareholderValueAtQuarter(left, activeShareholderTableQuarterDate);
        var rightValue = shareholderValueAtQuarter(right, activeShareholderTableQuarterDate);
        var leftAvailable = Number.isFinite(leftValue);
        var rightAvailable = Number.isFinite(rightValue);
        if (leftAvailable !== rightAvailable) return leftAvailable ? -1 : 1;
        if (!leftAvailable) return 0;
        return sortDirection === 'ascending' ? leftValue - rightValue : rightValue - leftValue;
      });
    }
    refs.shareholderBarsGrid.style.setProperty('--shareholder-bar-columns', refs.shareholderBarsColumns.value);
    refs.shareholderBarsGrid.replaceChildren();
    rows.forEach(function (stock) { refs.shareholderBarsGrid.append(renderShareholderMiniBarChart(stock)); });
    refs.shareholderBarsMessage.textContent = formatDate(activeShareholderTableQuarterDate, '季度') +
      '为截止季度 · 每只股票显示截至该季度的最近四期数据 · 共 ' + rows.length + ' 只';
  }

  function showShareholderBarCharts() {
    refs.shareholderBarsSort.value = 'descending';
    refs.shareholderBarsColumns.value = '4';
    renderShareholderBarCharts();
    refs.shareholderBarsDialog.showModal();
    refs.shareholderBarsClose.focus({ preventScroll: true });
  }

  function shareholderScheduledDateText(stock, quarterDate) {
    if (!stock || !quarterDate) return '';
    var scheduledDate = stock.scheduledDisclosureDate || stock.disclosureDate || stock.reportAppointmentDate;
    var match = String(scheduledDate || '').match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
    if (!match) return '';
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
    // Older cached payloads have only the appointment date: infer the preceding report quarter.
    var reportDate = stock.scheduledDisclosureReportDate ||
      new Date(Date.UTC(year, Math.floor((month - 1) / 3) * 3, 0)).toISOString().slice(0, 10);
    if (quarterDate !== reportDate) return '';
    return String(month).padStart(2, '0') + '.' + String(day).padStart(2, '0');
  }

  function renderShareholderTable(container, rows, interactive) {
    var body = container.tagName === 'TBODY' ? container : document.createElement('tbody');
    body.replaceChildren();
    (rows || []).forEach(function (stock) {
      var row = document.createElement('tr');
      if (interactive) {
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.title = '查看' + stock.name + '季度股东人数';
      }
      var stockCell = document.createElement('th');
      stockCell.scope = 'row';
      stockCell.append(createElement('strong', '', stock.name), createElement('span', '', stock.code));
      row.append(stockCell);
      var missingHolderCount = stock.error || !hasNumericValue(stock.latestValue);
      var scheduledDateText = missingHolderCount && interactive
        ? shareholderScheduledDateText(stock, stock.latestDate) : '';
      var holderCell = createElement('td', missingHolderCount && !scheduledDateText ? 'shareholder-value-missing' : '',
        missingHolderCount ? (scheduledDateText || '--') : formatHolderCount(stock.latestValue));
      if (scheduledDateText) holderCell.title = '预约披露日期：' + scheduledDateText;
      row.append(holderCell);
      if (interactive) {
        var change = shareholderQuarterChange(stock);
        var changeClass = Number.isFinite(change.value)
          ? change.value > 0 ? 'shareholder-change-up' : change.value < 0 ? 'shareholder-change-down' : ''
          : 'shareholder-value-missing';
        var changeCell = createElement('td', changeClass, formatHolderChange(change.value));
        if (change.previousDate) changeCell.title = '相对 ' + change.previousDate + ' 季末';
        row.append(changeCell);
        row.append(createElement('td', hasNumericValue(stock.marketCap) ? '' : 'shareholder-value-missing', formatMarketCap(stock.marketCap)));
      }
      if (!interactive) row.append(createElement('td', '', stock.latestDate || '--'));
      var open = function () { if (interactive) showShareholderHistory(stock.code); };
      row.addEventListener('click', open);
      row.addEventListener('keydown', function (event) {
        if (interactive && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          open();
        }
      });
      body.append(row);
    });
    if (container.tagName !== 'TBODY') {
      var table = createElement('table', 'shareholder-table');
      var head = document.createElement('thead');
      var headerRow = document.createElement('tr');
      ['股票', '最新股东人数', '截止日期'].forEach(function (label) { headerRow.append(createElement('th', '', label)); });
      head.append(headerRow);
      table.append(head, body);
      container.replaceChildren(table);
    }
  }

  var filmFinancingPeriods = [1, 3, 5, 10, 20, 30];
  var filmFinancingView = 'changes';
  var filmFinancingRanks = [{key:'rankWeek',label:'1周'}, {key:'rankMonth',label:'1月'},
    {key:'rankQuarter',label:'3月'}, {key:'rankHalf',label:'6月'}, {key:'rank1',label:'1年'}, {key:'rank3',label:'3年'}];
  // Verified exchange removals; dates and sources are documented in system-design.md.
  var filmFinancingRemovals = {'000802':'2021-05-06', '300027':'2026-04-30'};
  var filmFinancingSortKey = 'change1';
  var filmFinancingSortDirection = 'descending';

  function filmFinancingRows(movieRows, stocks) {
    var dates = Array.from(new Set(Object.values(stocks).flatMap(function (items) {
      return items.filter(function (item) { return item && item.date && hasNumericValue(item.value); })
        .map(function (item) { return item.date; });
    }))).sort();
    return movieRows.flatMap(function (stock) {
      var items = (stocks[stock.code] || []).filter(function (item) {
        return item && item.date && hasNumericValue(item.value);
      }).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
      if (!items.length) return [];
      var latest = items.at(-1);
      var byDate = new Map(items.map(function (item) { return [item.date, Number(item.value)]; }));
      var latestIndex = dates.indexOf(latest.date);
      var removal = filmFinancingRemovals[stock.code];
      var row = {code: stock.code, name: stock.name, date: latest.date, balance: Number(latest.value),
        history: items, inactive: Boolean(removal && latest.date < removal), removalDate: removal || null};
      filmFinancingPeriods.forEach(function (days) {
        var previous = byDate.get(dates[latestIndex - days]);
        row['change' + days] = previous === undefined ? null : row.balance - previous;
      });
      return [row];
    });
  }

  function filmFinancingChart() {
    var movies = data && data.charts && data.charts.find(function (chart) { return chart.id === 'filmCinemaShareholders'; });
    var rows = filmFinancingRows(movies && movies.rows || [], stockMarginState && stockMarginState.stocks || {})
      .filter(function (row) { return !row.inactive; });
    var latestDate = rows.map(function (row) { return row.date; }).sort().at(-1);
    return {
      id: 'filmFinancing', title: '电影融资', chartType: 'filmFinancingTable',
      unit: '只', decimals: 0, frequency: '日度', rows: rows,
      items: latestDate ? [{date: latestDate, value: rows.length}] : [],
      sourceName: '东方财富个股融资余额 / 现有电影列表',
      sourceUrl: 'https://data.eastmoney.com/rzrq/',
      error: stockMarginState && stockMarginState.error
    };
  }

  function renderFilmFinancingTable(container, rows) {
    var percentileView = filmFinancingView === 'percentiles';
    if (percentileView) rows = rows.map(function (row) {
      var stats = stockMarginStatistics(row.history || [], {});
      var copy = Object.assign({}, row, {ranks: stats});
      filmFinancingRanks.forEach(function (period) {
        copy[period.key] = !row.inactive && stats[period.key] ? stats[period.key].value : null;
      });
      return copy;
    });
    var periods = percentileView ? filmFinancingRanks : filmFinancingPeriods.map(function (days) { return {key:'change' + days,label:days + '日'}; });
    var columns = [{key: 'name', label: '股票'}, {key: 'date', label: '数据日期'}].concat(periods);
    var table = createElement('table', 'film-financing-table');
    var head = document.createElement('thead');
    var headers = document.createElement('tr');
    columns.forEach(function (column) {
      var th = document.createElement('th');
      th.scope = 'col';
      var active = filmFinancingSortKey === column.key;
      th.setAttribute('aria-sort', active ? filmFinancingSortDirection : 'none');
      var button = createElement('button', '', column.label + (active
        ? filmFinancingSortDirection === 'ascending' ? ' ↑' : ' ↓' : ' ↕'));
      button.type = 'button';
      button.addEventListener('click', function () {
        filmFinancingSortDirection = active && filmFinancingSortDirection === 'descending' ? 'ascending' : 'descending';
        filmFinancingSortKey = column.key;
        renderDetail();
      });
      th.append(button);
      headers.append(th);
    });
    head.append(headers);
    var body = document.createElement('tbody');
    var sorted = rows.slice().sort(function (left, right) {
      var a = left[filmFinancingSortKey] ?? null, b = right[filmFinancingSortKey] ?? null;
      if (a === null || b === null) return a === b ? left.code.localeCompare(right.code) : a === null ? 1 : -1;
      var difference = typeof a === 'number' ? a - b : String(a).localeCompare(String(b), 'zh-CN');
      return (filmFinancingSortDirection === 'ascending' ? difference : -difference) || left.code.localeCompare(right.code);
    });
    sorted.forEach(function (stock) {
      var row = document.createElement('tr');
      var name = document.createElement('td');
      var button = createElement('button', 'film-financing-stock', stock.name);
      button.type = 'button';
      button.addEventListener('click', function () {
        showShareholderHistory(stock.code);
        shareholderHistoryMode = 'margin';
        renderShareholderHistory();
      });
      name.append(button, createElement('small', '', stock.code));
      if (stock.inactive) {
        var status = createElement('small', 'film-financing-inactive', '已调出');
        status.title = stock.removalDate + ' 起调出融资融券标的；仅保留截至 ' + stock.date + ' 的历史数据。';
        name.append(status);
      }
      row.append(name, createElement('td', '', stock.date));
      periods.forEach(function (period) {
        var value = stock[period.key];
        var digits = percentileView ? 1 : 2;
        var rounded = value == null ? null : Number(value.toFixed(digits));
        var cell = createElement('td', 'number-cell', rounded === null ? '--' :
          (percentileView ? '' : rounded > 0 ? '+' : '') + rounded.toFixed(digits));
        if (!percentileView && rounded) cell.classList.add(rounded > 0 ? 'is-positive' : 'is-negative');
        if (percentileView && stock.ranks[period.key]) {
          var rank = stock.ranks[period.key];
          if (rank.short && rounded !== null) cell.textContent += '*';
          cell.title = stock.inactive ? '已调出，仅保留历史记录，不展示当前百分位' : rank.start + ' 至 ' + rank.end + ' · ' + rank.count + ' 个交易日' + (rank.short ? ' · 历史不足' : '');
        }
        row.append(cell);
      });
      body.append(row);
    });
    if (!rows.length) {
      var empty = document.createElement('td');
      empty.colSpan = columns.length;
      empty.textContent = stockMarginState && stockMarginState.error || '电影列表暂无融资余额记录';
      var emptyRow = document.createElement('tr');
      emptyRow.append(empty);
      body.append(emptyRow);
    }
    table.append(head, body);
    container.replaceChildren(table);
  }

  var shareholderHistoryMode = 'holders';
  var stockMarginState = null;
  var stockMarginRequest = null;

  function loadStockMargin() {
    if (stockMarginState && stockMarginState.stocks) return Promise.resolve();
    if (stockMarginRequest) return stockMarginRequest;
    stockMarginState = {loading: true};
    stockMarginRequest = fetch('data/film-stock-margin.json')
      .then(function (response) {
        if (!response.ok) throw new Error('融资余额快照加载失败');
        return response.json();
      })
      .then(function (body) {
        if (body.schemaVersion !== 1 || !body.stocks || typeof body.stocks !== 'object') {
          throw new Error('融资余额数据格式无效');
        }
        stockMarginState = {stocks: body.stocks};
      })
      .catch(function () { stockMarginState = {error: '融资余额快照加载失败'}; })
      .finally(function () {
        stockMarginRequest = null;
        if (shareholderHistoryMode === 'margin' && refs.shareholderDialog.open) renderShareholderHistory();
      });
    return stockMarginRequest;
  }
  var shareholderMarginVisibleRows = 30;
  function renderShareholderMarginDaily(items, rangeKey) {
    var section = refs.shareholderMarginDailySection;
    section.hidden = false;
    var rows = refs.shareholderMarginDailyRows;
    rows.replaceChildren();
    var chronological = (items || []).filter(function (item) {
      return item && item.date && Number.isFinite(Number(item.value));
    }).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var selected = filterItems({ items: chronological, frequency: '日度' }, rangeKey);
    var previousByDate = new Map();
    chronological.forEach(function (item, index) {
      previousByDate.set(item.date, index > 0 ? chronological[index - 1] : null);
    });
    var descending = selected.slice().reverse();
    descending.slice(0, shareholderMarginVisibleRows).forEach(function (item) {
      var previous = previousByDate.get(item.date);
      var difference = previous ? Number(item.value) - Number(previous.value) : null;
      var row = document.createElement('tr');
      [item.date, Number(item.value).toFixed(2), difference === null ? '--' :
        (difference > 0 ? '+' : '') + difference.toFixed(2)].forEach(function (value) {
        var cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      rows.append(row);
    });
    refs.shareholderMarginDailyMore.hidden = descending.length <= shareholderMarginVisibleRows;
  }

  function showShareholderHistory(code) {
    shareholderMarginVisibleRows = 30;
    activeShareholderCode = code;
    shareholderHistoryMode = 'holders';
    if (stockMarginState && stockMarginState.error) stockMarginState = null;
    refs.shareholderRange.value = 'year5';
    renderShareholderHistory();
    refs.shareholderDialog.showModal();
    refs.shareholderClose.focus({ preventScroll: true });
  }

  function stockMarginPercentile(items, value, endDate, years, includeNonPositive, startOverride) {
    var result = pePercentile(items, value, endDate, years, includeNonPositive, startOverride);
    if (!result) return null;
    var samples = items.filter(function (item) { return item.date >= result.start && item.date <= result.end; });
    var below = samples.filter(function (item) { return item.value < value; }).length;
    var equal = samples.filter(function (item) { return item.value === value; }).length;
    // Endpoints remain 0/100 even with tied minima/maxima; a flat window is neutral.
    result.value = equal === samples.length ? 50 : below === 0 ? 0 :
      below + equal === samples.length ? 100 : (below + (equal - 1) / 2) / (samples.length - 1) * 100;
    return result;
  }

  function stockMarginStatistics(items, stock) {
    var byDate = new Map();
    (items || []).forEach(function (item) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(item.date) && hasNumericValue(item.value) && Number(item.value) >= 0)
        byDate.set(item.date, {date: item.date, value: Number(item.value)});
    });
    var history = Array.from(byDate.values()).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var latest = history.at(-1);
    var cap = stock && hasNumericValue(stock.totalMarketCap) ? Number(stock.totalMarketCap) : null;
    return { ratio: latest && cap > 0 ? latest.value / cap * 100 : null,
      rankWeek: latest ? stockMarginPercentile(history, latest.value, latest.date, 0, true,
        new Date(Date.parse(latest.date) - 7 * 86400000).toISOString().slice(0, 10)) : null,
      rankMonth: latest ? stockMarginPercentile(history, latest.value, latest.date, 1 / 12, true) : null,
      rankQuarter: latest ? stockMarginPercentile(history, latest.value, latest.date, 0.25, true) : null,
      rankHalf: latest ? stockMarginPercentile(history, latest.value, latest.date, 0.5, true) : null,
      rank1: latest ? stockMarginPercentile(history, latest.value, latest.date, 1, true) : null,
      rank3: latest ? stockMarginPercentile(history, latest.value, latest.date, 3, true) : null };
  }

  function renderShareholderHistory() {
    var chart = chartById('filmCinemaShareholders');
    var stock = chart && (chart.rows || []).find(function (row) { return row.code === activeShareholderCode; });
    refs.shareholderMarginLatest.hidden = shareholderHistoryMode !== 'margin';
    refs.shareholderMarginDailySection.hidden = shareholderHistoryMode !== 'margin';
    refs.shareholderHoldersButton.setAttribute('aria-pressed', String(shareholderHistoryMode === 'holders'));
    refs.shareholderMarginButton.setAttribute('aria-pressed', String(shareholderHistoryMode === 'margin'));
    if (!stock) {
      refs.shareholderTitle.textContent = '--';
      refs.shareholderMessage.textContent = '未找到该股票。';
      renderEmpty(refs.shareholderChart, '暂无可绘制的数据');
      return;
    }
    refs.shareholderTitle.textContent = stock.name + '（' + stock.code + '）';
    if (shareholderHistoryMode === 'margin') refs.shareholderMarginDailySection.hidden = true;
    if (shareholderHistoryMode === 'margin') {
      ['Date', 'Balance', 'Price'].forEach(function (key) { refs['shareholderMarginLatest' + key].textContent = '--'; });
      refs.shareholderMarginPercentileNote.hidden = true;
      ['CapRatio', 'CapNote', 'RankWeek', 'RankWeekNote', 'RankMonth', 'RankMonthNote', 'RankQuarter', 'RankQuarterNote', 'RankHalf', 'RankHalfNote', 'Rank1', 'Rank1Note', 'Rank3', 'Rank3Note'].forEach(function (key) { refs['shareholderMargin' + key].textContent = '--'; });
      if (!stockMarginState) loadStockMargin();
      if (stockMarginState.loading) {
        refs.shareholderMessage.textContent = '正在获取该股票融资余额历史...';
        renderEmpty(refs.shareholderChart, '正在加载融资余额');
        return;
      }
      var marginItems = stockMarginState.stocks && stockMarginState.stocks[stock.code];
      if (!Array.isArray(marginItems) || !marginItems.length) {
        refs.shareholderMessage.textContent = stockMarginState.error || '该股票暂无可用融资余额数据。';
        renderEmpty(refs.shareholderChart, '暂无融资余额数据');
        return;
      }
      var marginChart = filteredChart({
        id:'stockMarginBalance', title:stock.name + '融资余额', frequency:'日度',
        unit:'亿元', decimals:2, items:marginItems,
        rightAxisItems: stock.priceItems || [],
        rightAxisName: '股价', rightAxisUnit: '元', rightAxisDecimals: 2
      }, refs.shareholderRange.value);
      var latestMargin = marginItems.slice().sort(function (a, b) {
        return String(b.date).localeCompare(String(a.date));
      })[0];
      // Financing balances and weekly stock prices have independent release dates.
      // Show the newest available weekly close even when it is newer than margin data.
      var latestPrice = (stock.priceItems || []).filter(function (item) {
        return item.date && Number.isFinite(Number(item.value)) && Number(item.value) > 0;
      }).sort(function (a, b) { return b.date.localeCompare(a.date); })[0];
      var priceLabel = latestPrice
        ? '¥' + Number(latestPrice.value).toFixed(2) +
          '（' + latestPrice.date + '）'
        : '暂无可用股价';
      var latestSummary = '最新 ' + latestMargin.date +
        ' · 融资余额 ' + Number(latestMargin.value).toFixed(2) + ' 亿元' +
        ' · 股价 ' + priceLabel;
      refs.shareholderMarginLatestDate.textContent = latestMargin.date;
      refs.shareholderMarginLatestBalance.textContent = Number(latestMargin.value).toFixed(2) + ' 亿元';
      refs.shareholderMarginLatestPrice.textContent = priceLabel;
      var stats = stockMarginStatistics(marginItems, stock);
      refs.shareholderMarginCapRatio.textContent = stats.ratio === null ? '--' : stats.ratio.toFixed(2) + '%';
      refs.shareholderMarginCapNote.textContent = stats.ratio === null ? '总市值暂不可用' :
        '总市值 ' + Number(stock.totalMarketCap).toFixed(2) + ' 亿 · ' + stock.marketCapDate + (stock.marketCapIsCached ? '（缓存）' : '');
      refs.shareholderMarginCapNote.title = '最新融资余额 ÷ 最新可用总市值 × 100%；融资与市值日期可能不同。' + (stock.marketCapSource || '');
      [{key: 'Week', label: '1周'}, {key: 'Month', label: '1个月'}, {key: 'Quarter', label: '3个月'}, {key: 'Half', label: '6个月'}, {key: '1', label: '12个月'}, {key: '3', label: '36个月'}].forEach(function (period) {
        var years = period.key;
        var rank = stats['rank' + years];
        if (rank && rank.short) refs.shareholderMarginPercentileNote.hidden = false;
        refs['shareholderMarginRank' + years].textContent = rank ? rank.value.toFixed(1) + (rank.short ? '*' : '') : '--';
        refs['shareholderMarginRank' + years + 'Note'].textContent = rank ?
          rank.count + ' 个交易日' + (rank.short ? ' · 历史不足' + period.label : '') : '暂无有效历史';
        refs['shareholderMarginRank' + years].title = rank ? rank.start + ' 至 ' + rank.end +
          '；' + rank.count + ' 个交易日' + (rank.short ? '，历史不足' + period.label : '') + '；融资余额金额排名百分位：最低0%，最高100%，中间并列值取平均排名；窗口内余额相同或仅1条样本时为50%。以最新融资日期为截止日。' : '';
      });
      refs.shareholderMessage.textContent = latestSummary + ' · ' +
        RANGES[refs.shareholderRange.value].label + ' · 东方财富个股融资融券明细';
      renderShareholderMarginDaily(marginItems, refs.shareholderRange.value);
      if (marginChart.items.length) renderLineChart(refs.shareholderChart, marginChart);
      else renderEmpty(refs.shareholderChart, '当前时间跨度暂无融资余额数据');
      return;
    }
    var historyChart = filteredChart({
      id: 'filmCinemaShareholders', title: stock.name + '股东人数', unit: '户', decimals: 0, frequency: '季度',
      items: stock.quarterlyItems || [], rightAxisItems: stock.priceItems || [],
    }, refs.shareholderRange.value);
    if (!historyChart.items.length) {
      refs.shareholderMessage.textContent = stock.error || '当前时间跨度暂无季末股东人数。';
      renderEmpty(refs.shareholderChart, '暂无季度数据');
      return;
    }
    refs.shareholderMessage.textContent = RANGES[refs.shareholderRange.value].label + ' · ' + stock.historySource + ' · 共 ' + historyChart.items.length + ' 个季度';
    renderLineChart(refs.shareholderChart, historyChart);
  }

  function showCompare() {
    var ids = activeChartIds().filter(function (id) {
      var chart = chartById(id);
      return !(chart && ['stockTable', 'valuationTable'].includes(chart.chartType));
    });
    refs.compareFirst.replaceChildren();
    refs.compareSecond.replaceChildren();
    ids.forEach(function (id) {
      refs.compareFirst.append(new Option(TITLES[id], id));
      refs.compareSecond.append(new Option(TITLES[id], id));
    });
    refs.compareFirst.value = ids[0] || '';
    refs.compareSecond.value = ids[1] || ids[0] || '';
    refs.compareRange.value = refs.range.value;
    renderComparison();
    refs.compareDialog.showModal();
  }

  function renderComparison() {
    var firstId = refs.compareFirst.value;
    var secondId = refs.compareSecond.value;
    if (!firstId || !secondId || firstId === secondId) {
      refs.compareMessage.textContent = '请选择两个不同的指标。';
      renderEmpty(refs.compareChart, '请选择两个不同的指标');
      return;
    }
    var first = filteredChart(chartById(firstId), refs.compareRange.value);
    var second = filteredChart(chartById(secondId), refs.compareRange.value);
    if (!first || !second || !first.items.length || !second.items.length) {
      refs.compareMessage.textContent = '所选指标在当前时间范围内暂无完整数据。';
      renderEmpty(refs.compareChart, '所选指标暂无可对比数据');
      return;
    }

    var width = 900;
    var height = 390;
    var box = { left: 82, top: 52, width: 736, height: 278 };
    var allDates = first.items.concat(second.items).map(function (item) {
      return Date.parse(item.date + 'T00:00:00Z');
    });
    var domainX = [Math.min.apply(null, allDates), Math.max.apply(null, allDates)];
    if (domainX[0] === domainX[1]) domainX[1] += 86400000;
    var firstY = extent(first.items.map(function (item) { return item.value; }));
    var secondY = extent(second.items.map(function (item) { return item.value; }));

    refs.compareChart.replaceChildren();
    refs.compareChart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    for (var index = 0; index <= 4; index += 1) {
      var ratio = index / 4;
      var y = box.top + ratio * box.height;
      refs.compareChart.append(createSvg('line', {
        x1: box.left, y1: y, x2: box.left + box.width, y2: y, class: 'chart-grid'
      }));
      var leftLabel = createSvg('text', {
        x: box.left - 10, y: y + 4, class: 'chart-label overall-compare-label-left', 'text-anchor': 'end'
      });
      leftLabel.textContent = axisValue(firstY[1] - ratio * (firstY[1] - firstY[0]), first.decimals);
      var rightLabel = createSvg('text', {
        x: box.left + box.width + 10, y: y + 4, class: 'chart-label overall-compare-label-right', 'text-anchor': 'start'
      });
      rightLabel.textContent = axisValue(secondY[1] - ratio * (secondY[1] - secondY[0]), second.decimals);
      refs.compareChart.append(leftLabel, rightLabel);
    }
    var leftTitle = createSvg('text', {
      x: box.left, y: 25, class: 'overall-compare-label-left', 'font-weight': 700
    });
    leftTitle.textContent = first.title + '（' + first.unit + '）';
    var rightTitle = createSvg('text', {
      x: box.left + box.width, y: 25, class: 'overall-compare-label-right',
      'font-weight': 700, 'text-anchor': 'end'
    });
    rightTitle.textContent = second.title + '（' + second.unit + '）';
    refs.compareChart.append(leftTitle, rightTitle);
    refs.compareChart.append(createSvg('path', {
      d: linePath(first.items, box, domainX, firstY), class: 'overall-compare-line-left'
    }));
    refs.compareChart.append(createSvg('path', {
      d: linePath(second.items, box, domainX, secondY), class: 'overall-compare-line-right'
    }));
    var startLabel = createSvg('text', {
      x: box.left, y: height - 22, class: 'chart-label', 'text-anchor': 'start'
    });
    startLabel.textContent = formatDate(new Date(domainX[0]).toISOString().slice(0, 10));
    var endLabel = createSvg('text', {
      x: box.left + box.width, y: height - 22, class: 'chart-label', 'text-anchor': 'end'
    });
    endLabel.textContent = formatDate(new Date(domainX[1]).toISOString().slice(0, 10));
    refs.compareChart.append(startLabel, endLabel);

    var guide = createSvg('line', {
      y1: box.top, y2: box.top + box.height, stroke: '#657089',
      'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0
    });
    var leftPoint = createSvg('circle', {
      r: 5, class: 'overall-compare-left-point', opacity: 0
    });
    var rightPoint = createSvg('circle', {
      r: 5, class: 'overall-compare-right-point', opacity: 0
    });
    refs.compareChart.append(guide, leftPoint, rightPoint);

    var overlay = createSvg('rect', {
      x: box.left, y: box.top, width: box.width, height: box.height, fill: 'transparent'
    });
    overlay.style.cursor = 'crosshair';
    overlay.addEventListener('pointermove', function (event) {
      var rect = refs.compareChart.getBoundingClientRect();
      var localX = (event.clientX - rect.left) / rect.width * width;
      var positionRatio = Math.max(0, Math.min(1, (localX - box.left) / box.width));
      var targetTime = domainX[0] + positionRatio * (domainX[1] - domainX[0]);
      var firstItem = nearestItem(first.items, targetTime);
      var secondItem = nearestItem(second.items, targetTime);
      var cursorX = box.left + positionRatio * box.width;
      var firstTime = Date.parse(firstItem.date + 'T00:00:00Z');
      var secondTime = Date.parse(secondItem.date + 'T00:00:00Z');
      var firstX = box.left + (firstTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
      var secondX = box.left + (secondTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
      var firstYPosition = box.top + (1 - (firstItem.value - firstY[0]) / (firstY[1] - firstY[0])) * box.height;
      var secondYPosition = box.top + (1 - (secondItem.value - secondY[0]) / (secondY[1] - secondY[0])) * box.height;
      guide.setAttribute('x1', cursorX);
      guide.setAttribute('x2', cursorX);
      guide.setAttribute('opacity', '0.65');
      leftPoint.setAttribute('cx', firstX);
      leftPoint.setAttribute('cy', firstYPosition);
      leftPoint.setAttribute('opacity', '1');
      rightPoint.setAttribute('cx', secondX);
      rightPoint.setAttribute('cy', secondYPosition);
      rightPoint.setAttribute('opacity', '1');
      var tip = ensureTooltip(refs.compareChart);
      tip.style.whiteSpace = 'pre-line';
      tip.textContent = first.title + '：' + formatValue(first, firstItem.value) + ' · ' + formatDate(firstItem.date, first.frequency) +
        (firstItem.provisional ? '（临时补点）' : '') + '\n' +
        second.title + '：' + formatValue(second, secondItem.value) + ' · ' + formatDate(secondItem.date, second.frequency) +
        (secondItem.provisional ? '（临时补点）' : '');
      tip.style.left = Math.min(window.innerWidth - 12, event.clientX + 12) + 'px';
      tip.style.top = Math.max(12, event.clientY - 58) + 'px';
      tip.hidden = false;
    });
    overlay.addEventListener('pointerleave', function () {
      guide.setAttribute('opacity', '0');
      leftPoint.setAttribute('opacity', '0');
      rightPoint.setAttribute('opacity', '0');
      if (tooltip) tooltip.hidden = true;
    });
    refs.compareChart.append(overlay);
    refs.compareMessage.textContent = RANGES[refs.compareRange.value].label + ' · 左右双轴独立缩放';
  }

  function renderGroups() {
    refs.groupsList.replaceChildren();
    config.groups.forEach(function (group, groupIndex) {
      var card = createElement('section', 'overall-group-item');
      var header = createElement('div', 'overall-group-item-header');
      var identity = createElement('div', 'overall-group-identity');
      var isBuiltInGroup = DEFAULT_CONFIG.groups.some(function (item) { return item.id === group.id; });
      if (isBuiltInGroup) {
        identity.append(createElement('strong', '', group.name));
        identity.append(createElement('span', 'overall-group-fixed-badge', group.id === 'default' ? '固定分组' : '内置分组'));
      } else {
        var input = document.createElement('input');
        input.className = 'level-select overall-group-name-input';
        input.value = group.name;
        input.maxLength = 40;
        input.addEventListener('change', function () {
          var name = input.value.trim();
          if (!name) {
            input.value = group.name;
            return;
          }
          group.name = name;
          persistConfig();
          syncGroups();
        });
        var remove = createElement('button', 'secondary-button danger-button', '删除');
        remove.type = 'button';
        remove.addEventListener('click', async function () {
          if (!window.confirm('删除分组“' + group.name + '”？图表本身不会被删除。')) return;
          config.groups = config.groups.filter(function (item) { return item.id !== group.id; });
          delete config.groupChartOrder[group.id];
          CHART_IDS.forEach(function (id) {
            config.chartGroups[id] = config.chartGroups[id].filter(function (groupId) { return groupId !== group.id; });
          });
          if (config.selectedGroupId === group.id) config.selectedGroupId = 'default';
          persistConfig();
          syncGroups();
          await loadCharts(activeChartIds());
          renderGroups();
          renderAll();
        });
        identity.append(input);
        identity.append(remove);
      }
      var orderActions = createElement('div', 'overall-group-order-actions');
      var top = createElement('button', 'secondary-button overall-group-top-button', '置顶');
      top.type = 'button';
      top.title = '将此分组移到最前面';
      top.setAttribute('aria-label', '置顶分组“' + group.name + '”');
      top.disabled = groupIndex === 0;
      top.addEventListener('click', function () { moveGroupToTop(group.id); });
      var up = createElement('button', 'config-order-button', '↑');
      up.type = 'button';
      up.title = '上移分组';
      up.setAttribute('aria-label', '上移分组“' + group.name + '”');
      up.disabled = groupIndex === 0;
      up.addEventListener('click', function () { moveGroup(group.id, -1); });
      var down = createElement('button', 'config-order-button', '↓');
      down.type = 'button';
      down.title = '下移分组';
      down.setAttribute('aria-label', '下移分组“' + group.name + '”');
      down.disabled = groupIndex === config.groups.length - 1;
      down.addEventListener('click', function () { moveGroup(group.id, 1); });
      orderActions.append(top, up, down);
      header.append(identity, orderActions);
      card.append(header);
      card.append(createElement('p', 'overall-group-members-title', group.id === 'default' ? '默认分组包含全部图表' : '选择此分组包含的图表'));
      var members = createElement('div', 'overall-group-members');
      CHART_IDS.forEach(function (id) {
        var label = document.createElement('label');
        var checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = config.chartGroups[id].includes(group.id);
        checkbox.disabled = group.id === 'default';
        checkbox.addEventListener('change', async function () {
          if (checkbox.checked) {
            config.chartGroups[id] = Array.from(new Set(config.chartGroups[id].concat(group.id)));
            var order = config.groupChartOrder[group.id] || [];
            if (!order.includes(id)) order.push(id);
            config.groupChartOrder[group.id] = order;
          } else {
            config.chartGroups[id] = config.chartGroups[id].filter(function (groupId) { return groupId !== group.id; });
            config.groupChartOrder[group.id] = (config.groupChartOrder[group.id] || []).filter(function (chartId) { return chartId !== id; });
          }
          persistConfig();
          if (checkbox.checked && group.id === config.selectedGroupId && config.visibleChartIds.includes(id)) {
            await loadChartById(id);
          }
          renderAll();
        });
        label.append(checkbox, document.createTextNode(TITLES[id]));
        members.append(label);
      });
      card.append(members);
      refs.groupsList.append(card);
    });
  }

  function moveGroup(id, offset) {
    var index = config.groups.findIndex(function (group) { return group.id === id; });
    var target = index + offset;
    if (index < 0 || target < 0 || target >= config.groups.length) return;
    var reordered = config.groups.slice();
    var moved = reordered.splice(index, 1)[0];
    reordered.splice(target, 0, moved);
    config.groups = reordered;
    persistConfig();
    syncGroups();
    renderGroups();
    if (refs.groupOrderDialog.open) renderGroupOrderList();
  }

  function moveGroupToTop(id) {
    var index = config.groups.findIndex(function (group) { return group.id === id; });
    if (index <= 0) return;
    var reordered = config.groups.slice();
    var moved = reordered.splice(index, 1)[0];
    reordered.unshift(moved);
    config.groups = reordered;
    persistConfig();
    syncGroups();
    renderGroups();
    if (refs.groupOrderDialog.open) renderGroupOrderList();
  }

  function moveGroupBefore(sourceId, targetId) {
    if (!sourceId || sourceId === targetId) return;
    var reordered = config.groups.slice();
    var sourceIndex = reordered.findIndex(function (group) { return group.id === sourceId; });
    var targetIndex = reordered.findIndex(function (group) { return group.id === targetId; });
    if (sourceIndex < 0 || targetIndex < 0) return;
    var moved = reordered.splice(sourceIndex, 1)[0];
    targetIndex = reordered.findIndex(function (group) { return group.id === targetId; });
    reordered.splice(targetIndex, 0, moved);
    config.groups = reordered;
    persistConfig();
    syncGroups();
    renderGroups();
    renderGroupOrderList();
  }

  function renderGroupOrderList() {
    refs.groupOrderList.replaceChildren();
    config.groups.forEach(function (group, index) {
      var item = createElement('li');
      item.draggable = true;
      item.dataset.groupId = group.id;
      item.tabIndex = 0;
      item.append(createElement('span', 'overall-config-drag-handle', '⠿'));
      item.append(createElement('span', 'overall-config-chart-name', group.name));

      var top = createElement('button', 'secondary-button overall-group-top-button', '置顶');
      top.type = 'button';
      top.disabled = index === 0;
      top.setAttribute('aria-label', '置顶分组“' + group.name + '”');
      top.addEventListener('click', function () { moveGroupToTop(group.id); });
      var up = createElement('button', 'config-order-button', '↑');
      up.type = 'button';
      up.title = '上移';
      up.setAttribute('aria-label', '上移分组“' + group.name + '”');
      up.disabled = index === 0;
      up.addEventListener('click', function () { moveGroup(group.id, -1); });
      var down = createElement('button', 'config-order-button', '↓');
      down.type = 'button';
      down.title = '下移';
      down.setAttribute('aria-label', '下移分组“' + group.name + '”');
      down.disabled = index === config.groups.length - 1;
      down.addEventListener('click', function () { moveGroup(group.id, 1); });
      item.append(top, up, down);

      item.addEventListener('dragstart', function () {
        draggedGroupId = group.id;
        item.classList.add('is-dragging');
      });
      item.addEventListener('dragend', function () {
        draggedGroupId = null;
        item.classList.remove('is-dragging');
      });
      item.addEventListener('dragover', function (event) { event.preventDefault(); });
      item.addEventListener('drop', function (event) {
        event.preventDefault();
        moveGroupBefore(draggedGroupId, group.id);
      });
      refs.groupOrderList.append(item);
    });
  }

  function addGroup() {
    var name = refs.newGroupName.value.trim();
    if (!name) {
      refs.groupsMessage.textContent = '请输入分组名称。';
      return;
    }
    var id = 'group-' + Date.now().toString(36);
    config.groups.push({ id: id, name: name.slice(0, 40) });
    config.groupChartOrder[id] = [];
    config.selectedGroupId = id;
    refs.newGroupName.value = '';
    refs.groupsMessage.textContent = '已新增分组“' + name.slice(0, 40) + '”。';
    persistConfig();
    syncGroups();
    renderGroups();
    renderAll();
  }

  function forecastThresholdsFromInputs() {
    return {
      ndxDrawdownPercent: normalizeForecastThreshold(
        refs.forecastNdxThreshold.value,
        config.forecastConditions.ndxDrawdownPercent,
        100
      ),
      vixLevel: normalizeForecastThreshold(
        refs.forecastVixThreshold.value,
        config.forecastConditions.vixLevel,
        200
      ),
      unemploymentRatePercent: normalizeForecastThreshold(
        refs.forecastUnemploymentThreshold.value,
        config.forecastConditions.unemploymentRatePercent,
        30
      ),
      sahmRulePoints: normalizeForecastThreshold(
        refs.forecastSahmThreshold.value,
        config.forecastConditions.sahmRulePoints,
        10,
        0.1
      )
    };
  }

  function setForecastCondition(condition, status, reached, available) {
    condition.classList.toggle('is-reached', reached);
    status.classList.toggle('is-reached', reached);
    status.textContent = available ? (reached ? '已达到' : '未达到') : '暂无数据';
  }

  function chinaFilmMarginThreshold() {
    return window.filmMarginCondition.threshold(document.querySelector('meta[name="china-film-margin-threshold"]').content);
  }

  function chinaFilmMarginChanges() {
    return window.filmMarginCondition.changes(stockMarginState && stockMarginState.stocks && stockMarginState.stocks['600977']);
  }

  function renderForecast() {
    var thresholds = forecastThresholdsFromInputs();
    var ndx = chartById('ndx');
    var ndxItems = (ndx && Array.isArray(ndx.items) ? ndx.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .map(function (item) { return { date: item.date, value: Number(item.value) }; })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
    var ndxLatest = ndxItems.at(-1);
    var ndxHigh = ndxItems.reduce(function (highest, item) {
      return !highest || item.value > highest.value ? item : highest;
    }, null);
    var ndxDrawdown = ndxLatest && ndxHigh && ndxHigh.value > 0
      ? Math.max(0, (ndxHigh.value - ndxLatest.value) / ndxHigh.value * 100)
      : null;
    var ndxReached = ndxDrawdown !== null && ndxDrawdown >= thresholds.ndxDrawdownPercent;
    refs.forecastNdxDetail.textContent = ndxDrawdown === null
      ? 'NDX 数据暂不可用。'
      : '当前回撤 ' + ndxDrawdown.toFixed(2) + '%；最新 ' + ndxLatest.value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) +
        ' 点（' + formatDate(ndxLatest.date, '日度') + '），历史最高 ' +
        ndxHigh.value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 点（' + formatDate(ndxHigh.date, '日度') + '）。';
    setForecastCondition(refs.forecastNdxCondition, refs.forecastNdxStatus, ndxReached, ndxDrawdown !== null);

    var vix = chartById('vix');
    var vixItems = (vix && Array.isArray(vix.items) ? vix.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
    var vixLatest = vixItems.at(-1);
    var vixValue = vixLatest ? Number(vixLatest.value) : null;
    var vixReached = vixValue !== null && vixValue >= thresholds.vixLevel;
    refs.forecastVixDetail.textContent = vixLatest
      ? '当前 ' + vixValue.toFixed(2) + ' 点（' + formatDate(vixLatest.date, '日度') + '）。'
      : 'VIX 数据暂不可用。';
    setForecastCondition(refs.forecastVixCondition, refs.forecastVixStatus, vixReached, vixValue !== null);

    var unemployment = chartById('unemploymentRate');
    var unemploymentItems = (unemployment && Array.isArray(unemployment.items) ? unemployment.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
    var unemploymentLatest = unemploymentItems.at(-1);
    var unemploymentValue = unemploymentLatest ? Number(unemploymentLatest.value) : null;
    var unemploymentReached = unemploymentValue !== null &&
      unemploymentValue >= thresholds.unemploymentRatePercent;
    refs.forecastUnemploymentDetail.textContent = unemploymentLatest
      ? '当前 ' + unemploymentValue.toFixed(1) + '%（' + formatDate(unemploymentLatest.date, '月度') + '）。'
      : '美国失业率数据暂不可用。';
    setForecastCondition(refs.forecastUnemploymentCondition, refs.forecastUnemploymentStatus,
      unemploymentReached, unemploymentValue !== null);

    var sahm = chartById('sahmRule');
    var sahmItems = (sahm && Array.isArray(sahm.items) ? sahm.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
    var sahmLatest = sahmItems.at(-1);
    var sahmValue = sahmLatest ? Number(sahmLatest.value) : null;
    var sahmReached = sahmValue !== null && sahmValue >= thresholds.sahmRulePoints;
    refs.forecastSahmDetail.textContent = sahmLatest
      ? '当前 ' + sahmValue.toFixed(2) + ' 个百分点（' + formatDate(sahmLatest.date, '月度') + '）。'
      : '萨姆规则数据暂不可用。';
    setForecastCondition(refs.forecastSahmCondition, refs.forecastSahmStatus,
      sahmReached, sahmValue !== null);

    var marginChange = chinaFilmMarginChanges().at(-1);
    var marginThreshold = chinaFilmMarginThreshold();
    var marginReached = Boolean(marginChange && marginChange.value >= marginThreshold);
    document.querySelector('#forecastChinaFilmMarginThreshold').textContent = marginThreshold.toLocaleString('zh-CN');
    document.querySelector('#forecastChinaFilmMarginDetail').textContent = marginChange
      ? marginChange.date + ' 较 ' + marginChange.previousDate + (marginChange.signedChange < 0 ? ' 减少 ' : ' 增加 ') +
        marginChange.value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 万元。'
      : (stockMarginState && !stockMarginState.loading ? '融资余额数据暂不可用。' : '正在读取融资余额...');
    setForecastCondition(document.querySelector('#forecastChinaFilmMarginCondition'),
      document.querySelector('#forecastChinaFilmMarginStatus'), marginReached, Boolean(marginChange));

    var available = Boolean(marginChange) || ndxDrawdown !== null || vixValue !== null || unemploymentValue !== null || sahmValue !== null;
    var reached = marginReached || ndxReached || vixReached || unemploymentReached || sahmReached;
    refs.forecastSummary.classList.toggle('is-reached', reached);
    refs.forecastSummary.querySelector('strong').textContent = available
      ? (reached ? '已有条件达到' : '尚无条件达到')
      : '等待数据';
  }

  async function showForecast() {
    refs.forecastNdxThreshold.value = String(config.forecastConditions.ndxDrawdownPercent);
    refs.forecastVixThreshold.value = String(config.forecastConditions.vixLevel);
    refs.forecastUnemploymentThreshold.value = String(config.forecastConditions.unemploymentRatePercent);
    refs.forecastSahmThreshold.value = String(config.forecastConditions.sahmRulePoints);
    refs.forecastNdxThreshold.disabled = true;
    refs.forecastVixThreshold.disabled = true;
    refs.forecastUnemploymentThreshold.disabled = true;
    refs.forecastSahmThreshold.disabled = true;
    refs.forecastNdxEditButton.textContent = '编辑';
    refs.forecastVixEditButton.textContent = '编辑';
    refs.forecastUnemploymentEditButton.textContent = '编辑';
    refs.forecastSahmEditButton.textContent = '编辑';
    refs.forecastMessage.textContent = '';
    renderForecast();
    refs.forecastDialog.showModal();
    refs.forecastDialog.querySelector('.dialog-close-button').focus({ preventScroll: true });
    await Promise.all([loadCharts(['ndx', 'vix', 'unemploymentRate', 'sahmRule']), loadStockMargin()]);
    if (refs.forecastDialog.open) {
      renderForecast();
      renderMeta();
    }
  }

  function editForecastThreshold(input, button) {
    input.disabled = false;
    button.textContent = '编辑中';
    input.focus({ preventScroll: true });
    input.select();
  }

  function saveForecastConditions() {
    var ndxValue = Number(refs.forecastNdxThreshold.value);
    var vixValue = Number(refs.forecastVixThreshold.value);
    var unemploymentValue = Number(refs.forecastUnemploymentThreshold.value);
    var sahmValue = Number(refs.forecastSahmThreshold.value);
    if (!Number.isFinite(ndxValue) || ndxValue < 1 || ndxValue > 100 ||
        !Number.isFinite(vixValue) || vixValue < 1 || vixValue > 200 ||
        !Number.isFinite(unemploymentValue) || unemploymentValue < 1 || unemploymentValue > 30 ||
        !Number.isFinite(sahmValue) || sahmValue < 0.1 || sahmValue > 10) {
      refs.forecastMessage.textContent = 'NDX 回撤阈值须为 1–100%，VIX 阈值须为 1–200 点，失业率阈值须为 1–30%，萨姆规则阈值须为 0.1–10 个百分点。';
      return;
    }
    config.forecastConditions = forecastThresholdsFromInputs();
    refs.forecastNdxThreshold.value = String(config.forecastConditions.ndxDrawdownPercent);
    refs.forecastVixThreshold.value = String(config.forecastConditions.vixLevel);
    refs.forecastUnemploymentThreshold.value = String(config.forecastConditions.unemploymentRatePercent);
    refs.forecastSahmThreshold.value = String(config.forecastConditions.sahmRulePoints);
    persistConfig();
    refs.forecastNdxThreshold.disabled = true;
    refs.forecastVixThreshold.disabled = true;
    refs.forecastUnemploymentThreshold.disabled = true;
    refs.forecastSahmThreshold.disabled = true;
    refs.forecastNdxEditButton.textContent = '编辑';
    refs.forecastVixEditButton.textContent = '编辑';
    refs.forecastUnemploymentEditButton.textContent = '编辑';
    refs.forecastSahmEditButton.textContent = '编辑';
    renderForecast();
    refs.forecastMessage.textContent = '预测条件已保存到配置。';
  }

  function forecastSourceSeries(kind) {
    if (kind === 'chinaFilmMargin') return chinaFilmMarginChanges();
    var chartId = kind === 'ndx'
      ? 'ndx'
      : (kind === 'vix' ? 'vix' : (kind === 'unemployment' ? 'unemploymentRate' : 'sahmRule'));
    var source = chartById(chartId);
    return (source && Array.isArray(source.items) ? source.items : [])
      .filter(function (item) { return item && item.date && Number.isFinite(Number(item.value)); })
      .map(function (item) { return { date: item.date, value: Number(item.value) }; })
      .sort(function (left, right) { return left.date.localeCompare(right.date); });
  }

  function forecastBacktestSeries(kind, sourceItems) {
    if (kind !== 'ndx') return sourceItems;
    var runningHigh = 0;
    var runningHighDate = '';
    return sourceItems.map(function (item) {
      if (item.value > runningHigh) {
        runningHigh = item.value;
        runningHighDate = item.date;
      }
      return {
        date: item.date,
        value: runningHigh > 0 ? (runningHigh - item.value) / runningHigh * 100 : 0,
        highDate: runningHighDate,
        highValue: runningHigh
      };
    });
  }

  function forecastDataOption(kind) {
    return FORECAST_DATA_OPTIONS.find(function (option) { return option.kind === kind; });
  }

  function forecastDataThresholds() {
    return Array.from(refs.forecastDataThresholdInputs).reduce(function (thresholds, input) {
      thresholds[input.dataset.kind] = Number(input.value);
      return thresholds;
    }, {});
  }

  function forecastDataDefaults() {
    var thresholds = forecastThresholdsFromInputs();
    return {
      ndx: thresholds.ndxDrawdownPercent,
      vix: thresholds.vixLevel,
      chinaFilmMargin: chinaFilmMarginThreshold(),
      unemployment: thresholds.unemploymentRatePercent,
      sahm: thresholds.sahmRulePoints
    };
  }

  function syncForecastDataOptionState(input) {
    var option = input.closest('.forecast-data-option');
    var threshold = option.querySelector('input[name="forecastDataThreshold"]');
    threshold.disabled = !input.checked;
    option.classList.toggle('is-disabled', !input.checked);
  }

  function selectedForecastDataKinds() {
    return Array.from(refs.forecastDataOptions)
      .filter(function (input) { return input.checked; })
      .map(function (input) { return input.value; });
  }

  function showForecastData() {
    var defaults = forecastDataDefaults();
    refs.forecastDataOptions.forEach(function (input) {
      input.checked = true;
      syncForecastDataOptionState(input);
    });
    refs.forecastDataThresholdInputs.forEach(function (input) {
      input.value = String(defaults[input.dataset.kind]);
    });
    refs.forecastDataMessage.textContent = '请选择条件后执行。';
    refs.forecastDataResults.replaceChildren();
    refs.forecastDataMore.hidden = true;
    forecastDataRows = [];
    forecastDataKinds = [];
    forecastDataRenderedCount = 0;
    refs.forecastDataDialog.showModal();
    refs.forecastDataClose.focus({ preventScroll: true });
  }

  function formatForecastDataValue(kind, value) {
    var option = forecastDataOption(kind);
    return option && Number.isFinite(value)
      ? value.toLocaleString('zh-CN', {
        minimumFractionDigits: option.decimals,
        maximumFractionDigits: option.decimals
      }) + option.unit
      : '—';
  }

  function renderForecastDataResults(kinds) {
    var seriesByKind = {};
    var dates = new Set();
    var thresholds = forecastDataThresholds();
    kinds.forEach(function (kind) {
      var series = forecastBacktestSeries(kind, forecastSourceSeries(kind));
      seriesByKind[kind] = series;
      series.forEach(function (item) { dates.add(item.date); });
    });

    var indexes = {};
    var latest = {};
    kinds.forEach(function (kind) { indexes[kind] = -1; });
    var rows = Array.from(dates).sort().map(function (date) {
      kinds.forEach(function (kind) {
        var series = seriesByKind[kind];
        while (indexes[kind] + 1 < series.length && series[indexes[kind] + 1].date <= date) {
          indexes[kind] += 1;
          latest[kind] = series[indexes[kind]];
        }
      });
      return {
        date: date,
        values: kinds.reduce(function (values, kind) {
          var latestItem = latest[kind];
          values[kind] = latestItem && (kind !== 'chinaFilmMargin' || latestItem.date === date) ? latestItem.value : null;
          return values;
        }, {})
      };
    }).filter(function (row) {
      return kinds.every(function (kind) {
        return Number.isFinite(row.values[kind]) && row.values[kind] >= thresholds[kind];
      });
    }).reverse();

    refs.forecastDataResults.replaceChildren();
    if (!rows.length) {
      refs.forecastDataMessage.textContent = '暂无所有已选条件同时达到阈值的日期。';
      refs.forecastDataMore.hidden = true;
      return;
    }

    forecastDataRows = rows;
    forecastDataKinds = kinds.slice();
    forecastDataRenderedCount = 0;
    appendForecastDataResults();
  }

  function appendForecastDataResults() {
    var end = Math.min(forecastDataRenderedCount + FORECAST_DATA_PAGE_SIZE, forecastDataRows.length);
    var fragment = document.createDocumentFragment();
    forecastDataRows.slice(forecastDataRenderedCount, end).forEach(function (row) {
      var item = document.createElement('li');
      item.className = 'forecast-data-result';
      var time = document.createElement('time');
      time.dateTime = row.date;
      time.textContent = formatDate(row.date, '日度');
      var values = document.createElement('dl');
      values.className = 'forecast-data-values';
      forecastDataKinds.forEach(function (kind) {
        var option = forecastDataOption(kind);
        var value = document.createElement('div');
        value.className = 'forecast-data-value';
        var name = document.createElement('dt');
        name.textContent = option.label;
        var number = document.createElement('dd');
        number.textContent = formatForecastDataValue(kind, row.values[kind]);
        value.append(name, number);
        values.append(value);
      });
      item.append(time, values);
      fragment.append(item);
    });
    refs.forecastDataResults.append(fragment);
    forecastDataRenderedCount = end;
    refs.forecastDataMore.hidden = forecastDataRenderedCount >= forecastDataRows.length;
    refs.forecastDataMessage.textContent = '共 ' + forecastDataRows.length.toLocaleString('zh-CN') +
      ' 个日期同时满足所选条件，按时间倒序排列；已显示 ' +
      forecastDataRenderedCount.toLocaleString('zh-CN') + ' 条。';
  }

  async function runForecastData() {
    var kinds = selectedForecastDataKinds();
    if (!kinds.length) {
      refs.forecastDataMessage.textContent = '请至少勾选一个预测条件。';
      refs.forecastDataResults.replaceChildren();
      return;
    }
    var invalidThreshold = kinds.some(function (kind) {
      var input = Array.from(refs.forecastDataThresholdInputs).find(function (item) {
        return item.dataset.kind === kind;
      });
      return !input || !input.checkValidity() || !Number.isFinite(Number(input.value));
    });
    if (invalidThreshold) {
      refs.forecastDataMessage.textContent = '请为每个已选条件输入有效阈值。';
      refs.forecastDataResults.replaceChildren();
      refs.forecastDataMore.hidden = true;
      return;
    }
    refs.forecastDataRun.disabled = true;
    refs.forecastDataRun.textContent = '执行中...';
    refs.forecastDataMessage.textContent = '正在加载所选条件的数据...';
    refs.forecastDataResults.replaceChildren();
    refs.forecastDataMore.hidden = true;
    try {
      var chartIds = kinds.map(function (kind) { return forecastDataOption(kind).chartId; }).filter(Boolean);
      await Promise.all([loadCharts(chartIds), kinds.includes('chinaFilmMargin') ? loadStockMargin() : Promise.resolve()]);
      if (refs.forecastDataDialog.open) renderForecastDataResults(kinds);
    } finally {
      refs.forecastDataRun.disabled = false;
      refs.forecastDataRun.textContent = '执行';
    }
  }

  function renderForecastBacktest() {
    var kind = activeForecastBacktest;
    var thresholds = forecastThresholdsFromInputs();
    var threshold = kind === 'ndx'
      ? thresholds.ndxDrawdownPercent
      : (kind === 'vix'
        ? thresholds.vixLevel
        : (kind === 'unemployment' ? thresholds.unemploymentRatePercent : thresholds.sahmRulePoints));
    var unit = kind === 'vix' ? '点' : (kind === 'sahm' ? '个百分点' : '%');
    var frequency = kind === 'unemployment' || kind === 'sahm' ? '月度' : '日度';
    var sourceSeries = forecastSourceSeries(kind);
    var series = forecastBacktestSeries(kind, sourceSeries);
    var items = filterItems({ items: series, frequency: frequency }, refs.forecastBacktestRange.value);
    var ndxSeries = kind === 'ndx' ? sourceSeries : forecastSourceSeries('ndx');
    var sourceItems = filterItems({ items: ndxSeries, frequency: '日度' }, refs.forecastBacktestRange.value);
    if (!items.length) {
      refs.forecastBacktestMessage.textContent = '当前时间范围暂无可用数据。';
      renderEmpty(refs.forecastBacktestChart, '暂无可回测的数据');
      return;
    }

    var hits = items.filter(function (item) { return item.value >= threshold; });
    var episodes = 0;
    var previousHit = false;
    items.forEach(function (item) {
      var hit = item.value >= threshold;
      if (hit && !previousHit) episodes += 1;
      previousHit = hit;
    });
    refs.forecastBacktestMessage.textContent = RANGES[refs.forecastBacktestRange.value].label +
      ' · 阈值 ' + threshold + unit + ' · 共 ' + hits.length +
      (kind === 'unemployment' || kind === 'sahm' ? ' 个月份' : ' 个交易日') +
      '达到条件，分布在 ' + episodes + ' 个区段。';

    var width = 900;
    var height = 420;
    var box = { left: 72, top: 42, width: 728, height: 310 };
    var times = items.map(function (item) { return Date.parse(item.date + 'T00:00:00Z'); });
    var domainX = [Math.min.apply(null, times), Math.max.apply(null, times)];
    if (domainX[0] === domainX[1]) domainX[1] += 86400000;
    var domainY = extent(items.map(function (item) { return item.value; }).concat(threshold));
    var sourceDomainY = sourceItems.length ? extent(sourceItems.map(function (item) { return item.value; })) : null;
    var xFor = function (item) {
      return box.left + (Date.parse(item.date + 'T00:00:00Z') - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
    };
    var yFor = function (value) {
      return box.top + (1 - (value - domainY[0]) / (domainY[1] - domainY[0])) * box.height;
    };
    refs.forecastBacktestChart.replaceChildren();
    refs.forecastBacktestChart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    refs.forecastBacktestChart.setAttribute('aria-label', refs.forecastBacktestTitle.textContent);
    for (var index = 0; index <= 4; index += 1) {
      var ratio = index / 4;
      var y = box.top + ratio * box.height;
      refs.forecastBacktestChart.append(createSvg('line', {
        x1: box.left, y1: y, x2: box.left + box.width, y2: y, class: 'chart-grid'
      }));
      var yLabel = createSvg('text', {
        x: box.left - 10,
        y: y + 4,
        class: 'chart-label forecast-backtest-condition-axis-label',
        'text-anchor': 'end'
      });
      yLabel.textContent = axisValue(domainY[1] - ratio * (domainY[1] - domainY[0]), 2) + unit;
      refs.forecastBacktestChart.append(yLabel);
      if (sourceDomainY) {
        var sourceLabel = createSvg('text', {
          x: box.left + box.width + 10,
          y: y + 4,
          class: 'chart-label forecast-backtest-source-axis-label',
          'text-anchor': 'start'
        });
        sourceLabel.textContent = axisValue(sourceDomainY[1] - ratio * (sourceDomainY[1] - sourceDomainY[0]), 0);
        refs.forecastBacktestChart.append(sourceLabel);
      }
    }
    var conditionAxisTitle = createSvg('text', {
      x: box.left,
      y: 24,
      class: 'overall-chart-unit forecast-backtest-condition-axis-title',
      'text-anchor': 'start'
    });
    conditionAxisTitle.textContent = kind === 'ndx'
      ? 'NDX 回撤（%）'
      : (kind === 'vix'
        ? 'VIX（点）'
        : (kind === 'unemployment' ? '美国失业率（%）' : '萨姆规则（百分点）'));
    refs.forecastBacktestChart.append(conditionAxisTitle);
    if (sourceDomainY) {
      var sourceAxisTitle = createSvg('text', {
        x: box.left + box.width,
        y: 24,
        class: 'overall-chart-unit forecast-backtest-source-axis-title',
        'text-anchor': 'end'
      });
      sourceAxisTitle.textContent = 'NDX 指数（点）';
      refs.forecastBacktestChart.append(sourceAxisTitle);
    }
    refs.forecastBacktestChart.append(createSvg('line', {
      x1: box.left, y1: yFor(threshold), x2: box.left + box.width, y2: yFor(threshold),
      class: 'forecast-backtest-threshold-line'
    }));
    var thresholdLabel = createSvg('text', {
      x: box.left + 8,
      y: yFor(threshold) - 7,
      class: 'chart-label forecast-backtest-threshold-label',
      'text-anchor': 'start'
    });
    thresholdLabel.textContent = '阈值 ' + threshold + unit;
    refs.forecastBacktestChart.append(thresholdLabel);
    if (sourceItems.length) {
      refs.forecastBacktestChart.append(createSvg('path', {
        d: linePath(sourceItems, box, domainX, sourceDomainY), class: 'forecast-backtest-source-line'
      }));
    }
    refs.forecastBacktestChart.append(createSvg('path', {
      d: linePath(items, box, domainX, domainY), class: 'forecast-backtest-line'
    }));
    hits.forEach(function (item) {
      var point = createSvg('circle', {
        cx: xFor(item), cy: yFor(item.value), r: 4.5, class: 'forecast-backtest-hit'
      });
      var title = createSvg('title');
      title.textContent = formatDate(item.date, frequency) + ' · ' + item.value.toFixed(2) + unit + ' · 已达到条件';
      if (kind === 'ndx' && item.highDate && Number.isFinite(item.highValue)) {
        title.textContent += ' · 历史最高点 ' +
          Number(item.highValue).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) +
          ' 点（' + formatDate(item.highDate, '日度') + '）';
      }
      point.append(title);
      refs.forecastBacktestChart.append(point);
    });
    var selectedBacktestRange = RANGES[refs.forecastBacktestRange.value] || {};
    var longerThanThreeYears = Number(selectedBacktestRange.months) > 36 ||
      domainX[1] - domainX[0] > 3 * 365.25 * 86400000;
    if (longerThanThreeYears) {
      var firstYear = new Date(domainX[0]).getUTCFullYear();
      var lastYear = new Date(domainX[1]).getUTCFullYear();
      var visibleYears = [];
      for (var year = firstYear; year <= lastYear; year += 1) {
        var yearTimestamp = Date.UTC(year, 0, 1);
        if (yearTimestamp < domainX[0] || yearTimestamp > domainX[1]) continue;
        visibleYears.push({ year: year, timestamp: yearTimestamp });
      }
      visibleYears.filter(function (_, index) { return index % 2 === 0; }).forEach(function (entry) {
        var yearTimestamp = entry.timestamp;
        var yearX = box.left + (yearTimestamp - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        refs.forecastBacktestChart.append(createSvg('line', {
          x1: yearX, y1: box.top + box.height, x2: yearX, y2: box.top + box.height + 5,
          class: 'overall-chart-year-tick'
        }));
        var yearLabel = createSvg('text', {
          x: yearX + 3,
          y: height - 7,
          class: 'chart-label overall-chart-year-label',
          'text-anchor': 'start',
          transform: 'rotate(-90 ' + (yearX + 3) + ' ' + (height - 7) + ')'
        });
        yearLabel.textContent = entry.year + '年';
        refs.forecastBacktestChart.append(yearLabel);
      });
    } else {
      var startLabel = createSvg('text', {
        x: box.left, y: height - 28, class: 'chart-label', 'text-anchor': 'start'
      });
      startLabel.textContent = formatDate(items[0].date, '日度');
      var endLabel = createSvg('text', {
        x: box.left + box.width, y: height - 28, class: 'chart-label', 'text-anchor': 'end'
      });
      endLabel.textContent = formatDate(items.at(-1).date, '日度');
      refs.forecastBacktestChart.append(startLabel, endLabel);
    }

    var hoverGuide = createSvg('line', {
      y1: box.top, y2: box.top + box.height, stroke: '#657089',
      'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0
    });
    var conditionHoverPoint = createSvg('circle', {
      r: 5, class: 'forecast-backtest-tip-point forecast-backtest-condition-tip-point', opacity: 0
    });
    var sourceHoverPoint = sourceItems.length ? createSvg('circle', {
      r: 5, class: 'forecast-backtest-tip-point forecast-backtest-source-tip-point', opacity: 0
    }) : null;
    refs.forecastBacktestChart.append(hoverGuide, conditionHoverPoint);
    if (sourceHoverPoint) refs.forecastBacktestChart.append(sourceHoverPoint);

    var hoverOverlay = createSvg('rect', {
      x: box.left, y: box.top, width: box.width, height: box.height, fill: 'transparent'
    });
    hoverOverlay.style.cursor = 'crosshair';
    function showForecastBacktestTip(event) {
      var rect = refs.forecastBacktestChart.getBoundingClientRect();
      var localX = (event.clientX - rect.left) / rect.width * width;
      var positionRatio = Math.max(0, Math.min(1, (localX - box.left) / box.width));
      var targetTime = domainX[0] + positionRatio * (domainX[1] - domainX[0]);
      var conditionItem = nearestItem(items, targetTime);
      var conditionTime = Date.parse(conditionItem.date + 'T00:00:00Z');
      var conditionX = box.left + (conditionTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
      var conditionY = yFor(conditionItem.value);
      hoverGuide.setAttribute('x1', conditionX);
      hoverGuide.setAttribute('x2', conditionX);
      hoverGuide.setAttribute('opacity', '0.6');
      conditionHoverPoint.setAttribute('cx', conditionX);
      conditionHoverPoint.setAttribute('cy', conditionY);
      conditionHoverPoint.setAttribute('opacity', '1');

      var sourceItem = sourceItems.length ? nearestItem(sourceItems, targetTime) : null;
      if (sourceHoverPoint && sourceItem) {
        var sourceTime = Date.parse(sourceItem.date + 'T00:00:00Z');
        var sourceX = box.left + (sourceTime - domainX[0]) / (domainX[1] - domainX[0]) * box.width;
        var sourceY = box.top + (1 - (sourceItem.value - sourceDomainY[0]) / (sourceDomainY[1] - sourceDomainY[0])) * box.height;
        sourceHoverPoint.setAttribute('cx', sourceX);
        sourceHoverPoint.setAttribute('cy', sourceY);
        sourceHoverPoint.setAttribute('opacity', '1');
      }

      var tip = ensureTooltip(refs.forecastBacktestChart);
      tip.style.whiteSpace = 'pre-line';
      tip.textContent = formatDate(conditionItem.date, frequency) +
        (kind === 'ndx'
          ? '\n回撤：' + conditionItem.value.toFixed(2) + '%' +
            '\n历史最高点日期：' + formatDate(conditionItem.highDate, '日度') +
            '\n历史最高点：' + Number(conditionItem.highValue).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 点'
          : (kind === 'vix'
            ? '\nVIX：' + conditionItem.value.toFixed(2) + ' 点'
            : (kind === 'unemployment'
              ? '\n失业率：' + conditionItem.value.toFixed(2) + '%'
              : '\n萨姆规则：' + conditionItem.value.toFixed(2) + ' 个百分点'))) +
        (sourceItem ? '\nNDX：' + Number(sourceItem.value).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 点' : '');
      if (conditionItem.value >= threshold) tip.textContent += '\n已达到条件';
      tip.style.left = Math.min(window.innerWidth - 12, event.clientX + 12) + 'px';
      tip.style.top = Math.max(12, event.clientY - 70) + 'px';
      tip.hidden = false;
    }
    hoverOverlay.addEventListener('pointermove', showForecastBacktestTip);
    hoverOverlay.addEventListener('pointerdown', showForecastBacktestTip);
    hoverOverlay.addEventListener('pointerleave', function () {
      hoverGuide.setAttribute('opacity', '0');
      conditionHoverPoint.setAttribute('opacity', '0');
      if (sourceHoverPoint) sourceHoverPoint.setAttribute('opacity', '0');
      if (tooltip) tooltip.hidden = true;
    });
    refs.forecastBacktestChart.append(hoverOverlay);
  }

  async function showForecastBacktest(kind) {
    activeForecastBacktest = kind;
    refs.forecastBacktestLineLabel.textContent = kind === 'ndx'
      ? '回撤比例'
      : (kind === 'vix' ? 'VIX 点位' : (kind === 'unemployment' ? '美国失业率' : '萨姆规则'));
    refs.forecastBacktestSourceKey.hidden = false;
    refs.forecastBacktestSourceLabel.hidden = false;
    refs.forecastBacktestTitle.textContent = kind === 'ndx'
      ? 'NDX 历史回撤条件回测'
      : (kind === 'vix'
        ? 'VIX 点位条件回测'
        : (kind === 'unemployment' ? '美国失业率条件回测' : '萨姆规则条件回测'));
    refs.forecastBacktestMessage.textContent = '正在加载回测数据...';
    refs.forecastBacktestDialog.showModal();
    refs.forecastBacktestClose.focus({ preventScroll: true });
    await loadCharts(kind === 'ndx' ? ['ndx'] : [
      kind === 'vix' ? 'vix' : (kind === 'unemployment' ? 'unemploymentRate' : 'sahmRule'),
      'ndx'
    ]);
    if (refs.forecastBacktestDialog.open) {
      renderForecastBacktest();
      renderMeta();
    }
  }

  async function loadData(fresh, button) {
    var control = button || refs.refresh;
    control.disabled = true;
    if (!data) refs.meta.textContent = '正在加载宏观、资产与汇率数据...';
    try {
      var url = 'data/outlook.json?v=' + Date.now();
      var response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      var payload = await response.json();
      if (!payload || !Array.isArray(payload.charts)) throw new Error('数据格式无效');
      chartLoadPromises.clear();
      if (fresh && !stockMarginRequest) stockMarginState = null;
      var splitPayload = payload.charts.some(function (chart) { return !Array.isArray(chart.items); });
      data = splitPayload
        ? Object.assign({}, payload, { chartCatalog: payload.charts, charts: [] })
        : payload;
      await loadCharts(activeChartIds());
      if (refs.forecastDialog.open) await loadCharts(['ndx', 'vix', 'unemploymentRate', 'sahmRule']);
      if (refs.forecastBacktestDialog.open && activeForecastBacktest) {
        await loadCharts(activeForecastBacktest === 'ndx'
          ? ['ndx']
          : [activeForecastBacktest === 'vix'
            ? 'vix'
            : (activeForecastBacktest === 'unemployment' ? 'unemploymentRate' : 'sahmRule'), 'ndx']);
      }
      renderAll();
      if (refs.forecastDialog.open) renderForecast();
      if (refs.forecastBacktestDialog.open) renderForecastBacktest();
    } catch (error) {
      refs.meta.textContent = data
        ? '刷新失败，继续显示上一次成功加载的数据。'
        : '数据加载失败，请稍后刷新页面。';
      if (!data) {
        refs.grid.replaceChildren(createElement('p', 'fatal-message', '无法读取已发布的数据：' + error.message));
      }
    } finally {
      control.disabled = false;
    }
  }

  function exportConfig() {
    var payload = {
      exportedAt: new Date().toISOString(),
      overallSituation: config
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'daily-review-config.json';
    anchor.click();
    URL.revokeObjectURL(url);
    refs.configMessage.textContent = '配置已导出。';
  }

  async function importConfig(file) {
    try {
      config = sanitizeConfig(JSON.parse(await file.text()));
      persistConfig();
      syncGroups();
      refs.columns.value = String(config.chartsPerRow);
      await loadCharts(activeChartIds());
      renderConfigList();
      renderAll();
      refs.configMessage.textContent = '配置已导入。';
    } catch (error) {
      refs.configMessage.textContent = '配置文件无效，请选择此前导出的 JSON 文件。';
    } finally {
      refs.configFile.value = '';
    }
  }

  function exportDisplayConfig() {
    var payload = {
      version: 2,
      displayControls: {
        chartLineWidth: normalizeLineWidth(refs.lineWidth.value),
        quarterPointSize: normalizeQuarterPointSize(refs.quarterPointSize.value)
      }
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'daily-review-display-config.json';
    anchor.click();
    URL.revokeObjectURL(url);
    refs.displayMessage.textContent = '显示设置已导出。';
  }

  async function importDisplayConfig(file) {
    try {
      var parsed = JSON.parse(await file.text());
      var source = parsed && parsed.displayControls || parsed;
      var width = Number(source && source.chartLineWidth);
      var pointSize = source && source.quarterPointSize === undefined
        ? normalizeQuarterPointSize(refs.quarterPointSize.value)
        : Number(source && source.quarterPointSize);
      if (!Number.isFinite(width) || width < 1 || width > 6 || width * 2 % 1 !== 0) {
        throw new Error('invalid line width');
      }
      if (!Number.isFinite(pointSize) || pointSize < 2 || pointSize > 10 || pointSize * 2 % 1 !== 0) {
        throw new Error('invalid quarter point size');
      }
      applyLineWidth(width, false);
      applyQuarterPointSize(pointSize, false);
      localStorage.setItem(LINE_WIDTH_STORAGE_KEY, String(width));
      localStorage.setItem(QUARTER_POINT_SIZE_STORAGE_KEY, String(pointSize));
      persistSharedConfig();
      refs.displayMessage.textContent = '已上传显示设置：图表线条 ' + width + ' px，季度点 ' + pointSize + ' px。';
    } catch (error) {
      refs.displayMessage.textContent = '显示设置文件无效：线条粗细须为 1–6，季度点须为 2–10，步进均为 0.5。';
    } finally {
      refs.displayFile.value = '';
    }
  }

  var MARKET_GROUPS = [
    { id: 'indices', label: '国际市场' },
    { id: 'commodities', label: '大宗商品' },
    { id: 'bonds', label: '债券市场' },
    { id: 'forex', label: '外汇市场' }
  ];

  var MARKET_SESSIONS = [
    { label: 'A股', zone: 'Asia/Shanghai', periods: [['09:30', '11:30'], ['13:00', '15:00']] },
    { label: '港股', zone: 'Asia/Hong_Kong', periods: [['09:30', '12:00'], ['13:00', '16:00']] },
    { label: '日股', zone: 'Asia/Tokyo', periods: [['09:00', '11:30'], ['12:30', '15:30']] },
    { label: '韩股', zone: 'Asia/Seoul', periods: [['09:00', '15:30']] },
    { label: '欧股', zone: 'Europe/Paris', periods: [['09:00', '17:30']] },
    { label: '美股', zone: 'America/New_York', periods: [['09:30', '16:00']] },
    { label: '加拿大', zone: 'America/Toronto', periods: [['09:30', '16:00']] }
  ];

  function marketDateParts(date, timeZone) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(date).reduce(function (result, part) {
      if (part.type !== 'literal') result[part.type] = Number(part.value);
      return result;
    }, {});
    return parts;
  }

  function zonedMarketTime(dateParts, timeText, timeZone) {
    var split = timeText.split(':').map(Number);
    var target = Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day, split[0], split[1], 0);
    var guess = target;
    for (var pass = 0; pass < 3; pass += 1) {
      var observed = marketDateParts(new Date(guess), timeZone);
      var observedUtc = Date.UTC(observed.year, observed.month - 1, observed.day, observed.hour, observed.minute, observed.second);
      guess += target - observedUtc;
    }
    return new Date(guess);
  }

  function shanghaiMinuteForSession(now, session, timeText) {
    var localDate = marketDateParts(now, session.zone);
    var shanghai = marketDateParts(zonedMarketTime(localDate, timeText, session.zone), 'Asia/Shanghai');
    return shanghai.hour * 60 + shanghai.minute;
  }

  function appendSessionSegment(track, startMinute, endMinute) {
    function segment(start, end) {
      var element = document.createElement('span');
      element.className = 'market-session-segment';
      element.style.left = (start / 1440 * 100) + '%';
      element.style.width = ((end - start) / 1440 * 100) + '%';
      track.append(element);
    }
    if (endMinute > startMinute) segment(startMinute, endMinute);
    else {
      segment(startMinute, 1440);
      segment(0, endMinute);
    }
  }

  function renderMarketSessions() {
    var now = new Date();
    var shanghaiNow = marketDateParts(now, 'Asia/Shanghai');
    var currentMinute = shanghaiNow.hour * 60 + shanghaiNow.minute;
    refs.marketSessionTimeline.replaceChildren();

    var clock = document.createElement('div');
    clock.className = 'market-session-clock';
    clock.style.left = (currentMinute / 1440 * 100) + '%';
    var clockLabel = document.createElement('strong');
    clockLabel.textContent = String(shanghaiNow.hour).padStart(2, '0') + ':' + String(shanghaiNow.minute).padStart(2, '0');
    clock.append(clockLabel);
    refs.marketSessionTimeline.append(clock);

    MARKET_SESSIONS.forEach(function (session) {
      var row = document.createElement('div');
      row.className = 'market-session-row';
      var label = document.createElement('span');
      label.className = 'market-session-label';
      label.textContent = session.label;
      var track = document.createElement('div');
      track.className = 'market-session-track';
      session.periods.forEach(function (period) {
        appendSessionSegment(
          track,
          shanghaiMinuteForSession(now, session, period[0]),
          shanghaiMinuteForSession(now, session, period[1])
        );
      });
      var marker = document.createElement('span');
      marker.className = 'market-session-now';
      marker.style.left = (currentMinute / 1440 * 100) + '%';
      track.append(marker);
      row.append(label, track);
      refs.marketSessionTimeline.append(row);
    });

    var axis = document.createElement('div');
    axis.className = 'market-session-axis';
    ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'].forEach(function (labelText, index) {
      var label = document.createElement('span');
      label.textContent = labelText;
      label.style.left = (index / 6 * 100) + '%';
      axis.append(label);
    });
    refs.marketSessionTimeline.append(axis);
  }

  function marketNumber(item) {
    if (!Number.isFinite(Number(item.price))) return '--';
    return Number(item.price).toLocaleString('zh-CN', {
      minimumFractionDigits: Number(item.decimals) || 0,
      maximumFractionDigits: Number(item.decimals) || 0
    }) + (item.unit || '');
  }

  function marketTimeLabel(value) {
    if (!value) return '';
    var date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(date).replace('/', '-');
  }

  function createMarketSparkline(item, direction) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'market-sparkline');
    svg.setAttribute('viewBox', '0 0 120 38');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', item.name + '当日走势');
    var points = (item.points || []).filter(function (point) {
      return Array.isArray(point) && Number.isFinite(Number(point[1]));
    });
    if (points.length < 2) return svg;
    var values = points.map(function (point) { return Number(point[1]); });
    var low = Math.min.apply(null, values);
    var high = Math.max.apply(null, values);
    var spread = high - low || Math.max(Math.abs(high) * 0.01, 1);
    var coords = values.map(function (value, index) {
      return [index / (values.length - 1) * 120, 35 - (value - low) / spread * 31];
    });
    var baseline = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    baseline.setAttribute('x1', '0');
    baseline.setAttribute('x2', '120');
    baseline.setAttribute('y1', '35');
    baseline.setAttribute('y2', '35');
    baseline.setAttribute('class', 'market-sparkline-baseline');
    var area = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    area.setAttribute('points', '0,38 ' + coords.map(function (point) { return point.join(','); }).join(' ') + ' 120,38');
    area.setAttribute('class', 'market-sparkline-area ' + direction);
    var line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', coords.map(function (point) { return point.join(','); }).join(' '));
    line.setAttribute('class', 'market-sparkline-line ' + direction);
    svg.append(baseline, area, line);
    return svg;
  }

  function createMarketCard(item) {
    var change = Number(item.changePercent);
    var direction = Number.isFinite(change) && change > 0 ? 'up' : Number.isFinite(change) && change < 0 ? 'down' : 'flat';
    var card = document.createElement('article');
    card.className = 'market-card is-' + direction + (item.stale ? ' is-stale' : '');
    var title = document.createElement('div');
    title.className = 'market-card-title';
    var name = document.createElement('strong');
    name.textContent = (item.flag ? item.flag + ' ' : '') + item.name;
    var state = document.createElement('span');
    state.textContent = item.stale ? '缓存' : item.marketOpen ? '交易中' : '休市';
    title.append(name, state);
    var changeNode = document.createElement('div');
    changeNode.className = 'market-change ' + direction;
    changeNode.textContent = Number.isFinite(change) ? (change > 0 ? '+' : '') + change.toFixed(2) + '%' : '--';
    var price = document.createElement('div');
    price.className = 'market-price ' + direction;
    price.textContent = marketNumber(item);
    var time = document.createElement('div');
    time.className = 'market-quote-time';
    time.textContent = item.error && !item.price ? '暂时无法获取' : marketTimeLabel(item.quoteTime);
    card.append(title, changeNode, createMarketSparkline(item, direction), price, time);
    return card;
  }

  function renderMarketOverview(payload) {
    var instruments = Array.isArray(payload && payload.instruments) ? payload.instruments : [];
    refs.marketOverviewGroups.replaceChildren();
    MARKET_GROUPS.forEach(function (group) {
      var items = instruments.filter(function (item) { return item.category === group.id; });
      if (!items.length) return;
      var section = document.createElement('section');
      section.className = 'market-group';
      var heading = document.createElement('div');
      heading.className = 'market-group-heading';
      var title = document.createElement('h3');
      title.textContent = group.label;
      heading.append(title);
      var grid = document.createElement('div');
      grid.className = 'market-card-grid';
      items.forEach(function (item) { grid.append(createMarketCard(item)); });
      section.append(heading, grid);
      refs.marketOverviewGroups.append(section);
    });
    var failed = instruments.filter(function (item) { return item.stale || item.price === null; }).length;
    var status = '更新于 ' + marketTimeLabel(payload.generatedAt);
    if (payload.cached) status += ' · 共享缓存';
    if (failed) status += ' · ' + failed + ' 项使用缓存或暂不可用';
    refs.marketOverviewStatus.textContent = status;
  }

  function readMarketCache() {
    try {
      var cached = JSON.parse(localStorage.getItem(MARKET_CACHE_KEY) || 'null');
      return cached && Array.isArray(cached.instruments) ? cached : null;
    } catch (error) {
      return null;
    }
  }

  function saveMarketCache(payload) {
    try { localStorage.setItem(MARKET_CACHE_KEY, JSON.stringify(payload)); } catch (error) { /* storage may be unavailable */ }
  }

  function applyMarketColumns(value, persist) {
    var columns = ['2', '3', '4'].includes(String(value)) ? String(value) : '4';
    refs.marketOverviewColumns.value = columns;
    refs.marketOverviewDialog.dataset.columns = columns;
    if (persist !== false) {
      try { localStorage.setItem(MARKET_COLUMNS_KEY, columns); } catch (error) { /* storage may be unavailable */ }
    }
  }

  async function fetchMarketOverview() {
    if (marketRequestController) marketRequestController.abort();
    marketRequestController = new AbortController();
    var controller = marketRequestController;
    var timeout = window.setTimeout(function () { controller.abort(); }, 22000);
    refs.marketOverviewRefresh.disabled = true;
    refs.marketOverviewStatus.textContent = '正在获取最新行情...';
    try {
      var response = await fetch(MARKET_API_URL, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      var payload = await response.json();
      if (!Array.isArray(payload.instruments)) throw new Error('行情格式无效');
      saveMarketCache(payload);
      renderMarketOverview(payload);
    } catch (error) {
      var cached = readMarketCache();
      if (cached) {
        renderMarketOverview(cached);
        refs.marketOverviewStatus.textContent = '联网刷新失败，显示上次缓存 · ' + marketTimeLabel(cached.generatedAt);
      } else {
        refs.marketOverviewStatus.textContent = '行情暂时无法获取，请稍后刷新。';
      }
    } finally {
      window.clearTimeout(timeout);
      if (marketRequestController === controller) marketRequestController = null;
      refs.marketOverviewRefresh.disabled = false;
    }
  }

  function startMarketRefresh() {
    window.clearInterval(marketRefreshTimer);
    marketRefreshTimer = window.setInterval(function () {
      if (refs.marketOverviewDialog.open && document.visibilityState === 'visible') fetchMarketOverview();
    }, MARKET_REFRESH_INTERVAL);
  }

  function stopMarketRefresh() {
    window.clearInterval(marketRefreshTimer);
    marketRefreshTimer = null;
    if (marketRequestController) marketRequestController.abort();
    marketRequestController = null;
  }

  function showMarketOverview() {
    var cached = readMarketCache();
    renderMarketSessions();
    if (cached) renderMarketOverview(cached);
    refs.marketOverviewDialog.showModal();
    refs.marketOverviewClose.focus({ preventScroll: true });
    fetchMarketOverview();
    startMarketRefresh();
  }

  function bindEvents() {
    refs.range.addEventListener('change', renderAll);
    refs.columns.addEventListener('change', function () {
      config.chartsPerRow = Number(refs.columns.value);
      persistConfig();
      renderCards();
    });
    refs.group.addEventListener('change', async function () {
      config.selectedGroupId = refs.group.value;
      persistConfig();
      refs.group.disabled = true;
      refs.meta.textContent = '正在加载当前分组数据...';
      await loadCharts(activeChartIds());
      refs.group.disabled = false;
      renderAll();
    });
    refs.refresh.addEventListener('click', function () { loadData(true); });
    refs.viewToggle.addEventListener('click', function () {
      viewMode = viewMode === 'charts' ? 'table' : 'charts';
      syncView();
    });
    refs.manageButton.addEventListener('click', function () {
      renderConfigList();
      refs.configMessage.textContent = '';
      refs.configDialog.showModal();
    });
    refs.compareButton.addEventListener('click', showCompare);
    refs.marketOverviewButton.addEventListener('click', showMarketOverview);
    refs.marketOverviewColumns.addEventListener('change', function () {
      applyMarketColumns(refs.marketOverviewColumns.value);
    });
    refs.marketOverviewRefresh.addEventListener('click', fetchMarketOverview);
    refs.marketOverviewClose.addEventListener('click', function () { refs.marketOverviewDialog.close(); });
    refs.marketOverviewDialog.addEventListener('close', stopMarketRefresh);
    refs.marketOverviewDialog.addEventListener('click', function (event) {
      if (event.target === refs.marketOverviewDialog) refs.marketOverviewDialog.close();
    });
    document.addEventListener('visibilitychange', function () {
      if (!refs.marketOverviewDialog.open) return;
      if (document.visibilityState === 'visible') {
        renderMarketSessions();
        fetchMarketOverview();
        startMarketRefresh();
      } else {
        stopMarketRefresh();
      }
    });
    refs.offlineDataButton.addEventListener('click', function () { showOfflineData(); });
    refs.offlineDataDownloadButton.addEventListener('click', downloadAllOfflineData);
    refs.forecastButton.addEventListener('click', showForecast);
    refs.forecastNdxThreshold.addEventListener('input', renderForecast);
    refs.forecastVixThreshold.addEventListener('input', renderForecast);
    refs.forecastUnemploymentThreshold.addEventListener('input', renderForecast);
    refs.forecastSahmThreshold.addEventListener('input', renderForecast);
    refs.forecastNdxEditButton.addEventListener('click', function () {
      editForecastThreshold(refs.forecastNdxThreshold, refs.forecastNdxEditButton);
    });
    refs.forecastVixEditButton.addEventListener('click', function () {
      editForecastThreshold(refs.forecastVixThreshold, refs.forecastVixEditButton);
    });
    refs.forecastUnemploymentEditButton.addEventListener('click', function () {
      editForecastThreshold(refs.forecastUnemploymentThreshold, refs.forecastUnemploymentEditButton);
    });
    refs.forecastSahmEditButton.addEventListener('click', function () {
      editForecastThreshold(refs.forecastSahmThreshold, refs.forecastSahmEditButton);
    });
    refs.forecastNdxBacktestButton.addEventListener('click', function () { showForecastBacktest('ndx'); });
    refs.forecastVixBacktestButton.addEventListener('click', function () { showForecastBacktest('vix'); });
    refs.forecastUnemploymentBacktestButton.addEventListener('click', function () { showForecastBacktest('unemployment'); });
    refs.forecastSahmBacktestButton.addEventListener('click', function () { showForecastBacktest('sahm'); });
    refs.forecastDataButton.addEventListener('click', showForecastData);
    refs.forecastDataRun.addEventListener('click', runForecastData);
    refs.forecastDataMore.addEventListener('click', appendForecastDataResults);
    refs.forecastDataOptions.forEach(function (input) {
      input.addEventListener('change', function () { syncForecastDataOptionState(input); });
    });
    document.querySelectorAll('.forecast-help').forEach(function (help) {
      var button = help.querySelector('.overall-detail-help-button');
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        var open = !help.classList.contains('is-open');
        document.querySelectorAll('.forecast-help.is-open').forEach(function (item) {
          item.classList.remove('is-open');
          item.querySelector('.overall-detail-help-button').setAttribute('aria-expanded', 'false');
        });
        help.classList.toggle('is-open', open);
        button.setAttribute('aria-expanded', String(open));
        if (!open) button.blur();
      });
    });
    document.addEventListener('click', function () {
      document.querySelectorAll('.forecast-help.is-open').forEach(function (help) {
        help.classList.remove('is-open');
        help.querySelector('.overall-detail-help-button').setAttribute('aria-expanded', 'false');
      });
    });
    refs.forecastBacktestRange.addEventListener('change', renderForecastBacktest);
    document.querySelector('#forecastSaveButton').addEventListener('click', saveForecastConditions);
    refs.displayButton.addEventListener('click', function () {
      refs.displayMessage.textContent = '';
      refs.displayDialog.showModal();
      refs.lineWidth.focus({ preventScroll: true });
    });
    refs.lineWidth.addEventListener('input', function () { applyLineWidth(refs.lineWidth.value); });
    refs.quarterPointSize.addEventListener('input', function () { applyQuarterPointSize(refs.quarterPointSize.value); });
    document.querySelector('#displayControlsResetButton').addEventListener('click', function () {
      applyLineWidth(DEFAULT_LINE_WIDTH, false);
      applyQuarterPointSize(DEFAULT_QUARTER_POINT_SIZE, false);
      localStorage.setItem(LINE_WIDTH_STORAGE_KEY, String(DEFAULT_LINE_WIDTH));
      localStorage.setItem(QUARTER_POINT_SIZE_STORAGE_KEY, String(DEFAULT_QUARTER_POINT_SIZE));
      persistSharedConfig();
      refs.displayMessage.textContent = '已恢复迁移后的默认显示设置。';
    });
    document.querySelector('#displayControlsImportButton').addEventListener('click', function () {
      refs.displayFile.click();
    });
    refs.displayFile.addEventListener('change', function () {
      if (refs.displayFile.files[0]) importDisplayConfig(refs.displayFile.files[0]);
    });
    document.querySelector('#displayControlsExportButton').addEventListener('click', exportDisplayConfig);
    refs.groupsButton.addEventListener('click', function () {
      renderGroups();
      refs.groupsMessage.textContent = '';
      refs.groupsDialog.showModal();
    });
    document.querySelector('#overallOpenGroupOrderButton').addEventListener('click', function () {
      renderGroupOrderList();
      refs.groupOrderDialog.showModal();
    });
    document.querySelector('#overallCompareRunButton').addEventListener('click', renderComparison);
    refs.compareRange.addEventListener('change', renderComparison);
    refs.detailRange.addEventListener('change', renderDetail);
    refs.ngaPeriod.addEventListener('change', renderDetail);
    refs.economicCalendarFilters.forEach(function (input) {
      input.addEventListener('change', function () {
        config.economicCalendarTypes = refs.economicCalendarFilters.filter(function (option) {
          return option.checked;
        }).map(function (option) { return option.value; });
        persistConfig();
        renderCards();
        renderTable();
        renderDetail();
      });
    });
    refs.shareholderSortButton.addEventListener('click', function () { toggleShareholderSort('count'); });
    document.querySelector('#aSharePeRefreshButton').addEventListener('click', function () { refreshASharePe(true); });
    refs.shareholderChangeSortButton.addEventListener('click', function () { toggleShareholderSort('change'); });
    refs.shareholderMarketCapSortButton.addEventListener('click', function () { toggleShareholderSort('marketCap'); });
    refs.shareholderTableQuarter.addEventListener('change', function () {
      activeShareholderTableQuarterDate = refs.shareholderTableQuarter.value;
      renderDetail();
    });
    refs.shareholderTablePreviousQuarter.addEventListener('click', function () { moveShareholderTableQuarter(-1); });
    refs.shareholderTableNextQuarter.addEventListener('click', function () { moveShareholderTableQuarter(1); });
    refs.wideEtfQuarter.addEventListener('change', function () {
      activeWideEtfQuarterDate = refs.wideEtfQuarter.value;
      renderDetail();
    });
    refs.wideEtfPreviousQuarter.addEventListener('click', function () { moveWideEtfQuarter(-1); });
    refs.wideEtfNextQuarter.addEventListener('click', function () { moveWideEtfQuarter(1); });
    refs.wideEtfCurveButton.addEventListener('click', showWideEtfCurve);
    refs.wideEtfCurveSeries.addEventListener('change', renderWideEtfCurve);
    refs.wideEtfCurveRange.addEventListener('change', renderWideEtfCurve);
    refs.shareholderBarChartsButton.addEventListener('click', showShareholderBarCharts);
    refs.shareholderBarsSort.addEventListener('change', renderShareholderBarCharts);
    refs.shareholderBarsColumns.addEventListener('change', renderShareholderBarCharts);
    refs.shareholderHoldersButton.addEventListener('click', function () {
      shareholderHistoryMode = 'holders'; renderShareholderHistory();
    });
    refs.shareholderMarginButton.addEventListener('click', function () {
      shareholderHistoryMode = 'margin'; renderShareholderHistory();
    });
    refs.shareholderMarginDailyMore.addEventListener('click', function () {
      shareholderMarginVisibleRows += 30;
      renderShareholderHistory();
    });
    refs.shareholderRange.addEventListener('change', function () {
      renderShareholderHistory();
    });
    refs.industryHistoryRange.addEventListener('change', renderIndustryHistory);
    refs.peHistoryRange.addEventListener('change', renderPeHistory);
    refs.pePercentileYears.addEventListener('change', renderPeHistory);
    document.querySelector('#overallAddGroupButton').addEventListener('click', addGroup);
    refs.newGroupName.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') addGroup();
    });
    document.querySelector('#overallImportConfigButton').addEventListener('click', function () {
      refs.configFile.click();
    });
    refs.configFile.addEventListener('change', function () {
      if (refs.configFile.files[0]) importConfig(refs.configFile.files[0]);
    });
    document.querySelector('#overallExportConfigButton').addEventListener('click', exportConfig);
    document.querySelector('#overallResetConfigButton').addEventListener('click', async function () {
      if (!window.confirm('恢复默认图表、顺序和分组设置？')) return;
      config = sanitizeConfig(clone(DEFAULT_CONFIG));
      persistConfig();
      syncGroups();
      refs.columns.value = String(config.chartsPerRow);
      await loadCharts(activeChartIds());
      renderConfigList();
      renderAll();
      refs.configMessage.textContent = '已恢复默认配置。';
    });
    document.querySelectorAll('[data-close]').forEach(function (button) {
      button.addEventListener('click', function () {
        document.querySelector('#' + button.dataset.close).close();
      });
    });
    document.getElementById('filmFinancingViewButton').addEventListener('click', function () {
      filmFinancingView = filmFinancingView === 'percentiles' ? 'changes' : 'percentiles';
      filmFinancingSortKey = filmFinancingView === 'percentiles' ? 'rank3' : 'change1';
      filmFinancingSortDirection = 'descending';
      renderDetail();
    });
    document.getElementById('filmFinancingOrientationButton').addEventListener('click', function () {
      refs.detailDialog.classList.toggle('film-financing-landscape');
      renderDetail();
    });
    refs.detailDialog.addEventListener('close', function () {
      refs.detailDialog.classList.remove('film-financing-landscape');
    });
    refs.detailDialog.addEventListener('click', function (event) {
      if (event.target === refs.detailDialog) refs.detailDialog.close();
    });
    refs.shareholderDialog.addEventListener('click', function (event) {
      if (event.target === refs.shareholderDialog) refs.shareholderDialog.close();
    });
    refs.industryHistoryDialog.addEventListener('click', function (event) {
      if (event.target === refs.industryHistoryDialog) refs.industryHistoryDialog.close();
    });
    refs.peHistoryDialog.addEventListener('click', function (event) {
      if (event.target === refs.peHistoryDialog) refs.peHistoryDialog.close();
    });
    refs.peHistoryDialog.addEventListener('close', function () {
      peHistoryRequestId += 1;
      if (peHistoryController) peHistoryController.abort();
      peHistoryController = null;
      peHistoryLoading = false;
    });
    refs.shareholderBarsDialog.addEventListener('click', function (event) {
      if (event.target === refs.shareholderBarsDialog) refs.shareholderBarsDialog.close();
    });
    refs.wideEtfCurveDialog.addEventListener('click', function (event) {
      if (event.target === refs.wideEtfCurveDialog) refs.wideEtfCurveDialog.close();
    });
    refs.forecastDialog.addEventListener('click', function (event) {
      if (event.target === refs.forecastDialog) refs.forecastDialog.close();
    });
    refs.offlineDataDialog.addEventListener('click', function (event) {
      if (event.target === refs.offlineDataDialog) refs.offlineDataDialog.close();
    });
    refs.forecastBacktestDialog.addEventListener('click', function (event) {
      if (event.target === refs.forecastBacktestDialog) refs.forecastBacktestDialog.close();
    });
    refs.forecastDataDialog.addEventListener('click', function (event) {
      if (event.target === refs.forecastDataDialog) refs.forecastDataDialog.close();
    });
  }

  function applyRuntimeCapabilities() {
    var isLocalRuntime = ['127.0.0.1', 'localhost', '::1'].includes(window.location.hostname);
    [refs.displayButton, refs.groupsButton, refs.manageButton].forEach(function (button) {
      button.hidden = !isLocalRuntime;
    });
  }

  function initialize() {
    applyRuntimeCapabilities();
    applyMarketColumns(localStorage.getItem(MARKET_COLUMNS_KEY), false);
    applyLineWidth(localStorage.getItem(LINE_WIDTH_STORAGE_KEY), false);
    applyQuarterPointSize(localStorage.getItem(QUARTER_POINT_SIZE_STORAGE_KEY), false);
    syncGroups();
    refs.columns.value = String(config.chartsPerRow);
    populateRangeSelect(refs.compareRange, refs.range.value);
    populateRangeSelect(refs.detailRange, refs.range.value);
    populateRangeSelect(refs.wideEtfCurveRange, 'year5');
    populateRangeSelect(refs.forecastBacktestRange, 'year5');
    populateRangeSelect(refs.industryHistoryRange, 'year1');
    populateRangeSelect(refs.peHistoryRange, 'year1');
    refs.shareholderRange.replaceChildren();
    Object.keys(RANGES).filter(function (key) { return key.indexOf('year') === 0; }).forEach(function (key) {
      refs.shareholderRange.append(new Option(RANGES[key].label, key));
    });
    refs.shareholderRange.value = 'year5';
    bindEvents();
    var refreshVisiblePe = function () {
      if (document.visibilityState !== 'hidden' && data &&
          (activeChartIds().includes('aSharePe') || (refs.detailDialog.open && activeDetailId === 'aSharePe'))) {
        refreshASharePe(false);
      }
    };
    setInterval(refreshVisiblePe, 60000);
    document.addEventListener('visibilitychange', refreshVisiblePe);
    syncView();
    loadData(false);
    syncSharedLocalConfig();
    checkMobileAppUpdateOnLaunch().then(function () {
      checkOfflineDataUpdateOnLaunch();
    });
  }

  initialize();
}());
