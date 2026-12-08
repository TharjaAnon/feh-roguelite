import json
from pathlib import Path
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':844})
    pg.on('console',lambda m:errs.append(m.text) if m.type in('error','warning') else None)
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(Path(__file__).resolve().parent.joinpath('index.html').as_uri())
    pg.click('[data-act=settings]')
    def imp(t):
        pg.fill('#roster-json',t); pg.click('[data-act=import-roster]'); return pg.inner_text('#roster-msg')
    print('bad json:',imp('not json')); print('1 unit:',imp('[{"name":"A"}]'))
    mk=lambda n,extra=None:[dict({"name":f"Hero {i} (Alt)" if i%2==0 else f"Hero {i}","character":f"Hero {i}","title":"Base","weapon":"Sword","move":"Infantry","role":"DPS","kit":"A: x"},**(extra(i) if extra else {})) for i in range(n)]
    print('65 chars:',imp(json.dumps(mk(65))))
    assert 'at least 66' in pg.inner_text('#roster-msg')
    # 70 chars, two versions of Hero 0.. ; pin Hero 5 -> recruit, Hero 6 -> rival, Hero 7 -> starting
    units=mk(72,lambda i:{"pool":{5:"recruit",6:"rival",7:"starting"}.get(i,"")})
    units.append({"name":"Hero 0 (Second)","character":"Hero 0","title":"Second","weapon":"Bow","move":"Infantry","role":"DPS","kit":""})
    print('72 chars + alt:',imp(json.dumps({"units":units,"queens":["Hero 0","Hero 1","Hero 2"]})))
    pg.click('[data-act=export-roster]'); ex=json.loads(pg.input_value('#roster-json')); print('export keys:',sorted(ex['units'][0].keys()), 'n',len(ex['units']))
    pg.click('[data-act=close-modal]'); pg.reload(); pg.wait_for_timeout(300); print('after reload:',pg.inner_text('.foot-note'))
    ok=pg.evaluate("""()=>{let bad=0,pins=0;const D=FEH_DEBUG;
      for(let i=0;i<60;i++){const g=D.generateRun('IMP'+i);const all=[...g.starters];g.teams.forEach(t=>all.push(...t.units));all.push(...g.recruits);
        const cs=all.map(n=>D.unit(n).character); if(new Set(cs).size!==66||all.length!==66)bad++;
        if(!g.recruits.includes('Hero 5')&&!g.recruits.includes('Hero 5 (Alt)'))bad++;
        if(!g.teams.some(t=>t.units.some(n=>n.startsWith('Hero 6'))))bad++;
        if(!g.starters.some(n=>n.startsWith('Hero 7')))bad++;pins++}
      return {bad,pins,chars:D.characters().length}}""")
    print('imported-roster 60 seeds:',ok)
    pg.click('[data-mode=roguelike]'); pg.wait_for_timeout(1200); pg.screenshot(path='shots/v4_m_imported_reveal.png')
    pg.click('[data-act=setup-back]'); pg.click('[data-act=settings]'); pg.click('[data-act=reset-roster]'); print('reset:',pg.inner_text('#roster-msg'))
    b.close()
print('ERR',errs)
