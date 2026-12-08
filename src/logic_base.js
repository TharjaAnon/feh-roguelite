/* FEH Companion Roguelite v2 — track runs while you fight in FEH */
(function () {
  'use strict';

  // ─── Portrait helpers ───────────────────────────────────────────
  function getUnitImgUrl(name) {
    if (typeof FEH_IMAGES === 'undefined') return '';
    let clean = name.trim();
    if (FEH_IMAGES[clean]) return FEH_IMAGES[clean];
    if (clean === 'Peony' && FEH_IMAGES['Peony (Fall)']) return FEH_IMAGES['Peony (Fall)'];
    if (clean === 'Heimdallr (Mythic)' && FEH_IMAGES['Heimdallr']) return FEH_IMAGES['Heimdallr'];
    if (clean === 'Camilla (Legendary)' && FEH_IMAGES['Camilla (Brave)']) return FEH_IMAGES['Camilla (Brave)'];
    const lower = clean.toLowerCase();
    for (const key in FEH_IMAGES) if (key.toLowerCase() === lower) return FEH_IMAGES[key];
    return '';
  }
  function getBase(name) {
    return name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  }

  // ─── Constants ──────────────────────────────────────────────────
  const ALL_UNITS = [
    'Thorr','Loki','Loki (Spring)','Loki (Mythic)','Peony','Plumeria (NY)','Plumeria (Spring)',
    'Freyja','Seidr','Gullveig (Brave)','Gullveig (Mythic)','Gullveig (Summer)','Gullveig (Ninja)',
    'Heidr','Nerbuz (Mythic)','Nerbuz (NY)','Nerbuz (Summer)','Baldr','Hodr',
    'Heimdallr (Mythic)','Heimdallr (NY)','Caeda','Palla','Eremiya','Sonya','Sonya (Spring)',
    'Sonya (Rearmed)','Marla','Hestia','Nuibaba','Lamia','Lene','Cecilia','Cecilia (Winter)',
    'Clarine','Brunnya','Shanna','Fir','Fir (Spring)','Echidna','Igrene','Igrene (Ninja)',
    'Igrene (Desert)','Elimine','Isadora','Sonia','Ursula','Ursula (Summer)','Ursula (Desert)',
    'Selena','Tethys','Tethys (Desert)','Petrine','Elincia','Heather','Tharja','Tharja (Winter)',
    'Tharja (Summer)','Tharja (Ninja)','Noire (Summer)','Noire (Ninja)','Noire','Corrin','Kagero',
    'Kagero (Spring)','Peri','Camilla','Camilla (Spring)','Camilla (Summer)','Camilla (Legendary)',
    'Camilla (Ninja)','Charlotte (Bride)','Charlotte','Rhajat','Arete','Byleth','Byleth (Summer)',
    'Sothis','Rhea','Dorothea (Summer)','Dorothea (Desert)','Dorothea (Winter)','Dorothea',
    'Dorothea (Spring)','Hilda','Hapi','Manuela','Kronya','Cornelia','Shez','Shez (Summer)',
    'Alear','Citrinne','Ivy (Summer)','Ivy','Ivy (Winter)','Goldmary','Panette','Zephia','Zelestia'
  ];

  const QUEENS = [
    'Thorr','Freyja','Seidr','Gullveig (Mythic)','Camilla (Legendary)',
    'Heidr','Baldr','Elincia','Rhea','Sothis'
  ];

  const TRAITS = [
    'Hunter','Executioner','Finisher','Duelist','Bloodthirsty','Ironclad','Last Stand',
    'Blessed','Bodyguard','Lucky','Merchant','Hoarder','Clutch','Treasure Hunter','Taxed',
    'Inspiring','Fragile','Coward','Adrenaline','Phantom','Doomed','Second Wind'
  ];

  const SEALS = [
    'Close Shot','Close Transcend','Dist Counter M','Blue Skies','Heavy Blade','Flashing Blade',
    'Bonus Doubler','Poison Strike','Potent','Quick Riposte','Renewal','Guard','Desperation',
    'Savage Blow','Death Blow','Darting Blow','Armored Blow','Warding Blow','Wrath',
    'Deflect Melee','Deflect Magic','Deflect Missile'
  ];

  const RANK_MULT = { S: 2.0, A: 1.5, B: 1.2, C: 1.0 };
  const DEPLOY_CAP = 5;
  const BASE_KILL = 50;
  const SHOP_COST = 100;
  const TOTAL_STAGES = 10;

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
      trait: opts.trait || TRAITS[Math.floor(Math.random() * TRAITS.length)],
      seal: null,
      status: 'active', // active | injured | dead | away_mission
      isQueen: !!opts.isQueen,
      killsThisStage: 0,
      totalKills: 0,
      bloodStack: 0,
      ironcladUsed: false,
      blessedUsed: false,
      bodyguardUsed: false,
      treasureUsed: false,
      secondWindUsed: false,
      clutchBonus: false,
      adrenalineReady: false,
      stageKillGold: 0, // for Hoarder tracking
      awayReturnStage: null
    };
  }

  function resetRun(mode) {
    S = {
      mode,
      phase: 'draft',
      stage: 1,
      gold: mode === 'escort' ? 150 : 200,
      stageGold: 0,
      rankClaimed: null,
      foes: [],
      foesDefeated: 0,
      foesTotal: mode === 'escort' ? 4 : 6,
      roster: [],
      deployed: [], // names
      support: null, // [nameA, nameB] or null
      sealsBag: [],
      shopUnits: [],
      shopSeals: [],
      draftPool: [],
      draftSelected: [],
      draftTarget: mode === 'escort' ? 17 : 10,
      queensPicked: [],
      queenPickPhase: mode === 'escort',
      love: freshLove(),
      log: [],
      stageKillers: new Set(),
      soleKillerCandidate: null,
      totalGoldEarned: 0,
      stagesCleared: 0,
      combatActionsUnlocked: true
    };
  }

  // ─── Logging / Love ─────────────────────────────────────────────
  function log(msg, toast) {
    S.log.unshift({ msg, toast: !!toast, t: Date.now() });
    if (S.log.length > 80) S.log.pop();
  }

  function bumpLove(amount, keys) {
    const ks = keys || Object.keys(S.love);
    ks.forEach(k => {
      S.love[k] = Math.max(0, Math.min(100, S.love[k] + amount));
    });
  }

  // ─── Draft pool building (group alts by base) ────────────────────
  function buildDraftPool(size) {
    const byBase = {};
    ALL_UNITS.forEach(n => {
      const b = getBase(n);
      if (!byBase[b]) byBase[b] = [];
      byBase[b].push(n);
    });
    const bases = Object.keys(byBase);
    shuffle(bases);
    const pool = [];
    const used = new Set();
    // Pick unique bases first, then fill with remaining
    for (const b of bases) {
      if (pool.length >= size) break;
      const alts = byBase[b].filter(n => !used.has(n));
      if (!alts.length) continue;
      const pick = alts[Math.floor(Math.random() * alts.length)];
      pool.push(pick);
      used.add(pick);
    }
    // Fill if needed
    const rest = ALL_UNITS.filter(n => !used.has(n));
    shuffle(rest);
    while (pool.length < size && rest.length) {
      pool.push(rest.pop());
    }
    return pool;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startDraft() {
    if (S.mode === 'escort' && S.queenPickPhase) {
      S.draftPool = QUEENS.slice();
      S.draftSelected = [];
      S.draftTarget = 3;
      log('Pick 3 Queens to escort.');
      return;
    }
    if (S.mode === 'escort') {
      // Bodyguards: exclude queens already picked
      const exclude = new Set(S.queensPicked);
      const available = ALL_UNITS.filter(n => !exclude.has(n));
      S.draftPool = buildPoolFrom(available, 40);
      S.draftSelected = [];
      S.draftTarget = 17;
      log('Draft 17 bodyguards from the pool.');
      return;
    }
    S.draftPool = buildDraftPool(40);
    S.draftSelected = [];
    S.draftTarget = 10;
    log('Draft 10 heroes from the pool (~40).');
  }

  function buildPoolFrom(list, size) {
    const byBase = {};
    list.forEach(n => {
      const b = getBase(n);
      if (!byBase[b]) byBase[b] = [];
      byBase[b].push(n);
    });
    const bases = Object.keys(byBase);
    shuffle(bases);
    const pool = [];
    const used = new Set();
    for (const b of bases) {
      if (pool.length >= size) break;
      const alts = byBase[b];
      const pick = alts[Math.floor(Math.random() * alts.length)];
      pool.push(pick);
      used.add(pick);
    }
    const rest = list.filter(n => !used.has(n));
    shuffle(rest);
    while (pool.length < Math.min(size, list.length) && rest.length) pool.push(rest.pop());
    return pool;
  }

  function toggleDraft(name) {
    const i = S.draftSelected.indexOf(name);
    if (i >= 0) {
      S.draftSelected.splice(i, 1);
    } else {
      if (S.draftSelected.length >= S.draftTarget) {
        log('Draft full — deselect someone first.');
        return;
      }
      S.draftSelected.push(name);
    }
  }

  function confirmDraft() {
    if (S.draftSelected.length !== S.draftTarget) {
      log(`Select exactly ${S.draftTarget} units.`);
      return;
    }
    if (S.mode === 'escort' && S.queenPickPhase) {
      S.queensPicked = S.draftSelected.slice();
      S.queensPicked.forEach(n => {
        S.roster.push(makeUnit(n, { isQueen: true, trait: TRAITS[Math.floor(Math.random() * TRAITS.length)] }));
      });
      S.queenPickPhase = false;
      startDraft();
      render();
      return;
    }
    S.draftSelected.forEach(n => {
      const isQ = S.mode === 'escort' && S.queensPicked.includes(n);
      S.roster.push(makeUnit(n, { isQueen: isQ }));
    });
    // Escort: queens already on roster from pick phase
    if (S.mode === 'escort') {
      // ensure queens present
      S.queensPicked.forEach(qn => {
        if (!S.roster.find(u => u.name === qn)) {
          S.roster.unshift(makeUnit(qn, { isQueen: true }));
        } else {
          S.roster.find(u => u.name === qn).isQueen = true;
        }
      });
    }
    S.phase = 'prep';
    prepareStageStart();
    log('Draft complete. Prepare your team.');
    render();
  }

  // ─── Stage / Prep ───────────────────────────────────────────────
  function prepareStageStart() {
    S.stageGold = 0;
    S.rankClaimed = null;
    S.foesTotal = S.mode === 'escort' ? 4 : 6;
    S.foesDefeated = 0;
    S.foes = Array.from({ length: S.foesTotal }, (_, i) => ({ id: i + 1, dead: false }));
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

    // Stage-start trait/seal procs
    S.roster.forEach(u => {
      u.killsThisStage = 0;
      u.stageKillGold = 0;
      u.ironcladUsed = false;
      u.clutchBonus = false;
      if (u.status === 'dead' || u.status === 'away_mission') return;

      if (u.trait === 'Lucky' && S.deployed.includes(u.name) && u._luckyStage !== S.stage) {
        u._luckyStage = S.stage;
        S.gold += 100;
        log(`${u.name}'s Lucky: +100g at stage start!`, true);
      }
      if (u.trait === 'Treasure Hunter' && !u.treasureUsed && S.deployed.includes(u.name)) {
        u.treasureUsed = true;
        S.gold += 200;
        log(`${u.name}'s Treasure Hunter: +200g!`, true);
      }
      if (u.trait === 'Second Wind' && !u.secondWindUsed && S.deployed.includes(u.name)) {
        const injured = S.roster.filter(x => x.status === 'injured');
        if (injured.length) {
          u.secondWindUsed = true;
          injured.forEach(x => { x.status = 'active'; });
          log(`${u.name}'s Second Wind: all injured cleared!`, true);
        }
      }
      if (u.seal === 'Renewal' && u.status === 'injured' && S.deployed.includes(u.name)) {
        if (Math.random() < 0.5) {
          u.status = 'active';
          log(`${u.name}'s Renewal: injury cleared!`, true);
        }
      }
      if (u.trait === 'Doomed' && S.stage === 5) {
        // checked at end of stage
      }
    });

    buildShop();
  }

  function buildShop() {
    S.shopUnits = [];
    S.shopSeals = [];
    if (S.stage > 6) return;
    if (S.mode === 'roguelike') {
      const owned = new Set(S.roster.map(u => u.name));
      const avail = ALL_UNITS.filter(n => !owned.has(n));
      shuffle(avail);
      S.shopUnits = avail.slice(0, 5).map(n => ({ name: n, cost: shopCost() }));
    }
    // Seals shop for both modes stages 1-6
    const bag = new Set(S.sealsBag);
    S.roster.forEach(u => { if (u.seal) bag.add(u.seal); });
    const sealAvail = SEALS.filter(s => !bag.has(s));
    shuffle(sealAvail);
    S.shopSeals = sealAvail.slice(0, 3).map(s => ({ name: s, cost: shopCost() }));
  }

  function shopCost() {
    let c = SHOP_COST;
    const hasMerchant = S.deployed.some(n => {
      const u = getUnit(n);
      return u && u.trait === 'Merchant';
    });
    const hasTaxed = S.deployed.some(n => {
      const u = getUnit(n);
      return u && u.trait === 'Taxed';
    });
    if (hasMerchant) c -= 10;
    if (hasTaxed) c += 10;
    return c;
  }

  function getUnit(name) {
    return S.roster.find(u => u.name === name);
  }

  function canDeploy(name) {
    const u = getUnit(name);
    if (!u) return false;
    if (u.status === 'dead' || u.status === 'away_mission') return false;
    if (u.status === 'injured' && u.trait !== 'Phantom') return false;
    if (u.trait === 'Coward' && S.stage === 1) return false;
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
        if (u && u.trait === 'Coward' && S.stage === 1) log('Coward cannot deploy on stage 1.');
        else if (u && u.status === 'injured') log('Injured — only Phantom can deploy.');
        else if (S.deployed.length >= DEPLOY_CAP) log('Deploy cap is 5.');
        else log('Cannot deploy (base conflict or status).');
        return;
      }
      S.deployed.push(name);
      log(`${name} deployed.`);
    }
    // refresh shop costs if merchant/taxed
    if (S.stage <= 6) {
      S.shopUnits.forEach(x => { x.cost = shopCost(); });
      S.shopSeals.forEach(x => { x.cost = shopCost(); });
    }
  }

  function buyUnit(name) {
    const item = S.shopUnits.find(x => x.name === name);
    if (!item || S.phase !== 'prep') return;
    if (S.gold < item.cost) { log('Not enough gold.'); return; }
    S.gold -= item.cost;
    S.roster.push(makeUnit(name));
    S.shopUnits = S.shopUnits.filter(x => x.name !== name);
    log(`Hired ${name} for ${item.cost}g.`);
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
    // Re-proc stage start for lucky etc. based on final deploy — already ran at prep enter
    // Re-run lucky/treasure only once — already done. Merchant costs already updated.
    S.roster.forEach(u => {
      if (S.deployed.includes(u.name) && u.trait === 'Lucky' && !u._luckyThisStage) {
        // already applied at prepareStageStart if they were deployed then;
        // if newly deployed, grant now once
      }
    });
    // Grant Lucky/Treasure for units newly deployed after prepareStageStart
    S.deployed.forEach(n => {
      const u = getUnit(n);
      if (!u) return;
      if (u.trait === 'Lucky' && u._luckyStage !== S.stage) {
        u._luckyStage = S.stage;
        S.gold += 100;
        log(`${u.name}'s Lucky: +100g!`, true);
      }
      if (u.trait === 'Treasure Hunter' && !u.treasureUsed) {
        u.treasureUsed = true;
        S.gold += 200;
        log(`${u.name}'s Treasure Hunter: +200g!`, true);
      }
    });

    S.phase = 'combat';
    log(`Combat — Stage ${S.stage}. Defeat all ${S.foesTotal} foes.`);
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
      return u && (u.status === 'active' || (u.status === 'injured' && u.trait === 'Phantom'));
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
    u.killsThisStage++;
    u.totalKills++;
    S.stageKillers.add(killerName);
    bumpLove(2, ['Love']);

    const isLast = S.foesDefeated === S.foesTotal;
    let gold = BASE_KILL;

    // Phantom: 0 kill gold
    if (u.trait === 'Phantom' && u.status === 'injured') {
      gold = 0;
      log(`${u.name} (Phantom) scores a kill but earns 0g.`, true);
    } else {
      // Hunter
      if (u.trait === 'Hunter') gold += 50;
      // Bloodthirsty stack
      if (u.trait === 'Bloodthirsty') {
        gold += u.bloodStack;
        u.bloodStack += 10;
        log(`${u.name} Bloodthirsty stack → ${u.bloodStack}`, true);
      }
      // Finisher
      if (u.trait === 'Finisher' && isLast) {
        gold += 80;
        log(`${u.name} Finisher bonus on last foe!`, true);
      }
      // Clutch
      if (u.trait === 'Clutch') {
        const actives = S.deployed.filter(n => {
          const x = getUnit(n);
          return x && x.status === 'active';
        });
        if (actives.length === 1 && actives[0] === killerName) {
          gold += 60;
          u.clutchBonus = true;
          log(`${u.name} Clutch bonus!`, true);
        }
      }
      // Adrenaline
      if (u.trait === 'Adrenaline' && u.adrenalineReady) {
        gold *= 2;
        u.adrenalineReady = false;
        log(`${u.name} Adrenaline: double kill gold!`, true);
      }
      // Seals
      if (u.seal === 'Heavy Blade' || u.seal === 'Flashing Blade') gold += 10;
      if ((u.seal === 'Death Blow' || u.seal === 'Darting Blow') && u.killsThisStage === 1) gold += 15;
      if (u.seal === 'Desperation' && u.killsThisStage > 1) gold += 20;
      if (u.seal === 'Wrath') gold += 5 * u.killsThisStage;
      if (u.seal === 'Poison Strike') gold += 8;
      if (u.seal === 'Potent') gold += 12;
      if (u.seal === 'Bonus Doubler' && u.killsThisStage % 2 === 0) gold += 25;

      // Inspiring from allies
      S.deployed.forEach(n => {
        if (n === killerName) return;
        const ally = getUnit(n);
        if (ally && ally.trait === 'Inspiring' && ally.status === 'active') {
          gold += 10;
          log(`${ally.name}'s Inspiring: +10g`, true);
        }
      });

      // Savage Blow: +5 to all deployed on kill (as stage gold share via killer)
      if (u.seal === 'Savage Blow') {
        const bonus = 5 * S.deployed.length;
        gold += bonus;
        log(`Savage Blow: +${bonus}g`, true);
      }

      // Hoarder: no kill gold, track for rank
      if (u.trait === 'Hoarder') {
        u.stageKillGold += gold;
        log(`${u.name} Hoarder: kill gold banked for rank (×2).`, true);
        gold = 0;
      }
    }

    S.stageGold += gold;
    log(`${killerName} defeated foe #${foeId} (+${gold}g → stage ${S.stageGold}).`);

    // Executioner: clear own injured
    if (u.trait === 'Executioner' && u.status === 'injured') {
      u.status = 'active';
      log(`${u.name} Executioner: injury cleared on kill!`, true);
    }

    if (isLast) log('All foes defeated! Claim a rank.', true);
  }

  function injureUnit(name) {
    if (S.phase !== 'combat') return;
    const u = getUnit(name);
    if (!u || u.status === 'dead') return;
    if (u.status === 'injured') { log('Already injured.'); return; }

    // Ironclad
    if (u.trait === 'Ironclad' && !u.ironcladUsed && S.deployed.includes(name)) {
      u.ironcladUsed = true;
      log(`${u.name} Ironclad: ignored first injure!`, true);
      return;
    }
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
    // Last Stand
    if (u.trait === 'Last Stand') {
      const actives = S.deployed.filter(n => {
        const x = getUnit(n);
        return x && x.status === 'active';
      });
      if (actives.length === 1 && actives[0] === name) {
        log(`${u.name} Last Stand: cannot be injured as last active!`, true);
        return;
      }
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

    // Blessed
    if (u.trait === 'Blessed' && !u.blessedUsed) {
      u.blessedUsed = true;
      u.status = 'injured';
      log(`${u.name} Blessed: survived death (now injured)!`, true);
      return;
    }
    // Bodyguard ally cancel
    const bodyguard = S.deployed.map(getUnit).find(x =>
      x && x.name !== name && x.trait === 'Bodyguard' && !x.bodyguardUsed && x.status === 'active'
    );
    if (bodyguard) {
      bodyguard.bodyguardUsed = true;
      log(`${bodyguard.name} Bodyguard: canceled ${name}'s death!`, true);
      return;
    }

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

    // Hoarder: double their banked contribution into stageGold before mult
    S.roster.forEach(u => {
      if (u.trait === 'Hoarder' && u.stageKillGold > 0) {
        const extra = u.stageKillGold; // already excluded from stageGold; add ×2
        S.stageGold += extra * 2;
        log(`${u.name} Hoarder: +${extra * 2}g into stage pot (×2 contrib).`, true);
        u.stageKillGold = 0;
      }
    });

    // Duelist: if sole killer, ×3 their contribution — approximate as bonus to stageGold
    if (S.stageKillers.size === 1) {
      const sole = [...S.stageKillers][0];
      const u = getUnit(sole);
      if (u && u.trait === 'Duelist') {
        // Triple effect: add 2× current stageGold as bonus (net ×3 of what they'd have if sole)
        const bonus = S.stageGold * 2;
        S.stageGold += bonus;
        log(`${u.name} Duelist: sole killer ×3 pot! +${bonus}g`, true);
      }
    }

    const gained = Math.floor(S.stageGold * mult);
    S.gold += gained;
    S.totalGoldEarned += gained;
    log(`Rank ${rank} (×${mult}): +${gained}g from ${S.stageGold} stage gold. Total ${S.gold}g.`, true);
    S.stageGold = 0;
    S.rankClaimed = rank;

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

    // End-stage trait procs
    S.deployed.forEach(n => {
      const u = getUnit(n);
      if (!u) return;
      if (u.trait === 'Fragile' && u.status === 'active') {
        u.status = 'injured';
        log(`${u.name} Fragile: auto-injured at stage end.`, true);
      }
      if (u.trait === 'Doomed' && S.stage === 5 && u.status !== 'dead') {
        // Force death at end of stage 5 (skip confirm); still allow Blessed/Bodyguard
        const victim = u;
        if (victim.trait === 'Blessed' && !victim.blessedUsed) {
          victim.blessedUsed = true;
          victim.status = 'injured';
          log(`${victim.name} Doomed+Blessed: survived as injured.`, true);
        } else {
          const bg = S.deployed.map(getUnit).find(x =>
            x && x.name !== n && x.trait === 'Bodyguard' && !x.bodyguardUsed && x.status === 'active'
          );
          if (bg) {
            bg.bodyguardUsed = true;
            log(`${bg.name} Bodyguard: canceled ${n}'s Doomed death!`, true);
          } else {
            victim.status = 'dead';
            S.deployed = S.deployed.filter(x => x !== n);
            if (S.support && (S.support[0] === n || S.support[1] === n)) S.support = null;
            bumpLove(-8, ['Love', 'Affection', 'Closeness']);
            log(`${n} Doomed: died at end of stage 5.`, true);
          }
        }
      }
      // Reset guard/deflect per stage
      u._guardUsed = false;
      u._deflectUsed = false;
      u._luckyStage = null;
    });

    // Adrenaline: mark recovered from injured this stage
    S.roster.forEach(u => {
      // if they were injured and somehow active now via executioner/renewal — already handled
    });

    checkEscortDefeat();
    if (S.phase === 'defeat') { render(); return; }

    S.stagesCleared++;
    if (S.stage >= TOTAL_STAGES) {
      S.phase = 'victory';
      log('Victory! All 10 stages cleared!', true);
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
      if (u.trait === 'Adrenaline') u.adrenalineReady = true;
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
      u.awayReturnStage = S.stage + 1;
      log(`${name} sent on away mission — returns next aftermath.`, true);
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
      return u && u.status !== 'dead' && u.status !== 'away_mission' &&
        (u.status === 'active' || (u.status === 'injured' && u.trait === 'Phantom'));
    });
    // Enforce coward / base
    S.deployed = S.deployed.filter(n => canDeploy(n) || S.deployed.includes(n));
    // Re-validate base conflicts
    const cleaned = [];
    const bases = new Set();
    S.deployed.forEach(n => {
      const u = getUnit(n);
      if (!u) return;
      if (bases.has(u.base)) return;
      if (u.trait === 'Coward' && S.stage === 1) return;
      if (u.status === 'injured' && u.trait !== 'Phantom') return;
      bases.add(u.base);
      cleaned.push(n);
    });
    S.deployed = cleaned.slice(0, DEPLOY_CAP);
    prepareStageStart();
    log(`— Stage ${S.stage} prep —`);
    render();
  }

