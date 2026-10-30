import math,html

REVIEW_CSS='''
.review-note{margin:18px 0 0;padding:14px 16px;border-left:3px solid var(--primary);background:var(--surface-soft);font-size:16px;line-height:1.6}.comparison{--label-width:140px;--number-width:76px;margin:0;min-width:0}.comparison-axis,.comparison-row{display:grid;grid-template-columns:var(--label-width) minmax(0,1fr) var(--number-width);column-gap:10px;align-items:center}.comparison-axis{margin-bottom:8px;font-size:12px;color:var(--muted);min-height:32px}.comparison-axis>div{position:relative;height:24px}.comparison-axis b{position:absolute;top:0;font:inherit;transform:translateX(-50%);white-space:nowrap}.comparison-axis b:first-child{transform:none}.comparison-axis b:last-child{transform:translateX(-100%)}.comparison-row{min-height:42px;padding:7px 0;border-bottom:1px solid var(--line)}.comparison-label{font-size:14px;line-height:1.35;overflow-wrap:break-word}.comparison-value{font-size:14px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.comparison-track{position:relative;height:20px}.comparison-track i{position:absolute;top:0;bottom:0;border-left:1px solid var(--line)}.comparison-track i.is-zero{border-color:var(--ink-secondary);border-left-width:2px}.comparison-bar{position:absolute;height:10px;top:5px;background:var(--primary);min-width:0}.comparison-row.is-focus{font-weight:700}.comparison-row.is-focus .comparison-bar{outline:1px solid var(--ink);outline-offset:2px}.comparison-row.is-reference .comparison-bar{background:repeating-linear-gradient(90deg,var(--ink-secondary),var(--ink-secondary) 4px,var(--card) 4px,var(--card) 6px)}.comparison-reference{font-size:14px;line-height:1.5;margin:0 0 12px}.government-list{display:grid;gap:20px}.government-change{border-top:1px solid var(--line-strong);padding-top:16px}.government-change h3{font-size:21px;line-height:1.2;margin:0 0 8px}.government-period{font-size:14px;line-height:1.5;margin:0 0 12px;color:var(--ink-secondary)}.government-change .comparison{--label-width:62px;--number-width:68px}.government-gap{font-size:14px;line-height:1.5;margin:10px 0 0}.median-concept{display:grid;gap:20px}.median-concept section{padding:18px;border:1px solid var(--line);border-radius:var(--radius)}.median-concept h3{font-size:18px;margin:0 0 8px}.median-concept b{font-size:27px;font-family:var(--font-display)}.median-concept p{font-size:16px;line-height:1.6;margin:10px 0}.median-halves{display:grid;grid-template-columns:1fr 1fr;margin:16px 0 8px;border-top:12px solid var(--primary);font-size:13px}.median-halves span{padding:8px;border-right:1px solid var(--line);text-align:center}.median-halves span:first-child{border-right:2px solid var(--ink)}.quantile-list{display:grid;gap:20px}.quantile-row h3{font-size:17px;margin:0 0 8px}.quantile-track{position:relative;height:38px;border-bottom:1px solid var(--line-strong)}.quantile-track .whisker{position:absolute;top:18px;border-top:2px solid var(--muted)}.quantile-track .quartile{position:absolute;top:11px;height:16px;background:var(--surface-soft);border:1px solid var(--primary)}.quantile-track .quantile-mark{position:absolute;top:9px;height:20px;background:var(--primary);border:1px solid var(--primary);min-width:2px}.quantile-track .quantile-mark.is-outer{top:13px;height:12px;opacity:.65}.quantile-track .mean-mark{position:absolute;top:15px;width:10px;height:10px;border:2px solid var(--ink);background:var(--card);border-radius:50%;transform:translateX(-50%)}.quantile-caption{font-size:13px;line-height:1.5;margin:8px 0}.quantile-legend{font-size:14px;line-height:1.6;margin:0 0 18px}.waterfall-list{display:grid;gap:12px}.waterfall-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px}.waterfall-row strong{font-size:15px;line-height:1.4}.waterfall-row .comparison-track{grid-column:1/-1}.waterfall-row .comparison-bar.is-deduction{background:var(--muted)}.waterfall-balance{font-size:13px;color:var(--ink-secondary);grid-column:1/-1;margin:0}.waterfall-value{font-size:17px;font-weight:700}.waterfall-row.is-total{padding:12px;border:1px solid var(--line)}
@media(max-width:599px){.comparison{--label-width:94px;--number-width:52px}.comparison-axis,.comparison-row{column-gap:7px}.comparison-label,.comparison-value{font-size:13px}.comparison-row{min-height:44px}.comparison-axis b{font-size:11px}.government-change .comparison{--label-width:48px;--number-width:54px}}
.comparison-track i.is-reference-line{border-left:2px dashed var(--ink-secondary);z-index:1}.comparison.full-axis .comparison-axis{grid-template-columns:minmax(0,1fr);column-gap:0}.comparison.full-axis .comparison-axis>span{display:none}@media(max-width:599px){.comparison-axis b:not(:first-child):not(:last-child):not(.is-zero){display:none}}
'''

REVIEW_CSS+='\n.comparison.is-stacked .comparison-row{grid-template-columns:minmax(0,1fr) var(--number-width);row-gap:4px}.comparison.is-stacked .comparison-label{grid-column:1/-1}.comparison.is-stacked .comparison-axis{grid-template-columns:minmax(0,1fr) var(--number-width)}.comparison.is-stacked .comparison-axis>span:first-child{display:none}\n'

REVIEW_CSS+='\n.comparison-expansion{margin-top:18px;border-top:1px solid var(--line)}.comparison-expansion>summary{min-height:48px;padding:14px 0;cursor:pointer;color:var(--primary);font-weight:700;font-size:15px}.comparison-expansion[open]>.prototype-chart-title{margin-top:18px}\n'

def nice_step(maximum,intervals=5):
    if maximum<=0:return 1
    scale=10**math.floor(math.log10(maximum/intervals))
    return next(m*scale for m in [1,2,5,10] if m*scale>=maximum/intervals)

def scale(values,symmetric=False,domain=None):
    nums=[v for v in values if isinstance(v,(float,int)) and math.isfinite(v)]
    if domain:low,high=domain;step=(high-low)/5
    elif symmetric:
        maximum=max([abs(v)for v in nums]+[0]);step=nice_step(2*maximum,6);limit=max(step,math.ceil(maximum/step)*step);low,high=-limit,limit
    else:
        maximum=max(nums+[1]);step=nice_step(maximum,5);low,high=0,math.ceil(maximum/step)*step
    ticks=[];v=low
    while v<=high+step/100:ticks.append(round(v,8));v+=step
    return low,high,ticks

def axis(domain,fmt,lang):
    low,high,ticks=domain
    return '<div class="comparison-axis" aria-hidden="true"><span></span><div>'+''.join('<b class="'+('is-zero' if v==0 else '')+'" style="left:'+str((v-low)/(high-low)*100)+'%">'+fmt(v,lang,0 if float(v).is_integer() else 1)+'</b>'for v in ticks)+'</div><span></span></div>'

def track(value,domain,role='',reference=None):
    low,high,ticks=domain;span=high-low;zero=(0-low)/span*100
    grid=''.join('<i class="'+('is-zero'if v==0 and low<0 else '')+'" style="left:'+str((v-low)/span*100)+'%"></i>'for v in ticks)
    if reference is not None:grid+='<i class="is-reference-line" style="left:'+str((reference-low)/span*100)+'%"></i>'
    mark='' if value is None else '<span class="comparison-bar '+role+'" style="left:'+str((min(0,value)-low)/span*100)+'%;width:'+str(abs(value)/span*100)+'%"></span>'
    return '<span class="comparison-track" aria-hidden="true">'+grid+mark+'</span>'

def comparison(chart,lang,esc,tr,fmt,heading=True,domain=None):
    rows=chart['rows'];negative=chart.get('mode')=='difference' or any(r.get('value',0)<0 for r in rows if r.get('value')is not None)
    domain=domain or scale([r.get('value')for r in rows],negative,chart.get('domain'))
    body=('<p class="prototype-chart-title">'+esc(chart.get('title',''),lang)+'</p><p class="prototype-chart-unit">'+esc(chart.get('unit',''),lang)+'</p>')if heading else''
    if chart.get('referenceNote'):body+='<p class="comparison-reference">'+esc(chart['referenceNote'],lang)+'</p>'
    stacked=any(len(tr(row['label'],lang))>38 for row in rows)
    body+='<div class="comparison'+(' is-stacked'if stacked else'')+'">'+axis(domain,fmt,lang)
    for row in rows:
        label=tr(row['label'],lang);role=row.get('role') or ('focus'if label.startswith(('Italia','Italy'))else'reference'if label.startswith(('UE-27','EU-27'))else'')
        value=row.get('value');display=fmt(value,lang,chart.get('digits',1));display=('+'+display if negative and isinstance(value,(int,float))and value>0 else display)
        body+='<div class="comparison-row is-'+role+'"><span class="comparison-label">'+esc(row['label'],lang)+'</span>'+track(value,domain,reference=chart.get('reference',{}).get('value'))+'<span class="comparison-value">'+display+'</span></div>'
    body+='</div>'
    if chart.get('expandRows'):
        expanded=dict(chart,rows=chart['expandRows'],expandRows=None,title=chart['expandedTitle'],referenceNote=None)
        body+='<details class="comparison-expansion"><summary>'+('Mostra tutti i 27 paesi' if lang=='it' else 'Show all 27 countries')+'</summary>'+comparison(expanded,lang,esc,tr,fmt)+'</details>'
    return body

def review_rows(chart,lang,tr):
    kind=chart['kind'];en=lang=='en'
    if kind in ['bars','dots','comparison'] and chart.get('columns'):
        return [tr(c,lang)for c in chart['columns']],[[tr(r['label'],lang)]+r['cells']for r in chart['tableRows']]
    if kind=='government-changes':return [tr(c,lang)for c in chart['columns']],[[tr(r['label'],lang)]+[tr(v,lang)for v in r['cells']]for r in chart['tableRows']]
    if kind=='waterfall':return ['Stage'if en else'Passaggio','Start'if en else'Prima','End'if en else'Dopo','Change'if en else'Variazione'],[[tr(r['label'],lang),r['start'],r['end'],r['delta']]for r in chart['rows']]
    if kind=='median-mean':return ['Measure'if en else'Misura','Euros'if en else'Euro'],[['Median'if en else'Mediana',chart['median']],['Mean'if en else'Media',chart['mean']]]
    if kind=='quantile-intervals':
        columns=['Age'if en else'Età']+[f'{q} {bound}'for q in ['p10','q1','median','q3','p90']for bound in ['low','high']]+['Mean'if en else'Media']
        return columns,[[tr(r['label'],lang)]+[r.get(q,{}).get(bound)for q in ['p10','q1','median','q3','p90']for bound in ['low','high']]+[r.get('mean')]for r in chart['rows']]
    return None

def render_review_chart(chart,lang,key,esc,tr,fmt):
    kind=chart['kind'];en=lang=='en'
    title='<p class="prototype-chart-title">'+esc(chart.get('title',''),lang)+'</p><p class="prototype-chart-unit">'+esc(chart.get('unit',''),lang)+'</p>'
    if kind in ['bars','dots','comparison']:return comparison(chart,lang,esc,tr,fmt)
    if kind=='government-changes':
        domain=scale([m['value']for r in chart['rows']for m in r['measures']],True)
        out=title+'<div class="government-list">'
        for row in chart['rows']:
            out+='<section class="government-change"><h3>'+esc(row['label'],lang)+'</h3><p class="government-period">'+esc(row['period'],lang)+' · '+esc(row['duration'],lang)+('</p><p class="government-period">'+('Ongoing · partial data'if en else'In corso · dati parziali')if row.get('partial')else'')+'</p>'
            sub={'rows':row['measures'],'mode':'difference','digits':1}
            out+=comparison(sub,lang,esc,tr,fmt,False,domain)
            if row.get('extra'):out+='<p class="government-gap">'+esc(row['extra'],lang)+'</p>'
            out+='</section>'
        return out+'</div>'
    if kind=='median-mean':
        out=title+'<div class="median-concept"><section><h3>'+('Median'if en else'Mediana')+'</h3><b>'+fmt(chart['median'],lang,0)+' €</b><p>'+('The value at the centre of households ordered by net wealth.'if en else'Il valore centrale dopo aver ordinato le famiglie per patrimonio netto.')+'</p><div class="median-halves"><span>'+('Half of the ordered positions'if en else'Metà delle posizioni ordinate')+'</span><span>'+('Half of the ordered positions'if en else'Metà delle posizioni ordinate')+'</span></div><p class="prototype-chart-unit">'+('Definition diagram; it is not a wealth distribution. Equal values can occur.'if en else'Schema della definizione, non distribuzione dei patrimoni. Più famiglie possono avere lo stesso valore.')+'</p></section><section><h3>'+('Mean'if en else'Media')+'</h3><b>'+fmt(chart['mean'],lang,0)+' €</b><p>'+('Total net wealth ÷ number of households.'if en else'Patrimonio netto totale ÷ numero di famiglie.')+'</p><p>'+('About '+fmt(chart['mean']/chart['median'],lang)+' times the median.'if en else'Circa '+fmt(chart['mean']/chart['median'],lang)+' volte la mediana.')+'</p></section></div>'
        return out
    if kind=='waterfall':
        domain=(0,100,[0,25,50,75,100]);out=title+'<div class="comparison full-axis">'+axis(domain,fmt,lang)+'</div><div class="waterfall-list">'
        for row in chart['rows']:
            a,b=row['start'],row['end'];value=row['delta'];total=row.get('total',False)
            out+='<div class="waterfall-row'+(' is-total'if total else'')+'"><strong>'+esc(row['label'],lang)+'</strong><span class="waterfall-value">'+(''if total or value<0 else'+')+fmt(value,lang,0)+' €</span><span class="comparison-track" aria-hidden="true"><i style="left:0"></i><i style="left:50%"></i><i style="left:100%"></i><span class="comparison-bar '+('is-deduction'if value<0 else'')+'" style="left:'+str(min(a,b))+'%;width:'+str(abs(a-b))+'%"></span></span>'
            if not total:out+='<p class="waterfall-balance">'+('Remaining: 'if en else'Restano: ')+fmt(b,lang,0)+' €</p>'
            out+='</div>'
        return out+'</div>'
    if kind=='quantile-intervals':
        values=[r[q]['high']for r in chart['rows']for q in ['p10','q1','median','q3','p90']if r.get(q)and r[q].get('high')is not None]+[r['mean']for r in chart['rows']if r.get('mean')is not None]
        domain=scale(values);lo,hi,ticks=domain;x=lambda value:(value-lo)/(hi-lo)*100
        out=title+'<p class="quantile-legend">'+('Whiskers: class bounds for the central 80%. Box: class bounds for the central 50%. Solid interval: median class. Circle: observed mean, where available. These are possible class bounds, not exact quantiles or minimum/maximum.'if en else'Baffi: limiti di classe dell’80% centrale. Scatola: limiti di classe del 50% centrale. Intervallo pieno: classe mediana. Cerchio: media osservata, dove disponibile. Sono limiti di classe possibili, non quantili esatti né minimo e massimo.')+'</p><div class="comparison full-axis">'+axis(domain,fmt,lang)+'</div><div class="quantile-list">'
        for row in chart['rows']:
            q1,median,q3=row['q1'],row['median'],row['q3'];lower=row.get('p10',q1);upper=row.get('p90',q3)
            out+='<section class="quantile-row"><h3>'+esc(row['label'],lang)+'</h3><div class="quantile-track" aria-hidden="true"><span class="whisker" style="left:'+str(x(lower['low']))+'%;width:'+str(x(upper['high'])-x(lower['low']))+'%"></span><span class="quartile" style="left:'+str(x(q1['low']))+'%;width:'+str(x(q3['high'])-x(q1['low']))+'%"></span>'
            for q in [lower,q1,median,q3,upper]:
                out+='<span class="quantile-mark'+(''if q is median else' is-outer')+'" style="left:'+str(x(q['low']))+'%;width:'+str(x(q['high'])-x(q['low']))+'%"></span>'
            if row.get('mean')is not None:out+='<span class="mean-mark" style="left:'+str(x(row['mean']))+'%"></span>'
            out+='</div><p class="quantile-caption">'+('Median in the 'if en else'Mediana nella classe ')+fmt(median['low'],lang,0)+'–'+fmt(median['high'],lang,0)+' € · '+('Mean: 'if en else'Media: ')+(fmt(row['mean'],lang,0)+' €'if row.get('mean')is not None else'not available'if en else'non disponibile')+'</p></section>'
        return out+'</div>'
    return None
