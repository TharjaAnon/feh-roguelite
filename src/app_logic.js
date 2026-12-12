/* FEH Companion Roguelite — Fortune's Weave edition (UI overhaul of v2). Game logic kept from v2; fixes marked  // FIX:  */
(function () {
  'use strict';

  // ─── Portrait helpers ───────────────────────────────────────────
  function getUnitImgUrl(name) {
    const ud = UNIT_INDEX[name];
    if (ud && ud.img) return ud.img;
    if (typeof FEH_IMAGES === 'undefined') return '';
    return FEH_IMAGES[String(name).trim()] || '';
  }
  function getBase(name) {
    return String(name).replace(/\s*\([^)]*\)\s*$/, '').trim();
  }

  // ─── Roster (comes from the editable FEH_UNIT_DATA block / imported JSON) ───
  const ROSTER_KEY = 'feh_fw_roster_v2';
  const N_START = 5, N_TEAMS = 8, TEAM_SIZE = 6, N_RECRUIT = 13;
  const N_CHARS = N_START + N_TEAMS * TEAM_SIZE + N_RECRUIT; // 66
  let ALL_UNITS = [];
  let QUEENS = [];            // character keys preferred as Queens (Escort)
  let UNIT_INDEX = {};        // display name -> unit record
  let CHAR_VERSIONS = {};     // character key -> [display names]
  let rosterSource = 'built-in';

  function charKeyOf(u) {
    const c = (u.character && String(u.character).trim()) || getBase(u.name);
    return c;
  }
  function normPool(p) {
    p = String(p || '').toLowerCase().trim();
    if (/^start/.test(p)) return 'starting';
    if (/^rival|^team|^opp/.test(p)) return 'rival';
    if (/^recruit|^wander|^outside/.test(p)) return 'recruit';
    return '';
  }

  function sanitizeRoster(raw) {
    let units = null, queens = null;
    if (Array.isArray(raw)) units = raw;
    else if (raw && Array.isArray(raw.units)) { units = raw.units; queens = raw.queens; }
    if (!units) throw new Error('Expected an array of units or {"units":[...],"queens":[...]}');
    const seen = new Set();
    const out = [];
    units.forEach(function (u) {
      if (typeof u === 'string') u = { name: u };
      if (!u || typeof u.name !== 'string' || !u.name.trim()) return;
      const name = u.name.trim();
      if (seen.has(name)) return;
      seen.add(name);
      const rec = {
        name: name, character: '',
        title: String(u.title || ''), weapon: String(u.weapon || ''), move: String(u.move || ''),
        role: String(u.role || ''), kit: String(u.kit || ''), pool: normPool(u.pool),
        img: typeof u.img === 'string' && u.img.indexOf('data:image/') === 0 ? u.img : ''
      };
      rec.character = charKeyOf({ name: name, character: u.character });
      const pk = parseKitText(rec.kit);
      ['weaponName', 'refine', 'assist', 'special', 'a', 'b', 'c'].forEach(function (k) { rec[k] = typeof u[k] === 'string' ? u[k].trim() : pk[k]; });
      STAT_KEYS.forEach(function (k, i) {
        const x = u[k] !== undefined && u[k] !== '' ? Number(u[k]) : (pk.stats ? pk.stats[i] : NaN);
        rec[k] = isFinite(x) ? x : null;
      });
      if (!rec.kit) rec.kit = buildKitText(rec);
      out.push(rec);
    });
    const chars = new Set(out.map(function (u) { return u.character; }));
    if (chars.size < N_CHARS) throw new Error('A run needs at least ' + N_CHARS + ' unique characters (found ' + chars.size + ' among ' + out.length + ' units). Check the "character" keys.');
    const q = Array.isArray(queens) ? queens.map(String) : null;
    return { units: out, queens: q };
  }

  function applyRoster(units, queens, source) {
    ALL_UNITS = units.map(function (u) { return u.name; });
    UNIT_INDEX = {};
    CHAR_VERSIONS = {};
    units.forEach(function (u) {
      UNIT_INDEX[u.name] = u;
      (CHAR_VERSIONS[u.character] = CHAR_VERSIONS[u.character] || []).push(u.name);
    });
    QUEENS = (queens && queens.length ? queens : FEH_QUEENS).map(function (n) {
      return CHAR_VERSIONS[n] ? n : (UNIT_INDEX[n] ? UNIT_INDEX[n].character : n);
    }).filter(function (c) { return CHAR_VERSIONS[c]; });
    RANK_CACHE = null;
    rosterSource = source;
  }

  function loadRoster() {
    let ok = false;
    try {
      const saved = localStorage.getItem(ROSTER_KEY);
      if (saved) {
        const r = sanitizeRoster(JSON.parse(saved));
        applyRoster(r.units, r.queens, 'imported');
        ok = true;
      }
    } catch (e) { /* fall through to built-in */ }
    if (!ok) {
      const r = sanitizeRoster({ units: FEH_UNIT_DATA, queens: FEH_QUEENS });
      applyRoster(r.units, r.queens, 'built-in');
    }
  }

  // ─── Kit + stats helpers: structured fields (weaponName/refine/assist/special/a/b/c, hp/atk/spd/def/res); the legacy "kit" text is still accepted ───
  const STAT_KEYS = ['hp', 'atk', 'spd', 'def', 'res'];
  const STAT_LABELS = ['HP', 'Atk', 'Spd', 'Def', 'Res'];
  function parseKitText(kit) {
    const o = { weaponName: '', refine: '', assist: '', special: '', a: '', b: '', c: '', note: [], stats: null };
    String(kit || '').split(/\n/).forEach(function (raw) {
      const l = raw.trim();
      let m;
      if (!l) return;
      if ((m = l.match(/^Weapon:\s*(.+)$/))) {
        const w = m[1].match(/^(.*?)\s*\((.+)\)$/);
        if (w && !/^Utility/.test(m[1])) { o.weaponName = w[1]; o.refine = w[2]; } else o.weaponName = m[1];
      } else if ((m = l.match(/^Assist:\s*(.+)$/))) o.assist = m[1];
      else if ((m = l.match(/^Special:\s*(.+)$/))) o.special = m[1];
      else if ((m = l.match(/^A:\s*(.+)$/))) o.a = m[1];
      else if ((m = l.match(/^B:\s*(.+)$/))) o.b = m[1];
      else if ((m = l.match(/^C:\s*(.+)$/))) o.c = m[1];
      else if ((m = l.match(/^Stats:\s*(.+)$/))) {
        const n = m[1].split('/').map(function (x) { return parseFloat(x); });
        if (n.length === 5 && n.every(isFinite)) o.stats = n;
      } else if ((m = l.match(/^Note:\s*(.+)$/))) o.note.push(m[1]);
      else o.note.push(l);
    });
    return o;
  }
  function buildKitText(r) {
    const L = [];
    if (r.weaponName) L.push('Weapon: ' + r.weaponName + (r.refine ? ' (' + r.refine + ')' : ''));
    if (r.special) L.push('Special: ' + r.special);
    if (r.a) L.push('A: ' + r.a);
    if (r.b) L.push('B: ' + r.b);
    if (r.c) L.push('C: ' + r.c);
    if (r.assist) L.push('Assist: ' + r.assist);
    if (r.hp != null && r.atk != null && r.spd != null && r.def != null && r.res != null) L.push('Stats: ' + [r.hp, r.atk, r.spd, r.def, r.res].join(' / '));
    return L.join('\n');
  }
  function unitStats(d) { // [hp, atk, spd, def, res] or null
    if (!d) return null;
    const v = STAT_KEYS.map(function (k) { return d[k]; });
    return v.every(function (x) { return typeof x === 'number' && isFinite(x); }) ? v : null;
  }

  // ─── Stat ranks vs. every unit in the roster ───
  // HP/Atk/Spd/Def/Res: 11 equal percentile bands E..S.  BST: 5 equal bands, B..S only.  Ties use the mid-rank.
  const RANKS_11 = ['E', 'E+', 'D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+', 'S'];
  const RANKS_BST = ['B', 'B+', 'A', 'A+', 'S'];
  let RANK_CACHE = null;
  function midPct(sorted, v) {
    let below = 0, eq = 0;
    for (let i = 0; i < sorted.length; i++) { if (sorted[i] < v) below++; else if (sorted[i] === v) eq++; }
    return (below + 0.5 * eq) / sorted.length;
  }
  function rankTables() {
    if (RANK_CACHE) return RANK_CACHE;
    const cols = [[], [], [], [], [], []];
    ALL_UNITS.forEach(function (n) {
      const s = unitStats(UNIT_INDEX[n]);
      if (!s) return;
      s.forEach(function (x, i) { cols[i].push(x); });
      cols[5].push(s.reduce(function (a, b) { return a + b; }, 0));
    });
    RANK_CACHE = { cols: cols, n: cols[0].length };
    return RANK_CACHE;
  }
  function statRanks(name) { // -> { vals: [hp,atk,spd,def,res,bst], ranks: [...] } or null
    const s = unitStats(UNIT_INDEX[name]);
    const t = rankTables();
    if (!s || !t.n) return null;
    const vals = s.concat([s.reduce(function (a, b) { return a + b; }, 0)]);
    const ranks = vals.map(function (v, i) {
      const p = midPct(t.cols[i], v);
      return i < 5 ? RANKS_11[Math.min(10, Math.floor(p * 11))] : RANKS_BST[Math.min(4, Math.floor(p * 5))];
    });
    return { vals: vals, ranks: ranks };
  }

  // ─── weapon colour / movement helpers ───
  function wColor(weapon) { // red / blue / green / colorless
    const w = String(weapon || '').trim();
    const m = w.match(/^([RBGC]) /);
    if (m) return { R: 'red', B: 'blue', G: 'green', C: 'colorless' }[m[1]];
    return { Sword: 'red', Lance: 'blue', Axe: 'green' }[w] || 'colorless';
  }
  const COLOR_ORDER = ['red', 'blue', 'green', 'colorless'];
  const MOVE_ORDER = ['Infantry', 'Armored', 'Cavalry', 'Flying'];
  // consistent rival-team order: captain first, then by weapon colour (R, B, G, C), then name
  function sortTeamUnits(units, captain) {
    return units.slice().sort(function (a, b) {
      if (a === captain) return -1;
      if (b === captain) return 1;
      const ca = COLOR_ORDER.indexOf(wColor((UNIT_INDEX[a] || {}).weapon)), cb = COLOR_ORDER.indexOf(wColor((UNIT_INDEX[b] || {}).weapon));
      return ca - cb || (a < b ? -1 : a > b ? 1 : 0);
    });
  }

  // ─── Escort guard planner (organiser only: pairs each non-Queen hero with a Queen, 3 guards per Queen) ───
  const GUARD_CAP = 3;
  function guardMap() { if (!S.guards) S.guards = {}; if (!S.guardUndo) S.guardUndo = []; return S.guards; }
  function guardCandidates() { return S.roster.filter(function (u) { return !u.isQueen && u.status !== 'dead'; }).map(function (u) { return u.name; }); }
  function queenList() { return S.roster.filter(function (u) { return u.isQueen; }).map(function (u) { return u.name; }); }
  function guardsOf(queen) {
    const g = guardMap(), cand = guardCandidates();
    return cand.filter(function (n) { return g[n] === queen; });
  }
  function unassignedGuards() {
    const g = guardMap(), qs = queenList();
    return guardCandidates().filter(function (n) { return qs.indexOf(g[n]) < 0; });
  }
  function guardSnapshot() {
    guardMap();
    S.guardUndo.push(JSON.stringify(S.guards));
    if (S.guardUndo.length > 30) S.guardUndo.shift();
  }
  function assignGuard(hero, queen) { // queen null = send back to the waiting strip; returns false if refused
    const g = guardMap();
    if (guardCandidates().indexOf(hero) < 0) return false;
    if (queen) {
      const q = getUnit(queen);
      if (!q || !q.isQueen || q.status === 'dead') return false;
      if (g[hero] !== queen && guardsOf(queen).length >= GUARD_CAP) return false;
    }
    if ((g[hero] || null) === (queen || null)) return true;
    guardSnapshot();
    if (queen) g[hero] = queen; else delete g[hero];
    S.guardsOk = false;
    return true;
  }
  function autoAssignGuards() { // fills free slots, always topping up the emptiest living Queen first; keeps existing pairs
    const g = guardMap();
    const qs = queenList().filter(function (q) { return getUnit(q).status !== 'dead'; });
    const waiting = unassignedGuards();
    if (!qs.length || !waiting.length) return 0;
    guardSnapshot();
    let n = 0;
    waiting.forEach(function (h) {
      let best = null, bc = GUARD_CAP;
      qs.forEach(function (q) { const c = guardsOf(q).length; if (c < bc) { bc = c; best = q; } });
      if (best) { g[h] = best; n++; }
    });
    if (!n) S.guardUndo.pop();
    S.guardsOk = false;
    return n;
  }
  function undoGuards() {
    guardMap();
    if (!S.guardUndo.length) return false;
    S.guards = JSON.parse(S.guardUndo.pop());
    S.guardsOk = false;
    return true;
  }

  // ─── Seeded RNG ──────────────────────────────────────────────────
  function hashSeed(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function makeRng(seedStr) {
    let a = hashSeed(String(seedStr));
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function randomSeed() {
    let s = '';
    for (let i = 0; i < 6; i++) s += SEED_CHARS.charAt(Math.floor(Math.random() * SEED_CHARS.length));
    return s;
  }
  function normSeed(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }
  function rngShuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  const SEALS = [
    'Close Shot','Close Transcend','Dist Counter M','Blue Skies','Heavy Blade','Flashing Blade',
    'Bonus Doubler','Poison Strike','Potent','Quick Riposte','Renewal','Guard','Desperation',
    'Savage Blow','Death Blow','Darting Blow','Armored Blow','Warding Blow','Wrath',
    'Deflect Melee','Deflect Magic','Deflect Missile'
  ];

  const RANK_MULT = { S: 2.0, A: 1.5, B: 1.2, C: 1.0 };
  const DEPLOY_CAP = 4; // units fielded per battle (you own 5 + recruits; barracks hold them all)
  const BASE_KILL = 50;
  const SHOP_COST = 100;
  const TOTAL_STAGES = N_TEAMS;      // one round per rival team
  const SHOP_STAGES = 6;             // seals shop open for rounds 1-6 (as before)
  const ROSTER_CAP = { roguelike: 12, escort: 14 };   // living heroes you can keep
  const ARRIVALS = [3, 2, 2, 2, 2, 2];                // wandering heroes arriving at the prep of rounds 1..6 (sum 13 = N_RECRUIT)
  const RECRUIT_STEP = 15;           // each recruit makes the next one cost this much more
  const ESCORT_FIELDED = 4;          // Escort: only 4 of a rival team's 6 take the field per round

  const INTEL = {
    day: [
      'Day patrol: foes look tired — easy pickings if you push hard.',
      'Sunlit road. Scouts report a merchant caravan nearby.',
      'Morning mist clears. Your queens feel confident.',
      'Bright skies. Archers have clear sightlines.',
      'Noon heat. Infantry may tire by stage end.'
    ],
    night: [
      'Night ambush risk. Watch the flanks.',
      'Moonlit path. Magical foes seem stronger.',
      'Dark woods. Bodyguards stay close to the queens.',
      'Starless sky. Intel is scarce — expect surprises.',
      'Torchlight only. Keep formation tight.'
    ]
  };

  // ─── State ──────────────────────────────────────────────────────
  let S = null;
  let modalCb = null;
  let pushToast = null;

  function freshLove() {
    return {
      Love: 10 + Math.floor(Math.random() * 31),
      Affection: 10 + Math.floor(Math.random() * 31),
      Intimacy: 10 + Math.floor(Math.random() * 31),
      Closeness: 10 + Math.floor(Math.random() * 31)
    };
  }

  function makeUnit(name, opts) {
    opts = opts || {};
    return {
      name,
      base: getBase(name),
      seal: null,
      status: 'active', // active | injured | dead | away_mission
      isQueen: !!opts.isQueen,
      killsThisStage: 0,
      totalKills: 0,
      awayReturnStage: null
    };
  }

  // ─── Rival teams (Fortune's Weave arena style) ───────────────────
  const TEAM_NAMES = [
    ['House Aurelian', 'Gold never dims'], ['The Gilded Talons', 'First to strike'], ['Order of the Ashen Lantern', 'We keep the last light'],
    ['Crimson Laurels', 'Victory or velvet'], ['Clan Vesperine', 'Dusk is our banner'], ['The Obsidian Choir', 'Sing them down'],
    ['Hollow Crown Company', 'Kings are hired'], ['Saint Cressida\u2019s Blades', 'Faith, sharpened'], ['The Verdant Standard', 'Rooted, never routed'],
    ['House Morwenna', 'Blood and tide'], ['Stormglass Legion', 'Hold through the squall'], ['The Silver Vigil', 'Awake, always'],
    ['Ember Court', 'Bow or burn'], ['Tidewall Guard', 'Break on us'], ['Starfall Wardens', 'Watch the sky fall'], ['The Pale Chorus', 'Hush, and kneel']
  ];
  const TEAM_STYLES = [ // [hueA, hueB, emblem symbol id]
    ['#d8a93a', '#6b4a10', 'i-crown'], ['#e2667c', '#6b1830', 'i-sword'], ['#f0a43c', '#5c2a10', 'i-flame'], ['#c3405a', '#4a0f26', 'i-leaf'],
    ['#8a7cff', '#241a6b', 'i-moon'], ['#3fb7b0', '#0f4a50', 'i-wing'], ['#c9d3ff', '#3a4796', 'i-tower'], ['#7fd08c', '#1c5a34', 'i-shield'],
    ['#ff9a62', '#6b2a10', 'i-sun'], ['#6f8cff', '#14206e', 'i-gem'], ['#b9c8ff', '#2e44b0', 'i-flag'], ['#e8d9a8', '#5a4a20', 'i-heart']
  ];

  // Build a whole run from a seed: ONE version per unique character, then split the 66 into
  // 5 starters / 8 teams x 6 / 13 recruits. Deterministic for (roster data, seed).
  // Rival team name = "<Captain's character>'s Team" (no version suffix)
  function teamNameFor(captain) {
    const u = UNIT_INDEX[captain];
    const ch = (u && u.character) ? u.character : String(captain).replace(/\s*\(.*\)\s*$/, '');
    return ch + '\u2019s Team';
  }

  function generateRun(seed) {
    seed = normSeed(seed) || randomSeed();
    const rng = makeRng(seed);
    const chars = Object.keys(CHAR_VERSIONS).sort();
    // pins first: a version carrying a pool pin is the version used for that character
    const pickVersion = {}, pinned = {};
    chars.forEach(function (c) {
      let vs = CHAR_VERSIONS[c].slice().sort();
      const pins = vs.filter(function (n) { return UNIT_INDEX[n].pool; });
      if (pins.length) { vs = pins; pinned[c] = UNIT_INDEX[pins[0]].pool; }
      pickVersion[c] = vs[Math.floor(rng() * vs.length)];
    });
    // choose which 66 characters play (matters only if the roster has more than 66)
    let order = rngShuffle(chars.slice(), rng);
    const pinnedChars = chars.filter(function (c) { return pinned[c]; });
    const free = order.filter(function (c) { return !pinned[c]; });
    const cap = { starting: N_START, rival: N_TEAMS * TEAM_SIZE, recruit: N_RECRUIT };
    const pools = { starting: [], rival: [], recruit: [] };
    pinnedChars.forEach(function (c) { if (pools[pinned[c]].length < cap[pinned[c]]) pools[pinned[c]].push(c); else free.unshift(c); });
    // fill the remaining slots from the shuffled free list (exactly N_CHARS in play)
    ['starting', 'rival', 'recruit'].forEach(function (k) {
      while (pools[k].length < cap[k]) pools[k].push(free.shift());
    });
    const sel = function (k) { return pools[k].map(function (c) { return pickVersion[c]; }); };
    const starters = rngShuffle(sel('starting'), rng);
    const rivals = rngShuffle(sel('rival'), rng);
    const recruits = rngShuffle(sel('recruit'), rng); // arrival order
    // teams
    rngShuffle(TEAM_NAMES.slice(), rng);   // legacy name draw: kept so seeds keep the same units/captains
    const styles = rngShuffle(TEAM_STYLES.slice(), rng);
    const teams = [];
    for (let t = 0; t < N_TEAMS; t++) {
      const units = rivals.slice(t * TEAM_SIZE, (t + 1) * TEAM_SIZE);
      const captain = units[Math.floor(rng() * units.length)];
      teams.push({
        id: t + 1, name: teamNameFor(captain), c1: styles[t][0], c2: styles[t][1], emblem: styles[t][2],
        captain: captain, units: sortTeamUnits(units, captain),   // captain first, then colour order R/B/G/C, then name
        fielded: rngShuffle(units.slice(), rng)   // Escort fields the first 4 of this order
      });
    }
    const captain = starters[Math.floor(rng() * starters.length)];
    // Escort: 3 of the five are Queens (preferring FEH_QUEENS characters)
    const pref = starters.filter(function (n) { return QUEENS.indexOf(UNIT_INDEX[n].character) >= 0; });
    const rest = rngShuffle(starters.filter(function (n) { return pref.indexOf(n) < 0; }), rng);
    const queens = rngShuffle(pref.slice(), rng).concat(rest).slice(0, 3);
    return { seed: seed, starters: starters, teams: teams, recruits: recruits, captain: captain, queens: queens };
  }

  function resetRun(mode, seed) {
    const g = generateRun(seed);
    S = {
      mode,
      phase: 'setup',
      seed: g.seed,
      stage: 1,
      gold: mode === 'escort' ? 150 : 200,
      stageGold: 0,
      rankClaimed: null,
      foes: [],
      foesDefeated: 0,
      foesTotal: mode === 'escort' ? ESCORT_FIELDED : TEAM_SIZE,
      roster: [],
      deployed: [], // names
      support: null, // [nameA, nameB] or null
      sealsBag: [],
      shopSeals: [],
      starters: g.starters,
      captain: g.captain,
      queensPicked: mode === 'escort' ? g.queens : [],
      teams: g.teams,
      recruits: { order: g.recruits, offered: [], hired: [] },
      arrivalsDone: {},
      rivalsDefeated: [],
      love: freshLove(),
      log: [],
      stageKillers: new Set(),
      soleKillerCandidate: null,
      totalGoldEarned: 0,
      stagesCleared: 0,
      combatActionsUnlocked: true,
      stageRanks: {},
      guards: {},      // Escort planner: hero -> Queen
      guardUndo: [],
      guardsOk: false
    };
  }

  function currentTeam() { return S.teams[S.stage - 1]; }
  function rosterCap() { return ROSTER_CAP[S.mode] || 12; }
  function livingCount() { return S.roster.filter(u => u.status !== 'dead').length; }
  function recruitPrice() { return shopCost() + RECRUIT_STEP * S.recruits.hired.length; }

  // ─── Logging / Love ─────────────────────────────────────────────
  function log(msg, toast) {
    S.log.unshift({ msg, toast: !!toast, t: Date.now() });
    if (S.log.length > 80) S.log.pop();
    if (toast && pushToast) pushToast(msg);
  }

  function bumpLove(amount, keys) {
    const ks = keys || Object.keys(S.love);
    ks.forEach(k => {
      S.love[k] = Math.max(0, Math.min(100, S.love[k] + amount));
    });
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // The player does not draft: the seed hands them five heroes.
  function beginTournament() {
    if (!S || S.phase !== 'setup') return;
    S.starters.forEach(n => {
      S.roster.push(makeUnit(n, { isQueen: S.queensPicked.includes(n) }));
    });
    S.phase = 'prep';
    log(`Seed ${S.seed}: ${S.captain} leads your company into the Grand Arena.`);
    prepareStageStart();
    render();
  }

  // Wandering heroes arrive at the prep of rounds 1..6 (3,2,2,2,2,2 = all 13), in this run's seeded order.
  function scheduleArrivals() {
    const idx = S.stage - 1;
    if (S.arrivalsDone[S.stage] || idx >= ARRIVALS.length) return;
    S.arrivalsDone[S.stage] = true;
    const already = S.recruits.offered.length;
    const fresh = S.recruits.order.slice(already, already + ARRIVALS[idx]);
    if (!fresh.length) return;
    fresh.forEach(n => S.recruits.offered.push(n));
    log(`Wandering heroes arrive in Dagsion: ${fresh.join(', ')}. See the Shop tab.`, true);
  }

  // ─── Stage / Prep ───────────────────────────────────────────────
  function prepareStageStart() {
    S.stageGold = 0;
    S.rankClaimed = null;
    const team = currentTeam();
    const lineup = S.mode === 'escort' ? team.fielded.slice(0, ESCORT_FIELDED) : team.units.slice();
    S.foesTotal = lineup.length;
    S.foesDefeated = 0;
    S.foes = lineup.map((n, i) => ({ id: i + 1, name: n, dead: false }));
    scheduleArrivals();
    S.stageKillers = new Set();
    S.soleKillerCandidate = null;
    S.deployed = S.deployed.filter(n => {
      const u = getUnit(n);
      return u && u.status !== 'dead' && u.status !== 'away_mission';
    });

    // Return away missions
    S.roster.forEach(u => {
      if (u.status === 'away_mission' && u.awayReturnStage === S.stage) {
        u.status = 'active';
        u.awayReturnStage = null;
        const bonus = 30 + Math.floor(Math.random() * 70);
        S.gold += bonus;
        bumpLove(5, ['Affection', 'Closeness']);
        log(`${u.name} returns from mission (+${bonus}g, +love).`, true);
      }
    });

    // Stage-start seal procs
    S.roster.forEach(u => {
      u.killsThisStage = 0;
      if (u.status === 'dead' || u.status === 'away_mission') return;

      // FIX: Renewal required the unit to be deployed, but injured units can never be deployed, so it never fired.
      if (u.seal === 'Renewal' && u.status === 'injured') {
        if (Math.random() < 0.5) {
          u.status = 'active';
          log(`${u.name}'s Renewal: injury cleared!`, true);
        }
      }
    });

    buildShop();
  }

  function buildShop() {
    S.shopSeals = [];
    if (S.stage > SHOP_STAGES) return;
    // Seals shop for both modes, rounds 1-6 (wandering heroes are handled by scheduleArrivals)
    const bag = new Set(S.sealsBag);
    S.roster.forEach(u => { if (u.seal) bag.add(u.seal); });
    const sealAvail = SEALS.filter(s => !bag.has(s));
    shuffle(sealAvail);
    S.shopSeals = sealAvail.slice(0, 3).map(s => ({ name: s, cost: shopCost() }));
  }

  function shopCost() {
    return SHOP_COST;
  }

  function getUnit(name) {
    return S.roster.find(u => u.name === name);
  }

  function canDeploy(name) {
    const u = getUnit(name);
    if (!u) return false;
    if (u.status === 'dead' || u.status === 'away_mission') return false;
    if (u.status === 'injured') return false;
    if (S.deployed.includes(name)) return true;
    if (S.deployed.length >= DEPLOY_CAP) return false;
    // base conflict
    const base = u.base;
    for (const d of S.deployed) {
      if (getUnit(d).base === base) return false;
    }
    return true;
  }

  function toggleDeploy(name) {
    if (S.phase !== 'prep') return;
    const idx = S.deployed.indexOf(name);
    if (idx >= 0) {
      S.deployed.splice(idx, 1);
      if (S.support && (S.support[0] === name || S.support[1] === name)) S.support = null;
      log(`${name} undeployed.`);
    } else {
      if (!canDeploy(name)) {
        const u = getUnit(name);
        if (u && u.status === 'injured') log('Injured — cannot deploy.');
        else if (S.deployed.length >= DEPLOY_CAP) log('Deploy cap is ' + DEPLOY_CAP + '.');
        else log('Cannot deploy (base conflict or status).');
        return;
      }
      S.deployed.push(name);
      log(`${name} deployed.`);
    }
    if (S.stage <= SHOP_STAGES) {
      S.shopSeals.forEach(x => { x.cost = shopCost(); });
    }
  }

  function recruitsAvailable() {
    return S.recruits.offered.filter(n => !S.recruits.hired.includes(n));
  }
  function buyUnit(name) {
    if (S.phase !== 'prep' || !recruitsAvailable().includes(name)) return;
    const cost = recruitPrice();
    if (livingCount() >= rosterCap()) { log(`Barracks full (${rosterCap()} heroes). Someone must fall before you can recruit.`, true); return; }
    if (S.gold < cost) { log('Not enough gold.'); return; }
    S.gold -= cost;
    S.recruits.hired.push(name);
    S.roster.push(makeUnit(name));
    log(`${name} joins your company for ${cost}g.`, true);
  }

  function buySeal(name) {
    const item = S.shopSeals.find(x => x.name === name);
    if (!item || S.phase !== 'prep') return;
    if (S.gold < item.cost) { log('Not enough gold.'); return; }
    S.gold -= item.cost;
    S.sealsBag.push(name);
    S.shopSeals = S.shopSeals.filter(x => x.name !== name);
    log(`Bought seal ${name} for ${item.cost}g.`);
  }

  function equipSeal(unitName, sealName) {
    const u = getUnit(unitName);
    if (!u || !S.sealsBag.includes(sealName)) return;
    if (u.seal) {
      S.sealsBag.push(u.seal);
    }
    u.seal = sealName;
    S.sealsBag = S.sealsBag.filter(s => s !== sealName);
    log(`${unitName} equipped ${sealName}.`);
  }

  function unequipSeal(unitName) {
    const u = getUnit(unitName);
    if (!u || !u.seal) return;
    S.sealsBag.push(u.seal);
    log(`${unitName} unequipped ${u.seal}.`);
    u.seal = null;
  }

  function setSupport(a, b) {
    if (!S.deployed.includes(a) || !S.deployed.includes(b) || a === b) {
      log('Support pair must be two different deployed units.');
      return;
    }
    S.support = [a, b];
    log(`Support: ${a} ↔ ${b}`);
  }

  function beginCombat() {
    if (S.deployed.length === 0) {
      log('Deploy at least one unit.');
      return;
    }
    // Queens must be deployable consideration for escort — encourage but don't force all
    if (S.mode === 'escort') {
      const livingQueens = S.roster.filter(u => u.isQueen && u.status !== 'dead');
      if (livingQueens.length === 0) {
        S.phase = 'defeat';
        log('All queens are dead. Defeat.');
        render();
        return;
      }
    }
    S.phase = 'combat';
    log(`Combat — Round ${S.stage} vs ${currentTeam().name}. Defeat all ${S.foesTotal} foes.`);
    render();
  }

  // ─── Combat ─────────────────────────────────────────────────────
  function defeatFoe(foeId) {
    if (S.phase !== 'combat' || S.rankClaimed) return;
    const foe = S.foes.find(f => f.id === foeId);
    if (!foe || foe.dead) return;
    // Need to pick a killer — open modal or use last selected
    showModal('Who gets kill credit?', S.deployed.filter(n => {
      const u = getUnit(n);
      return u && u.status === 'active';
    }).map(n => ({ label: n, value: n })), (killer) => {
      if (!killer) return;
      applyKill(foeId, killer);
      render();
    }, true);
  }

  function applyKill(foeId, killerName) {
    const foe = S.foes.find(f => f.id === foeId);
    if (!foe || foe.dead) return;
    const u = getUnit(killerName);
    if (!u) return;

    foe.dead = true;
    S.foesDefeated++;
    if (!S.rivalsDefeated.includes(foe.name)) S.rivalsDefeated.push(foe.name); // scoring only — rivals never join you
    u.killsThisStage++;
    u.totalKills++;
    S.stageKillers.add(killerName);
    bumpLove(2, ['Love']);

    const isLast = S.foesDefeated === S.foesTotal;
    let gold = BASE_KILL;

    // Seals
      if (u.seal === 'Heavy Blade' || u.seal === 'Flashing Blade') gold += 10;
      if ((u.seal === 'Death Blow' || u.seal === 'Darting Blow') && u.killsThisStage === 1) gold += 15;
      if (u.seal === 'Desperation' && u.killsThisStage > 1) gold += 20;
      if (u.seal === 'Wrath') gold += 5 * u.killsThisStage;
      if (u.seal === 'Poison Strike') gold += 8;
      if (u.seal === 'Potent') gold += 12;
      if (u.seal === 'Bonus Doubler' && u.killsThisStage % 2 === 0) gold += 25;

      // Savage Blow: +5 to all deployed on kill (as stage gold share via killer)
      if (u.seal === 'Savage Blow') {
        const bonus = 5 * S.deployed.length;
        gold += bonus;
        log(`Savage Blow: +${bonus}g`, true);
      }

    S.stageGold += gold;
    log(`${killerName} defeated ${foe.name} (+${gold}g → pot ${S.stageGold}).`);

    if (isLast) log('All foes defeated! Claim a rank.', true);
  }

  function injureUnit(name) {
    if (S.phase !== 'combat') return;
    const u = getUnit(name);
    if (!u || u.status === 'dead') return;
    if (u.status === 'injured') { log('Already injured.'); return; }

    // Guard seal
    if (u.seal === 'Guard' && !u._guardUsed) {
      u._guardUsed = true;
      log(`${u.name}'s Guard: ignored first injure!`, true);
      return;
    }
    // Deflect seals — flavor ignore once
    if (['Deflect Melee','Deflect Magic','Deflect Missile'].includes(u.seal) && !u._deflectUsed) {
      u._deflectUsed = true;
      log(`${u.name}'s ${u.seal}: deflected injury!`, true);
      return;
    }
    u.status = 'injured';
    bumpLove(-3, ['Intimacy']);
    log(`${name} is injured.`);
  }

  function permanentKill(name) {
    if (S.phase !== 'combat') return;
    const u = getUnit(name);
    if (!u || u.status === 'dead') return;

    showModal(`Permanently kill ${name}?`, [
      { label: 'Confirm Kill', value: 'yes' },
      { label: 'Cancel', value: 'no' }
    ], (v) => {
      if (v !== 'yes') return;
      doPermanentKill(name);
      render();
    });
  }

  function doPermanentKill(name) {
    const u = getUnit(name);
    if (!u || u.status === 'dead') return;

    u.status = 'dead';
    S.deployed = S.deployed.filter(n => n !== name);
    if (S.support && (S.support[0] === name || S.support[1] === name)) S.support = null;
    bumpLove(-8, ['Love', 'Affection', 'Closeness']);
    log(`${name} was permanently killed.`, true);

    // Alt death option — ask
    const alts = S.roster.filter(x => x.base === u.base && x.name !== name && x.status === 'active');
    if (alts.length) {
      showModal(`Injure other ${u.base} alts from grief?`, [
        { label: 'Yes, injure alts', value: 'yes' },
        { label: 'No', value: 'no' }
      ], (v) => {
        if (v === 'yes') {
          alts.forEach(a => {
            a.status = 'injured';
            log(`${a.name} injured by alt's death.`);
          });
        }
        checkEscortDefeat();
        render();
      });
      return;
    }
    checkEscortDefeat();
  }

  function checkEscortDefeat() {
    if (S.mode !== 'escort') return;
    const living = S.roster.filter(u => u.isQueen && u.status !== 'dead');
    if (living.length === 0) {
      S.phase = 'defeat';
      log('All Queens have fallen. Defeat.');
    }
  }

  function claimRank(rank) {
    if (S.phase !== 'combat') return;
    if (S.foesDefeated < S.foesTotal) {
      log('Defeat ALL foes before claiming rank.');
      return;
    }
    if (S.rankClaimed) {
      log('Rank already claimed.');
      return;
    }
    const mult = RANK_MULT[rank];
    if (!mult) return;

    const gained = Math.floor(S.stageGold * mult);
    S.gold += gained;
    S.totalGoldEarned += gained;
    log(`Rank ${rank} (×${mult}): +${gained}g from ${S.stageGold} stage gold. Total ${S.gold}g.`, true);
    S.stageGold = 0;
    S.rankClaimed = rank;
    S.stageRanks[S.stage] = rank;

    if (S.support) bumpLove(4, ['Intimacy', 'Affection']);
  }

  function endCombat() {
    if (S.phase !== 'combat') return;
    if (S.foesDefeated < S.foesTotal) {
      log('Defeat all foes first.');
      return;
    }
    if (!S.rankClaimed) {
      log('Claim S/A/B/C rank before ending combat.');
      return;
    }

    // Reset per-stage seal flags
    S.deployed.forEach(n => {
      const u = getUnit(n);
      if (!u) return;
      u._guardUsed = false;
      u._deflectUsed = false;
    });

    checkEscortDefeat();
    if (S.phase === 'defeat') { render(); return; }

    S.stagesCleared++;
    if (S.stage >= TOTAL_STAGES) {
      S.phase = 'victory';
      log(`Victory! All ${TOTAL_STAGES} rival teams have fallen!`, true);
      render();
      return;
    }

    S.phase = 'aftermath';
    log('Aftermath — choose one option.');
    render();
  }

  // ─── Aftermath ──────────────────────────────────────────────────
  function aftermathClinic() {
    const injured = S.roster.filter(u => u.status === 'injured');
    if (!injured.length) { log('No injured units.'); return; }
    if (S.gold < 80) { log('Need 80g for clinic.'); return; }
    showModal('Heal which unit? (80g)', injured.map(u => ({ label: u.name, value: u.name })), (name) => {
      if (!name) return;
      const u = getUnit(name);
      if (!u || u.status !== 'injured') return;
      S.gold -= 80;
      u.status = 'active';
      log(`Clinic healed ${name} (−80g).`, true);
      advanceAfterAftermath();
    });
  }

  function aftermathScavenge() {
    const g = 40 + Math.floor(Math.random() * 81);
    S.gold += g;
    log(`Scavenge: +${g}g.`, true);
    advanceAfterAftermath();
  }

  function aftermathMission() {
    const standby = S.roster.filter(u =>
      !S.deployed.includes(u.name) && u.status === 'active' && !u.isQueen
    );
    // Allow queens too? Spec says "send one standby" — any non-deployed active
    const pool = S.roster.filter(u => !S.deployed.includes(u.name) && u.status === 'active');
    if (!pool.length) { log('No standby units for mission.'); return; }
    showModal('Send on away mission (1 stage)?', pool.map(u => ({ label: u.name, value: u.name })), (name) => {
      if (!name) return;
      const u = getUnit(name);
      u.status = 'away_mission';
      u.awayReturnStage = S.stage + 2; // FIX: was +1, which returned the unit instantly at the next prep (never actually away). Now misses exactly one stage.
      log(`${name} sent on an away mission — misses round ${S.stage + 1}, returns for round ${S.stage + 2}.`, true);
      advanceAfterAftermath();
    });
  }

  function aftermathBond() {
    if (!S.support) { log('No support pair set.'); return; }
    bumpLove(8, ['Love', 'Affection', 'Intimacy', 'Closeness']);
    log(`Bond: ${S.support[0]} & ${S.support[1]} grew closer!`, true);
    advanceAfterAftermath();
  }

  function advanceAfterAftermath() {
    S.stage++;
    S.phase = 'prep';
    // Clear deploy for next stage? Keep deploy list but filter invalid
    S.deployed = S.deployed.filter(n => {
      const u = getUnit(n);
      return u && u.status === 'active';
    });
    // Enforce base conflicts
    S.deployed = S.deployed.filter(n => canDeploy(n) || S.deployed.includes(n));
    // Re-validate base conflicts
    const cleaned = [];
    const bases = new Set();
    S.deployed.forEach(n => {
      const u = getUnit(n);
      if (!u) return;
      if (bases.has(u.base)) return;
      if (u.status !== 'active') return;
      bases.add(u.base);
      cleaned.push(n);
    });
    S.deployed = cleaned.slice(0, DEPLOY_CAP);
    prepareStageStart();
    log(`— Round ${S.stage} prep —`);
    render();
  }

