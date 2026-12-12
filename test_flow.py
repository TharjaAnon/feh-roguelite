from pathlib import Path
# Resume after reload (seed + assignment + progress), deploy cap, recruit offer, seed re-entry. Both viewports.
import json
from playwright.sync_api import sync_playwright
URL=Path(__file__).resolve().parent.joinpath('index.html').as_uri()
errs=[]
def run(w,h,tag):
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=b.new_context(viewport={'width':w,'height':h},has_touch=(w<500)).new_page()
        pg.on('console',lambda m:errs.append((tag,m.text)) if m.type in('error','warning') else None)
        pg.on('pageerror',lambda e:errs.append((tag,str(e))))
        pg.goto(URL); pg.wait_for_timeout(400)
        def shot(n):
            pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(1200); pg.screenshot(path=f'shots/v4_{tag}_{n}.png')
        pg.fill('#seed-input','RESUME7'); pg.click('[data-mode=roguelike]'); pg.wait_for_timeout(300)
        shot('reveal'); pg.evaluate('window.scrollTo(0,9999)'); pg.wait_for_timeout(200); pg.screenshot(path=f'shots/v4_{tag}_reveal_bottom.png')
        pg.reload(); pg.wait_for_timeout(300)
        assert not pg.locator('[data-act=resume]').count(), 'setup phase must not be saved'
        pg.fill('#seed-input','RESUME7'); pg.click('[data-mode=roguelike]'); pg.wait_for_timeout(300)
        st0=pg.evaluate('FEH_DEBUG.getState()'); assert st0['seed']=='RESUME7'
        pg.click('[data-act=begin-tournament]'); pg.wait_for_timeout(300)
        # deploy cap: try clicking 6 cards
        names=pg.eval_on_selector_all('.ucard:not(.deployed)','els=>els.map(e=>e.dataset.unit)')
        for nm in names:
            pg.locator(f'.ucard[data-unit="{nm}"] .pillbtn').click()
        n=pg.locator('.slot.filled').count(); print(tag,'deployed after clicking all cards:',n); assert n==4
        assert pg.locator('.slot').count()==4
        assert pg.evaluate('FEH_DEBUG.getState().roster.length')==5
        pg.click('[data-tab=shop]'); pg.wait_for_timeout(200)
        offered=pg.locator('.row[data-offer]').count(); print(tag,'recruit offers round1:',offered); assert offered==3
        if not pg.locator('[data-act=buy-unit]').count():   # phone: the detail drawer starts closed, so tap a recruit row first
            pg.locator('.row[data-offer]').first.locator('.name').click(); pg.wait_for_timeout(150)
        pg.locator('[data-act=buy-unit]:not([disabled])').first.click(); pg.wait_for_timeout(100)
        pg.click('[data-tab=main]'); pg.click('[data-act=begin]'); pg.wait_for_timeout(200)
        while pg.locator('[data-act=foe]:not([disabled])').count():
            pg.locator('[data-act=foe]:not([disabled])').first.click(); pg.locator('#modal-body .choice').first.click(); pg.wait_for_timeout(30)
        pg.click('[data-rank=A]'); pg.click('[data-act=end-combat]'); pg.wait_for_timeout(200)
        pg.click('[data-act=af-scavenge]'); pg.wait_for_timeout(300)
        before=pg.evaluate('(()=>{const s=FEH_DEBUG.getState();return JSON.stringify({seed:s.seed,starters:s.starters,teams:s.teams.map(t=>t.units),recruits:s.recruits,stage:s.stage,gold:s.gold,roster:s.roster.map(u=>u.name),rd:s.rivalsDefeated})})()')
        pg.reload(); pg.wait_for_timeout(500)
        pg.click('[data-act=resume]'); pg.wait_for_timeout(400)
        after=pg.evaluate('(()=>{const s=FEH_DEBUG.getState();return JSON.stringify({seed:s.seed,starters:s.starters,teams:s.teams.map(t=>t.units),recruits:s.recruits,stage:s.stage,gold:s.gold,roster:s.roster.map(u=>u.name),rd:s.rivalsDefeated})})()')
        assert before==after,'resume mismatch'; print(tag,'resume restored seed/assignment/progress; stage',json.loads(after)['stage'],'roster',len(json.loads(after)['roster']))
        pg.click('[data-tab=map]'); shot('resumed_bracket')
        pg.click('[data-act=settings]'); pg.wait_for_timeout(200); shot('settings'); pg.click('[data-act=close-modal]')
        broken=pg.evaluate("Array.from(document.images).filter(i=>!i.complete||i.naturalWidth===0).length"); print(tag,'broken imgs',broken)
        print(tag,'h-overflow px',pg.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth"))
        b.close()
def stale_save():
    # a save that contains a removed hero (Peony) must not be resumable
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page()
        pg.goto(Path(__file__).resolve().parent.joinpath('index.html').as_uri())
        pg.fill('#seed-input','STALE1'); pg.click('[data-mode=roguelike]'); pg.click('[data-act=begin-tournament]'); pg.wait_for_timeout(300)
        raw=pg.evaluate("localStorage.getItem('feh_fw_run_v2')"); assert raw, 'run should be saved after begin'
        raw2=raw.replace(json.loads(raw)['S']['roster'][0]['name'],'Peony (Fall)')
        pg.evaluate("r=>localStorage.setItem('feh_fw_run_v2',r)",raw2); pg.reload(); pg.wait_for_timeout(300)
        assert not pg.locator('[data-act=resume]').count(), 'stale save must not resume'
        print('stale save with removed hero ignored: OK'); b.close()
stale_save()
for a in [(1280,800,'d'),(390,844,'m')]: run(*a)
print('ERRORS',errs)
