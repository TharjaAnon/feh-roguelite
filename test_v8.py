from pathlib import Path

"""v8 checks: data from FEH_Builds_Updated.xlsx, embedded icons, E..S / B..S ranks, kit icons, team comp, all-8-rivals, market grid, escort planner."""
import json, re, collections, openpyxl
from playwright.sync_api import sync_playwright
URL=Path(__file__).resolve().parent.joinpath('index.html').as_uri()
XL='/workspace/feh-charts/FEH_Builds_Updated.xlsx'
T11=['E','E+','D','D+','C','C+','B','B+','A','A+','S']; T5=['B','B+','A','A+','S']
ws=openpyxl.load_workbook(XL)['Builds']
X={}
for r in range(2,102):
    ch,t=ws[f'B{r}'].value,ws[f'C{r}'].value
    nm=ch if t=='Base' else f'{ch} ({t})'
    X[nm]=dict(stats=[int(ws.cell(r,c).value) for c in range(6,11)],weapon=ws[f'L{r}'].value,refine=ws[f'M{r}'].value,assist=ws[f'O{r}'].value,special=ws[f'Q{r}'].value,a=ws[f'S{r}'].value,b=ws[f'U{r}'].value,c=ws[f'W{r}'].value,wt=ws[f'E{r}'].value)
assert len(X)==100
cols=[[u['stats'][i] for u in X.values()] for i in range(5)]+[[sum(u['stats']) for u in X.values()]]
def mp(arr,v): return (sum(x<v for x in arr)+0.5*sum(x==v for x in arr))/len(arr)
def exp_ranks(n):
    s=X[n]['stats']; v=s+[sum(s)]
    return [T11[min(10,int(mp(cols[i],v[i])*11))] if i<5 else T5[min(4,int(mp(cols[i],v[i])*5))] for i in range(6)]
fails=[]
def chk(name,ok,detail=''):
    print(('PASS ' if ok else 'FAIL ')+name+(' '+str(detail) if detail and not ok else '')); 
    if not ok: fails.append(name)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True)
    pg=ctx.new_page(); errs=[]
    pg.on('console',lambda m:errs.append(m.text) if m.type in('error','warning') else None); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(600)
    # ---- data
    d=pg.evaluate("()=>{const V=FEH_DEBUG.versions();const all=Object.values(V).flat();return {chars:Object.keys(V).length,n:all.length,names:all,units:all.map(n=>{const u=FEH_DEBUG.unit(n);return {name:n,w:u.weapon,hp:u.hp,atk:u.atk,spd:u.spd,def:u.def,res:u.res,wn:u.weaponName,rf:u.refine,as:u.assist,sp:u.special,a:u.a,b:u.b,c:u.c,kit:u.kit,role:u.role,mv:u.move,ch:u.character,ti:u.title}})}}")
    chk('66 unique characters, 100 versions',d['chars']==66 and d['n']==100,(d['chars'],d['n']))
    names=set(d['names'])
    chk('Olympia + Mu present; Peony / Winter Ivy absent','Olympia' in names and 'Mu' in names and not any(n.startswith('Peony') or n.startswith('Ivy (Winter)') for n in names))
    chk('same 100 names as the chart',names==set(X))
    U={u['name']:u for u in d['units']}
    bad=[]
    for n,x in X.items():
        u=U[n]
        if [u['hp'],u['atk'],u['spd'],u['def'],u['res']]!=x['stats'] or u['wn']!=x['weapon'] or (u['rf'] or '')!=(x['refine'] or '') or (u['as'] or '')!=(x['assist'] or '') or u['sp']!=x['special'] or u['a']!=x['a'] or u['b']!=x['b'] or u['c']!=x['c']: bad.append(n)
        if not u['kit'].startswith('Weapon: ') or not u['kit'].endswith('Stats: '+' / '.join(map(str,x['stats']))): bad.append(n+' kit')
    chk('stats + structured kit + legacy kit text match the chart for all 100',not bad,bad[:5])
    chk('0 Seal Atk',not any('Seal Atk' in (u['a'],u['b'],u['c'],u['sp']) for u in U.values()))
    cc=collections.Counter(u['c'] for u in U.values())
    chk('C skills 33/33/34',sorted(cc.values())==[33,33,34] and set(cc)=={'Distant Guard','Close Guard','Threaten Atk'},dict(cc))
    staff={n for n,u in U.items() if u['w']=='Staff'}
    chk('Recover Assist on the 7 staff units only',len(staff)==7 and all(U[n]['as']=='Recover' for n in staff) and not any(u['as'] for n,u in U.items() if n not in staff),sorted(staff))
    mir={n for n,u in U.items() if u['sp']=='Miracle'}
    chk('Miracle exactly Eremiya/Clarine/Elimine/Camilla (Legendary)',mir=={'Eremiya','Clarine','Elimine','Camilla (Legendary)'},sorted(mir))
    chk('other staffs Imbue (3)',sorted(n for n in staff if U[n]['sp']=='Imbue')==['Cornelia','Loki','Loki (Legendary)'])
    chk('base Camilla / Ninja Camilla unchanged (no Assist, not Miracle)',all(not U[n]['as'] and U[n]['sp']!='Miracle' for n in U if n.startswith('Camilla') and n!='Camilla (Legendary)'))
    # ---- icons: all embedded PNGs decode
    r=pg.evaluate("""async()=>{const load=u=>new Promise(res=>{const i=new Image();i.onload=()=>res(i.naturalWidth);i.onerror=()=>res(0);i.src=u});
      const sk=Object.entries(FEH_SKILL_ICONS),rk=Object.entries(FEH_RANK_ICONS);
      const a=await Promise.all(sk.map(([k,u])=>load(u))),b=await Promise.all(rk.map(([k,u])=>load(u)));
      return {ns:sk.length,nr:rk.length,badS:sk.filter((e,i)=>!a[i]).map(e=>e[0]),badR:rk.filter((e,i)=>!b[i]).map(e=>e[0]),rkeys:rk.map(e=>e[0])}}""")
    chk('44 skill icons + 11 rank icons decode (naturalWidth>0)',r['ns']==44 and r['nr']==11 and not r['badS'] and not r['badR'],r)
    chk('rank icon keys E..S',sorted(r['rkeys'])==sorted(T11))
    # ---- scan all 100 unit-detail modals
    res=pg.evaluate("""async(names)=>{const out={};for(const n of names){const e=document.createElement('div');e.setAttribute('data-act','info-shop');e.setAttribute('data-unit',n);document.body.appendChild(e);e.click();e.remove();
      const m=document.getElementById('modal-body');
      const imgs=[...m.querySelectorAll('img')].filter(i=>!i.classList.contains('portrait'));
      out[n]={ranks:[...m.querySelectorAll('.stile')].map(t=>({lab:t.querySelector('i').textContent,val:+t.querySelector('b').textContent,rank:t.querySelector('.rkb').dataset.rank,ok:t.querySelector('.rkb img').complete&&t.querySelector('.rkb img').naturalWidth>0})),
       kit:[...m.querySelectorAll('.krow')].map(k=>({l:k.querySelector('.kl').textContent,t:k.querySelector('.kvv').childNodes[0].textContent,ok:!!k.querySelector('img')&&k.querySelector('img').naturalWidth>0,src:k.querySelector('img')?k.querySelector('img').src.slice(0,40):''})),
       txt:m.innerText};
      document.getElementById('modal-overlay').classList.remove('show');document.body.classList.remove('modal-open');}return out}""",sorted(X))
    bad=[];badr=[];badk=[];arrows=[];stat_span=[set() for _ in range(6)]
    for n,o in res.items():
        er=exp_ranks(n); got=[t['rank'] for t in o['ranks']]
        for i,t in enumerate(o['ranks']): stat_span[i].add(t['rank'])
        if got!=er or [t['val'] for t in o['ranks']]!=X[n]['stats']+[sum(X[n]['stats'])] or not all(t['ok'] for t in o['ranks']): badr.append((n,got,er))
        x=X[n]; want=[('Weapon',x['weapon'])]+([('Assist',x['assist'])] if x['assist'] else [])+[('Special',x['special']),('A skill',x['a']),('B skill',x['b']),('C skill',x['c'])]
        gk=[(k['l'].strip(),k['t'].strip()) for k in o['kit']]
        if gk!=want or not all(k['ok'] for k in o['kit']): badk.append((n,gk,want))
        if re.search('[⇈↑↓⇊★]',re.sub(r'▲','',o['txt'])) or 'Compare' in o['txt'] or re.search('Bloodthirsty|Coward|Trait',o['txt']): arrows.append(n)
    chk('rank letters + values + icons match independent calc from the chart (100 units x 6)',not badr,badr[:3])
    chk('kit rows (icon + name) match chart for all 100 (Assist only when present)',not badk,badk[:3])
    chk('BST ranks only in B,B+,A,A+,S',all(t['rank'] in T5 for o in res.values() for t in [o['ranks'][5]]),sorted(stat_span[5]))
    chk('BST uses all 5 bands',stat_span[5]==set(T5),sorted(stat_span[5]))
    chk('HP/Atk/Spd/Def/Res span E..S (E and S both occur; >=10 of 11 bands used; ties can leave a band empty)',all({'E','S'}<=stat_span[i] and len(stat_span[i])>=10 and stat_span[i]<=set(T11) for i in range(5)),[sorted(s) for s in stat_span[:5]])
    chk('no percentile arrows / Compare / traits in any unit detail',not arrows,arrows[:3])
    for n in ['Eremiya','Clarine','Elimine','Camilla (Legendary)']:
        o=res[n]; ks={k['l']:(k['t'],k['ok']) for k in o['kit']}
        chk(f'{n}: Recover + Miracle with icons',ks.get('Assist')==('Recover',True) and ks.get('Special')==('Miracle',True),ks)
    chk('non-staff have no Assist row',all(not any(k['l']=='Assist' for k in res[n]['kit']) for n in X if n not in staff))
    # ---- run: setup shows all 8 teams
    pg.fill('#seed-input','CHECK1'); pg.tap('[data-mode=roguelike]'); pg.wait_for_timeout(800)
    sd=pg.evaluate("()=>{const S=FEH_DEBUG.getState();return {phase:S.phase,teams:S.teams.map(t=>({n:t.name,c:t.captain,u:t.units}))}}")
    dom=pg.evaluate("()=>[...document.querySelectorAll('.rivals-all .rvteam')].map(t=>({h:t.querySelector('.rvh b').textContent,u:[...t.querySelectorAll('.rvu')].map(e=>e.dataset.unit)}))")
    chk('setup screen (before Begin) lists all 8 rival teams x 6',sd['phase']=='setup' and len(dom)==8 and all(len(t['u'])==6 for t in dom),len(dom))
    def color(w):
        m=re.match(r'^([RBGC]) ',w or '')
        return {'R':0,'B':1,'G':2,'C':3}[m.group(1)] if m else {'Sword':0,'Lance':1,'Axe':2}.get(w,3)
    ok=True
    for i,t in enumerate(sd['teams']):
        want=[t['c']]+sorted([n for n in t['u'] if n!=t['c']],key=lambda n:(color(U[n]['w']),n))
        if dom[i]['u']!=want or t['u']!=want or not dom[i]['h'].startswith(f'{i+1}. '): ok=False; print(i,dom[i]['u'],want)
    chk('teams in round order 1..8; captain first, then colour R/B/G/C, then name',ok)
    allu=[n for t in sd['teams'] for n in t['u']]
    chk('48 distinct rival units',len(set(allu))==48)
    pg.tap('[data-act=begin-tournament]'); pg.wait_for_timeout(500)
    pg.tap('[data-tab=map]'); pg.wait_for_timeout(300)
    dom2=pg.evaluate("()=>[...document.querySelectorAll('.rivals-all .rvteam')].map(t=>[...t.querySelectorAll('.rvu')].map(e=>e.dataset.unit))")
    chk('Calendar tab also shows all 8 teams from round 1',len(dom2)==8 and all(len(t)==6 for t in dom2) and [t for t in dom2]==[t['u'] for t in sd['teams']])
    for r_ in range(1,9):
        pg.evaluate("(r)=>{document.querySelector('[data-act=cal-step]')}",r_)
    pg.tap('[data-tab=main]'); pg.wait_for_timeout(300)
    chk('Barracks has Team Composition + Next Rival panels',pg.locator('.comp2').count()==1 and pg.locator('.fw.rival').count()==1)
    # deploy 4 and check comp counts add up
    names=pg.eval_on_selector_all('.ucard:not(.deployed)','els=>els.map(e=>e.dataset.unit)')
    for nm in names[:4]: pg.locator('.ucard[data-unit="%s"] .pillbtn'%nm).tap()
    mv=pg.evaluate("()=>[...document.querySelectorAll('.comp2 > div')].map(c=>[...c.querySelectorAll('.crow .cn')].reduce((a,e)=>a+ +e.textContent,0))")
    chk('Team Composition counts sum to 4 deployed (movement and colour)',mv==[4,4],mv)
    # market grid
    pg.tap('[data-tab=shop]'); pg.wait_for_timeout(300)
    chk('Market list view by default has rows',pg.locator('.row[data-offer]').count()>0 and pg.locator('.mgrid').count()==0)
    pg.tap('[data-act=shop-view][data-v=grid]'); pg.wait_for_timeout(300)
    cols_=pg.evaluate("()=>getComputedStyle(document.querySelector('.mgrid')).gridTemplateColumns.split(' ').length")
    chk('Market grid = 3 columns with cost badges',cols_==3 and pg.locator('.gcard .cost').count()>=1,cols_)
    pg.locator('.gcard').first.tap(); pg.wait_for_timeout(300)
    chk('tap recruit opens Unit Detail with rank + skill icons + Recruit',pg.locator('#modal-body .stile').count()==6 and pg.locator('#modal-body .krow').count()>=5 and pg.locator('[data-act=recruit-modal]').count()==1)
    chk('no Compare anywhere in Market',('Compare' not in pg.inner_text('body')))
    gold0=pg.evaluate("()=>FEH_DEBUG.getState().gold"); n0=pg.evaluate("()=>FEH_DEBUG.getState().roster.length")
    pg.tap('[data-act=recruit-modal]'); pg.wait_for_timeout(300)
    chk('Recruit from the grid detail works (gold -100, roster +1)',pg.evaluate("()=>[FEH_DEBUG.getState().gold,FEH_DEBUG.getState().roster.length]")==[gold0-100,n0+1])
    pg.reload(); pg.wait_for_timeout(500)
    # grid choice persists
    # ---- escort planner
    pg.fill('#seed-input','ESC1'); pg.tap('[data-mode=escort]'); pg.wait_for_timeout(700); pg.tap('[data-act=begin-tournament]')
    pg.wait_for_timeout(500)
    if pg.locator('#modal-body .choice').count(): pg.locator('#modal-body .choice').first.tap(); pg.wait_for_timeout(300)
    chk('Escort planner present with 3 Queens',pg.locator('.planner .qcard').count()==3)
    st=lambda: pg.evaluate("()=>{const S=FEH_DEBUG.getState();return {g:S.guards,u:S.guardUndo.length}}")
    nwait=pg.locator('.wcard').count()
    pg.locator('.wcard').first.tap(); pg.locator('.qcard').nth(1).tap(); pg.wait_for_timeout(200)
    s=st(); chk('tap hero then Queen assigns',len(s['g'])==1 and pg.locator('.wcard').count()==nwait-1 and '1 / 3' in pg.locator('.qcard').nth(1).inner_text(),s)
    pg.tap('[data-act=plan-undo]'); pg.wait_for_timeout(200)
    chk('Undo restores',len(st()['g'])==0 and pg.locator('.wcard').count()==nwait)
    pg.tap('[data-act=plan-auto]'); pg.wait_for_timeout(200)
    chk('Auto Assign fills every waiting hero',len(st()['g'])==nwait and pg.locator('.wcard').count()==0 and ('%d / 9'%nwait) in pg.locator('.pcount').inner_text(),st())
    pg.locator('.gchip').first.tap(); pg.wait_for_timeout(150)
    pg.locator('.qcard').nth(2).tap(); pg.wait_for_timeout(150)
    pg.tap('[data-act=plan-ok]'); pg.wait_for_timeout(150)
    chk('Confirm marks planner confirmed',pg.evaluate("()=>FEH_DEBUG.getState().guardsOk")==True)
    g1=st()['g']; pg.reload(); pg.wait_for_timeout(600)
    if pg.locator('[data-act=resume]').count():
        pg.tap('[data-act=resume]'); pg.wait_for_timeout(600)
    chk('guard assignments survive save/resume',pg.evaluate("()=>FEH_DEBUG.getState().guards")==g1 and pg.locator('.planner').count()==1,g1)
    chk('no Compare / traits anywhere on Barracks',('Compare' not in pg.inner_text('body')) and not re.search('Bloodthirsty|Coward',pg.inner_text('body')))
    # ---- unit detail drawers start CLOSED on phones; tap opens, tap again closes
    def inline_open(pg, sel):
        return pg.evaluate("(s)=>{const r=document.querySelector(s);return !!(r&&r.nextElementSibling&&r.nextElementSibling.classList.contains('row-inline'))}", sel)
    n_inline=lambda: pg.locator('.row-inline').count()
    # fresh page loads for the initial-state checks
    def fresh(mode, seed):
        pg.goto(URL); pg.wait_for_timeout(500)
        pg.fill('#seed-input', seed); pg.tap('[data-mode=%s]'%mode); pg.wait_for_timeout(800)
    fresh('roguelike', 'CHECK1')
    chk('Setup (The Five) starts with no unit detail open', n_inline()==0, n_inline())
    srow=pg.locator('[data-ctx=start]').first
    srow.locator('.name').tap(); pg.wait_for_timeout(250)
    s1=pg.locator('.row-inline').count()
    pg.locator('[data-ctx=start]').first.locator('.name').tap(); pg.wait_for_timeout(250)
    chk('Setup: tap opens the detail, tap again closes it', s1==1 and n_inline()==0, (s1, n_inline()))
    pg.tap('[data-act=begin-tournament]'); pg.wait_for_timeout(400)
    if pg.locator('#modal-body .choice').count(): pg.locator('#modal-body .choice').first.tap(); pg.wait_for_timeout(400)   # "Begin a new run?" (a save exists)
    chk('Barracks starts with no unit detail open', n_inline()==0, n_inline())
    rows=pg.eval_on_selector_all('[data-ctx=unit]','els=>els.map(e=>e.dataset.key)')
    tgt=rows[1]
    pg.tap('.ucard[data-unit="%s"] .name'%tgt); pg.wait_for_timeout(250)
    o1=inline_open(pg, '.ucard[data-unit="%s"]'%tgt)
    pg.tap('.ucard[data-unit="%s"] .name'%tgt); pg.wait_for_timeout(250)
    o2=inline_open(pg, '.ucard[data-unit="%s"]'%tgt); n_open=n_inline()
    pg.tap('.ucard[data-unit="%s"] .name'%tgt); pg.wait_for_timeout(250)
    o3=inline_open(pg, '.ucard[data-unit="%s"]'%tgt)
    chk('Barracks: tap opens, tap again closes, tap again reopens', o1 and not o2 and n_open==0 and o3, (o1,o2,n_open,o3))
    other=[n for n in rows if n!=tgt][0]
    pg.tap('.ucard[data-unit="%s"] .name'%other); pg.wait_for_timeout(250)
    chk('Barracks: tapping another row moves the detail there', inline_open(pg, '.ucard[data-unit="%s"]'%other) and not inline_open(pg, '.ucard[data-unit="%s"]'%tgt))
    pg.tap('.ucard[data-unit="%s"] .pillbtn'%other); pg.wait_for_timeout(250)
    chk('Barracks: tapping the Deploy button does not collapse the detail', inline_open(pg, '.ucard[data-unit="%s"]'%other))
    pg.tap('[data-tab=map]'); pg.wait_for_timeout(200); pg.tap('[data-tab=main]'); pg.wait_for_timeout(250)
    pg.tap('[data-tab=shop]'); pg.wait_for_timeout(300)
    if pg.locator('[data-act=shop-view][data-v=list]').count(): pg.tap('[data-act=shop-view][data-v=list]'); pg.wait_for_timeout(250)
    chk('Market list starts with no detail open', n_inline()==0, n_inline())
    mrows=pg.eval_on_selector_all('.row[data-offer]','els=>els.map(e=>e.dataset.key)')
    if mrows:
        k=mrows[-1]
        sel='.row[data-offer][data-key="%s"]'%k
        pg.tap(sel+' .name'); pg.wait_for_timeout(250)
        m1=inline_open(pg, sel)
        pg.tap(sel+' .name'); pg.wait_for_timeout(250)
        m2=inline_open(pg, sel)
        chk('Market list: tap opens, tap again closes', m1 and not m2, (m1,m2,mrows))
    else: chk('Market list has recruit rows', False)
    # closed octagon outline: outer wrapper carries the outline colour, inner wrapper holds the icon
    pg.tap('[data-tab=main]'); pg.wait_for_timeout(200)
    pg.tap('.ucard[data-unit="%s"] .name'%tgt); pg.wait_for_timeout(250)
    oc=pg.evaluate("""()=>{const k=document.querySelector('.row-inline .kic'); if(!k) return null; const cs=getComputedStyle(k), i=k.querySelector('.kic-in');
        return {border:cs.borderTopWidth, bg:cs.backgroundColor, clip:cs.clipPath.slice(0,8), inner:!!i, innerClip:i?getComputedStyle(i).clipPath.slice(0,8):'', img:!!(i&&i.querySelector('img')), imgClip:(i&&i.querySelector('img'))?getComputedStyle(i.querySelector('img')).clipPath.slice(0,8):''}}""")
    chk('skill icon frame = closed square border (not clipped), icon image clipped to octagon', oc and oc['border']=='1px' and oc['clip']=='none' and oc['inner'] and oc['img'] and oc['imgClip']=='polygon(', oc)
    print('console errors:',errs)
    chk('0 JS console errors',not errs,errs)
    b.close()
print('FAILED:',fails) if fails else print('ALL v8 CHECKS PASS')
