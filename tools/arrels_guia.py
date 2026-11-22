"""Parse saved guide only. Never resolve links or fetch remote pages."""
import re
from datetime import datetime
from tools.common import Document, feature, stable_id
from tools.sheet_data import appointment

SECTIONS={'alimentar-te':'food','higiene-salut':'hygiene','descansar':'rest','protegeix-les-teves-coses':'storage','recursos-dones':'women','atenciosanitaria':'health','drogues':'health','animals':'info','buscar-feina':'info','els-teus-drets':'info','agressions':'info'}
LABELS=re.compile(r'(Adreça\s*:|Com arribar\??\s*:?|Horari\s*:|Altres\s*:|Telèfon\s*:)',re.I)

def parse_page(path,category):
 doc=Document(path.read_text(encoding='utf-8'))
 root=next((n for n in doc.root.walk() if 'content-text-style' in n.attrs.get('class','')),doc.root)
 date=re.search(r'Última actualització:\s*(\d{2}/\d{2}/\d{4})',root.text())
 updated=datetime.strptime(date[1],'%d/%m/%Y').date().isoformat() if date else ''
 blocks=[];current=None;section='';context=[]
 # Headings delimit resources; h2 prose before a resource carries access restrictions.
 for n in root.walk():
  if n.tag in ('h2','h3','h4'):
   if current:blocks.append(current)
   if n.tag=='h2':section=n.text();context=[]
   current={'name':n.text(),'heading':n.tag,'section':section,'parts':[],'context':list(context)}
  elif n.tag in ('li','p') and not any(a.tag in ('li','p') for a in ancestors(n)):
   text=n.text()
   if current:current['parts'].append(text)
   if current and current['heading']=='h2' and n.tag=='p' and text and not LABELS.search(text):context.append(text)
 if current:blocks.append(current)
 points=[]
 for b in blocks:
  text=' '.join(b['parts']);parts=LABELS.split(text);values={}
  for i in range(1,len(parts),2):
   key=parts[i].strip().rstrip(':?').strip().lower();values.setdefault(key,[]).append(parts[i+1].strip())
  if not b['name'] or not values.get('adreça'):continue
  address='; '.join(values['adreça'])
  # Section context remains available as prose. Only this service's own fields
  # establish whether its particular schedule is by appointment.
  notes=' '.join(b['context']+values.get('altres',[]))
  own_access=' '.join(values.get('horari',[])+values.get('altres',[]))
  points.append(feature(id='arrels-'+stable_id(path.stem,b['section'],b['name'],address),name=b['name'],category=category,subcategory=b['section'],address=address,
   hours_text='; '.join(values.get('horari',[])),notes=notes,phone='; '.join(values.get('telèfon',[])),source='arrels-guia',
   source_url=f'https://www.arrelsfundacio.org/guia-practica/{path.stem}/',updated_at=updated,direct_access=True,needs_appointment=appointment(own_access)))
 if not points:raise ValueError(f'ARRELS: 0 places parsed from {path}; inspect markup before rebuilding')
 return points

def ancestors(n):
 n=n.parent
 while n:yield n;n=n.parent
