import json,glob,pathlib,collections,decimal,sys,datetime
p=pathlib.Path(sys.argv[1])
D=sys.argv[2]; D8=D.replace('-','')
load=lambda n:json.load(open(p/n))
ci={x['indexCode']:x for x in load('csi-indices.json')['data']}
fp={x['productCode']:x for x in load('csi-products.json')['data']}
cn={x['indexcode']:x for f in p.glob('cni[12]*.raw') for x in json.load(open(f))['data']['rows']}
ss={x['FUND_CODE']:x for x in load('sse-passive-fund-catalog.json')['result']}
sz={x[0]:x for x in load('sz1945-xlsx.raw.json')[1:]}
sz_all={x[0]:x for x in load('szxlsx.raw.json')[1:]}
scale={x['FUND_CODE']:x for x in load('sse-market-scale.raw')['result']}
quotes={x.stem:json.load(open(x)) for x in (p/'quotes').glob('*.json')}
out={}; unresolved=[];excluded=[];count=0
hsi={'HSCAUPG':'恒生A股电网设备指数','HSCSSE':'恒生A股专精特新企业指数'}
# CSI confirmed price-index product mapping is provider authoritative; official
# exchange data validates listing and size. SZ CNI mapping comes from exchange.
def classify(code,ex,raw):
 if code in fp:
  f=fp[code];i=ci.get(f['indexCode'])
  if not i: return None,'CSI index metadata unavailable'
  if f['assetClass']!='股票' or f['fundType']!='ETF' or f['coverage']!='境内' or i['region']!='境内' or i['indexClassify'] not in ('行业','主题'): return None,'out-of-scope official classification'
  if ex=='SZ' and raw[2].split() and raw[2].split()[0]!=f['indexCode']:return None,'target code conflict'
  if ex=='SH' and (str(raw['ETF_AP_TYPE'])!='0' or '增强' in raw['FUND_EXPANSION_ABBR']):return None,'not passive'
  return ('CSI',f['indexCode'],i['indexName']),'CSI product + exchange listing'
 if ex=='SH':
  name=raw['INDEX_NAME']
  if code=='512970' and D>='2026-12-07':return None,'liquidation approved 2026-12-03 (SSE filing)'
  if name=='恒生A股电网设备指数':return ('HSI','HSCAUPG',name),'SSE target name + HSI methodology'
  if name=='恒生A股专精特新企业指数':return ('HSI','HSCSSE',name),'SSE target name + HSI methodology'
  if raw['CATEGORY'] not in ('F111','F112','F113','F114','F115'):return None,'out-of-scope exchange classification'
  if any(k in name for k in ('港股','沪深港','MSCI','红利','A50','国企开放共赢','180指数','标普中国A股大盘','质量指数')) or '增强' in raw['FUND_EXPANSION_ABBR']:return None,'overseas/broad/strategy'
  return None,'ambiguous SSE extra'
 k=raw[2].split()[0] if raw[2].strip() else '';name=raw[1]
 if not k or '增强' in name or '主动' in name:return None,'active/enhanced or no benchmark'
 if k in hsi:return ('HSI',k,hsi[k]),'SZSE target + HSI methodology'
 if k in cn:
  a=cn[k]
  if a['indextype'] not in ('101','103','201','203') or k.startswith('987') or '港股' in a['indexfullcname'] or k=='399326':return None,'out-of-scope CNI class/region'
  return ('CNI',k,a['indexname']),'SZSE exact target + CNI class'
 if k in {'980001','SPNCSCHN'}:return None,'mixed/foreign investment scope'
 if any(s in name for s in ['港股','恒生','纳指','纳斯达克','标普','日经','沙特','巴西','德国','美国','亚太','国开债','信用债','科创债','黄金','金ETF','豆粕','能源化工','红利','现金流','ESG','沪深300','A50','深证','创业板50','创业板200','创业板300','创业大盘','创业板成长','创业板价值','中小100','中创400','国证2000','深300','央视50','创业板ETF','国企ETF']):return None,'out-of-scope known name'
 if k in {'399102','399006','399673','399019','399330','399750','399850','399303','399378','399012','399293','399295','399296','399550','399001','399624','399007','399005','746059','721638','IMCI','000201','DCESMFI'}:return None,'broad/style/commodity'
 return None,'ambiguous SZ extra'
for ex,table in [('SH',ss),('SZ',sz)]:
 for code,raw in table.items():
  # Exchange catalogs may already advertise tomorrow's listings. An official
  # future listing is outside D; a missing/malformed listing remains unresolved.
  if ex=='SZ' and (code not in sz_all or sz_all[code][2]!='ETF'):
   unresolved.append({'code':code,'ex':ex,'reason':'current listing not verified'});continue
  listed=sz_all[code][4] if ex=='SZ' else raw.get('LISTING_DATE')
  try: listing_day=datetime.date.fromisoformat(listed)
  except (ValueError,TypeError):
   unresolved.append({'code':code,'ex':ex,'reason':'current listing date not verified'});continue
  if listing_day>datetime.date.fromisoformat(D):
   excluded.append({'code':code,'ex':ex,'reason':'official listing after target day','listingDate':listed});continue
  ident,reason=classify(code,ex,raw)
  if not ident:
   (unresolved if 'ambiguous' in reason or 'conflict' in reason or 'unavailable' in reason else excluded).append({'code':code,'ex':ex,'reason':reason,'name':raw['FUND_EXPANSION_ABBR'] if ex=='SH' else raw[1]});continue
  pr,k,n=ident;key=pr+':'+k
  cap=None;date=None
  if ex=='SH':
   s=scale.get(code)
   if s and s['TRADE_DATE']==D8 and s['SCALE'] not in ('','-','--',None):
    v=decimal.Decimal(s['SCALE']);cap=int(v*100000000) if v>0 else None;date=D if cap else None
   name=raw['FUND_EXPANSION_ABBR']
  else:
   q=quotes.get('sz'+code)
   if q and q['date']==D8:
    shares=decimal.Decimal(raw[3].replace(',',''));close=decimal.Decimal(str(q['close']))
    if shares>0 and close>0:cap=int(shares*close);date=D
   name=raw[1]
  a=out.setdefault(key,{'provider':pr,'code':k,'name':n,'products':[]})
  a['products'].append({'code':code,'name':name,'indexKey':key,'listed':True,'marketCap':cap,'date':date,'scaleBasis':'exchange-total-market-cap','market':ex,'evidence':reason})
  count+=1
obj={'sourceDate':D,'complete':not unresolved,'candidateCount':len(out),'indices':sorted(out.values(),key=lambda x:(x['provider'],x['code'])),'unresolvedProducts':unresolved,'excludedCount':len(excluded),'sourceCounts':{'sse':len(ss),'szse':len(sz),'exactProducts':count}}
json.dump(obj,open(p/('universe-'+D8+'.json'),'w'),ensure_ascii=False,indent=2)
json.dump(excluded,open(p/'excluded-products.json','w'),ensure_ascii=False,indent=2)
print('summary',len(out),count,'unresolved',len(unresolved),collections.Counter(x['provider'] for x in out.values()))
print('unresolved',unresolved)
print('missing cap',[(x['provider'],x['code'],p['code']) for x in out.values() for p in x['products'] if p['marketCap'] is None][:30])
for key in ['CSI:930781','CNI:970083','HSI:HSCAUPG']:
 a=out.get(key);print(key,[(p['code'],p['marketCap']) for p in a['products']] if a else None)
