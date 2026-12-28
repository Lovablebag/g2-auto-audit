from openpyxl import Workbook
from openpyxl.chart import LineChart,BarChart,Reference
from openpyxl.styles import Font,PatternFill,Alignment,Border,Side
from openpyxl.utils import get_column_letter as L
from openpyxl.formatting.rule import CellIsRule,FormulaRule,DataBarRule
F='Arial'
NAVY='1F3A5F'
HF=PatternFill('solid',fgColor=NAVY); SF=PatternFill('solid',fgColor='E8EEF5')
thin=Side(style='thin',color='D0D7E0')
FMT={'int':'#,##0;-#,##0;0','eur':'€#,##0;-€#,##0;€0','pct':'0.0%','chg':'+0.0%;-0.0%;0.0%','dec':'0.0','date':'dd-mmm-yy','text':'@','pp':'+0.0%;-0.0%;0.0%','deur':'+€#,##0;-€#,##0;€0'}
wb=Workbook(); wb.remove(wb.active)
CAL={'Weekly trend','Monthly','Past pick-up','Pick-up','Pick-up charts'}
def _rl(ws,t): return relabel(t,ws.title in CAL)
def sheet(name,title,sub):
    ws=wb.create_sheet(name); ws.sheet_view.showGridLines=False
    ws['A1']=_rl(ws,title); ws['A1'].font=Font(name=F,size=15,bold=True,color=NAVY)
    ws['A2']=_rl(ws,sub); ws['A2'].font=Font(name=F,size=9,italic=True,color='555555')
    ws.row=4
    return ws
def heading(ws,text,note=None):
    c=ws.cell(ws.row,1,_rl(ws,text)); c.font=Font(name=F,size=12,bold=True,color=NAVY); ws.row+=1
    if note:
        ws.cell(ws.row,1,_rl(ws,note)).font=Font(name=F,size=9,italic=True,color='555555'); ws.row+=1
def table(ws,df,cols,widths=True,filt=False,total=False):
    """cols: list of (header, kind, source). source = df column name, or formula using {header} refs"""
    hr=ws.row; idx={h:L(i+1) for i,(h,k,s) in enumerate(cols)}
    for i,(h,k,s) in enumerate(cols,1):
        c=ws.cell(hr,i,_rl(ws,h)); c.font=Font(name=F,size=9,bold=True,color='FFFFFF'); c.fill=HF
        c.alignment=Alignment(wrap_text=True,vertical='center',horizontal='center')
    ws.row_dimensions[hr].height=30
    recs=df.to_dict('records')
    r=hr
    for rec in recs:
        r+=1
        for i,(h,k,s) in enumerate(cols,1):
            if s.startswith('='):
                v=s
                for hh,col in idx.items(): v=v.replace('{'+hh+'}',f'{col}{r}')
            else:
                v=rec.get(s)
                if v is None or (not isinstance(v,str) and pd.isna(v)): v=None
                elif isinstance(v,np.generic): v=v.item()
                elif isinstance(v,pd.Timestamp): v=v.to_pydatetime()
            c=ws.cell(r,i,v); c.font=Font(name=F,size=9); c.number_format=FMT[k] if k!='text' else 'General'
            c.border=Border(bottom=thin)
            if isinstance(v,str) and not s.startswith('=') and v.startswith('='): c.data_type='s'
    last=r
    if total and recs:
        r+=1
        ws.cell(r,1,'TOTAL')
        for i,(h,k,s) in enumerate(cols,1):
            if i>1 and last>hr:
                if s.startswith('='):
                    v=s
                    for hh,col in idx.items(): v=v.replace('{'+hh+'}',f'{col}{r}')
                    ws.cell(r,i,v)
                elif k in('int','eur','deur'):
                    ws.cell(r,i,f'=SUM({L(i)}{hr+1}:{L(i)}{last})')
            c=ws.cell(r,i); c.font=Font(name=F,size=9,bold=True); c.fill=SF; c.number_format=FMT[k] if k!='text' else 'General'
    if recs:
        for i,(h,k,s) in enumerate(cols,1):
            if k in('chg','pp','deur'):
                rng=f'{L(i)}{hr+1}:{L(i)}{last}'
                bad_up=('Canc' in h)
                good,bad=Font(name=F,size=9,color='1B7F3B'),Font(name=F,size=9,color='C0392B')
                first=f'{L(i)}{hr+1}'
                ws.conditional_formatting.add(rng,FormulaRule(formula=[f'AND(ISNUMBER({first}),{first}>0)'],font=bad if bad_up else good))
                ws.conditional_formatting.add(rng,FormulaRule(formula=[f'AND(ISNUMBER({first}),{first}<0)'],font=good if bad_up else bad))
    if widths:
        for i,(h,k,s) in enumerate(cols,1):
            col=L(i)
            if k=='text':
                w=min(48,max([len(str(x.get(s,''))) for x in recs[:300]]+[len(h)])+2) if not s.startswith('=') else 22
            else: w=12
            cur=ws.column_dimensions[col].width if col in ws.column_dimensions else 0
            ws.column_dimensions[col].width=max(w,cur or 0) if ws.column_dimensions[col].customWidth else w
    if filt and recs: ws.auto_filter.ref=f'A{hr}:{L(len(cols))}{last}'
    ws.row=r+3
    return hr,last
def chg(a,b): return f'=IF(N({{{b}}})=0,"n/a",{{{a}}}/{{{b}}}-1)'
def ratio(a,b): return f'=IF(N({{{b}}})=0,"",{{{a}}}/{{{b}}})'
def diff(a,b): return f'={{{a}}}-{{{b}}}'
def pdiff(a,b): return f'=IF(OR({{{a}}}="",{{{b}}}=""),"",{{{a}}}-{{{b}}})'
