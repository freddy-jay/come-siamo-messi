from pathlib import Path
import json, html, shutil, csv, io, re, argparse
from review_charts import REVIEW_CSS, render_review_chart, review_rows

BASE=Path(__file__).resolve().parent
ROOT=BASE.parents[1]
SYNTHESIS={p['id']:p for p in json.loads((BASE/'synthesis.json').read_text(encoding='utf-8-sig'))}
OUT=BASE/'site'

def tr(value,lang='it'):
    if isinstance(value,dict):
        if lang not in value: raise ValueError('Missing translation: '+repr(value))
        return str(value[lang])
    return str(value) if value is not None else ('Dato non disponibile' if lang=='it' else 'Data unavailable')

def esc(value,lang='it'): return html.escape(tr(value,lang),quote=True)
def text(it,en,lang): return it if lang=='it' else en
def fmt(value,lang,digits=1):
    if value is None:return text('n.d.','n/a',lang)
    s=f'{value:,.{digits}f}'
    return (s.replace(',','_').replace('.',',').replace('_','.') if lang=='it' else s).replace('-','−')

CSS='''
.prototype-review{padding:8px 20px;background:var(--surface-soft);border-bottom:1px solid var(--line);font-size:14px;display:flex;justify-content:center;gap:16px;flex-wrap:wrap}.prototype-review a{color:var(--primary);min-height:44px;display:inline-flex;align-items:center}.prototype-header{display:flex;align-items:center;gap:12px;min-height:76px;padding:12px 24px;border-bottom:1px solid var(--line);background:var(--paper);position:relative;z-index:2}.prototype-header .brand{font-size:20px;color:var(--ink);font-weight:700;text-decoration:none}.prototype-tools{margin-left:auto;display:flex;gap:8px;align-items:center}.prototype-tools a,.prototype-tools button,.prototype-menu summary{min-height:44px;min-width:44px;padding:10px 12px;border:1px solid var(--line-strong);border-radius:var(--radius);color:var(--ink);background:var(--card);font:inherit;font-size:14px;cursor:pointer;text-decoration:none;text-align:center}.prototype-menu summary{list-style:none}.prototype-menu[open] .prototype-menu-links{position:absolute;right:16px;top:72px;width:min(420px,calc(100vw - 32px));max-height:75dvh;overflow:auto;padding:12px;background:var(--card);border:1px solid var(--line);box-shadow:var(--elevation-medium);display:grid}.prototype-menu-links a{padding:12px;min-height:44px;line-height:1.3;color:var(--ink);text-decoration:none}.prototype-menu-links a:hover{background:var(--surface-soft)}.prototype-main{max-width:1120px;margin:0 auto;padding:48px 28px 80px}.prototype-intro{max-width:820px;margin-bottom:40px}.prototype-intro h1{font-size:clamp(32px,5vw,54px);line-height:1.08;max-width:22ch;margin:12px 0 20px}.prototype-lead{font-size:21px;line-height:1.55;color:var(--ink-secondary);max-width:62ch}.prototype-main .question-thread{gap:52px}.prototype-main .thread-step>h2{max-width:40ch;font-size:32px;line-height:1.12;margin-bottom:20px}.prototype-main .prototype-card{padding:26px 28px 0;display:grid;grid-template-columns:1fr;gap:24px}.prototype-answer{min-width:0}.prototype-figure{display:block;font-family:var(--font-display);font-size:clamp(30px,4vw,46px);line-height:1.12;font-weight:700;color:var(--primary);overflow-wrap:anywhere}.prototype-unit{display:block;margin-top:8px;font-size:15px;color:var(--muted)}.prototype-answer p{font-size:18px;line-height:1.6;margin:18px 0 0}.prototype-visual{min-width:0;padding-bottom:8px}.prototype-chart-title{font-weight:700;font-size:16px;margin:0 0 6px}.prototype-chart-unit{font-size:13px;color:var(--muted);margin:0 0 16px}.prototype-main .bar-row{font-size:15px;padding-block:10px;cursor:default}.prototype-main .bar-row-figure{max-width:12ch;white-space:normal;text-align:right}.prototype-source{color:var(--muted);font-size:13px;line-height:1.5;margin:18px 0 8px}.prototype-main .prototype-details{grid-column:1/-1;margin:0 -28px;border-top:1px solid var(--line);background:var(--card)}.prototype-details>summary{padding:14px 28px;min-height:48px;color:var(--primary);font-size:15px;font-weight:700;cursor:pointer}.prototype-details-body{padding:4px 28px 24px;font-size:15px;line-height:1.6}.prototype-details-body p{margin:0 0 12px}.prototype-details-body a{display:inline-flex;min-height:44px;align-items:center;gap:6px;color:var(--primary);overflow-wrap:anywhere}.prototype-table-scroll{overflow-x:auto;width:100%;margin-top:12px}.prototype-table{width:100%;border-collapse:collapse;font-size:14px;line-height:1.4}.prototype-table th,.prototype-table td{padding:12px 8px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.prototype-table th{font-weight:700}.prototype-table td:last-child{text-align:right;font-variant-numeric:tabular-nums}.prototype-table-hint{font-size:13px;color:var(--muted);margin:8px 0}.prototype-bridge{margin:18px 0 0;max-width:65ch;color:var(--ink-secondary);font-size:17px;line-height:1.55}.prototype-line{width:100%;height:260px;display:block;overflow:visible}.prototype-line text{fill:var(--ink);font-size:12px;font-family:var(--font-sans)}.prototype-line .grid-line{stroke:var(--line);stroke-width:1}.prototype-line .series-path{fill:none;stroke:var(--primary);stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}.prototype-line .series-path.series-1{stroke:var(--muted);stroke-dasharray:5 4}.prototype-line .series-path.series-2{stroke:var(--accent);stroke-dasharray:2 4}.prototype-line .break-line{stroke:var(--muted);stroke-width:1;stroke-dasharray:3 4}.prototype-legend{display:flex;flex-wrap:wrap;gap:10px 20px;font-size:14px;margin-top:10px}.prototype-legend span{display:inline-flex;gap:8px;align-items:center}.prototype-legend i{width:26px;height:0;border-top:3px solid var(--primary)}.prototype-legend i.series-1{border-color:var(--muted);border-style:dashed}.prototype-legend i.series-2{border-color:var(--accent);border-style:dotted}.prototype-stack{height:34px;display:flex;overflow:hidden;margin:16px 0}.prototype-stack i{height:100%;background:var(--primary)}.prototype-stack i:nth-child(3n+2){background:var(--muted)}.prototype-stack i:nth-child(3n){background:var(--accent)}.prototype-legend-list{list-style:none;margin:16px 0 0;padding:0}.prototype-legend-list li{display:flex;gap:12px;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);font-size:15px}.prototype-dot-track,.prototype-range-track{position:relative;display:block;grid-column:1/-1;height:18px;border-bottom:1px solid var(--line-strong);margin:2px 5px 10px}.prototype-dot-track i{position:absolute;bottom:-5px;width:11px;height:11px;border-radius:50%;background:var(--primary);transform:translateX(-50%)}.prototype-range-track i{position:absolute;bottom:-4px;height:8px;background:var(--primary)}.prototype-definition{margin:0}.prototype-definition dt{font-weight:700;font-size:20px;margin-top:20px;color:var(--ink)}.prototype-definition dt:first-child{margin-top:0}.prototype-definition dd{margin:6px 0 0;font-size:17px;line-height:1.6}.prototype-placement{margin-top:24px;padding-top:20px;border-top:1px solid var(--line)}.prototype-placement label{display:block;font-weight:700;margin-bottom:8px}.prototype-placement input{width:100%;font:inherit;font-size:18px;padding:12px;border:1px solid var(--line-strong);border-radius:var(--radius);background:var(--card);color:var(--ink);min-height:48px}.prototype-placement output{display:block;margin-top:12px;line-height:1.55;font-size:16px}.prototype-related{margin-top:64px}.prototype-related h2{font-size:30px;margin:0 0 20px}.prototype-next-grid{display:grid;gap:16px;grid-template-columns:1fr}.prototype-next-grid a{padding:20px;border:1px solid var(--line);border-radius:var(--radius);background:var(--card);color:var(--ink);text-decoration:none;min-height:80px}.prototype-next-grid a span{display:block;color:var(--primary);font-size:14px;margin-bottom:8px}.prototype-next-grid a b{font-size:22px;line-height:1.2;display:block}.prototype-footer{padding:36px 24px!important;display:block!important;text-align:left;line-height:1.6}.prototype-footer nav{display:flex;flex-wrap:wrap;gap:16px;margin-top:16px}.prototype-footer a{color:var(--on-dark-accent);min-height:44px;display:inline-flex;align-items:center}.prototype-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px}.prototype-index-card{padding:24px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);color:var(--ink);text-decoration:none}.prototype-index-card h2{font-size:27px;margin:12px 0;line-height:1.15}.prototype-index-card p{font-size:16px;line-height:1.5}.prototype-index-card small{color:var(--primary);font-weight:700}.prototype-index-meta{display:flex;flex-wrap:wrap;gap:16px;margin:0 0 32px;color:var(--muted);font-size:15px}.prototype-decision-list{padding-left:20px;font-size:17px;line-height:1.6}.prototype-review-note{background:var(--surface-soft);padding:24px;margin:24px 0;border-left:3px solid var(--primary);line-height:1.6}.prototype-main .answer-bars .bar-row-bar{background:var(--primary)}
@media(min-width:992px){.prototype-main .prototype-card{grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:24px 48px}.prototype-next-grid{grid-template-columns:repeat(3,1fr)}}
@media(max-width:599px){.prototype-header{padding:10px 16px;gap:8px;min-height:70px}.prototype-header .brand{font-size:17px;max-width:165px;line-height:1.1}.prototype-tools{gap:5px}.prototype-tools a,.prototype-tools button,.prototype-menu summary{padding:10px;min-width:44px}.prototype-main{padding:32px 16px 56px}.prototype-intro{margin-bottom:32px}.prototype-intro h1{font-size:36px}.prototype-lead{font-size:19px}.prototype-main .question-thread{padding-left:24px;gap:42px}.prototype-main .thread-step::before{left:-24px;width:14px;height:14px}.prototype-main .question-thread::before{left:6px}.prototype-main .thread-step>h2{font-size:29px}.prototype-main .prototype-card{padding:22px 18px 0;gap:24px}.prototype-main .prototype-details{margin:0 -18px}.prototype-details>summary,.prototype-details-body{padding-inline:18px}.prototype-figure{font-size:37px}.prototype-answer p{font-size:17px}.prototype-review{padding:4px 16px;gap:10px;font-size:13px}.prototype-source{font-size:13px}.prototype-line{height:250px}.prototype-legend{font-size:13px}.prototype-main .bar-row{font-size:14px}.prototype-related{margin-top:48px}.prototype-related h2{font-size:28px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
'''

JS=r'''
(() => {
  const root=document.documentElement;
  const language=root.lang;
  const button=document.querySelector('[data-theme-toggle]');
  function setTheme(theme){root.dataset.theme=theme;localStorage.setItem('mockup-theme',theme);if(button){button.textContent=theme==='dark'?'☀':'◐';button.setAttribute('aria-pressed',String(theme==='dark'));}}
  setTheme(localStorage.getItem('mockup-theme') || (matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
  button?.addEventListener('click',()=>setTheme(root.dataset.theme==='dark'?'light':'dark'));
  function svgNode(tag,attributes,text){const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attributes))node.setAttribute(key,String(value));if(text!==undefined)node.textContent=String(text);return node;}
  function number(value){return new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value).replace('-','−');}
  for(const holder of document.querySelectorAll('[data-line-chart]')){
    let data=JSON.parse(holder.querySelector('script').textContent);
    const svg=holder.querySelector('svg');
    function draw(){
      const width=Math.max(220,holder.clientWidth),height=250,left=48,right=14,top=14,bottom=38;
      svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.replaceChildren();
      const values=data.series.flatMap(series=>series.points.map(point=>point.y).filter(value=>typeof value==='number'&&Number.isFinite(value)));
      if(!values.length)return;
      let low=Math.min(...values),high=Math.max(...values);const span=high-low||Math.abs(high)*.1||1;const power=10**Math.floor(Math.log10(span/4));const step=[1,2,2.5,5,10].map(v=>v*power).find(v=>v>=span/4)||power*10;low=Math.floor(low/step)*step;high=Math.ceil(high/step)*step;if(low===high){low-=step;high+=step;}
      const keys=[...new Set(data.series.flatMap(series=>series.points.map(point=>String(point.x))))].sort();
      const time=key=>{const match=/^(\d{4})(?:[- ]?(?:Q|T)([1-4]))?/.exec(String(key));return match?Number(match[1])+(Number(match[2]||1)-1)/4:keys.indexOf(String(key));};
      const start=time(keys[0]),end=time(keys.at(-1));
      const x=key=>left+((time(key)-start)/Math.max(.25,end-start))*(width-left-right);
      const y=value=>height-bottom-((value-low)/(high-low))*(height-top-bottom);
      for(let value=low;value<=high+step/100;value+=step){const ordinate=y(value);svg.append(svgNode('line',{x1:left,x2:width-right,y1:ordinate,y2:ordinate,class:'grid-line'}));svg.append(svgNode('text',{x:left-7,y:ordinate+4,'text-anchor':'end'},number(value)));}
      const tickIndices=[...new Set([0,Math.round((keys.length-1)/3),Math.round((keys.length-1)*2/3),keys.length-1])];
      for(const index of tickIndices){const key=keys[index];svg.append(svgNode('text',{x:x(key),y:height-12,'text-anchor':index===0?'start':index===keys.length-1?'end':'middle'},key));}
      for(const [seriesIndex,series]of data.series.entries()){
        let path='',previous=null;
        for(const point of series.points){const key=String(point.x);const broken=(series.breaks||data.breaks||[]).some(value=>key.startsWith(String(value))&&previous!==null&&!String(previous).startsWith(String(value)));if(point.y===null||!Number.isFinite(point.y)){previous=null;continue;}path+=(previous===null||broken?'M':'L')+x(key).toFixed(2)+','+y(point.y).toFixed(2)+' ';previous=key;}
        svg.append(svgNode('path',{d:path,class:`series-path series-${seriesIndex}`}));
      }
      for(const boundary of data.breaks||[]){const key=keys.find(value=>value.startsWith(String(boundary)));if(key)svg.append(svgNode('line',{x1:x(key),x2:x(key),y1:top,y2:height-bottom,class:'break-line'}));}
    }
    holder.addEventListener('chart-update',()=>{data=JSON.parse(holder.querySelector('script').textContent);draw();});
    new ResizeObserver(draw).observe(holder);draw();
  }
  const territoryPicker=document.querySelector('[data-territory-picker]');
  if(territoryPicker){
    const data=JSON.parse(document.querySelector('[data-territory-data]').textContent);
    const money=value=>new Intl.NumberFormat(language,{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(value);
    const words=language==='it'?['Entrate','Spese al netto degli interessi']:['Revenue','Spending excluding interest'];
    function updateTable(step,rows){
      const body=step.querySelector('tbody');body.replaceChildren();
      for(const values of rows){const row=document.createElement('tr');values.forEach((value,i)=>{const cell=document.createElement(i===0?'th':'td');cell.textContent=typeof value==='number'?number(value):value;row.append(cell);});body.append(row);}
      const headings=[...step.querySelectorAll('thead th')].map(cell=>cell.textContent);const csv=[headings,...rows].map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\n');const anchor=step.querySelector('a[download]');if(anchor.dataset.objectUrl)URL.revokeObjectURL(anchor.dataset.objectUrl);const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));anchor.href=url;anchor.dataset.objectUrl=url;
    }
    territoryPicker.addEventListener('change',()=>{
      const area=data.byCode[territoryPicker.value],name=area.name[language],component=document.querySelector('#components'),history=document.querySelector('#history');
      component.querySelector('.prototype-figure').textContent=money(area.balancePerCapita);
      component.querySelector('.prototype-answer p').textContent=language==='it'?`In ${name}, nel ${area.year} i CPT attribuiscono ${money(area.revenuePerCapita)} di entrate e ${money(area.spendingPerCapita)} di spesa al netto degli interessi per abitante. Il residuo è ${money(area.balancePerCapita)} per abitante.`:`In ${name} in ${area.year}, CPT data attribute ${money(area.revenuePerCapita)} in revenue and ${money(area.spendingPerCapita)} in spending excluding interest per resident. The residual is ${money(area.balancePerCapita)} per resident.`;
      component.querySelector('.prototype-chart-title').textContent=language==='it'?`Entrate e spese per abitante · ${name} · ${area.year}`:`Revenue and spending per resident · ${name} · ${area.year}`;
      const values=[area.revenuePerCapita,area.spendingPerCapita],max=data.comparisonMaximum||Math.max(...values);
      component.querySelectorAll('.comparison-row').forEach((row,i)=>{row.querySelector('.comparison-value').textContent=number(values[i]);row.querySelector('.comparison-bar').style.width=(values[i]/max*100)+'%';});
      updateTable(component,values.map((v,i)=>[words[i],v]));
      const first=area.history[0],last=area.history.at(-1);
      history.querySelector('.prototype-figure').textContent=money(last.balance);
      history.querySelector('.prototype-answer p').textContent=language==='it'?`In ${name} il residuo per abitante passa da ${money(first.balance)} nel ${first.year} a ${money(last.balance)} nel ${last.year}. Sono euro correnti, senza correzione per l’inflazione.`:`In ${name}, the residual per resident changes from ${money(first.balance)} in ${first.year} to ${money(last.balance)} in ${last.year}. These are current euros, without inflation adjustment.`;
      const holder=history.querySelector('[data-line-chart]'),script=holder.querySelector('script'),line=JSON.parse(script.textContent);line.series=[{name,points:area.history.map(p=>({x:String(p.year),y:p.balance}))}];script.textContent=JSON.stringify(line);holder.dispatchEvent(new Event('chart-update'));
      history.querySelector('.prototype-legend span').lastChild.textContent=name;
      const head=history.querySelectorAll('thead th');head[1].textContent=name;
      updateTable(history,area.history.map(p=>[p.year,p.balance]));
    });
  }
  for(const form of document.querySelectorAll('[data-placement]')){
    const data=JSON.parse(form.querySelector('script').textContent);
    const thresholds=data.rows.slice().sort((a,b)=>a.value-b.value);
    const input=form.querySelector('input'),output=form.querySelector('output');
    input.addEventListener('input',()=>{
      const value=Number(input.value);if(input.value===''||!Number.isFinite(value)){output.textContent='';return;}
      if(data.bands){
        const band=data.bands.find(band=>band.lower===0&&band.upper===0?value===0:band.lower===null?value<band.upper:band.upper===null?value>band.lower:band.upper===0?value>=band.lower&&value<0:value>band.lower&&value<=band.upper);
        if(!band){output.textContent=language==='it'?'Classe non disponibile.':'Class unavailable.';return;}
        const range=band.lower===null?(language==='it'?`Meno di ${number(band.upper)} €`:`Below €${number(band.upper)}`):band.upper===null?(language==='it'?`Oltre ${number(band.lower)} €`:`Over €${number(band.lower)}`):band.lower===0&&band.upper===0?'0 €':language==='it'?`Da ${number(band.lower)} a ${number(band.upper)} €`:`€${number(band.lower)} to €${number(band.upper)}`;
        output.textContent=(language==='it'?'Classe ufficiale MEF: ':'Official MEF class: ')+range;
        if(typeof band.averageNetTaxPerTaxpayer==='number')output.textContent+=language==='it'?`. IRPEF netta media osservata: ${number(band.averageNetTaxPerTaxpayer)} € per contribuente, su ${number(band.taxpayerCount)} contribuenti della classe. È la media della classe, non il calcolo della tua imposta personale.`:`. Observed average net IRPEF: €${number(band.averageNetTaxPerTaxpayer)} per taxpayer, across ${number(band.taxpayerCount)} taxpayers in this class. This is the class average, not a calculation of your personal tax bill.`;
        else output.textContent+=language==='it'?'. Nessun percentile è stimato dentro la fascia.':'. No percentile is estimated inside the band.';
        return;
      }
      const low=thresholds.filter(row=>row.value<=value).at(-1),high=thresholds.find(row=>row.value>value);const label=row=>typeof row.label==='object'?row.label[language]:row.label;
      output.textContent=language==='it'?(low&&high?`Fra ${label(low)} (${number(low.value)} €) e ${label(high)} (${number(high.value)} €).`:low?`Da ${label(low)} (${number(low.value)} €) in su.`:`Sotto ${label(high)} (${number(high.value)} €).`):(low&&high?`Between ${label(low)} (€${number(low.value)}) and ${label(high)} (€${number(high.value)}).`:low?`At or above ${label(low)} (€${number(low.value)}).`:`Below ${label(high)} (€${number(high.value)}).`);
      output.textContent+=language==='it'?' Nessuna posizione è stimata fra le soglie pubblicate.':' No position is estimated between published thresholds.';
    });
  }
})();
'''

CSS+='\n.prototype-main .question-thread{width:100%;margin-inline:0}.prototype-main .prototype-card{align-items:start}.prototype-menu-links a{display:flex;align-items:center;min-height:46px}.prototype-details-body a{min-width:44px;padding-inline:5px}\n'
CSS+='\n.prototype-table a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--primary)}.prototype-placement select{font:inherit;max-width:100%;width:100%;min-height:48px;padding:12px;border:1px solid var(--line-strong);border-radius:var(--radius);background:var(--card);color:var(--ink);margin-bottom:24px}\n'
CSS+='\n.prototype-table-scroll.is-wide table{min-width:720px}.prototype-paired h3{font-size:16px;margin:18px 0 4px}.prototype-main .prototype-card.is-wide-card{grid-template-columns:1fr}\n'

def localized_data(value,lang):
    if isinstance(value,dict):
        if set(value)>= {'it','en'}:return tr(value,lang)
        return {k:localized_data(v,lang) for k,v in value.items()}
    if isinstance(value,list):return [localized_data(v,lang) for v in value]
    return value

def rows_for_table(chart,lang):
    kind=chart['kind']
    if kind=='placement' and any('averageNetTaxPerTaxpayer' in band for band in chart.get('bands',[])):
        return [text('Classe ufficiale MEF','Official MEF class',lang),text('Contribuenti','Taxpayers',lang),text('IRPEF netta media · euro','Average net IRPEF · euros',lang)],[[tr(b['label'],lang),b['taxpayerCount'],b['averageNetTaxPerTaxpayer']] for b in chart['bands']]
    if kind=='panels':
        allrows=[]
        for panel in chart['panels']:
            columns,rows=rows_for_table(panel,lang)
            allrows.extend([[tr(panel.get('title',''),lang),row[0],' · '.join(columns[1:]),' / '.join(str(v) for v in row[1:])] for row in rows])
        return [text('Grafico','Chart',lang),text('Periodo o voce','Period or item',lang),text('Serie','Series',lang),text('Valori','Values',lang)],allrows
    if kind=='line':
        series=chart['series']; keys=sorted({str(p['x']) for s in series for p in s['points']})
        return [text('Periodo','Period',lang)]+[tr(s['name'],lang) for s in series],[[x]+[next((p['y'] for p in s['points'] if str(p['x'])==x),None) for s in series]for x in keys]
    if kind=='definition':return [text('Termine','Term',lang),text('Significato','Meaning',lang)],[[tr(i['term'],lang),tr(i['description'],lang)]for i in chart['items']]
    if kind in ['table','paired']:return [tr(c,lang)for c in chart['columns']],[[row['label']]+list(row.get('cells',[]))for row in chart.get('tableRows',chart['rows'])]
    if kind=='range':return [text('Fascia','Group',lang),text('Da','From',lang),text('A','To',lang)],[[tr(r['label'],lang),r['low'],r['high']]for r in chart['rows']]
    return [text('Voce','Item',lang),tr(chart.get('unit',''),lang)],[[tr(r['label'],lang)+(' · '+r['official']if r.get('official')else''),r.get('value')]for r in chart.get('tableRows',chart.get('rows',[]))]

def cell_html(value,lang):
    label=html.escape(fmt(value,lang,0 if isinstance(value,int) else 1) if isinstance(value,(int,float)) else tr(value,lang))
    if isinstance(value,dict) and value.get('url'):
        url=value['url']
        if url.startswith('data/') and lang=='en':url='../'+url
        return '<a href="'+html.escape(url,quote=True)+'">'+label+'</a>'
    return label

def table(chart,lang):
    columns,rows=rows_for_table(chart,lang)
    return '<div class="prototype-table-scroll'+(' is-wide' if len(columns)>=5 else '')+'" tabindex="0" role="region" aria-label="'+text('Tabella dei dati','Data table',lang)+'"><table class="prototype-table"><thead><tr>'+''.join('<th scope="col">'+html.escape(c)+'</th>'for c in columns)+'</tr></thead><tbody>'+''.join('<tr>'+''.join(('<th scope="row">'if i==0 else'<td>')+cell_html(v,lang) +('</th>'if i==0 else'</td>')for i,v in enumerate(row))+'</tr>'for row in rows)+'</tbody></table></div>'

def chart_html(chart,lang,key):
    kind=chart['kind'];title='<p class="prototype-chart-title">'+esc(chart.get('title',''),lang)+'</p>';unit='<p class="prototype-chart-unit">'+esc(chart.get('unit',''),lang)+'</p>'
    if kind=='placement' and any('averageNetTaxPerTaxpayer' in band for band in chart.get('bands',[])):
        return title+unit+placement_form(chart,lang,key)
    if kind=='panels':return title+unit+'<div class="prototype-panels">'+''.join('<section>'+chart_html(panel,lang,key+'-'+str(i))+'</section>' for i,panel in enumerate(chart['panels']))+'</div>'
    if kind=='line':
        chartdata=localized_data(chart,lang)
        return title+unit+'<div data-line-chart><svg class="prototype-line" role="img" aria-label="'+esc(chart.get('title',''),lang)+'"></svg><script type="application/json">'+json.dumps(chartdata,ensure_ascii=False).replace('</','<\\/')+'</script></div><div class="prototype-legend">'+''.join('<span><i class="series-'+str(i)+'"></i>'+esc(s['name'],lang)+'</span>'for i,s in enumerate(chart['series']))+'</div>'
    if kind=='definition':return title+'<dl class="prototype-definition">'+''.join('<dt>'+('<a href="'+esc(i['url'])+'">'+esc(i['term'],lang)+'</a>' if i.get('url') else esc(i['term'],lang))+'</dt><dd>'+esc(i['description'],lang)+'</dd>'for i in chart['items'])+'</dl>'
    if kind=='table':return title+unit+('<p class="prototype-table-hint">'+text('Sul telefono, scorri la tabella per leggere tutte le colonne.','On a phone, swipe the table to read all columns.',lang)+'</p>' if len(chart['columns'])>=5 else '')+table(dict(chart,tableRows=chart['rows']),lang)
    if kind=='paired':
        maximum=max([v for row in chart['rows'] for v in row['cells']]+[1])
        return title+unit+'<div class="prototype-paired">'+''.join('<section><h3>'+esc(row['label'],lang)+'</h3><ul class="bar-rows">'+''.join('<li class="bar-row"><span class="bar-row-name">'+esc(chart['columns'][i+1],lang)+'</span><span class="bar-row-figure">'+fmt(value,lang)+'%</span><span class="bar-row-track"><span class="bar-row-bar '+('is-context' if i else '')+'" style="width:'+str(value/maximum*100)+'%"></span></span></li>' for i,value in enumerate(row['cells']))+'</ul></section>' for row in chart['rows'])+'</div>'
    rows=chart.get('rows',[])
    if kind=='stack':return title+unit+'<div class="prototype-stack" role="img" aria-label="'+esc(chart.get('title',''),lang)+'">'+''.join('<i style="width:'+str(r['value'])+'%"></i>'for r in rows)+'</div><ul class="prototype-legend-list">'+''.join('<li><span>'+esc(r['label'],lang)+'</span><b>'+fmt(r['value'],lang)+'%</b></li>'for r in rows)+'</ul>'
    if kind=='range':
        lo=min(r['low']for r in rows);hi=max(r['high']for r in rows);span=hi-lo or 1
        return title+unit+'<ul class="bar-rows">'+''.join('<li class="bar-row"><span class="bar-row-name">'+esc(r['label'],lang)+'</span><span class="bar-row-figure">'+fmt(r['low'],lang,0)+'–'+fmt(r['high'],lang,0)+'</span><span class="prototype-range-track"><i style="left:'+str((r['low']-lo)/span*100)+'%;width:'+str((r['high']-r['low'])/span*100)+'%"></i></span></li>'for r in rows)+'</ul>'
    numeric=[r['value']for r in rows if isinstance(r.get('value'),(int,float))]
    maxvalue=max([abs(v)for v in numeric]+[1]);negative=any(v<0 for v in numeric)
    def row_html(row):
        value=row.get('value');w=abs(value)/maxvalue*100 if isinstance(value,(int,float))else 0
        if kind=='dots':mark='<span class="prototype-dot-track"><i style="left:'+str((value+maxvalue)/(2*maxvalue)*100 if negative else w)+'%"></i></span>'
        elif negative:
            mark='<span class="bar-row-track" style="position:relative"><i style="position:absolute;left:50%;top:0;height:100%;border-left:1px solid var(--axis-line)"></i><span class="bar-row-bar" style="position:absolute;left:'+str(50-w/2 if value<0 else 50)+'%;width:'+str(w/2)+'%"></span></span>'
        else:mark='<span class="bar-row-track"><span class="bar-row-bar'+(' is-context'if row.get('context')else'')+'" style="width:'+str(w)+'%"></span></span>'
        return '<li class="bar-row bar-row-static"><span class="bar-row-name">'+esc(row['label'],lang)+'</span><span class="bar-row-figure">'+fmt(value,lang,chart.get('digits',1))+'</span>'+mark+'</li>'
    result=title+unit+'<ul class="bar-rows answer-bars">'+''.join(row_html(r)for r in rows)+'</ul>'
    if kind=='placement':result+=placement_form(chart,lang,key)
    return result

def placement_form(chart,lang,key):
    return '<div class="prototype-placement" data-placement><label for="placement-'+key+'">'+esc(chart.get('inputLabel',{'it':'E il tuo valore?','en':'And your value?'}),lang)+'</label><input type="number" step="any" id="placement-'+key+'" inputmode="decimal" placeholder="'+esc(chart.get('inputUnit','€'),lang)+'"><output aria-live="polite"></output><script type="application/json">'+json.dumps({'rows':chart['rows'],'bands':chart.get('bands')},ensure_ascii=False).replace('</','<\\/')+'</script></div>'

def read_decision(page):
    review=json.loads((BASE/'review-decisions.json').read_text(encoding='utf-8'))
    expected=review[page['id']]['questions']
    selected=page['sections']
    if [s['question']['it'] for s in selected]!=expected:raise ValueError('Review question mismatch '+page['id'])
    return selected,{'source':'Revisione dei 29 commenti · 29 ottobre 2026','rationale':review[page['id']]['rationale']}

def shell(title,body,lang,pages,slug=None):
    prefix='../' if lang=='en' else ''
    home='index.html';other=('../'+(slug+'.html'if slug else'index.html')) if lang=='en' else ('en/'+(slug+'.html'if slug else'index.html'))
    menu=''.join('<a href="'+p['id']+'.html">'+esc(p['label'],lang)+'</a>'for p in pages)
    return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+html.escape(title)+' · Come siamo messi?</title><link rel="stylesheet" href="'+prefix+'assets/tokens-italia.css"><link rel="stylesheet" href="'+prefix+'assets/styles.css"><link rel="stylesheet" href="'+prefix+'assets/mockup.css"></head><body><div class="prototype-review"><a href="'+home+'">'+text('Tutti i mockup aggiornati','All updated mockups',lang)+'</a><a href="'+'decisioni.html">'+text('Revisione dei commenti','Comment review',lang)+'</a></div><header class="prototype-header"><a class="brand" href="'+home+'"><span class="brand-mark" aria-hidden="true">▥</span> Come siamo messi?</a><div class="prototype-tools"><a href="'+other+'" lang="'+('it'if lang=='en'else'en')+'">'+('IT'if lang=='en'else'EN')+'</a><button data-theme-toggle type="button" aria-label="'+text('Tema scuro','Dark theme',lang)+'" aria-pressed="false">◐</button><details class="prototype-menu"><summary aria-label="'+text('Menu delle pagine','Page menu',lang)+'">☰</summary><div class="prototype-menu-links">'+menu+'</div></details></div></header>'+body+'<footer class="prototype-footer"><b>Come siamo messi?</b><p>'+text('Mockup aggiornato per la revisione. Dati ufficiali e calcoli del portale dichiarati accanto a ogni risposta.','Updated mockup for review. Official data and portal calculations declared beside each answer.',lang)+'</p><nav><a href="'+home+'">'+text('Tutte le pagine','All pages',lang)+'</a><a href="catalogo.html">'+text('Fonti e dati','Sources and data',lang)+'</a><a href="vocabolario.html">'+text('Vocabolario','Glossary',lang)+'</a></nav></footer><script>'+JS+'</script></body></html>'

def glossary_index(page,lang):
    if not page.get('glossaryEntries'):return ''
    entries=page['glossaryEntries'][lang]
    return '<details class="prototype-glossary-index"><summary>'+text('Indice delle 23 parole','Index of 23 terms',lang)+'</summary><nav>'+''.join('<a href="#term-'+esc(e['id'])+'">'+esc(e['term'])+'</a>' for e in entries)+'</nav></details>'

def territory_selector(page,lang):
    data=page.get('territories')
    if not data:return ''
    return '<div class="prototype-placement"><label for="territory-picker">'+text('Scegli il territorio','Choose a territory',lang)+'</label><select id="territory-picker" data-territory-picker>'+''.join('<option value="'+esc(o['code'])+'"'+(' selected' if o['code']==data['selected'] else '')+'>'+esc(o['label'],lang)+'</option>' for o in data['options'])+'</select><script type="application/json" data-territory-data>'+json.dumps(data,ensure_ascii=False).replace('</','<\\/')+'</script></div>'

def glossary_dictionary(page,lang):
    if not page.get('glossaryEntries'):return ''
    entries=page['glossaryEntries'][lang]
    publishers={'rgs':'Ragioneria Generale dello Stato','normattiva':'Normattiva','agenzia-entrate':'Agenzia delle Entrate','eurostat':'Eurostat','istat':'ISTAT','bancaditalia':'Banca d’Italia','cpt':'Conti Pubblici Territoriali'}
    body='<section class="prototype-dictionary"><h2>'+text('Tutte le parole','All terms',lang)+'</h2>'
    for entry in entries:
        links=[]
        for path in entry['pages']:
            slug=path.strip('/').split('#')[0] or 'home'
            links.append('<a href="'+slug+'.html">'+html.escape(slug.replace('-',' ').capitalize())+'</a>')
        body+='<article id="term-'+entry['id']+'"><h3>'+html.escape(entry['term'])+'</h3><p class="prototype-chart-unit">'+text('Nome ufficiale: ','Official name: ',lang)+html.escape(entry['official'])+'</p><p>'+html.escape(entry['definition'])+'</p><nav>'+''.join(links)+'<a href="'+html.escape(entry['source']['url'],quote=True)+'">'+html.escape(publishers[entry['source']['publisher']])+'</a></nav></article>'
    return body+'</section>'

def source_links(section,lang):
    return ' '.join('<a href="'+esc(item['url'])+'" target="_blank" rel="noopener">'+esc(item['label'],lang)+'</a>' for item in section.get('sourceLinks',[{'url':section['sourceUrl'],'label':{'it':'Apri la fonte ufficiale','en':'Open the official source'}}]))

legacy_chart_html=chart_html
legacy_rows_for_table=rows_for_table
def chart_html(chart,lang,key):
    if chart['kind']=='placement':
        return '<p class="prototype-chart-title">'+esc(chart.get('title',''),lang)+'</p><p class="prototype-chart-unit">'+esc(chart.get('unit',''),lang)+'</p>'+placement_form(chart,lang,key)
    revised=render_review_chart(chart,lang,key,esc,tr,fmt)
    return revised if revised is not None else legacy_chart_html(chart,lang,key)
def rows_for_table(chart,lang):
    revised=review_rows(chart,lang,tr)
    return revised if revised is not None else legacy_rows_for_table(chart,lang)
CSS+=REVIEW_CSS+'\n.prototype-review-note a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--primary)}\n'

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--only-home',action='store_true');parser.add_argument('--pages',nargs='*');args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True);(OUT/'en').mkdir(exist_ok=True);(OUT/'data').mkdir(exist_ok=True);(OUT/'assets'/'fonts').mkdir(parents=True,exist_ok=True)
    (OUT/'assets'/'styles.css').write_text((ROOT/'public'/'styles.css').read_text(encoding='utf-8').replace('url(/fonts/','url(fonts/'),encoding='utf-8');shutil.copy(ROOT/'public'/'vendor'/'tokens-italia.css',OUT/'assets'/'tokens-italia.css')
    for p in (ROOT/'public'/'fonts').glob('*'):
        if p.suffix=='.txt':(OUT/'assets'/'fonts'/p.name).write_text('\n'.join(line.rstrip() for line in p.read_text(encoding='utf-8').splitlines())+'\n',encoding='utf-8')
        else:shutil.copy(p,OUT/'assets'/'fonts'/p.name)
    (OUT/'assets'/'mockup.css').write_text(CSS+'\n.prototype-panels{display:grid;gap:28px}.prototype-glossary-index{margin:0 0 32px}.prototype-glossary-index summary{min-height:48px;padding:12px;cursor:pointer}.prototype-glossary-index nav,.prototype-dictionary nav{display:flex;flex-wrap:wrap;gap:8px}.prototype-glossary-index a,.prototype-dictionary a{display:inline-flex;align-items:center;min-height:44px;padding:10px;color:var(--primary)}.prototype-dictionary{margin-top:64px}.prototype-dictionary article{padding:24px 0;border-bottom:1px solid var(--line);scroll-margin-top:24px}.prototype-dictionary h3{font-size:26px;margin:0 0 8px}.prototype-dictionary p{font-size:17px;line-height:1.6}.prototype-definition a{display:inline-flex;align-items:center;min-height:44px;color:var(--primary)}',encoding='utf-8')
    pages=[json.loads(p.read_text(encoding='utf-8-sig'))for p in sorted((BASE/'content').glob('*.json'))]
    if args.only_home:pages=[p for p in pages if p['id']=='home']
    if args.pages:pages=[p for p in pages if p['id'] in args.pages]
    pages.sort(key=lambda p:(p['id']!='home',p['id']))
    if not args.only_home and not args.pages and len(pages)!=17:raise ValueError('Expected17 contentpages, got '+str(len(pages)))
    for path in (BASE/'evidence').rglob('*'):
        if path.is_file() and path.suffix in ['.csv','.json']:
            target=OUT/'data'/'evidence'/path.relative_to(BASE/'evidence');target.parent.mkdir(parents=True,exist_ok=True);shutil.copy(path,target)
    manifest=[]
    for page in pages:
        sections,decision=read_decision(page);page=dict(page,sections=sections)
        for name in page.get('snapshotFiles',[]):
            (OUT/'data'/'snapshots').mkdir(exist_ok=True)
            shutil.copy(ROOT/'public'/'data'/(name+'.json'),OUT/'data'/'snapshots'/(name+'.json'))
        (OUT/'data'/(page['id']+'.json')).write_text(json.dumps(page,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        for lang in ['it','en']:
            title=text('Come siamo messi?','How are we doing?',lang) if page['id']=='home' else esc(sections[0]['question'],lang)
            body='<main class="prototype-main"><div class="prototype-intro"><p class="eyebrow">'+esc(page['group'],lang)+' · '+esc(page['label'],lang)+'</p><h1>'+title+'</h1><p class="prototype-lead">'+esc(page['lead'],lang)+'</p></div>'+glossary_index(page,lang)+'<ol class="question-thread">'
            for i,section in enumerate(sections):
                chart=section['chart'];key=page['id']+'-'+section['key'];columns,rows=rows_for_table(chart,lang)
                stream=io.StringIO();writer=csv.writer(stream,lineterminator="\n");writer.writerow(columns);writer.writerows([[tr(v,lang) if isinstance(v,dict) else v for v in row]for row in rows]);csvname=key+'-'+lang+'.csv';(OUT/'data'/csvname).write_text('\ufeff'+stream.getvalue(),encoding='utf-8',newline='\n')
                relative='../'if lang=='en'else''
                figure=esc(section.get('figure',''),lang)
                body+='<li class="thread-step" id="'+section['key']+'"><p class="thread-question">'+text(f'Domanda {i+1} di {len(sections)}',f'Question {i+1} of {len(sections)}',lang)+'</p>'
                if i>0 or page['id']=='home':body+='<h2>'+esc(section['question'],lang)+'</h2>'
                if page.get('territories') and section['key']=='components':body+=territory_selector(page,lang)
                body+='<article class="analysis-card prototype-card'+(' is-wide-card' if chart['kind']=='government-changes' or chart['kind']=='table' and len(chart['columns'])>=5 else '')+'"><div class="prototype-answer"><b class="prototype-figure">'+figure+'</b><span class="prototype-unit">'+esc(section.get('unit',''),lang)+'</span><p>'+esc(section['answer'],lang)+'</p>'+('<aside class="review-note">'+esc(section['note'],lang)+'</aside>' if section.get('note') else '')+'</div><div class="prototype-visual">'+chart_html(chart,lang,key)+'<p class="prototype-source">'+text('Fonte: ','Source: ',lang)+esc(section['source'])+'</p></div><details class="prototype-details"><summary>'+text('Dati, metodo e fonte','Data, method and source',lang)+'</summary><div class="prototype-details-body"><p>'+esc(section['method'],lang)+'</p>'+source_links(section,lang)+'<p class="prototype-table-hint">'+text('La tabella riporta i valori del grafico. Se serve, scorre in orizzontale.','The table contains the chart values. Scroll horizontally if needed.',lang)+'</p>'+table(chart,lang)+'<a download href="'+relative+'data/'+csvname+'">CSV</a> · <a download href="'+relative+'data/'+page['id']+'.json">JSON</a></div></details></article>'
                if i<len(sections)-1 and section.get('bridge'):body+='<p class="prototype-bridge">'+esc(section['bridge'],lang)+'</p>'
                body+='</li>'
            body+='</ol>'+glossary_dictionary(page,lang)+'<section class="prototype-related"><h2>'+text('Altre domande che puoi fare'if page['id']=='home'else'Dove andare adesso','Other questions you can ask'if page['id']=='home'else'Where to go next',lang)+'</h2><div class="prototype-next-grid">'
            related=[p for p in pages if p['id']not in ['catalogo','vocabolario']] if page['id']=='home' else[p for p in pages if p['id']in page.get('related',[])]
            for target in related:
                if target['id']==page['id']:continue
                ts,_=read_decision(target);body+='<a href="'+target['id']+'.html"><span>'+esc(target['label'],lang)+'</span><b>'+esc(ts[0]['question'],lang)+'</b></a>'
            body+='</div></section></main>'
            destination=OUT/('en'if lang=='en'else'')/(page['id']+'.html');destination.write_text(shell(tr(sections[0]['question'],lang),body,lang,pages,page['id']),encoding='utf-8')
        manifest.append({'id':page['id'],'questions':[s['question']for s in sections],'charts':[s['chart']['kind']for s in sections],'sources':[s['sourcePath']for s in sections],'editorial':decision})
    for lang in ['it','en']:
        body='<main class="prototype-main"><div class="prototype-intro"><p class="eyebrow">'+text('29 ottobre 2026 · 29 commenti rivisti','29 October 2026 · 29 comments addressed',lang)+'</p><h1>'+text('Una domanda tira l’altra.','One question leads to the next.',lang)+'</h1><p class="prototype-lead">'+text('17 pagine ridisegnate sul filo della home: una risposta subito, poi le domande che nascono leggendo i dati. Apri una pagina per vedere l’intero percorso.','17 pages redesigned around the home’s question thread: an immediate answer, then the questions raised by the data. Open a page to see the complete story.',lang)+'</p></div><div class="prototype-index-meta"><span>'+text('17 pagine complete','17 complete pages',lang)+'</span><span>IT / EN</span><span>'+text('Chiaro / scuro','Light / dark',lang)+'</span><span>'+text('Revisione dei commenti','Reader comment revision',lang)+'</span></div><div class="prototype-grid">'
        for page in pages:
            sections,decision=read_decision(page)
            body+='<a class="prototype-index-card" href="'+page['id']+'.html"><small>'+esc(page['label'],lang)+'</small><h2>'+esc(sections[0]['question'],lang)+'</h2><p>'+esc(sections[1]['question'],lang)+'</p><span>'+text(f'{len(sections)} domande · apri la pagina',f'{len(sections)} questions · open page',lang)+' →</span></a>'
        body+='</div><p class="prototype-review-note">'+text('Mockup aggiornati in base ai 29 commenti. La revisione è documentata punto per punto.','Mockups updated from all 29 comments, with a point-by-point review.',lang)+'</p></main>'
        (OUT/('en'if lang=='en'else'')/'index.html').write_text(shell(text('Tutti i mockup aggiornati','All updated mockups',lang),body,lang,pages),encoding='utf-8')
    for lang in ['it','en']:
        decisions='<main class="prototype-main"><div class="prototype-intro"><p class="eyebrow">Revisione dei commenti</p><h1>'+text('Le domande scelte, pagina per pagina','The selected questions, page by page',lang)+'</h1><p class="prototype-lead">'+text('Queste pagine incorporano i 29 commenti del lettore. Due Arena mirate hanno scelto lo standard dei confronti e i grafici sui periodi dei governi. I dati e le elaborazioni sono verificati separatamente.','These pages incorporate the reader’s 29 comments. Two focused Arenas selected the comparison standard and the government-period charts. Data and calculations are checked separately.',lang)+'</p></div>'
        for page in pages:
            selected,decision=read_decision(page)
            decisions+='<section style="margin-bottom:44px"><h2><a href="'+page['id']+'.html">'+esc(page['label'],lang)+'</a></h2><ol class="prototype-decision-list">'+''.join('<li>'+esc(s['question'],lang)+'</li>'for s in selected)+'</ol><p>'+esc(decision.get('rationale',{'it':'','en':''}),lang)+'</p></section>'
        decisions+='</main>'
        (OUT/('en'if lang=='en'else'')/'decisioni.html').write_text(shell(text('Revisione dei commenti','Comment review',lang),decisions,lang,pages,'decisioni'),encoding='utf-8')
    (BASE/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'pages':len(pages),'html':len(list(OUT.rglob('*.html'))),'sections':sum(len(item['questions'])for item in manifest),'output':str(OUT)},ensure_ascii=False))

if __name__=='__main__':main()
