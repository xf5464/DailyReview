"""Decode CSI's public legacy XLS. No workbook macros or formulas are executed."""
import json, re, sys, xlrd
book=xlrd.open_workbook(file_contents=sys.stdin.buffer.read())
sheet=book.sheet_by_index(0)
headers=[str(x).replace(' ','') for x in sheet.row_values(0)]
def column(token):
    return next((i for i,h in enumerate(headers) if token in h),None)
code_col=column('成份券代码'); date_col=column('日期'); index_col=column('指数代码'); weight_col=column('权重')
if None in (code_col,date_col,index_col): raise ValueError('CSI columns missing')
rows=[]
for i in range(1,sheet.nrows):
    row=sheet.row_values(i)
    code=str(row[code_col]).replace('.0','').zfill(6)
    index=str(row[index_col]).replace('.0','').zfill(6)
    date=str(row[date_col]).replace('.0','')
    if index != sys.argv[1] or not re.fullmatch(r'\d{6}',code) or not re.fullmatch(r'\d{8}',date): raise ValueError('CSI identity/date invalid')
    item={'code':code,'date':date[:4]+'-'+date[4:6]+'-'+date[6:]}
    if weight_col is not None: item['weight']=row[weight_col]
    rows.append(item)
if not rows: raise ValueError('CSI empty constituents')
print(json.dumps({'indexCode':sys.argv[1],'rows':rows}))
