'use strict';
const rules=require('./data/industry-etf-rules.json').rules;
// Exact labels or explicit equivalent sector names only; split industries get their own tight rules.
const equivalents={'钢铁':'钢铁行业','电力':'电力行业','物流':'物流行业','贸易':'贸易行业','煤炭开采加工':'煤炭行业','旅游及酒店':'旅游酒店','化学纤维':'化纤行业','公路铁路运输':'铁路公路','港口航运':'航运港口','元件':'电子元件','机场航运':'航空机场','房地产':'房地产开发'};
const individual={
 '影视院线':['影视','影视'],
 '白酒':['白酒','白酒'],
 '白色家电':['白色家电|白电','白色家电|白电'],
 '黑色家电':['黑色家电|黑电','黑色家电|黑电'],
 '家居用品':['家居','家居'],
 '厨卫电器':['厨卫','厨卫'],
 '小家电':['小家电','小家电'],
 '汽车服务及其他':['汽车服务','汽车服务'],
 '农化制品':['农化','农化'],
 '环境治理':['环境治理','环境治理'],
 '环保设备':['环保设备','环保设备'],
 '轨交设备':['轨道交通|轨交','轨道交通|轨交'],
 '军工装备':['军工装备','军工装备'],
 '军工电子':['军工电子','军工电子'],
 '食品加工制造':['食品加工','食品加工'],
 '饮料制造':['饮料','饮料'],
 '油气开采及服务':['油气开采|油服','油气开采|油服'],
 '石油加工贸易':['石油加工|石化','石油加工|石化'],
 '互联网电商':['电子商务|电商','电子商务|电商'],
 'IT服务':['IT服务','IT服务'],
 '建筑材料':['建材','建材'],
 '建筑装饰':['建筑装饰','建筑装饰'],
 '零售':['零售','零售'],
 '养殖业':['养殖','养殖'],
 '种植业与林业':['种植|林业','种植|林业'],
 '造纸':['造纸','造纸'],
 '包装印刷':['包装印刷','包装印刷'],
 '自动化设备':['自动化设备','自动化设备'],
 '工业金属':['工业金属','工业金属'],
 '金属新材料':['金属新材料','金属新材料']
};
function ruleFor(board){
 const override=individual[board.name];
 if(override)return {boardCode:board.code,industry:board.name,namePattern:override[0],indexPattern:override[1]};
 const old=rules.find(r=>r.industry===(equivalents[board.name]||board.name));
 return old?{...old,boardCode:board.code,industry:board.name}:null;
}
module.exports={ruleFor};
