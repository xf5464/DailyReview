#!/usr/bin/env python3
"""Stage transaction-date ETF targets and comparable sizes. Raw sources stay in .cache."""
import json, urllib.request, urllib.parse, gzip, pathlib, sys, time, re, zipfile, xml.etree.ElementTree as E, subprocess
D=sys.argv[1];D8=D.replace('-','')
P=pathlib.Path(sys.argv[2] if len(sys.argv)>2 else '.cache/etf-index-universe/'+D8);P.mkdir(parents=True,exist_ok=True)
def fetch(name,url,body=None,ref=None):
    file=P/name
    if file.exists():return file.read_bytes()
    headers={'User-Agent':'Mozilla/5.0','Referer':ref or 'https://'+url.split('/')[2]+'/','Accept-Encoding':'gzip'}
    payload=None
    if body is not None:headers.update({'Content-Type':'application/json','Accept':'application/json'});payload=json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(url,data=payload,headers=headers),timeout=60) as r:
        b=r.read()
        if r.headers.get('Content-Encoding')=='gzip':b=gzip.decompress(b)
    file.write_bytes(b);time.sleep(1.5);return b
def J(name,url,body=None,ref=None):
    return json.loads(fetch(name,url,body,ref))
def require(ok,reason):
    if not ok:raise ValueError(reason)
def xlsx(raw):
    from io import BytesIO
    z=zipfile.ZipFile(BytesIO(raw));ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    ss=[''.join(x.itertext()) for x in E.fromstring(z.read('xl/sharedStrings.xml'))] if 'xl/sharedStrings.xml' in z.namelist() else []
    rows=[]
    for r in E.fromstring(z.read('xl/worksheets/sheet1.xml')).findall('.//m:row',ns):
        vals=[]
        for c in r.findall('m:c',ns):
            v=c.find('m:v',ns);raw=v.text if v is not None else ''.join(c.itertext()); vals.append(ss[int(raw)] if c.get('t')=='s' else raw)
        rows.append(vals)
    return rows
CSI='https://www.csindex.com.cn/csindex-home/index-list/'
f=J('csi-products.json',CSI+'funds-tracking-index',{'lang':'cn','pager':{'pageNum':1,'pageSize':4000},'fundsFilter':dict.fromkeys(['assetClass','fundType','coverage','market','manager','fundSize','fundAge'])})
require(f.get('code')=='200' and f['total']==len(f['data']) and len(set(x['productCode'] for x in f['data']))==f['total'] and f['total']>1000,'CSI product scope incomplete')
i=J('csi-indices.json',CSI+'query-index-item',{'sorter':{'sortField':'null','sortOrder':None},'pager':{'pageNum':1,'pageSize':4000},'indexFilter':{}})
require(i.get('code')=='200' and i['total']==len(i['data']) and len(set(x['indexCode'] for x in i['data']))==i['total'] and i['total']>1000,'CSI index scope incomplete')
for channel in (101,102,103,104,201,202,203,204):
    a=J(f'cni{channel}.raw',f'https://www.cnindex.com.cn/index/indexList?channelCode={channel}&rows=1000&pageNum=1')
    require(a.get('code')==200 and len(a['data']['rows'])==a['data']['total'] and a['data']['total']>0,'CNI category incomplete')
SS='https://query.sse.com.cn/commonQuery.do?'
s=J('sse-passive-fund-catalog.json',SS+'sqlId=COMMON_JJZWZ_JJLB_L&CATEGORY=F100&ETF_AP_TYPE=0&type=inParams',ref='https://etf.sse.com.cn/fundlist/')
require(len(s['result'])>500 and len(set(x['FUND_CODE'] for x in s['result']))==len(s['result']),'SSE catalog incomplete')
cap=J('sse-market-scale.raw',SS+'sqlId=COMMON_JJZWZ_SCSJ_CJGK_JJCPMXB_L&type=inParams',ref='https://etf.sse.com.cn/marketdata/')
require(len(cap['result'])>500 and set(x['TRADE_DATE'] for x in cap['result'])=={D8} and len(set(x['FUND_CODE'] for x in cap['result']))==len(cap['result']),'SSE fund sizes not target date')
for cat,name in [(1105,'szxlsx'),(1945,'sz1945-xlsx')]:
    meta=J(name+'-metadata.json',f'https://www.szse.cn/api/report/ShowReport/data?SHOWTYPE=JSON&CATALOGID={cat}&TABKEY=tab1&PAGENO=1')[0]['metadata']
    require(D in (meta.get('subname') or '') or D in str(meta.get('cols') or {}),'SZSE shares not target date')
    r=xlsx(fetch(name+'.raw',f'https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID={cat}&TABKEY=tab1'))
    require(len(r)-1==meta['recordcount'] and len(set(x[0] for x in r[1:]))==len(r)-1,'SZSE download incomplete')
    (P/(name+'.raw.json')).write_text(json.dumps(r,ensure_ascii=False))
    if cat==1105:all_sz={x[0] for x in r[1:] if x[2]=='ETF'}
    else:
        listed={x[0] for x in r[1:]};require(listed==all_sz,'SZ ETF target catalog does not cover all listed ETFs')
        # Official same-day exact shares * same-day verified price.
        codes=['sz'+x[0] for x in r[1:]]
Q=P/'quotes';Q.mkdir(exist_ok=True)
for n in range(0,len(codes),70):
    batch=codes[n:n+70]
    raw=fetch(f'quote-{n}.raw','https://qt.gtimg.cn/q='+','.join(batch),ref='https://finance.qq.com/')
    found=set()
    for line in raw.decode('gb18030').splitlines():
        m=re.match(r'v_(\w+)="(.*)";',line)
        if not m:continue
        k,r=m.groups();a=r.split('~')
        if k not in batch or len(a)<31 or a[2]!=k[2:] or not a[30].startswith(D8) or float(a[3])<=0:continue
        found.add(k);(Q/(k+'.json')).write_text(json.dumps({'code':k,'name':a[1],'date':D8,'close':float(a[3])},ensure_ascii=False))
    # Suspended/unquoted products are not interchangeable with verified prices.
    # Leave missing candidates without market cap; the compiler and chart mark
    # their exact index unverified rather than failing every other index.
    if len(found)!=len(batch):print('SZ same-day quotes missing:',len(batch)-len(found))
subprocess.run([sys.executable,str(pathlib.Path(__file__).parent/'compile-etf-index-universe.py'),str(P),D],check=True)
