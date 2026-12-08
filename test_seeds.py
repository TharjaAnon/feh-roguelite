from pathlib import Path
import json, random
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(Path(__file__).resolve().parent.joinpath('index.html').as_uri())
    res = pg.evaluate("""() => {
      const D = window.FEH_DEBUG, out = {bad: [], n: 0, versionsSeen: {}, mismatch: 0};
      const chars = D.characters(); out.nChars = chars.length;
      const charOf = n => D.unit(n).character;
      out.hasPeony = chars.includes('Peony'); out.hasWinterIvy = !!D.unit('Ivy (Winter)'); out.hasOlympia = chars.includes('Olympia'); out.hasMu = chars.includes('Mu');
      out.kits = 0; out.kitBad = [];
      Object.values(D.versions()).flat().forEach(n => { const u = D.unit(n); { const L = u.kit.split(String.fromCharCode(10)); const px = ['Weapon: ','Special: ','A: ','B: ','C: ']; if (px.every((p, k) => L[k] && L[k].startsWith(p) && L[k].length > p.length) && /^Stats: [0-9]+ \\/ [0-9]+ \\/ [0-9]+ \\/ [0-9]+ \\/ [0-9]+$/.test(L[L.length-1])) out.kits++; else out.kitBad.push(n); } });
      out.nUnits = Object.values(D.versions()).flat().length; out.seenOlympia = 0; out.seenMu = 0; out.recruitSlots = {};
      const seeds = []; for (let i = 0; i < 100; i++) seeds.push('SEED' + i + (i*7919).toString(36));
      seeds.push('MANUELA'); 
      let sigs = new Set();
      for (const sd of seeds) {
        const g = D.generateRun(sd);
        const g2 = D.generateRun(sd);
        if (JSON.stringify(g) !== JSON.stringify(g2)) out.bad.push([sd, 'not deterministic']);
        const all = [...g.starters];
        g.teams.forEach(t => { if (t.units.length !== 6) out.bad.push([sd, 'team size']); all.push(...t.units); if (!t.units.includes(t.captain)) out.bad.push([sd,'captain']); });
        all.push(...g.recruits);
        const cs = all.map(charOf);
        if (all.length !== 66) out.bad.push([sd, 'count ' + all.length]);
        if (g.starters.length !== 5 || g.teams.length !== 8 || g.recruits.length !== 13) out.bad.push([sd, 'split']);
        if (new Set(all).size !== 66) out.bad.push([sd, 'dup unit names']);
        if (new Set(cs).size !== 66) out.bad.push([sd, 'dup characters']);
        if (new Set(cs).size !== 66 || chars.some(c => !cs.includes(c))) out.bad.push([sd, 'char missing']);
        if (!g.starters.includes(g.captain)) out.bad.push([sd, 'cap']);
        if (g.queens.length !== 3 || g.queens.some(q => !g.starters.includes(q))) out.bad.push([sd, 'queens']);
        sigs.add(g.starters.join('|'));
        if (all.includes('Olympia')) out.seenOlympia++; if (all.includes('Mu')) out.seenMu++;
        g.recruits.forEach(r => out.recruitSlots[r] = 1);
        all.forEach(n => out.versionsSeen[n] = 1);
        out.n++;
      }
      out.distinctStarts = sigs.size; out.recruitCharsSeen = Object.keys(out.recruitSlots).length; delete out.recruitSlots; out.versionsSeenCount = Object.keys(out.versionsSeen).length;
      return out;
    }""")
    print(json.dumps({k: v for k, v in res.items() if k != 'versionsSeen'}))
    assert not res['bad'] and res['nChars']==66 and res['nUnits']==100 and res['kits']==100 and not res['hasPeony'] and not res['hasWinterIvy'] and res['hasOlympia'] and res['hasMu'], res
    print('OK: 101 seeds, each 5+48+13 = 66 unique characters, no duplicates, kits 100/100, Olympia in', res['seenOlympia'], 'runs, Mu in', res['seenMu'])
    print('console errors:', errs)
    b.close()
