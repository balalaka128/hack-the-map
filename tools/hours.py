"""Conservative calendar grammar: consume the entire input or return unknown."""
import re
from datetime import date
from tools.common import normalized

DAYS=dict(zip('dilluns dimarts dimecres dijous divendres dissabte diumenge'.split(),'Mo Tu We Th Fr Sa Su'.split()))
DAY='(?:'+'|'.join(DAYS)+')'
MONTHS=dict(zip('gener febrer marc abril maig juny juliol agost setembre octubre novembre desembre'.split(),'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()))
MONTH='(?:'+'|'.join(MONTHS)+')'
DAY_SELECTOR=re.compile(r'(?:de\s+)?'+DAY+r'\s+a\s+'+DAY+r'\b|(?:els?\s+)?'+DAY+r'(?:\s*(?:,|i)\s*'+DAY+r')*\b|cada dia\b|tots els dies\b|tota la setmana\b|caps? de setmana\b')
TIME=r'(\d{1,2})(?:[:.](\d{2}))?\s*h?'
TIME_RANGE=re.compile(r"(?:de\s*|d'\s*|des de\s*)?"+TIME+r'\s*(?:a|fins a|-)\s*'+TIME+r'(?!\d)')
DATE=r"(?:l'\s*)?(\d{1,2})\s*(?:(?:de\s+|d'\s*))?("+MONTH+r')'
PERIOD=re.compile(r'(?:de\s+|del\s+)'+DATE+r"\s+(?:al?\s+(?:l'\s*)?)"+DATE)
MONTH_PERIOD=re.compile(r"(?:de\s+|d')(?:(?:l')?)("+MONTH+r")\s+a\s+(?:l')?("+MONTH+r')\b')
SERVICES=re.compile(r'^(?:(?:servei de )?(?:esmorzar|dinar|berenar|sopar|rober|dutxes|dutxa|bugaderia|atencio al public)(?:\s*[/i]\s*(?:esmorzar|dinar|berenar|sopar))?\s*:?\s*)')


def clean_hours_text(text):
 # Table column labels are not a schedule. Never strip arbitrary prose.
 return re.sub(r'^\s*(?:(?:Període|Dies|Hores|Observacions|Preus)\s+)+','',text,flags=re.I).strip()

def _day(text):
 if text in ('cada dia','tots els dies','tota la setmana'):return 'Mo-Su'
 if text in ('cap de setmana','caps de setmana'):return 'Sa-Su'
 names=re.findall(DAY,text)
 return '-'.join(DAYS[n] for n in names) if re.search(r'\s+a\s+',text) else ','.join(DAYS[n] for n in names)

def _period(m):
 day1,month1,day2,month2=m.groups()
 try:
  date(2024,list(MONTHS).index(month1)+1,int(day1));date(2024,list(MONTHS).index(month2)+1,int(day2))
 except ValueError:return ''
 return f'{MONTHS[month1]} {int(day1):02d}-{MONTHS[month2]} {int(day2):02d}'

def parse_hours(text):
 s=normalized(clean_hours_text(text)).replace('’',"'").replace('‘',"'")
 s=re.sub(r'\s+',' ',s).strip()
 if re.search(r'\b(?:excepte|festiu\w*|amb cita|previa|aproximad\w*|segons|quan|variable)\b',s):return ''
 s=re.sub(r'\bdissabtes\b','dissabte',s);s=re.sub(r'\bdiumenges\b','diumenge',s);s=re.sub(r'\by\b','i',s)
 s=re.sub(r',\s+i\s+', ' i ', s)
 # These exact phrases are headings, not restrictions. Unknown prose stays.
 s=re.sub(r"horaris? d'obertura (?:del centre|com a refugi climatic)\.?",'',s)
 s=re.sub(r"els horaris corresponen als d'obertura com a refugi climatic\.?",'',s)
 if re.fullmatch(r'obert (?:les )?24 hores\.?',s.strip()):return '24/7'
 s=SERVICES.sub('',s,count=1)
 result={};period=''
 while s:
  s=s.lstrip(' ,;.:')
  if not s:break
  s=re.sub(r'^i\s+(?=(?:els? )?(?:'+DAY+r'))','',s)
  s=SERVICES.sub('',s,count=1)
  season=re.match(r"^horari d'(?:hivern|estiu):?\s+",s)
  if season:
   s=s[season.end():]
   if not PERIOD.match(s) and not MONTH_PERIOD.match(s):return '' 
  pm=PERIOD.match(s);mm=MONTH_PERIOD.match(s)
  if pm:
   period=_period(pm)
   if not period:return ''
   s=s[pm.end():].lstrip(' ,:')
  elif mm:period=MONTHS[mm[1]]+'-'+MONTHS[mm[2]];s=s[mm.end():].lstrip(' ,:')
  else:
   month_list=re.match(MONTH+r'(?:\s*(?:,|i)\s*'+MONTH+r')*\b',s)
   if month_list:
    period=','.join(MONTHS[m] for m in re.findall(MONTH,month_list[0]));s=s[month_list.end():].lstrip(' ,:')
  dm=DAY_SELECTOR.match(s)
  if not dm:return ''
  days=_day(dm[0]);s=s[dm.end():].lstrip(' ,:')
  if s.startswith('tancat'):
   s=s[len('tancat'):].lstrip();s=re.sub('^tancat\\b','',s).lstrip();times='off'
  elif s.startswith('obert 24 hores'):
   times='00:00-24:00';s=s[len('obert 24 hores'):]
  else:
   ranges=[]
   while True:
    tm=TIME_RANGE.match(s)
    if not tm:return ''
    h1,m1,h2,m2=[int(x or 0) for x in tm.groups()]
    if h1>23 or h2>24 or m1>59 or m2>59 or (h2==24 and m2):return ''
    ranges.append(f'{h1:02d}:{m1:02d}-{h2:02d}:{m2:02d}');s=s[tm.end():].lstrip()
    more=re.match(r'^(?:i|,)\s*(?=(?:de\s*|d\x27\s*)?\d)',s)
    if more:s=s[more.end():]
    elif not TIME_RANGE.match(s):break
   times=','.join(ranges)
  key=(period,days)
  if key in result:
   if ('off' in (result[key],times)) and result[key]!=times:return ''
   result[key]=','.join(dict.fromkeys(result[key].split(',')+times.split(',')))
  else:
   for (other_period,other_days) in result:
    if other_period==period and day_set(other_days)&day_set(days):return ''
   result[key]=times
 return '; '.join(' '.join(filter(None,[period,days,times])) for (period,days),times in result.items())

def day_set(selector):
 names=list(DAYS.values());result=set()
 for part in selector.split(','):
  if '-' in part:
   start,end=part.split('-');i=names.index(start);j=names.index(end)
   result.update(names[(i+k)%7] for k in range((j-i)%7+1))
  else:result.add(part)
 return result
