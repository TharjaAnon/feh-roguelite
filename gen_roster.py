#!/usr/bin/env python3
"""Regenerate src/data.js (roster, character grouping, kits) and src/feh_images.js (portraits).
  python3 gen_roster.py
SOURCE OF TRUTH: /workspace/feh-charts/FEH_Builds_Updated.xlsx  (sheet "Builds", 100 rows, 66 unique characters)
  -> name/variant/move/weapon type + stats (HP/Atk/Spd/Def/Res) + structured kit (weaponName, refine, assist, special, a, b, c).
  Each unit also keeps the legacy "kit" text (Weapon/Special/A/B/C[/Assist][/Note]/Stats lines) for exports, imports and saves.
Role: the chart has no role column, so it comes from the Heroic Games sim (D0 role); Olympia and Mu are not in the sim,
  so they use the sim's own default (DPS).
Portraits: the Heroic Games PORTRAITS (FEH screenshot icons) matched by name+title; Olympia and Mu come from the user's
  Edit-Teams screenshots (ref/icon_olympia_112.jpg, ref/icon_mu_112.jpg).
Character key = chart column A ("Name"). Display name = "Name" for Base, otherwise "Name (Title)"."""
import re, json, base64, io, sys, collections
import openpyxl
CHART = '/workspace/feh-charts/FEH_Builds_Updated.xlsx'
s = open('/workspace/heroic-games/index.html').read()
P = json.loads(re.search(r'const PORTRAITS = (\[.*?\]);', s, re.S).group(1))
D = json.loads(re.search(r'let D0 = (\[\[.*?\]\]);', s).group(1))
def disp(ch, t): return ch if (not t or t == 'Base') else '%s (%s)' % (ch, t)
SIM = {disp(d[0], d[1]): (P[i], d[18]) for i, d in enumerate(D)}
NOTES = {'Manuela (Winter)': 'stand-in build (locked on your site)'}
NEW_ICON = {'Olympia': 'ref/icon_olympia_112.jpg', 'Mu': 'ref/icon_mu_112.jpg'}
def b64(path): return 'data:image/jpeg;base64,' + base64.b64encode(open(path, 'rb').read()).decode()
ws = openpyxl.load_workbook(CHART)['Builds']
rows, imgs, groups, src, roles = [], {}, collections.defaultdict(list), collections.Counter(), collections.Counter()
nkit = 0
def fv(x): return str(int(x)) if isinstance(x, float) and x.is_integer() else str(x)
for r in ws.iter_rows(min_row=2, values_only=True):
    if not r[0]: continue
    ch, t, mv, wpn = r[1], r[2] or 'Base', r[3], r[4]
    hp, atk, spd, df, rs = [int(x) for x in r[5:10]]
    weapon, refine, assist, sp, A, B, C = r[11], r[12], r[14], r[16], r[18], r[20], r[22]
    nm = disp(ch, t)
    assert nm not in imgs, nm
    if nm in SIM and SIM[nm][0]: imgs[nm] = SIM[nm][0]; src['heroic portrait'] += 1
    elif ch in NEW_ICON and t == 'Base': imgs[nm] = b64(NEW_ICON[ch]); src['user screenshot crop'] += 1
    else: raise SystemExit('no portrait for ' + nm)
    role = SIM[nm][1] if nm in SIM and SIM[nm][1] else 'DPS'
    roles[role] += 1
    kit_lines = ['Weapon: %s%s' % (weapon, (' (%s)' % refine) if refine else '')]
    if sp: kit_lines.append('Special: %s' % sp)
    if A: kit_lines.append('A: %s' % A)
    if B: kit_lines.append('B: %s' % B)
    if C: kit_lines.append('C: %s' % C)
    if assist: kit_lines.append('Assist: %s' % assist)
    if nm in NOTES: kit_lines.append('Note: %s' % NOTES[nm])
    kit_lines.append('Stats: %s' % ' / '.join(str(x) for x in (hp, atk, spd, df, rs)))
    if all([weapon, sp, A, B, C]): nkit += 1
    kit = '\\n'.join(kit_lines)
    st = lambda v: json.dumps(v if v else '')
    struct = 'hp: %d, atk: %d, spd: %d, def: %d, res: %d, weaponName: %s, refine: %s, assist: %s, special: %s, a: %s, b: %s, c: %s' % (hp, atk, spd, df, rs, st(weapon), st(refine), st(assist), st(sp), st(A), st(B), st(C))
    rows.append('  { name: %s, character: %s, title: %s, weapon: %s, move: %s, role: %s, %s, kit: "%s", pool: "" },' % (json.dumps(nm), json.dumps(ch), json.dumps(t), json.dumps(wpn), json.dumps(mv), json.dumps(role), struct, kit))
    groups[ch].append(nm)
assert len(groups) == 66 and len(rows) == 100, (len(groups), len(rows))
assert 'Peony' not in groups and 'Ivy (Winter)' not in imgs and 'Olympia' in groups and 'Mu' in groups
print('characters:', len(groups), ' units:', len(rows), ' full kits:', nkit, ' portrait sources:', dict(src), ' roles:', dict(roles))
QUEENS = ['Thorr', 'Freyja', 'Seidr', 'Gullveig', 'Camilla', 'Heidr', 'Baldr', 'Elincia', 'Rhea', 'Sothis']
blk = '''/* ════════════════════════════════════════════════════════════════════
   EDITABLE DATA — roster, character grouping, pools, kits, queens
   ────────────────────────────────────────────────────────────────────
   Edit this block directly, OR use  ⚙ Archives → Import roster  in the
   app (paste JSON; stored on this device, overrides this list).
   Each run uses ONE random version of each unique character (66 total).
   Fields per unit (only `name` is required):
     name      : unique display name; portrait is looked up by it in FEH_IMAGES
                 (below). Convention: "Name" for Base, else "Name (Title)".
     character : the UNIQUE-CHARACTER key. All versions of one character share it
                 (e.g. "Manuela (Winter)" -> "Manuela"). If omitted it is derived
                 from the name by stripping a trailing "(Title)". FIX GROUPING HERE.
     title     : Base / Summer / Winter / ...      weapon : "B Tome", "Staff", ...
     move      : Infantry / Armored / Cavalry / Flying     role : Tank / DPS / Support
     hp atk spd def res : numeric final stats (seals included).  weaponName refine assist special a b c : structured kit
                 (assist only on Staff users). If omitted they are derived from the kit text on load.
     kit       : free text, one item per line (legacy form, kept for saves / exports / imports). Lines written as
                 "Label: value" (Weapon:, Special:, A:, B:, C:, Assist:, Stats:) are parsed; anything else is shown as a plain line.
     pool      : optional pin: "starting" | "rival" | "recruit" (or ""). A pinned version
                 is the one used for that character, and the character is placed in that
                 pool (e.g. pool:"starting" on Manuela (Winter) forces her into the five).
                 Pins beyond a pool's capacity (5 / 48 / 13) are ignored.
     img       : optional data: URI to use instead of the built-in portrait.
   FEH_QUEENS = CHARACTER keys preferred as Queens in Escort mode (3 of your starting five).
   Accepted import JSON:  [ {name,...}, ... ]   or   { "units": [...], "queens": [...] }
   A run needs at least 66 unique characters (5 starting + 8 teams x 6 + 13 recruits).
   ════════════════════════════════════════════════════════════════════ */
const FEH_UNIT_DATA = [
%s
];
const FEH_QUEENS = %s;
/* ═════════════════════ END EDITABLE DATA ═════════════════════ */
''' % ('\n'.join(rows), json.dumps(QUEENS))
open('src/data.js', 'w').write(blk)
out = ['// Auto-generated base64 image mapping (keys = unit display names) — see gen_roster.py', 'const FEH_IMAGES = {']
for k, v in imgs.items(): out.append('  %s: %s,' % (json.dumps(k), json.dumps(v)))
out.append('};')
open('src/feh_images.js', 'w').write('\n'.join(out) + '\n')
