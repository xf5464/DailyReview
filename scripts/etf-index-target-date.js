'use strict';
const snapshot=require('./data/a-share-turnover-snapshot.json');
const {iso}=require('./etf-index-drawdown');
const d=snapshot.latestDate;
const last=snapshot.items?.at(-1);
const local=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
if(!iso(d)||last?.date!==d||!(last.value>0)||d>local)throw Error('verified turnover target date missing');
process.stdout.write(d);
