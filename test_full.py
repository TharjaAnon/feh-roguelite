from pathlib import Path
import json, random, sys
from playwright.sync_api import sync_playwright
URL=Path(__file__).resolve().parent.joinpath('index.html').as_uri()
errs=[]; results=[]
def drive(pg, mode, tag, seed='TESTSEED', shots=False):
    def shot(n):
        pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(120); pg.screenshot(path=f'shots/v4_{tag}_{n}.png')
    if shots: shot('title')
    pg.fill('#seed-input', seed)
    pg.click(f'[data-mode={mode}]'); pg.wait_for_timeout(300)
    assert pg.evaluate('document.body.dataset.phase')=='setup'
    assert pg.evaluate('FEH_DEBUG.getState().seed')==seed
    starters=pg.evaluate('FEH_DEBUG.getState().starters'); assert len(starters)==5
    if shots: shot('setup'); pg.evaluate('window.scrollTo(0,9999)'); pg.wait_for_timeout(100); pg.screenshot(path=f'shots/v4_{tag}_setup_bottom.png')
    # reroll check then re-enter the same seed
    pg.click('[data-act=seed-reroll]'); pg.wait_for_timeout(200)
    s2=pg.evaluate('FEH_DEBUG.getState().seed'); assert s2!=seed
    pg.fill('#seed-input', seed); pg.click('[data-act=seed-apply]'); pg.wait_for_timeout(200)
    assert pg.evaluate('FEH_DEBUG.getState().starters')==starters
    pg.click('[data-act=begin-tournament]'); pg.wait_for_timeout(300)
    rounds=0; recruits_bought=0; seen_arrival=False; offered_log=[]
    for guard in range(500):
        phase=pg.evaluate('document.body.dataset.phase')
        if phase=='prep':
            names=pg.eval_on_selector_all('.ucard:not(.dead):not(.away):not(.injured):not(.deployed)','els=>els.map(e=>e.dataset.unit)')
            for nm in names:
                if pg.locator('.slot.filled').count()>=4: break
                pg.locator(f'.ucard[data-unit="{nm}"] .pillbtn').click()
            assert pg.locator('.slot').count()==4 and pg.locator('.slot.filled').count()<=4
            if shots and rounds==0:
                shot('prep')
            pg.click('[data-tab=shop]')
            offered_log.append(pg.evaluate('FEH_DEBUG.getState().recruits.offered.length'))
            if shots and rounds==1: shot('shop_recruits')
            while pg.locator('[data-act=buy-unit]:not([disabled])').count() and recruits_bought<6:
                pg.locator('[data-act=buy-unit]:not([disabled])').first.click(); recruits_bought+=1
            if pg.locator('.row[data-seal]').count():
                pg.locator('.row[data-seal]').first.click()
                b=pg.locator('[data-act=buy-seal]:not([disabled])')
                if b.count(): b.first.click()
            pg.click('[data-tab=map]') if pg.locator('[data-tab=map]').count() else None
            if shots and rounds==2: shot('bracket')
            pg.click('[data-tab=main]')
            if pg.locator('[data-act=equip]').count(): pg.click('[data-act=equip]')
            if pg.locator('[data-act=support]:not([disabled])').count():
                pg.select_option('#sup-b', index=1); pg.click('[data-act=support]')
            pg.click('[data-act=begin]')
        elif phase=='combat':
            if shots and rounds==0: shot('combat_a')
            n=0
            while pg.locator('[data-act=foe]:not([disabled])').count():
                pg.locator('[data-act=foe]:not([disabled])').first.click(); pg.wait_for_timeout(40)
                pg.locator('#modal-body .choice').first.click(); n+=1
                if shots and rounds==0 and n==2: shot('combat_b')
            if rounds==2 and mode=='roguelike':
                pg.locator('[data-act=injure]:not([disabled])').first.click()
                pg.locator('[data-act=pkill]:not([disabled])').last.click(); pg.wait_for_timeout(100)
                pg.locator('#modal-body .choice').first.click(); pg.wait_for_timeout(100)
                if pg.locator('#modal-body .choice').count(): pg.locator('#modal-body .choice').first.click()
            pg.click(f'[data-rank={random.choice("SABC")}]')
            pg.click('[data-act=end-combat]'); rounds+=1
        elif phase=='aftermath':
            if shots and rounds==1: shot('aftermath')
            if rounds==4 and pg.locator('[data-venue=mission]:not(.dim)').count():
                pg.click('[data-venue=mission]'); pg.click('[data-act=af-mission]'); pg.locator('#modal-body .choice').first.click()
            else:
                pg.click('[data-venue=scavenge]'); pg.click('[data-act=af-scavenge]')
        elif phase in ('victory','defeat'):
            if shots: shot('end')
            st=pg.evaluate('(()=>{const s=FEH_DEBUG.getState();return {rb:s.rivalsDefeated.length,hired:s.recruits.hired.length}})()')
            print(tag,mode,'ended:',phase,'rounds',rounds,st,'recruits bought',recruits_bought,'offered per round (cumulative)',offered_log)
            assert offered_log[:6]==[3,5,7,9,11,13], offered_log
            results.append((tag,mode,phase,rounds)); return phase
        pg.wait_for_timeout(30)
    print('LOOP GUARD HIT'); results.append((tag,mode,'GUARD',rounds))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for (w,h,tag) in [(1280,800,'df'),(390,844,'mf')]:
        for mode in ['roguelike','escort']:
            ctx=b.new_context(viewport={'width':w,'height':h}); pg=ctx.new_page()
            pg.on('console',lambda m,t=tag+mode:errs.append((t,m.type,m.text)) if m.type in('error','warning') else None)
            pg.on('pageerror',lambda e,t=tag+mode:errs.append((t,'pageerror',str(e))))
            pg.goto(URL); pg.wait_for_timeout(300)
            try: drive(pg, mode, tag+'_'+mode, shots=True)
            except Exception as e:
                import traceback; traceback.print_exc(); print('FAIL',tag,mode); pg.screenshot(path=f'shots/v4_fail_{tag}_{mode}.png'); results.append((tag,mode,'FAIL',0))
            ctx.close()
    b.close()
print('RESULTS',results); print('ERRORS',errs)
