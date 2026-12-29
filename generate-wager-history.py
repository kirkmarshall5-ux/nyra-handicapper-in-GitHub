"""Generate the compact display statistics from a separately verified frozen common cohort.
Usage: python generate-wager-history.py <cohort.json> <output.js>
No raw PP/chart data exported. All figures use $2 units, rounded to cents.
"""
import json,sys,hashlib,collections
from pathlib import Path
p=Path(sys.argv[1]);data=json.loads(p.read_text())
assert data['kind']=='RETROSPECTIVE_FOUR_MODEL_COMMON' and data['asOf']=='2026-12-28'
assert len(data['races'])==359 and collections.Counter(r['currency'] for r in data['races'])=={'USD':323,'CAD':36}
model=data['lockedModelVersions'][0]
assert model=='ca2CombinedValidation@CA2-COMBINED-VALIDATION-v2-shadow'
groups={}
keys=set()
for r in data['races']:
 k=(r['date'],r['track'].casefold(),r['number'])
 assert k not in keys and not r['issue'] and not r['fts'] and r['chart'] and r['win']>0 and r['exacta']>0 and r['exactaBase']>0
 keys.add(k)
 for m in data['lockedModelVersions']:
  evidence=r['models'][m];picks=evidence['picks']
  assert not evidence['reason'] and len(picks)==len(r['field'])>=4 and [p['rank'] for p in picks]==list(range(1,len(picks)+1)) and len({p['n'] for p in picks})==len(r['field']) and {p['n'] for p in picks}==set(r['field'])
 assert r['models'][model]['combinedEvidence']['verified']
 o=[p['n'] for p in r['models'][model]['picks']]
 assert len(r['finish'])==len(r['field']) and set(r['finish'])==set(r['field'])
 winner,second=r['finish'][:2]
 win=o[0]==winner
 payout=(2*r['exacta']*200+r['exactaBase'])//(2*r['exactaBase'])
 for section,name in [('currency',r['currency']),('track',r['track'])]:
  d=groups.setdefault(section,{}).setdefault(name,{'currency':r['currency'],'races':0,'wagers':{id:{'stakeCents':0,'returnCents':0,'hits':0} for id in ['win','exacta12','exacta123','exacta1234']}})
  assert d['currency']==r['currency'];d['races']+=1
  winb=d['wagers']['win'];winb['stakeCents']+=200;winb['returnCents']+=r['win'] if win else 0;winb['hits']+=int(win)
  for n,id in enumerate(['exacta12','exacta123','exacta1234'],1):
   hit=win and second in o[1:1+n];b=d['wagers'][id];b['stakeCents']+=200*n;b['returnCents']+=payout if hit else 0;b['hits']+=int(hit)
result={'schema':'nyra-independent-combined-wager-research-v1','asOf':data['asOf'],'sourceSHA256':hashlib.sha256(p.read_bytes()).hexdigest(),'lockedModel':model,'minimumTrackRaces':30,'unitCents':200,'groups':groups}
Path(sys.argv[2]).write_text('// Read-only retrospective aggregate; no live model or archive changes.\nexport const combinedIndependentResearch = '+json.dumps(result,indent=2,ensure_ascii=False)+';\n')
for c,r in groups['currency'].items():
 print(c,r['races'],[(id,round(100*(v['returnCents']-v['stakeCents'])/v['stakeCents'],2),v['hits']) for id,v in r['wagers'].items()])
