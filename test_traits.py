from pathlib import Path
# Traits were removed: no trait data/text, old trait saves still resume (traits dropped), and kill gold is base + seals only.
import json, re
from playwright.sync_api import sync_playwright
URL=Path(__file__).resolve().parent.joinpath('index.html').as_uri()
TRAITS=['Hunter','Executioner','Finisher','Duelist','Bloodthirsty','Ironclad','Last Stand','Blessed','Bodyguard','Lucky','Merchant',
        'Hoarder','Clutch','Treasure Hunter','Taxed','Inspiring','Fragile','Coward','Adrenaline','Phantom','Doomed','Second Wind']
errs=[]
src=open(Path(__file__).resolve().parent.joinpath('index.html'),encoding='utf-8').read()
leak=[t for t in TRAITS if re.search(r"['\"]"+t+r"['\"]",src)]
assert not leak, leak
assert 'traitMap' not in src.replace("delete d.traitMap",""), 'traitMap still present'
assert 'Personal Ability' not in src
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_context(viewport={'width':390,'height':844},has_touch=True).new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.goto(URL); pg.wait_for_timeout(300)
    g=pg.evaluate("FEH_DEBUG.generateRun('TRAIT1')"); assert 'traitMap' not in g
    pg.fill('#seed-input','TRAIT1'); pg.click('[data-mode=roguelike]'); pg.wait_for_timeout(300)
    pg.click('[data-act=begin-tournament]'); pg.wait_for_timeout(300)
    st=pg.evaluate('FEH_DEBUG.getState()')
    assert all('trait' not in u for u in st['roster']) and 'traitMap' not in st
    def body(): return pg.evaluate('document.body.innerText')
    for tab in ['main','map','shop']:
        pg.click(f'[data-tab={tab}]'); pg.wait_for_timeout(200)
        t=body(); bad=[x for x in TRAITS if re.search(r'\b'+x+r'\b',t)]
        assert not bad,(tab,bad)
    # gold: deploy 4 then kill all 6 foes; with no seals each kill = BASE_KILL 50
    pg.click('[data-tab=main]')
    for nm in pg.eval_on_selector_all('.ucard:not(.deployed)','els=>els.map(e=>e.dataset.unit)'):
        pg.locator(f'.ucard[data-unit="{nm}"] .pillbtn').click()
    g0=pg.evaluate('FEH_DEBUG.getState().gold')
    pg.click('[data-act=begin]'); pg.wait_for_timeout(200)
    assert pg.evaluate('FEH_DEBUG.getState().gold')==g0, 'no gold may be granted on deploy/begin (old Lucky/Treasure Hunter)'
    while pg.locator('[data-act=foe]:not([disabled])').count():
        pg.locator('[data-act=foe]:not([disabled])').first.click(); pg.locator('#modal-body .choice').first.click(); pg.wait_for_timeout(30)
    pot=pg.evaluate('FEH_DEBUG.getState().stageGold'); assert pot==300, pot
    pg.click('[data-rank=A]'); pg.wait_for_timeout(100)
    assert pg.evaluate('FEH_DEBUG.getState().gold')==g0+450
    print('round 1: pot 300 (6 x 50), rank A +450, no deploy gold: OK')
    # old save carrying traits and trait counters must resume, traits dropped
    pg.click('[data-act=end-combat]'); pg.wait_for_timeout(200); pg.click('[data-act=af-scavenge]'); pg.wait_for_timeout(300)
    raw=json.loads(pg.evaluate("localStorage.getItem('feh_fw_run_v2')"))
    for i,u in enumerate(raw['S']['roster']):
        u.update({'trait':['Coward','Bloodthirsty','Lucky','Treasure Hunter','Phantom'][i%5],'bloodStack':30,'treasureUsed':False,'adrenalineReady':True,'stageKillGold':40})
    raw['S']['traitMap']={u['name']:'Lucky' for u in raw['S']['roster']}
    pg.evaluate("r=>localStorage.setItem('feh_fw_run_v2',r)",json.dumps(raw)); pg.reload(); pg.wait_for_timeout(400)
    assert pg.locator('[data-act=resume]').count(), 'old trait save must be resumable'
    pg.click('[data-act=resume]'); pg.wait_for_timeout(400)
    st=pg.evaluate('FEH_DEBUG.getState()')
    assert 'traitMap' not in st and all('trait' not in u and 'bloodStack' not in u for u in st['roster'])
    t=body(); bad=[x for x in TRAITS if re.search(r'\b'+x+r'\b',t)]; assert not bad, bad
    # undeploy/redeploy loop must not mint gold any more
    g1=st['gold']; nm=st['deployed'][0]
    for _ in range(3):
        pg.evaluate("n=>document.querySelector('.ucard[data-unit=\"'+n+'\"] .pillbtn').click()",nm); pg.wait_for_timeout(50)
        pg.evaluate("n=>document.querySelector('.ucard[data-unit=\"'+n+'\"] .pillbtn').click()",nm); pg.wait_for_timeout(50)
    pg.click('[data-act=begin]'); pg.wait_for_timeout(200)
    assert pg.evaluate('FEH_DEBUG.getState().gold')==g1, 'undeploy/redeploy minted gold'
    print('old trait save resumed with traits dropped; undeploy/redeploy gives 0g: OK')
    b.close()
print('ERRORS',errs); assert not errs
print('OK: traits removed')
