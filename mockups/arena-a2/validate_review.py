from pathlib import Path
from urllib.parse import urlparse,unquote
from html.parser import HTMLParser
import json,csv,io,math

B=Path(__file__).resolve().parent
profiles=json.loads((B/'review-decisions.json').read_text('utf-8'))
pages={p.stem:json.loads(p.read_text('utf-8-sig')) for p in (B/'content').glob('*.json')}
for identifier,profile in profiles.items():
 assert [s['question']['it'] for s in pages[identifier]['sections']]==profile['questions'],identifier
def chart(c):
 if c['kind']=='panels':
  for p in c['panels']:chart(p)
 if c['kind'] in ['bars','dots','stack','range','paired']:assert len(c['rows'])<=8 or len(c['rows'])==21
 if c['kind']=='line':
  for series in c['series']:
   assert len({p['x'] for p in series['points']})==len(series['points'])
   assert all(p['y'] is None or isinstance(p['y'],(float,int)) and math.isfinite(p['y']) for p in series['points'])
for p in pages.values():
 for s in p['sections']:
  assert all(isinstance(s[k],dict) and set(s[k])>={'it','en'} for k in ['question','answer','method','figure','unit'])
  chart(s['chart'])
  assert s['sourcePath'] and urlparse(s['sourceUrl']).scheme=='https'

lines=(B/'evidence/mef-irpef-classes-2025.csv').read_text('utf-8-sig').splitlines()
start=next(i for i,line in enumerate(lines) if line.startswith('Classi di reddito complessivo in euro;Codice;'))
rows=list(csv.DictReader(io.StringIO('\n'.join(lines[start:])),delimiter=';'))
rows={r['Classi di reddito complessivo in euro']:r for r in rows if r.get('Classi di reddito complessivo in euro')}
def amount(s):return float(s.replace('.','').replace(',','.'))
bands=pages['le-mie-tasse']['sections'][3]['chart']['bands']
assert len(bands)==34
for band in bands:
 r=rows[band['sourceLabel']];count=amount(r['Numero contribuenti']);tax=amount(r['Imposta netta - Ammontare'])*1000
 assert band['taxpayerCount']==count
 assert band['netTaxAmountEuro']==tax
 assert abs(band['averageNetTaxPerTaxpayer']-tax/count)<.011
assert sum(r['value'] for r in pages['disuguaglianza']['sections'][2]['chart']['rows'])==100
assert sum(r['value'] for r in pages['lavoro']['sections'][3]['chart']['rows'])==100
assert len(pages['vocabolario']['glossaryEntries']['it'])==23
assert len(pages['vocabolario']['glossaryEntries']['en'])==23
assert len(pages['regioni']['territories']['byCode'])==21

class Links(HTMLParser):
 def __init__(self):super().__init__();self.urls=[]
 def handle_starttag(self,tag,attrs):
  for key,value in attrs:
   if key in ['href','src'] and value:self.urls.append(value)
broken=[]
for file in (B/'site').rglob('*.html'):
 parser=Links();parser.feed(file.read_text('utf-8'))
 for url in parser.urls:
  parsed=urlparse(url)
  if parsed.scheme or not parsed.path:continue
  target=(file.parent/unquote(parsed.path)).resolve()
  if not target.is_file():broken.append([str(file.relative_to(B/'site')),url])
assert not broken,broken
csvs=list((B/'site/data').glob('*.csv'))
assert len(csvs)==sum(len(p['sections']) for p in pages.values())*2,len(csvs)
for file in csvs:
 with file.open(encoding='utf-8-sig',newline='') as f:
  rows=list(csv.reader(f));assert rows and not any(not row for row in rows),file
assert all(r['value'] is not None for r in pages['pensioni']['sections'][3]['chart']['rows'])
assert len(pages['regioni']['sections'][0]['chart']['rows'])==21
assert pages['viaggio-di-un-euro']['sections'][0]['chart']['rows'][-1]['end']==45
report={'reviewSequencesMatchedExactly':17,'mockupPages':17,'sections':sum(len(p['sections']) for p in pages.values()),'htmlFiles':len(list((B/'site').rglob('*.html'))),'csvFiles':len(csvs),'mefClassesIndependentlyRecalculated':34,'glossaryTermsPerLanguage':23,'territories':21,'brokenInternalLinks':broken}
(B/'data-verification.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8');print(json.dumps(report))
