
  // ═══════════════════════════════════════════════════════════════
  //  UI LAYER — Fortune's Weave styled hub (render functions only;
  //  game rules live above this line)
  // ═══════════════════════════════════════════════════════════════
  const SAVE_KEY = 'feh_fw_run_v2';
  const STAGE_NAMES = [
    '1st Qualifier', '2nd Qualifier', '3rd Qualifier', 'Main Match I', 'Main Match II',
    'Semifinal', 'Challenger\u2019s Gate', 'Grand Final'
  ];
  let pendingSeed = randomSeed();   // seed shown on the title screen
  const SEAL_INFO = {
    'Close Shot': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Close Transcend': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Dist Counter M': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Blue Skies': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Heavy Blade': '+10g on every kill.',
    'Flashing Blade': '+10g on every kill.',
    'Bonus Doubler': '+25g on every even-numbered kill of the stage.',
    'Poison Strike': '+8g on every kill.',
    'Potent': '+12g on every kill.',
    'Quick Riposte': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Renewal': '50% chance each stage start to clear this unit\u2019s injury.',
    'Guard': 'Ignores the first injury each stage.',
    'Desperation': '+20g on every kill after the first in a stage.',
    'Savage Blow': '+5g per deployed unit on every kill.',
    'Death Blow': '+15g on this unit\u2019s first kill of a stage.',
    'Darting Blow': '+15g on this unit\u2019s first kill of a stage.',
    'Armored Blow': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Warding Blow': 'Flavor seal \u2014 no gold effect in this tracker.',
    'Wrath': '+5g \u00d7 kills so far this stage, per kill.',
    'Deflect Melee': 'Ignores the first injury each stage.',
    'Deflect Magic': 'Ignores the first injury each stage.',
    'Deflect Missile': 'Ignores the first injury each stage.'
  };
  const UI = { tab: 'main', sel: {}, info: false };
  let lastPhase = null;

  // ─── small helpers ──────────────────────────────────────────────
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(id) { return document.getElementById(id); }
  function icon(id, cls) { return '<svg class="ic ' + (cls || '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function crest(cls) { return '<svg class="crest ' + (cls || '') + '" aria-hidden="true"><use href="#i-crest"/></svg>'; }

  function portraitHtml(name) {
    const url = getUnitImgUrl(name);
    if (url) return '<img class="portrait" src="' + url + '" alt="' + esc(name) + '" draggable="false"/>';
    return '<div class="portrait portrait-ph">' + esc((getBase(name).split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2) || '?').toUpperCase()) + '</div>';
  }
  function stageName(n) { return STAGE_NAMES[n - 1] || ('Round ' + n); }
  function banner(sub, title) {
    return '<div class="banner"><div class="banner-in"><small>' + esc(sub) + '</small><h2>' + esc(title) + '</h2></div></div>';
  }
  function panelHead(text, right) {
    return '<div class="panel-h"><span>' + text + '</span>' + (right ? '<em>' + right + '</em>' : '') + '</div>';
  }
  function unitMetaLine(name) {
    const d = UNIT_INDEX[name];
    if (!d) return '';
    const bits = [d.move, d.weapon].filter(Boolean);
    return bits.length ? '<div class="umeta">' + esc(bits.join(' \u00b7 ')) + '</div>' : '';
  }

  // ─── toasts ─────────────────────────────────────────────────────
  pushToast = function (msg) {
    const box = $('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, 3200);
  };

  // ─── save / resume ──────────────────────────────────────────────
  function saveGame() {
    try {
      if (!S || S.phase === 'setup') return; // title / setup: keep any existing save for Resume
      if (S.phase === 'victory' || S.phase === 'defeat') { localStorage.removeItem(SAVE_KEY); return; }
      const copy = Object.assign({}, S, { stageKillers: Array.from(S.stageKillers || []) });
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, S: copy }));
    } catch (e) { /* storage unavailable (private mode / file://) */ }
  }
  function peekSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.v !== 2 || !d.S || !d.S.roster || !d.S.teams) return null;
      // a save made with an older roster (e.g. Peony / Winter Ivy) can't be resumed with this one
      const known = function (n) { return !!UNIT_INDEX[n]; };
      if (!d.S.roster.every(function (x) { return known(x.name); }) || !d.S.teams.every(function (t) { return t.units.every(known); }) || !(d.S.recruits && d.S.recruits.order.every(known))) return null;
      return d.S;
    } catch (e) { return null; }
  }
  function resumeGame() {
    const d = peekSave();
    if (!d) return false;
    d.stageKillers = new Set(d.stageKillers || []);
    d.stageRanks = d.stageRanks || {};
    // older saves stored the old house names + mottos: rename to "<Captain>'s Team"
    d.teams.forEach(function (t) { if (t.captain) t.name = teamNameFor(t.captain); delete t.motto; });
    // traits were removed: drop them (and their counters) from older saves
    delete d.traitMap;
    d.roster.forEach(function (u) { ['trait', 'bloodStack', 'ironcladUsed', 'blessedUsed', 'bodyguardUsed', 'treasureUsed', 'secondWindUsed', 'clutchBonus', 'adrenalineReady', 'stageKillGold', '_luckyStage'].forEach(function (k) { delete u[k]; }); });
    S = d;
    UI.tab = 'main';
    lastPhase = null;
    log('Run resumed.');
    render();
    return true;
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }


  // ─── modal ──────────────────────────────────────────────────────
  let modalCancelable = false;
  function openModal(html, wide, cancelable, cls) {
    $('modal-body').className = 'modal fw' + (wide ? ' wide' : '') + (cls ? ' ' + cls : '');
    $('modal-body').innerHTML = html;
    $('modal-overlay').classList.add('show');
    modalCancelable = cancelable !== false;
    document.body.classList.add('modal-open');
  }
  function closeModal() {
    $('modal-overlay').classList.remove('show');
    document.body.classList.remove('modal-open');
    $('modal-body').innerHTML = '';
  }
  function showModal(title, choices, cb, includeCancel, opts) {
    opts = opts || {};
    modalCb = cb;
    let html = '<div class="modal-title"><h3>' + esc(title) + '</h3></div>';
    if (opts.text) html += '<p class="modal-text">' + esc(opts.text) + '</p>';
    if (!choices.length) html += '<p class="modal-text">Nobody is able to do that right now.</p>';
    html += '<div class="choices">';
    choices.forEach(function (c) {
      const hasFace = UNIT_INDEX[c.value] || (S && S.roster.some(function (u) { return u.name === c.value; }));
      html += '<button class="choice' + (hasFace ? ' has-face' : '') + (c.value === 'no' || c.value === '' ? ' ghost' : '') + '" data-val="' + esc(c.value) + '">' +
        (hasFace ? pf(c.value, 'sm') : '') + '<span>' + esc(c.label) + '</span></button>';
    });
    if (includeCancel) html += '<button class="choice ghost" data-val="">Cancel</button>';
    html += '</div>';
    openModal(html, false, !!includeCancel || !choices.length);
  }
  function modalChoice(v) {
    closeModal();
    const fn = modalCb;
    modalCb = null;
    if (fn) fn(v || null);
  }
  function dismissModal() {
    if (!modalCancelable) return;
    closeModal();
    const fn = modalCb;
    modalCb = null;
    if (fn) fn(null);
  }

  // ─── building blocks ────────────────────────────────────────────
  const shortName = function (n) { return String(n).replace(/\s*\(.*\)/, ''); };
  function pf(name, cls, extra) {
    return '<span class="pf ' + (cls || '') + '">' + portraitHtml(name) + (extra || '') + '</span>';
  }
  function medal(id, cls) { return '<span class="med ' + (cls || '') + '">' + icon(id) + '</span>'; }
  function panel(title, body, o) {
    o = o || {};
    return '<section class="fw ' + (o.cls || '') + '">' + (title !== null ? '<div class="fw-h' + (o.left ? ' left' : '') + '">' + title + (o.right ? '<span class="r">' + o.right + '</span>' : '') + '</div>' : '') +
      '<div class="fw-b">' + body + '</div></section>';
  }
  function sec(label, right) { return '<div class="sec">' + label + (right ? '<span class="r">' + right + '</span>' : '') + '</div>'; }
  function chipx(k, v, ic) { return '<span class="chipx">' + (ic ? icon(ic) : '') + '<span class="k">' + k + '</span>' + (v !== undefined ? '<b>' + v + '</b>' : '') + '</span>'; }
  function tagx(t, cls) { return '<span class="tagx ' + (cls || '') + '">' + t + '</span>'; }
  function selKey(ctx, keys, dflt) {
    let k = UI.sel[ctx];
    if (keys.indexOf(k) < 0) k = (dflt !== undefined && keys.indexOf(dflt) >= 0) ? dflt : keys[0];
    UI.sel[ctx] = k;
    return k;
  }
  function row(o) { // o: {ctx,key,sel,cls,ic,name,sub,cells[],act,attrs}
    const act = o.act === null ? '' : ' data-act="' + (o.act || 'sel') + '" data-ctx="' + (o.ctx || '') + '" data-key="' + esc(o.key === undefined ? '' : o.key) + '"';
    return '<div class="row ' + (o.cls || '') + (o.sel ? ' sel' : '') + '" role="button" tabindex="0"' + act + (o.attrs ? ' ' + o.attrs : '') + '>' +
      (o.ic || '') + '<span class="name">' + o.name + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</span>' +
      (o.cells || []).map(function (c) { return '<span class="c">' + c + '</span>'; }).join('') + '</div>';
  }
  function listWithInline(rowsArr, selIdx, inlineHtml) { // inline detail shows on narrow screens only
    const narrow = isNarrow();
    return '<div class="list">' + rowsArr.map(function (r, i) {
      return r + (narrow && i === selIdx && inlineHtml ? '<div class="row-inline open">' + inlineHtml + '</div>' : '');
    }).join('') + '</div>';
  }
  const isNarrow = function () { return window.matchMedia('(max-width: 700px)').matches; };
  function desk(html) { return isNarrow() ? '' : '<div class="pane-desk">' + html + '</div>'; }
  function icLabel(t, id) { return icon(id) + ' ' + t; }

  // ─── screen titles / HUD ────────────────────────────────────────
  const TABS = [['main', 'Barracks', 'i-shield'], ['map', 'Calendar', 'i-map'], ['shop', 'Market', 'i-bag'], ['log', 'Chronicle', 'i-scroll']];
  function mainLabel() { return !S ? 'Barracks' : { prep: 'Barracks', combat: 'Quest List', aftermath: 'Base Map', victory: 'Results', defeat: 'Results' }[S.phase] || 'Barracks'; }
  function screenInfo() {
    if (!S) return { t: 'Main Menu', d: 'Choose how to enter the Games.' };
    if (S.phase === 'setup') return { t: 'Starting Five', d: 'The seed has dealt your five heroes. Review them, then begin.' };
    if (UI.tab === 'map') return { t: 'Calendar', d: 'The rival teams, their lineups and the road to the Grand Final.' };
    if (UI.tab === 'shop') return { t: 'Market', d: 'Recruit wandering heroes and buy sacred seals.' };
    if (UI.tab === 'log') return { t: 'Chronicle', d: 'Everything that has happened so far this run.' };
    return { t: mainLabel(), d: { prep: 'Choose up to ' + DEPLOY_CAP + ' heroes to field this round.', combat: 'Mark each rival you defeat in Fire Emblem Heroes.', aftermath: 'Choose exactly one way to spend the night.', victory: 'The Games are won.', defeat: 'The Games are lost.' }[S.phase] };
  }
  function renderHud() {
    const hud = $('hud'), info = screenInfo();
    const live = !!S && S.phase !== 'setup';
    const tabIdx = Math.max(0, TABS.findIndex(function (t) { return t[0] === UI.tab; }));
    const dots = live ? '<div class="pdots">' + TABS.map(function (t, i) { return '<i' + (i === tabIdx ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' : '';
    let right = '<button class="icon-btn" data-act="settings" aria-label="Archives and settings">' + icon('i-gear') + '</button>';
    let love = '';
    if (live) {
      const prog = Math.round(100 * (S.phase === 'victory' ? TOTAL_STAGES : S.stagesCleared) / TOTAL_STAGES);
      right = '<span class="pill" title="Round">' + icon('i-star4') + '<small class="opt">Round</small><b>' + S.stage + '</b><small>/' + TOTAL_STAGES + '</small><span class="bar"><i style="width:' + prog + '%"></i></span></span>' +
        '<span class="pill gold" title="Gold">' + icon('i-coin') + '<b>' + S.gold + '</b><small>g</small></span>' +
        '<span class="pill pot" title="Round gold pot">' + icon('i-gem') + '<b>' + S.stageGold + '</b><small class="opt">pot' + (S.rankClaimed ? ' \u00b7 ' + S.rankClaimed : '') + '</small></span>' +
        '<span class="pill dep" title="Deployed">' + icon('i-sword') + '<b>' + S.deployed.length + '</b><small>/' + DEPLOY_CAP + '</small></span>' + right;
      if (!isNarrow()) love = '<div class="hud-love">' + Object.keys(S.love).map(function (k) {
        return '<div class="gem-bar" title="' + k + ' ' + S.love[k] + '"><span>' + k.slice(0, 3) + '</span><i><b style="width:' + S.love[k] + '%"></b></i><em>' + S.love[k] + '</em></div>';
      }).join('') + '</div>';
    }
    hud.innerHTML = '<div class="hud-row"><div class="hud-nav">' + icon('i-chev-l', 'hud-chev') +
      '<button class="shoulder" data-act="tab-prev" aria-label="Previous screen"' + (live ? '' : ' disabled') + '>L</button>' +
      '<div class="hud-titlebox"><div class="hud-title">' + esc(info.t) + '</div>' + dots + '</div>' +
      '<button class="shoulder" data-act="tab-next" aria-label="Next screen"' + (live ? '' : ' disabled') + '>R</button>' + icon('i-chev', 'hud-chev') + '</div>' +
      '<div class="hud-desc">' + esc(info.d) + '</div><div class="hud-right">' + right + '</div></div>' + love;
    const dd = $('datedial');
    if (live) {
      dd.classList.remove('hidden');
      const left = Math.max(0, TOTAL_STAGES - S.stagesCleared);
      dd.innerHTML = '<div class="dd"><small>ROUND</small><b>' + S.stage + '<i>/' + TOTAL_STAGES + '</i></b></div><div class="dd-left">Left: ' + icon('i-hourglass') + ' <b>' + left + '</b> round(s)</div>';
    } else dd.classList.add('hidden');
  }
  function renderTabs() {
    const nav = $('tabs');
    if (!S || S.phase === 'setup') { nav.innerHTML = ''; nav.classList.add('hidden'); return; }
    nav.classList.remove('hidden');
    nav.innerHTML = '<div class="tabstrip"><button class="shoulder" data-act="tab-prev" aria-label="Previous screen">L</button>' + TABS.map(function (t) {
      const label = t[0] === 'main' ? mainLabel() : t[1];
      const ic = t[0] === 'main' ? ({ prep: 'i-shield', combat: 'i-sword', aftermath: 'i-moon', victory: 'i-crown', defeat: 'i-skull' }[S.phase] || 'i-shield') : t[2];
      return '<button class="tab' + (UI.tab === t[0] ? ' active' : '') + '" data-act="tab" data-tab="' + t[0] + '">' + icon(ic) + '<span>' + label + '</span></button>';
    }).join('') + '<button class="shoulder" data-act="tab-next" aria-label="Next screen">R</button></div>';
  }
  function stepTab(d) {
    if (!S || S.phase === 'setup') return;
    const i = Math.max(0, TABS.findIndex(function (t) { return t[0] === UI.tab; }));
    UI.tab = TABS[(i + d + TABS.length) % TABS.length][0];
    render(); window.scrollTo(0, 0);
  }

  // ─── herald strip ───────────────────────────────────────────────
  function speakerFor(msg) {
    let best = null, bestAt = 1e9;
    S.roster.forEach(function (u) {
      const at = msg.indexOf(u.name);
      if (at < 0) return;
      if (at < bestAt || (at === bestAt && u.name.length > best.length)) { best = u.name; bestAt = at; }
    });
    return best;
  }
  function herald(text, forceSpeaker) {
    if (!S) return '';
    const e = S.log[0];
    const msg = text || (e ? e.msg : '');
    if (!msg) return '';
    const who = forceSpeaker === null ? null : (forceSpeaker || speakerFor(msg));
    return '<section class="fw herald-box"><div class="herald">' + (who ? pf(who, 'md') : medal('i-crown', 'lg')) +
      '<div><div class="sec" style="margin:0 0 2px">' + esc(who || 'Games Herald') + '</div><p>' + esc(msg) + '</p></div></div></section>';
  }
  function intelHtml() {
    if (S.mode !== 'escort') return '';
    const isDay = S.stage % 2 === 1;
    const lines = INTEL[isDay ? 'day' : 'night'];
    return '<section class="fw"><div class="herald">' + medal(isDay ? 'i-sun' : 'i-moon', 'lg') + '<div><div class="sec" style="margin:0 0 2px">' + (isDay ? 'Day' : 'Night') + ' intel</div><p>' + esc(lines[(S.stage - 1) % lines.length]) + '</p></div></div></section>';
  }

  // ─── hero detail (status screen) ────────────────────────────────
  function kitRows(d) {
    const lines = String(d.kit || '').split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) return '<div class="hint" style="margin:0">No build entered yet \u2014 add it in the data block, or Import roster in the Archives.</div>';
    const LAB = { Weapon: 'Weapon', Special: 'Special', A: 'A skill', B: 'B skill', C: 'C skill' };
    const kv = {}, plain = [];
    lines.forEach(function (l) {
      const m = l.match(/^(Weapon|Special|A|B|C|Stats|Note):\s*(.+)$/);
      if (m) kv[m[1]] = m[2]; else plain.push(l);
    });
    let h = '';
    ['Weapon', 'Special', 'A', 'B', 'C'].forEach(function (k) {
      if (!kv[k]) return;
      let v = esc(kv[k]);
      if (k === 'Weapon') { const w = kv[k].match(/^(.*?)\s*\((.+)\)$/); if (w && !/^Utility/.test(kv[k])) v = esc(w[1]) + ' <small class="refine">' + esc(w[2]) + '</small>'; }
      h += '<div class="kv k-' + k + '"><span class="kl">' + LAB[k] + '</span><span class="kvv">' + v + '</span></div>';
    });
    if (kv.Stats) {
      const n = kv.Stats.split('/').map(function (x) { return x.trim(); });
      const L = ['HP', 'Atk', 'Spd', 'Def', 'Res'];
      if (n.length === 5) h += '<div class="kstats" title="Final stats (sacred seals already included)">' + n.map(function (x, i) { return '<span><i>' + L[i] + '</i><b>' + esc(x) + '</b></span>'; }).join('') + '</div>' +
        '<div class="hint" style="margin:2px 0 0">Stats are final \u2014 seals already included.</div>';
      else plain.push('Stats: ' + kv.Stats);
    }
    if (kv.Note) plain.push(kv.Note);
    return h + plain.map(function (l) { return '<div class="kit">' + icon('i-sword') + '<span>' + esc(l) + '</span></div>'; }).join('');
  }
  function unitSub(name) { // list subtitle: version · weapon · move
    const d = UNIT_INDEX[name] || {};
    return [d.title && d.title !== 'Base' ? d.title : '', d.weapon, d.move].filter(Boolean).join(' \u00b7 ');
  }
  function unitDetail(name, actions, withHead) {
    let u = S && getUnit(name);
    const d = UNIT_INDEX[name] || {};
    const isCap = S && S.captain === name;
    const tags = [];
    if (isCap) tags.push(tagx(icon('i-crown') + 'Captain', 'gold'));
    if (u && u.isQueen) tags.push(tagx(icon('i-crown') + 'Queen', 'gold'));
    if (d.role) tags.push(tagx(esc(d.role), 'blue'));
    if (u) {
      const stTxt = u.status === 'dead' ? 'Fallen' : u.status === 'injured' ? 'Injured' : u.status === 'away_mission' ? 'Away' : (S.deployed.includes(name) ? 'Deployed' : 'Ready');
      tags.push(tagx(stTxt, u.status === 'dead' || u.status === 'injured' ? 'red' : (S.deployed.includes(name) ? 'green' : '')));
    }
    let h = '<div class="ud-top">' + pf(name, 'lg' + (isCap ? ' cap' : '')) + '<div><h3>' + esc(shortName(name)) + '</h3><div class="sub">' + esc(d.title && d.title !== 'Base' ? d.title + ' \u00b7 ' : '') + esc([d.weapon, d.move].filter(Boolean).join(' \u00b7 ')) + '</div><div class="tags">' + tags.join('') + '</div></div></div>';
    h += '<div class="ud-cols"><div>' + sec('Combat Stats') + '<div class="statlist">' +
      '<div class="st"><span>Role</span><b>' + esc(d.role || '\u2014') + '</b></div><div class="st"><span>Weapon</span><b>' + esc(d.weapon || '\u2014') + '</b></div>' +
      '<div class="st"><span>Move</span><b>' + esc(d.move || '\u2014') + '</b></div><div class="st"><span>Version</span><b>' + esc(d.title || 'Base') + '</b></div></div>';
    if (u) {
      h += sec('Roguelite Stats') + '<div class="statlist">' +
        '<div class="st"><span>Kills</span><b>' + u.totalKills + (u.totalKills ? '<i>\u25B2</i>' : '') + '</b></div><div class="st"><span>This round</span><b>' + u.killsThisStage + '</b></div>' +
        '<div class="st"><span>Status</span><b>' + esc(u.status.replace('_', ' ')) + '</b></div><div class="st"><span>Seal</span><b>' + esc(u.seal || 'none') + '</b></div></div>';
    }
    h += '</div><div>';
    if (u) {
      h += sec('Equipped Seal') + (u.seal ? '<div class="ability"><b>' + esc(u.seal) + '</b><span>' + esc(SEAL_INFO[u.seal] || '') + '</span></div>' : '<div class="hint" style="margin:0">No seal equipped.</div>');
    }
    h += sec('Kit / Build') + kitRows(d) + '</div></div>';
    if (actions) h += '<div class="btn-row">' + actions + '</div>';
    return h;
  }
  function showUnitInfo(name) {
    const title = '<div class="modal-title"><h3>' + esc(shortName(name)) + '</h3></div>';
    openModal(title + unitDetail(name, '<button class="btn" data-act="close-modal">Close</button>'), true, true, 'unit');
    modalCb = null;
  }

  // ─── rival teams / recruits helpers ─────────────────────────────
  function faceStrip(team, size) {
    return '<div class="faces-row">' + team.units.map(function (n) {
      const beat = S && S.rivalsDefeated.includes(n), cap = n === team.captain;
      return '<span class="pf ' + (size || 'md') + (cap ? ' cap' : '') + '" role="button" tabindex="0" data-act="info-shop" data-unit="' + esc(n) + '" title="' + esc(n) + (cap ? ' (captain)' : '') + '" style="' + (beat ? 'filter:grayscale(1) brightness(.6)' : '') + '">' + portraitHtml(n) + '</span>';
    }).join('') + '</div>';
  }
  function recruitSlotIndex(name) {
    const i = S.recruits.order.indexOf(name);
    let acc = 0;
    for (let r = 0; r < ARRIVALS.length; r++) { acc += ARRIVALS[r]; if (i < acc) return r + 1; }
    return ARRIVALS.length;
  }
  function recruitTracker() {
    const hired = S.recruits.hired, offered = S.recruits.offered;
    return '<div class="rtrack">' + S.recruits.order.map(function (n) {
      if (hired.includes(n)) return '<div class="rslot hired" role="button" tabindex="0" data-act="info-shop" data-unit="' + esc(n) + '">' + pf(n, '') + '<span>Recruited</span></div>';
      if (offered.includes(n)) return '<div class="rslot here" role="button" tabindex="0" data-act="info-shop" data-unit="' + esc(n) + '">' + pf(n, '') + '<span>In town</span></div>';
      return '<div class="rslot unmet"><span class="pf">?</span><span>Round ' + recruitSlotIndex(n) + '</span></div>';
    }).join('') + '</div>';
  }

  // ─── title screen ───────────────────────────────────────────────
  function viewTitle() {
    const save = peekSave();
    const pool = ALL_UNITS.filter(function (n) { return getUnitImgUrl(n); });
    const pick5 = shuffle(pool.slice()).slice(0, 5);
    const rows = [];
    if (save) {
      const nm = save.mode === 'escort' ? 'Escort' : 'Roguelike';
      const alive = save.roster.filter(function (u) { return u.status !== 'dead'; }).length;
      rows.push(row({ act: 'resume', ctx: '', key: '', sel: true, ic: medal('i-scroll'), name: 'Resume run', sub: nm + ' \u00b7 #' + esc(save.seed) + ' \u00b7 Round ' + save.stage + '/' + TOTAL_STAGES + ' \u00b7 ' + save.gold + 'g \u00b7 ' + alive + ' alive' }));
    }
    rows.push(row({ act: 'mode', sel: !save, ic: medal('i-sword'), name: 'Roguelike', sub: '5 starting heroes \u00b7 8 rounds \u00d7 6 foes \u00b7 13 recruits \u00b7 deploy ' + DEPLOY_CAP, cells: ['200g'], attrs: 'data-mode="roguelike"' }));
    rows.push(row({ act: 'mode', ic: medal('i-crown'), name: 'Escort', sub: '3 Queens + 2 guards \u00b7 8 rounds \u00d7 4 foes \u00b7 day / night intel', cells: ['150g'], attrs: 'data-mode="escort"' }));
    rows.push(row({ act: 'mode', cls: 'dim disabled', ic: medal('i-flag'), name: 'War', sub: 'The banners are still being sewn.', cells: ['Soon'], attrs: 'data-mode="war" aria-disabled="true"' }));
    return '<div class="menu-wrap">' +
      '<div class="menu-top">' + crest('') + '<h1>FEH Companion <span>Roguelite</span></h1><p>Fight your battles in Fire Emblem Heroes \u2014 the 66 heroes of the Games, five of them yours. Recruit, shop, deploy and keep score here.</p>' +
        '<div class="menu-faces">' + pick5.map(function (n) { return pf(n, ''); }).join('') + '</div></div>' +
      panel('Run Seed', '<div class="seedrow"><label for="seed-input">Seed</label><input id="seed-input" value="' + esc(pendingSeed) + '" maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Run seed" />' +
        '<button class="btn sm" data-act="seed-roll">' + icon('i-dice') + 'Reroll</button></div>' +
        '<p class="hint">The seed decides which version of each hero appears, your five, the rival teams and the wandering heroes. Enter a seed to replay a run.</p>') +
      '<div style="height:12px"></div>' +
      panel('Choose a Mode', '<div class="colhead"><span>Name</span><span class="r">Gold</span></div><div class="list menu">' + rows.join('') + '</div>') +
      '<p class="foot-note">Roster: ' + ALL_UNITS.length + ' versions of ' + Object.keys(CHAR_VERSIONS).length + ' characters (' + rosterSource + ') \u00b7 ' + icon('i-gear', 'inl') + ' Archives to import your builds</p></div>';
  }

  // ─── setup: the seed deals you five heroes ─────────────────────
  function viewSetup() {
    const isEsc = S.mode === 'escort';
    const sel = selKey('start', S.starters, S.captain);
    const rows = S.starters.map(function (n) {
      const d = UNIT_INDEX[n] || {};
      const isCap = n === S.captain, isQ = S.queensPicked.includes(n);
      return row({ ctx: 'start', key: n, sel: n === sel, ic: pf(n, isCap ? 'cap' : ''), name: esc(shortName(n)), sub: esc([d.weapon, d.move].filter(Boolean).join(' \u00b7 ')), cells: [(isCap ? tagx(icon('i-crown') + 'Captain', 'gold') : '') + (isQ ? tagx('Queen', 'gold') : '') + ' ' + tagx(esc(d.role || ''), 'blue')] });
    });
    const det = unitDetail(sel);
    const seed = panel('Run Seed', '<div class="seedrow"><input id="seed-input" value="' + esc(S.seed) + '" maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Run seed" />' +
      '<button class="btn sm" data-act="seed-apply">Use seed</button><button class="btn sm" data-act="seed-reroll">' + icon('i-dice') + 'Reroll</button></div>' +
      '<p class="hint">Same seed + same roster data = the same run (heroes, versions, teams, recruit order). Share it to replay.</p>');
    return herald('The seed has spoken. These five stand with ' + shortName(S.captain) + ', your captain, against eight rival teams of six. Thirteen more heroes wander Dagsion and may yet join you.', null) +
      '<div class="cols lr" style="margin-top:12px"><div class="stack">' + seed +
        panel('The Five', '<div class="colhead"><span>Name</span><span class="r">' + (isEsc ? 'crowns = Queens' : 'captain leads') + '</span></div>' + listWithInline(rows, S.starters.indexOf(sel), det) +
          (isEsc ? '<p class="hint">Escort: if all three Queens fall, the run is lost. The other two are bodyguards \u2014 recruit more as the rounds pass.</p>' : '')) +
      '</div>' + desk(panel(esc(shortName(sel)), det)) + '</div>' +
      '<div class="actionbar"><button class="btn ghost" data-act="setup-back">Back</button><button class="btn primary big" data-act="begin-tournament">Begin the Games</button></div>';
  }

  // ─── prep / barracks ────────────────────────────────────────────
  function teamPanel(team, round, title, state) {
    const beaten = team.units.filter(function (n) { return S.rivalsDefeated.includes(n); }).length;
    return panel(title || esc(team.name), '<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px">' + medal(team.emblem, 'lg') +
      '<div style="min-width:0"><div class="gold" style="font:600 15px var(--font-head)">' + esc(team.name) + '</div></div>' +
      '<div class="r" style="margin-left:auto;font-size:11.5px;color:var(--muted);text-align:right">Round ' + round + '<br>' + (state || (beaten ? beaten + '/6 beaten' : 'Awaiting')) + '</div></div>' +
      faceStrip(team) + '<div class="hint">' + icon('i-crown', 'inl gold') + ' Captain <b>' + esc(team.captain) + '</b></div>');
  }
  function scoutPanel() {
    return teamPanel(currentTeam(), S.stage, 'Next Opponent', 'Next match') + (S.mode === 'escort' ? '' : '');
  }
  function arrivalNote() {
    const avail = recruitsAvailable();
    if (!avail.length) return '';
    return panel('Wandering Heroes', '<div class="rtrack">' + avail.map(function (n) { return '<div class="rslot here" role="button" tabindex="0" data-act="info-shop" data-unit="' + esc(n) + '">' + pf(n, '') + '<span>' + esc(shortName(n)) + '</span></div>'; }).join('') + '</div>' +
      '<div class="btn-row"><button class="btn sm" data-act="tab" data-tab="shop">' + icon('i-bag') + 'Visit the Market</button></div>', { right: avail.length + ' in town', cls: 'arrival' });
  }
  function viewPrep() {
    const names = S.roster.map(function (u) { return u.name; });
    const defSel = S.deployed[0] || names[0];
    const sel = selKey('unit', names, defSel);
    const slotRows = [];
    for (let i = 0; i < DEPLOY_CAP; i++) {
      const n = S.deployed[i];
      if (n) {
        const u = getUnit(n);
        slotRows.push('<div class="row slot filled" role="button" tabindex="0" data-act="deploy" data-unit="' + esc(n) + '" title="Tap to withdraw">' + pf(n, '') + '<span class="name">' + esc(shortName(n)) + '<small>' + esc(unitSub(n)) + '</small></span>' +
          (u && u.isQueen ? '<span class="c">' + icon('i-crown', 'gold') + '</span>' : '') + '<span class="c"><span class="pillbtn on">Slot ' + (i + 1) + '</span></span></div>');
      } else {
        slotRows.push('<div class="row slot empty dim"><span class="pf" style="background:#05100d"></span><span class="name">\u2014 empty \u2014</span><span class="c">Slot ' + (i + 1) + '</span></div>');
      }
    }
    const rosterRows = S.roster.map(function (u) {
      const dep = S.deployed.includes(u.name);
      const status = u.status === 'dead' ? 'Fallen' : u.status === 'injured' ? 'Injured' : u.status === 'away_mission' ? 'Away' : '';
      const cls = ['ucard'];
      if (dep) cls.push('deployed'); if (u.status === 'injured') cls.push('injured'); if (u.status === 'dead') cls.push('dead dim'); if (u.status === 'away_mission') cls.push('away dim');
      const btn = u.status === 'dead' ? '' : '<button class="pillbtn' + (dep ? ' on' : '') + '" data-act="deploy" data-unit="' + esc(u.name) + '">' + (dep ? 'Fielded' : 'Deploy') + '</button>';
      return row({ ctx: 'unit', key: u.name, sel: u.name === sel, cls: cls.join(' '), ic: pf(u.name, ''),
        name: esc(shortName(u.name)) + (u.isQueen ? ' ' + icon('i-crown', 'inl gold') : ''), sub: esc(unitSub(u.name)) + (u.seal ? ' \u00b7 ' + esc(u.seal) : ''),
        cells: [status ? tagx(status, u.status === 'injured' || u.status === 'dead' ? 'red' : '') : '', btn], attrs: 'data-unit="' + esc(u.name) + '"' });
    });
    const selUnit = getUnit(sel);
    const selActs = selUnit && selUnit.status !== 'dead' ? '<button class="btn sm' + (S.deployed.includes(sel) ? '' : ' primary') + '" data-act="deploy" data-unit="' + esc(sel) + '">' + (S.deployed.includes(sel) ? 'Withdraw from formation' : 'Deploy to formation') + '</button>' : '';
    const det = unitDetail(sel, selActs);

    // seals + support
    let sealPanel = '';
    const living = S.roster.filter(function (u) { return u.status !== 'dead'; });
    const sealOwners = S.roster.filter(function (u) { return u.seal; });
    if (S.sealsBag.length || sealOwners.length) {
      sealPanel = panel('Sacred Seals', '<div class="form-row">' +
        '<label>Hero<select id="seal-unit">' + (S.sealsBag.length ? living : sealOwners).map(function (u) {
          return '<option value="' + esc(u.name) + '">' + esc(u.name) + (u.seal ? ' [' + esc(u.seal) + ']' : '') + '</option>';
        }).join('') + '</select></label>' +
        (S.sealsBag.length ? '<label>Seal<select id="seal-pick">' + S.sealsBag.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') + '</select></label>' : '') +
        '</div><div class="btn-row">' + (S.sealsBag.length ? '<button class="btn sm" data-act="equip">Equip</button>' : '') + '<button class="btn sm ghost" data-act="unequip">Unequip selected hero</button></div>' +
        '<p class="hint">Bag: ' + (S.sealsBag.length ? S.sealsBag.map(esc).join(', ') : '(empty)') + '</p>', { right: S.sealsBag.length + ' in bag' });
    }
    const depOpts = function (selI) {
      return S.deployed.map(function (n, i) { return '<option value="' + esc(n) + '"' + (i === selI ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
    };
    const supportPanel = panel('Support Pair', '<div class="form-row pair"><label>First<select id="sup-a">' + depOpts(0) + '</select></label><span class="link">' + icon('i-heart') + '</span><label>Second<select id="sup-b">' + depOpts(1) + '</select></label></div>' +
      '<div class="btn-row"><button class="btn sm" data-act="support"' + (S.deployed.length < 2 ? ' disabled' : '') + '>Set Support</button></div>' +
      '<p class="hint">' + (S.support ? 'Current: ' + esc(S.support[0]) + ' \u2194 ' + esc(S.support[1]) : 'Pick two deployed heroes. Needed for the Bond option in Free Time.') + '</p>', { right: S.support ? 'bonded' : 'none' });

    return intelHtml() + herald() + '<div class="cols lr" style="margin-top:12px"><div class="stack">' +
        panel('Battle Formation', '<div class="colhead"><span>Equipped</span><span class="r">Slot</span></div><div class="list">' + slotRows.join('') + '</div>' +
          '<p class="hint">Four heroes take the field each round \u2014 tap a hero below to deploy; tap a filled slot to withdraw. The rest wait in the barracks.</p>', { right: S.deployed.length + ' / ' + DEPLOY_CAP }) +
        panel('Barracks', '<div class="colhead"><span>Name</span><span class="r">Status</span></div>' + listWithInline(rosterRows, names.indexOf(sel), det), { right: livingCount() + ' / ' + rosterCap() + ' heroes' }) +
      '</div><div class="stack">' + desk(panel(esc(shortName(sel)), det, { cls: 'pane' })) + '' +
        scoutPanel() + arrivalNote() + sealPanel + supportPanel + '</div></div>' +
      '<div class="actionbar"><span class="ab-info"><b>' + S.deployed.length + ' / ' + DEPLOY_CAP + '</b> deployed</span>' +
        '<button class="btn primary big" data-act="begin"' + (S.deployed.length ? '' : ' disabled') + '>Begin Combat</button></div>';
  }

  // ─── combat (quest list) ────────────────────────────────────────
  function viewCombat() {
    const team = currentTeam();
    const allDead = S.foesDefeated >= S.foesTotal;
    const ids = S.foes.map(function (f) { return f.id; });
    if (UI.sel.foeLast !== S.foesDefeated || ids.indexOf(UI.sel.foe) < 0) {
      UI.sel.foeLast = S.foesDefeated;
      const nx = S.foes.filter(function (f) { return !f.dead; })[0];
      UI.sel.foe = nx ? nx.id : ids[0];
    }
    const sel = UI.sel.foe;
    const foeRows = S.foes.map(function (f) {
      const cap = f.name === team.captain;
      return row({ ctx: 'foe', key: f.id, act: 'sel-foe', sel: f.id === sel, cls: f.dead ? 'done' : '', ic: pf(f.name, cap ? 'cap' : ''),
        name: esc(f.name), sub: f.dead ? 'Defeated' : esc(UNIT_INDEX[f.name] ? [UNIT_INDEX[f.name].weapon, UNIT_INDEX[f.name].move].filter(Boolean).join(' \u00b7 ') : ''), cells: [cap ? icon('i-crown', 'gold') : '', f.dead ? icon('i-check', 'gold') : (S.rankClaimed ? '' : '<button class="pillbtn on" data-act="foe" data-foe="' + f.id + '">Defeated</button>')] });
    });
    const foe = S.foes.filter(function (f) { return f.id === sel; })[0] || S.foes[0];
    const fd = UNIT_INDEX[foe.name] || {};
    const reserves = S.mode === 'escort' ? team.units.filter(function (n) { return !S.foes.some(function (f) { return f.name === n; }); }) : [];
    const pct = Math.round(100 * S.foesDefeated / S.foesTotal);
    const detail = '<div class="ud-top" style="padding-top:0">' + pf(foe.name, 'lg' + (foe.name === team.captain ? ' cap' : '')) + '<div><h3>' + esc(shortName(foe.name)) + '</h3><div class="sub">' + esc(team.name) + (foe.name === team.captain ? ' \u00b7 Captain' : '') + '</div><div class="tags">' + [fd.role, fd.weapon, fd.move].filter(Boolean).map(function (t) { return tagx(esc(t)); }).join('') + '</div></div></div>' +
      '<div class="band">Objective<span class="r">Round ' + S.stage + ' of ' + TOTAL_STAGES + '</span></div>' +
      '<div class="chips">' + chipx('Location', esc(stageName(S.stage)), 'i-pin') + chipx('Foes', S.foesDefeated + ' / ' + S.foesTotal, 'i-sword') + '<button class="chipx btn-x" data-act="toggle-info">' + icon('i-info') + ' Toggle Info</button></div>' +
      '<p style="font-size:13px">' + (foe.dead ? 'Defeat ' + esc(foe.name) + '. <span class="gold">Done.</span>' : 'Defeat ' + esc(foe.name) + ' in the FEH app, then tap <b>Defeated</b> on their row and pick who takes kill credit.') + '</p>' +
      (UI.info ? '<p class="hint">Tap <b>Defeated</b> only after beating the rival in the FEH app. The crown marks the team captain. Rival units are scored but never join you.' + (reserves.length ? ' In reserve (not fielded): ' + reserves.map(esc).join(', ') + '.' : '') + '</p>' : '') +
      '';
    const ranks = ['S', 'A', 'B', 'C'].map(function (r) {
      const claimed = S.rankClaimed === r;
      return '<button class="rank-row' + (claimed ? ' claimed' : '') + '" data-act="rank" data-rank="' + r + '"' + (!allDead || S.rankClaimed ? ' disabled' : '') + '><span class="rk">' + r + '</span><span>Rank ' + r + ' <small>\u00d7' + RANK_MULT[r].toFixed(1) + '</small></span>' +
        '<span class="r">' + (!S.rankClaimed ? '\u2248 ' + Math.floor(S.stageGold * RANK_MULT[r]) + ' g' : (claimed ? 'claimed' : '')) + '</span></button>';
    }).join('');
    const party = S.deployed.map(function (n) {
      const u = getUnit(n);
      if (!u) return '';
      const locked = u.status === 'dead' || S.rankClaimed;
      return '<div class="fighter ' + u.status + '">' + '<span role="button" tabindex="0" data-act="info" data-unit="' + esc(u.name) + '">' + pf(u.name, 'md') + '</span>' +
        '<span class="name">' + esc(shortName(u.name)) + (u.isQueen ? ' ' + icon('i-crown', 'inl gold') : '') + '<small>' + (u.seal ? esc(u.seal) + ' \u00b7 ' : '') + (u.status === 'injured' ? 'Injured' : u.status === 'dead' ? 'Fallen' : 'Ready') + ' \u00b7 ' + u.killsThisStage + ' kills</small></span>' +
        '<span class="fb"><button class="btn danger sm" data-act="injure" data-unit="' + esc(u.name) + '"' + (locked ? ' disabled' : '') + '>Injure</button>' +
        '<button class="btn danger solid sm" data-act="pkill" data-unit="' + esc(u.name) + '"' + (locked ? ' disabled' : '') + '>Perm. Kill</button></span></div>';
    }).join('');
    return intelHtml() + herald() + '<div class="cols lr" style="margin-top:12px"><div class="stack">' +
        panel('<span style="color:var(--gold-hi)">' + icon('i-chev-l') + '</span> ' + esc(team.name) + ' <span style="color:var(--gold-hi)">' + icon('i-chev') + '</span>',
          '<div class="gauge"><i style="width:' + pct + '%"></i><span>' + S.foesDefeated + ' of ' + S.foesTotal + ' defeated</span></div><div style="height:8px"></div><div class="colhead"><span>Name</span><span class="r">Credit</span></div>' + listWithInline(foeRows, ids.indexOf(sel), detail)) +
        panel('Deployed Party', party, { right: S.deployed.length + ' heroes' }) +
      '</div><div class="stack">' + desk(panel(icLabel(esc(team.name) + ' \u00b7 ' + esc(shortName(foe.name)), 'i-pin'), detail, { left: true })) + '' +
        panel(null, '<div class="band" style="margin-top:0">Reward<span class="r">' + (S.rankClaimed ? 'claimed ' + S.rankClaimed : (allDead ? 'choose a rank' : 'defeat all foes first')) + '</span></div><div class="orow"><span class="k">' + icon('i-coin') + ' Gold</span><span class="v gold">pot ' + S.stageGold + ' g</span></div>' + ranks +
          '<p class="hint">Rank multiplies the round pot only (never your total).</p>') +
      '</div></div>' +
      '<div class="actionbar"><span class="ab-info">' + (S.rankClaimed ? 'Rank <b>' + S.rankClaimed + '</b> claimed' : allDead ? 'Claim a rank' : '<b>' + S.foesDefeated + '/' + S.foesTotal + '</b> foes') + '</span>' +
        (allDead && !S.rankClaimed ? '<button class="btn primary big" data-act="claim-sheet">Claim Rank</button>' : '<button class="btn primary big" data-act="end-combat"' + (!allDead || !S.rankClaimed ? ' disabled' : '') + '>End Combat \u2192 Free Time</button>') + '</div>';
  }

  // ─── aftermath (facilities) ─────────────────────────────────────
  function viewAftermath() {
    const injured = S.roster.filter(function (u) { return u.status === 'injured'; }).length;
    const standby = S.roster.filter(function (u) { return !S.deployed.includes(u.name) && u.status === 'active'; }).length;
    const clinicOk = injured > 0 && S.gold >= 80;
    const V = [
      { key: 'clinic', act: 'af-clinic', ic: 'i-heart', name: 'Clinic', where: 'Temple Row', text: 'Pay 80g to clear one injury.', note: injured + ' injured \u00b7 ' + (S.gold >= 80 ? 'you can afford it' : 'need 80g'), ok: clinicOk, price: '80 g', label: 'Heal an injured hero' },
      { key: 'scavenge', act: 'af-scavenge', ic: 'i-bag', name: 'Scavenge', where: 'Shopping Arcade', text: 'Rummage the stalls for +40\u2013120g.', note: 'Always available', ok: true, price: '+40\u2013120 g', label: 'Rummage the stalls' },
      { key: 'mission', act: 'af-mission', ic: 'i-map', name: 'Mission', where: 'Inn Notice Board', text: 'Send a standby hero away for one round; they return with gold and love.', note: standby + ' on standby', ok: standby > 0, price: '', label: 'Send a hero away' },
      { key: 'bond', act: 'af-bond', ic: 'i-heart', name: 'Bond', where: 'Training Yard', text: S.support ? 'Raise love for ' + S.support[0] + ' & ' + S.support[1] + '.' : 'Requires a support pair.', note: S.support ? '+8 to all love meters' : 'Set one in Barracks', ok: !!S.support, price: '', label: 'Train together' }
    ];
    const keys = V.map(function (v) { return v.key; });
    const firstOk = V.filter(function (v) { return v.ok; })[0];
    const sel = selKey('venue', keys, firstOk ? firstOk.key : keys[0]);
    const cur = V[keys.indexOf(sel)];
    const rows = V.map(function (v) { return row({ ctx: 'venue', key: v.key, sel: v.key === sel, cls: v.ok ? '' : 'dim', ic: medal(v.ic), name: v.name, sub: v.where, cells: [v.ok ? '' : 'Unavailable'], attrs: 'data-venue="' + v.key + '"' }); });
    const narrowNow = isNarrow();
    const desc = '<div class="desc"><h3>' + esc(cur.name) + ' \u2014 ' + esc(cur.where) + '</h3><p>' + esc(cur.text) + '</p><p class="muted">' + esc(cur.note) + '</p>' + (narrowNow ? '' : sec('Activities') +
      '<div class="acts"><button class="act" data-act="' + cur.act + '"' + (cur.ok ? '' : ' disabled') + '>' + icon('i-chev') + esc(cur.label) + '<span class="r">' + esc(cur.price) + '</span></button></div>') + '</div>';
    const venueBar = narrowNow ? '<div class="actionbar"><span class="ab-info">' + esc(cur.name) + (cur.price ? ' \u00b7 <b>' + esc(cur.price) + '</b>' : '') + '</span><button class="btn primary big" data-act="' + cur.act + '"' + (cur.ok ? '' : ' disabled') + '>' + esc(cur.label) + '</button></div>' : '';
    return herald('The crowd thins out and the lanterns come on. Choose exactly one way to spend the night.', null) +
      '<div class="cols lr" style="margin-top:12px"><div>' + panel('Round ' + S.stage + ' won \u00b7 ' + esc(currentTeam().name), sec('Facilities') + listWithInline(rows, keys.indexOf(sel), desc)) +
      '</div>' + desk(panel(esc(cur.name), desc)) + '</div>' + venueBar;
  }

  // ─── end ────────────────────────────────────────────────────────
  function viewEnd(won) {
    const living = S.roster.filter(function (u) { return u.status !== 'dead'; }).length;
    const dead = S.roster.length - living;
    const roll = S.roster.map(function (u) { return '<span class="pf' + (u.status === 'dead' ? ' dead' : '') + '" title="' + esc(u.name) + '">' + portraitHtml(u.name) + '</span>'; }).join('');
    const st = function (k, v) { return '<div class="st"><span>' + k + '</span><b>' + v + '</b></div>'; };
    return '<div class="end-title end ' + (won ? 'win' : 'lose') + '"><small>' + (won ? 'The Games are won' : 'The Games are lost') + '</small><h1>' + (won ? 'Victory!' : 'Defeat') + '</h1></div>' +
      herald(won ? 'All eight rival teams have fallen. The Divine Sovereign rises to name your wish.' : (S.log[0] ? S.log[0].msg : 'Your banner has fallen.'), null) +
      '<div class="cols two" style="margin-top:12px">' + panel('Final Tally', '<div class="statlist tally" style="grid-template-columns:1fr">' +
        st('Mode', esc(S.mode) + ' \u00b7 seed #' + esc(S.seed)) + st('Rounds won', S.stagesCleared + ' / ' + TOTAL_STAGES) + st('Rival units beaten', S.rivalsDefeated.length + ' / ' + (N_TEAMS * TEAM_SIZE)) +
        st('Heroes recruited', S.recruits.hired.length + ' / ' + N_RECRUIT) + st('Final gold', S.gold + ' g') + st('Gold from ranks', S.totalGoldEarned + ' g') + st('Living / Fallen', living + ' / ' + dead) +
        st('Love', Object.keys(S.love).map(function (k) { return k + ' ' + S.love[k]; }).join(' \u00b7 ')) + '</div>') +
      panel('Company', '<div class="roll">' + roll + '</div><div class="btn-row"><button class="btn big" data-act="replay">Replay seed #' + esc(S.seed) + '</button><button class="btn primary big" data-act="restart">New Run</button></div>') + '</div>';
  }

  // ─── calendar (bracket) ─────────────────────────────────────────
  function viewMap() {
    const done = S.phase === 'victory' ? TOTAL_STAGES : (S.phase === 'aftermath' ? S.stage : S.stage - 1);
    const rounds = S.teams.map(function (t, i) { return i + 1; });
    const selR = selKey('round', rounds, Math.min(S.stage, TOTAL_STAGES));
    const stateOf = function (n) { return n <= done ? 'cleared' : (n === S.stage ? 'current' : 'locked'); };
    const team = S.teams[selR - 1];
    const teamRows = S.teams.map(function (t, i) {
      const n = i + 1, st = stateOf(n), rk = S.stageRanks[n];
      return row({ ctx: 'round', key: n, act: 'sel-round', sel: n === selR, cls: st === 'locked' ? '' : (st === 'cleared' ? 'done' : ''), ic: medal(t.emblem), name: esc(t.name), cells: [st === 'cleared' ? icon('i-check', 'gold') + (rk ? ' ' + rk : '') : (st === 'current' ? 'Next' : 'R' + n)] });
    });
    const bub = function (n) {
      if (n < 1 || n > TOTAL_STAGES) return '<span class="bub none"></span>';
      const st = stateOf(n), rk = S.stageRanks[n];
      return '<button class="bub ' + (st === 'cleared' ? 'done' : '') + (st === 'current' ? ' cur' : '') + '" data-act="sel-round" data-ctx="round" data-key="' + n + '" aria-label="Round ' + n + '">' + n + '<small>' + (st === 'cleared' ? (rk || '\u2713') : st === 'current' ? 'next' : '') + '</small></button>';
    };
    const state = stateOf(selR);
    const dial = '<div class="dialband"><button class="chevbtn" data-act="cal-step" data-d="-1"' + (selR <= 1 ? ' disabled' : '') + ' aria-label="Previous round">' + icon('i-chev-l') + '</button>' +
      '<div class="bubs l">' + bub(selR - 3) + bub(selR - 2) + bub(selR - 1) + '</div>' +
      '<div class="dial-wrap"><div class="dial"></div><div class="dial-in"><small>' + (state === 'cleared' ? 'Cleared' : state === 'current' ? 'Current round' : 'Upcoming') + '</small><div class="big">' + selR + '<i>/</i><em>' + TOTAL_STAGES + '</em></div><div class="stg">' + esc(stageName(selR)) + '</div><div class="hg">' + icon('i-hourglass') + ' ' + Math.max(0, selR - Math.max(done, 0)) + '</div></div></div>' +
      '<div class="bubs r">' + bub(selR + 1) + bub(selR + 2) + bub(selR + 3) + '</div>' +
      '<button class="chevbtn" data-act="cal-step" data-d="1"' + (selR >= TOTAL_STAGES ? ' disabled' : '') + ' aria-label="Next round">' + icon('i-chev') + '</button></div>';
    const objective = panel(icon('i-pin') + ' Face ' + esc(team.name), '<div class="orow"><span class="k">' + icon('i-pin') + ' Location</span><span class="v">' + esc(stageName(selR)) + (state === 'cleared' ? ' <span class="ok">\u2713</span>' : '') + '</span></div>' +
      '<div class="orow"><span class="k">' + icon('i-hourglass') + ' Deadline</span><span class="v">Round ' + selR + ' of ' + TOTAL_STAGES + '</span></div>' +
      '<div class="orow"><span class="k">' + icon('i-crown') + ' Captain</span><span class="v">' + esc(shortName(team.captain)) + '</span></div>' +
      (S.stageRanks[selR] ? '<div class="orow"><span class="k">' + icon('i-star4') + ' Rank</span><span class="v gold">' + S.stageRanks[selR] + '</span></div>' : ''), { cls: 'objective' });
    const arr = ARRIVALS[selR - 1];
    const evts = [];
    if (arr) evts.push(arr + ' wandering hero' + (arr > 1 ? 'es' : '') + (selR <= S.stage && S.phase !== 'setup' ? ' arrived' : ' arrive') + ' in Dagsion at the start of this round.');
    if (selR > SHOP_STAGES) evts.push('The seal merchants have packed up \u2014 shops are closed.');
    if (S.mode === 'escort') evts.push((selR % 2 === 1 ? 'Day' : 'Night') + ' round \u2014 ' + (selR % 2 === 1 ? 'foes look tired.' : 'foes are bolder in the dark.'));
    if (state === 'cleared') evts.push('Victory over ' + team.name + (S.stageRanks[selR] ? ' with rank ' + S.stageRanks[selR] + '.' : '.'));
    if (!evts.length) evts.push('There are no scheduled events.');
    const events = panel(icLabel('Events', 'i-flag'), evts.map(function (e) { return '<div class="evt">' + esc(e) + '</div>'; }).join(''), { cls: 'flat' });
    const unitsRows = team.units.map(function (n) {
      const d = UNIT_INDEX[n] || {}, beat = S.rivalsDefeated.includes(n), cap = n === team.captain;
      return row({ act: 'info-shop', ctx: '', key: n, cls: beat ? 'done' : '', ic: pf(n, cap ? 'cap' : ''), name: esc(shortName(n)), sub: esc([d.weapon, d.move].filter(Boolean).join(' \u00b7 ')), cells: [cap ? tagx(icon('i-crown') + 'Captain', 'gold') : '', beat ? icon('i-check', 'gold') : ''], attrs: 'data-unit="' + esc(n) + '"' });
    }).join('');
    const company = S.starters.map(function (n) { return '<div class="rslot here" role="button" tabindex="0" data-act="info-shop" data-unit="' + esc(n) + '">' + pf(n, n === S.captain ? 'cap' : '') + '<span>' + esc(shortName(n)) + '</span></div>'; }).join('');
    return '<div class="cols cal" style="margin-top:12px"><div class="col-l">' + panel(icLabel('Rival Teams', 'i-flag'), '<div class="list">' + teamRows.join('') + '</div>', { cls: 'flat' }) + '</div>' +
      '<div class="col-c">' + objective + dial + '</div><div class="col-r">' + events + '</div></div>' +
      '<div class="cols two" style="margin-top:12px">' +
        panel(esc(team.name), '<div class="colhead"><span>Lineup</span><span class="r">Result</span></div><div class="list">' + unitsRows + '</div>') +
        '<div class="stack">' + panel('Wandering Heroes', recruitTracker() + '<p class="hint">Recruiting is optional. They arrive 3 / 2 / 2 / 2 / 2 / 2 at the start of rounds 1\u20136 and wait in town until hired.</p>', { right: S.recruits.offered.length + ' met \u00b7 ' + S.recruits.hired.length + ' hired \u00b7 ' + N_RECRUIT }) +
          panel('Your Company', '<div class="rtrack">' + company + '</div>', { right: shortName(S.captain) + ' leads \u00b7 #' + esc(S.seed) }) + '</div></div>';
  }

  // ─── shop (facilities) ──────────────────────────────────────────
  function viewShop() {
    if (S.phase !== 'prep') {
      return herald(S.phase === 'combat' ? 'The stalls are shut while the arena horns are blowing. Come back during preparation.' : 'The merchants are not trading right now. Come back during preparation.', null) +
        '<div style="height:12px"></div>' + panel('Wandering Heroes', recruitTracker(), { right: S.recruits.hired.length + ' recruited of ' + N_RECRUIT });
    }
    const avail = recruitsAvailable(), price = recruitPrice(), full = livingCount() >= rosterCap();
    const items = [];
    avail.forEach(function (n) { items.push({ key: 'u:' + n, kind: 'u', name: n }); });
    if (S.stage <= SHOP_STAGES) S.shopSeals.forEach(function (it) { items.push({ key: 's:' + it.name, kind: 's', name: it.name, cost: it.cost }); });
    const keys = items.map(function (i) { return i.key; });
    const sel = keys.length ? selKey('shop', keys) : null;
    const cur = items[keys.indexOf(sel)];
    let desc = '';
    const narrowShop = isNarrow();
    let shopBar = '';
    if (narrowShop && cur) shopBar = '<div class="actionbar"><span class="ab-info">' + esc(cur.kind === 'u' ? shortName(cur.name) : cur.name) + ' \u00b7 <b>' + (cur.kind === 'u' ? price : cur.cost) + ' g</b>' + (cur.kind === 'u' && full ? ' \u00b7 barracks full' : '') + '</span>' +
      '<button class="btn primary big" data-act="' + (cur.kind === 'u' ? 'buy-unit' : 'buy-seal') + '" data-name="' + esc(cur.name) + '"' + (S.gold < (cur.kind === 'u' ? price : cur.cost) || (cur.kind === 'u' && full) ? ' disabled' : '') + '>' + (cur.kind === 'u' ? 'Recruit' : 'Buy seal') + '</button></div>';
    if (cur && cur.kind === 'u') {
      const d = UNIT_INDEX[cur.name] || {};
      desc = '<div class="desc"><h3>' + esc(cur.name) + '</h3><p>A wandering hero \u2014 ' + esc([d.role, d.weapon, d.move].filter(Boolean).join(' \u00b7 ')) + '. Joins your barracks for the rest of the run.</p>' +
        '<p class="muted">Barracks ' + livingCount() + ' / ' + rosterCap() + (full ? ' \u2014 full! A hero must fall before you can recruit.' : '') + ' \u00b7 each recruit makes the next ' + RECRUIT_STEP + 'g dearer.</p>' + sec('Activities') +
        '<div class="acts">' + (narrowShop ? '' : '<button class="act" data-act="buy-unit" data-name="' + esc(cur.name) + '"' + (S.gold < price || full ? ' disabled' : '') + '>' + icon('i-coin') + 'Recruit<span class="r">' + price + ' g</span></button>') +
        '<button class="act" data-act="info-shop" data-unit="' + esc(cur.name) + '">' + icon('i-info') + 'View details</button></div></div>';
    } else if (cur) {
      desc = '<div class="desc"><h3>' + esc(cur.name) + '</h3><p>' + esc(SEAL_INFO[cur.name] || '') + '</p><p class="muted">Bought seals go to your bag \u2014 equip them in Barracks.</p>' + (narrowShop ? '' : sec('Activities') +
        '<div class="acts"><button class="act" data-act="buy-seal" data-name="' + esc(cur.name) + '"' + (S.gold < cur.cost ? ' disabled' : '') + '>' + icon('i-coin') + 'Buy seal<span class="r">' + cur.cost + ' g</span></button></div>') + '</div>';
    } else desc = '<div class="desc"><h3>Nothing for sale</h3><p>' + (S.recruits.hired.length >= N_RECRUIT ? 'Everyone has been recruited.' : 'No one is waiting in town right now. More may arrive at the start of the next round.') + '</p></div>';
    const rows = items.map(function (it) {
      if (it.kind === 'u') {
        const d = UNIT_INDEX[it.name] || {};
        return row({ ctx: 'shop', key: it.key, sel: it.key === sel, ic: pf(it.name, ''), name: esc(it.name), sub: esc([d.weapon, d.move].filter(Boolean).join(' \u00b7 ')), cells: ['<b>' + price + ' g</b>'], attrs: 'data-offer="1"' });
      }
      return row({ ctx: 'shop', key: it.key, sel: it.key === sel, ic: medal('i-gem'), name: esc(it.name), sub: 'Sacred Seal', cells: ['<b>' + it.cost + ' g</b>'], attrs: 'data-seal="1"' });
    });
    const heads = '<div class="colhead"><span>Facilities</span><span class="r">Price</span></div>';
    const empty = items.length ? '' : '<p class="hint">' + (S.stage > SHOP_STAGES ? 'The seal merchants have packed up \u2014 they only trade for rounds 1\u20136. ' : '') + 'Nobody is trading right now.</p>';
    return herald() + '<div class="cols lr" style="margin-top:12px"><div class="stack">' +
        panel('Facilities', heads + (S.stage > SHOP_STAGES ? '<p class="hint" style="margin:0 0 6px">Seal merchants only trade for rounds 1\u20136.</p>' : '') + listWithInline(rows, keys.indexOf(sel), desc) + empty, { right: avail.length + ' heroes \u00b7 ' + S.shopSeals.length + ' seals' }) +
        '' + desk(panel(null, desc, { cls: 'descbox' })) + '</div>' +
      '<div class="stack">' + panel('Purse', '<div class="orow" style="border:0"><span class="k">' + icon('i-coin') + ' Gold</span><span class="v gold" style="font-size:18px">' + S.gold + ' g</span></div>') +
        panel('Still out there', recruitTracker(), { right: S.recruits.hired.length + ' / ' + N_RECRUIT + ' recruited' }) + '</div></div>' + shopBar;
  }

  // ─── story log (quest-list like) ────────────────────────────────
  function viewLog() {
    const entries = S.log.slice(0, 60);
    const keys = entries.map(function (e, i) { return i; });
    const sel = keys.length ? selKey('log', keys, 0) : 0;
    const e = entries[sel] || { msg: '' };
    const rows = entries.map(function (en, i) { return row({ ctx: 'log', key: i, sel: i === sel, cls: en.toast ? '' : '', ic: medal(en.toast ? 'i-star4' : 'i-scroll'), name: esc(en.msg.length > 60 ? en.msg.slice(0, 58) + '\u2026' : en.msg) }); });
    const det = '<div class="desc"><h3>Entry ' + (S.log.length - sel) + '</h3><p>' + esc(e.msg) + '</p></div>';
    const loveHtml = !isNarrow() ? '' : panel('Hearts', Object.keys(S.love).map(function (k) {
      return '<div class="gem-bar lovebar" style="max-width:none;margin:5px 0"><span style="min-width:84px;font-size:12.5px;display:inline">' + k + '</span><i><b style="width:' + S.love[k] + '%"></b></i><em>' + S.love[k] + '</em></div>';
    }).join('')) + '<div style="height:10px"></div>';
    return loveHtml + '<div class="cols lr"><div>' + panel('Event Log', '<div class="colhead"><span>Name</span></div><div class="scrollbox">' + listWithInline(rows, sel, det) + '</div>', { right: S.log.length + ' entries' }) + '</div>' +
      '' + desk(panel('Details', det)) + '</div>';
  }


  // ─── archives / settings ────────────────────────────────────────
  function openSettings() {
    const hasSave = !!peekSave();
    const html = '<div class="modal-title"><h3>Archives</h3></div>' +
      '<div class="desc" style="padding:0 0 6px"><b>Roster data</b> \u2014 ' + ALL_UNITS.length + ' versions of ' + Object.keys(CHAR_VERSIONS).length + ' characters (' + rosterSource + ').<br>' +
      '<span class="muted">Paste JSON: <code>[{"name":"Hilda (Winter)","character":"Hilda","title":"Winter","weapon":"Axe","move":"Armored","role":"DPS","kit":"A / B / C / Special","pool":""}, \u2026]</code> or <code>{"units":[\u2026],"queens":["Character",\u2026]}</code>. <b>character</b> groups versions into one of the 66 unique heroes; <b>pool</b> may be "starting", "rival" or "recruit" to pin a hero. Stored on this device and used for new runs.</span></div>' +
      '<textarea id="roster-json" spellcheck="false" placeholder="Paste roster JSON here\u2026"></textarea>' +
      '<div id="roster-msg" class="form-msg"></div>' +
      '<div class="btn-row">' +
        '<button class="btn primary" data-act="import-roster">Import roster</button>' +
        '<button class="btn" data-act="export-roster">Show current JSON</button>' +
        '<button class="btn" data-act="copy-roster">Copy</button>' +
        '<button class="btn ghost" data-act="reset-roster">Reset to built-in</button></div>' +
      '<hr class="rule">' +
      '<div class="btn-row">' +
        (S ? '<button class="btn danger" data-act="abandon">Abandon current run</button>' : '') +
        (hasSave ? '<button class="btn danger ghost" data-act="clear-save">Delete saved run</button>' : '') +
        '<button class="btn" data-act="close-modal">Close</button></div>';
    openModal(html, true, true);
    modalCb = null;
  }
  function rosterMsg(t, ok) {
    const m = $('roster-msg');
    if (m) { m.textContent = t; m.className = 'form-msg ' + (ok ? 'ok' : 'err'); }
  }
  function exportRoster() {
    const units = ALL_UNITS.map(function (n) {
      const u = UNIT_INDEX[n];
      const o = { name: u.name, character: u.character, title: u.title, weapon: u.weapon, move: u.move, role: u.role, kit: u.kit, pool: u.pool || '' };
      if (u.img) o.img = u.img;
      return o;
    });
    return JSON.stringify({ units: units, queens: QUEENS }, null, 1);
  }

  // ─── actions (event delegation) ─────────────────────────────────
  function confirmThen(title, text, yesLabel, fn) {
    showModal(title, [{ label: yesLabel, value: 'yes' }, { label: 'Cancel', value: 'no' }], function (v) { if (v === 'yes') fn(); }, false, { text: text });
  }
  function startMode(mode, seed) {
    resetRun(mode, seed || pendingSeed);
    pendingSeed = S.seed;
    UI.tab = 'main';
    lastPhase = null;
    log(mode === 'escort' ? 'Escort run dealt. Your five and their Queens await.' : 'Roguelike run dealt. Meet your five.');
    render();
    window.scrollTo(0, 0);
  }
  function readSeedInput() {
    const el = $('seed-input');
    return el ? normSeed(el.value) : '';
  }

  const ACTIONS = {
    'mode': function (el) {
      const mode = el.getAttribute('data-mode');
      if (el.classList.contains('disabled')) return;
      pendingSeed = readSeedInput() || pendingSeed || randomSeed();
      startMode(mode, pendingSeed);
    },
    'resume': function () { resumeGame(); },
    'settings': function () { openSettings(); },
    'close-modal': function () { closeModal(); },
    'tab': function (el) { UI.tab = el.getAttribute('data-tab'); render(); window.scrollTo(0, 0); },
    'tab-prev': function () { stepTab(-1); },
    'tab-next': function () { stepTab(1); },
    'sel': function (el) { const c = el.getAttribute('data-ctx'); let k = el.getAttribute('data-key'); if (c === 'round' || c === 'log') k = +k; UI.sel[c] = k; render(); },
    'sel-foe': function (el) { UI.sel.foe = +el.getAttribute('data-key'); render(); },
    'sel-round': function (el) { UI.sel.round = +el.getAttribute('data-key'); render(); },
    'cal-step': function (el) { UI.sel.round = Math.min(TOTAL_STAGES, Math.max(1, (UI.sel.round || S.stage) + (+el.getAttribute('data-d')))); render(); },
    'toggle-info': function () { UI.info = !UI.info; render(); },
    'claim-sheet': function () {
      showModal('Claim a rank', ['S', 'A', 'B', 'C'].map(function (r) { return { label: 'Rank ' + r + '  \u00d7' + RANK_MULT[r].toFixed(1) + '  \u00b7  \u2248 ' + Math.floor(S.stageGold * RANK_MULT[r]) + ' g', value: r }; }),
        function (v) { if (v) { claimRank(v); render(); } }, true, { text: 'Rank multiplies this round\u2019s pot (' + S.stageGold + ' g).' });
    },
    'seed-roll': function () { pendingSeed = randomSeed(); const el = $('seed-input'); if (el) el.value = pendingSeed; },
    'seed-apply': function () { const sd = readSeedInput(); if (!sd) return; startMode(S.mode, sd); },
    'seed-reroll': function () { startMode(S.mode, randomSeed()); },
    'setup-back': function () { S = null; render(); window.scrollTo(0, 0); },
    'begin-tournament': function () {
      if (peekSave()) confirmThen('Begin a new run?', 'This replaces your saved run.', 'Begin', function () { beginTournament(); });
      else beginTournament();
    },
    'replay': function () { const m = S.mode, sd = S.seed; clearSave(); startMode(m, sd); },
    'deploy': function (el) { toggleDeploy(el.getAttribute('data-unit')); render(); },
    'info': function (el) { showUnitInfo(el.getAttribute('data-unit')); },
    'info-shop': function (el) { showUnitInfo(el.getAttribute('data-unit')); },
    'buy-unit': function (el) { buyUnit(el.getAttribute('data-name')); render(); },
    'buy-seal': function (el) { buySeal(el.getAttribute('data-name')); render(); },
    'equip': function () {
      const u = $('seal-unit'), s = $('seal-pick');
      if (u && s) equipSeal(u.value, s.value);
      render();
    },
    'unequip': function () { const u = $('seal-unit'); if (u) unequipSeal(u.value); render(); },
    'support': function () { setSupport($('sup-a').value, $('sup-b').value); render(); },
    'begin': function () { UI.tab = 'main'; beginCombat(); },
    'foe': function (el) {
      const alive = S.deployed.filter(function (n) {
        const u = getUnit(n);
        return u && u.status === 'active';
      });
      if (!alive.length) { log('No active unit can take kill credit \u2014 heal or deploy someone first.', true); render(); return; }
      defeatFoe(+el.getAttribute('data-foe'));
    },
    'rank': function (el) { claimRank(el.getAttribute('data-rank')); render(); },
    'injure': function (el) { injureUnit(el.getAttribute('data-unit')); render(); },
    'pkill': function (el) { permanentKill(el.getAttribute('data-unit')); },
    'end-combat': function () { endCombat(); },
    'af-clinic': function () { aftermathClinic(); render(); },
    'af-scavenge': function () { aftermathScavenge(); },
    'af-mission': function () { aftermathMission(); render(); },
    'af-bond': function () { aftermathBond(); render(); },
    'restart': function () { clearSave(); pendingSeed = randomSeed(); S = null; UI.tab = 'main'; lastPhase = null; render(); window.scrollTo(0, 0); },
    'import-roster': function () {
      const ta = $('roster-json');
      try {
        const r = sanitizeRoster(JSON.parse(ta.value));
        localStorage.setItem(ROSTER_KEY, JSON.stringify({ units: r.units, queens: r.queens }));
        applyRoster(r.units, r.queens, 'imported');
        rosterMsg('Imported ' + r.units.length + ' heroes and ' + QUEENS.length + ' queens. New runs will use this roster.', true);
        if (!S) render();
      } catch (e) { rosterMsg('Could not import: ' + e.message, false); }
    },
    'export-roster': function () { $('roster-json').value = exportRoster(); rosterMsg('Current roster shown above \u2014 edit and re-import, or copy it.', true); },
    'copy-roster': function () {
      const ta = $('roster-json');
      if (!ta.value) ta.value = exportRoster();
      ta.select();
      try { document.execCommand('copy'); rosterMsg('Copied.', true); } catch (e) { rosterMsg('Select the text and copy it manually.', false); }
    },
    'reset-roster': function () {
      try { localStorage.removeItem(ROSTER_KEY); } catch (e) { /* ignore */ }
      loadRoster();
      rosterMsg('Back to the built-in roster (' + ALL_UNITS.length + ' heroes).', true);
      if (!S) render();
    },
    'abandon': function () {
      confirmThen('Abandon this run?', 'The run and its save will be deleted.', 'Abandon run', function () { clearSave(); S = null; UI.tab = 'main'; lastPhase = null; render(); });
    },
    'clear-save': function () { clearSave(); closeModal(); render(); }
  };

  function onClick(e) {
    const mc = e.target.closest('#modal-body .choice');
    if (mc) { modalChoice(mc.getAttribute('data-val')); return; }
    if (e.target === $('modal-overlay')) { dismissModal(); return; }
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const a = ACTIONS[el.getAttribute('data-act')];
    if (!a) return;
    // the little (i) button sits inside a card whose own action is deploy
    a(el);
    e.stopPropagation();
  }

  // ─── render ─────────────────────────────────────────────────────
  function render() {
    if (S && S.phase !== lastPhase) { UI.tab = 'main'; lastPhase = S.phase; UI.sel = {}; }
    document.body.setAttribute('data-phase', S ? S.phase : 'title');
    document.body.setAttribute('data-mode', S ? S.mode : 'title');
    renderHud();
    renderTabs();
    syncHudHeight();
    let html;
    if (!S) html = viewTitle();
    else if (S.phase !== 'setup' && UI.tab === 'map') html = viewMap();
    else if (S.phase !== 'setup' && UI.tab === 'shop') html = viewShop();
    else if (S.phase !== 'setup' && UI.tab === 'log') html = viewLog();
    else if (S.phase === 'setup') html = viewSetup();
    else if (S.phase === 'prep') html = viewPrep();
    else if (S.phase === 'combat') html = viewCombat();
    else if (S.phase === 'aftermath') html = viewAftermath();
    else if (S.phase === 'victory') html = viewEnd(true);
    else html = viewEnd(false);
    const keep = window.scrollY;
    $('view').innerHTML = html;
    saveGame();
    if (S && lastRenderKey === S.phase + UI.tab) window.scrollTo(0, keep);
    lastRenderKey = S ? S.phase + UI.tab : 'title';
  }
  let lastRenderKey = '';
  function syncHudHeight() {
    const h = $('hud').offsetHeight;
    if (h) document.documentElement.style.setProperty('--hud-h', (h - 1) + 'px');
    const t = $('tabs');
    t.classList.toggle('stuck', window.scrollY > 60);
  }

  // ─── boot ───────────────────────────────────────────────────────
  function init() {
    loadRoster();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') dismissModal();
      const tg = e.target && e.target.tagName;
      if (S && S.phase !== 'setup' && !document.body.classList.contains('modal-open') && tg !== 'INPUT' && tg !== 'TEXTAREA' && tg !== 'SELECT' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'q' || e.key === 'Q' || e.key === 'ArrowLeft') stepTab(-1);
        else if (e.key === 'e' || e.key === 'E' || e.key === 'ArrowRight') stepTab(1);
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.getAttribute && e.target.getAttribute('role') === 'button') {
        e.preventDefault();
        e.target.click();
      }
    });
    document.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'seed-input' && !S) pendingSeed = normSeed(e.target.value);
    });
    window.FEH_DEBUG = { generateRun: generateRun, getState: function () { return S; }, characters: function () { return Object.keys(CHAR_VERSIONS); }, versions: function () { return CHAR_VERSIONS; }, unit: function (n) { return UNIT_INDEX[n]; } };
    // swipe left / right on the page to switch screens (phones); ignores vertical scrolls, inputs and the calendar's own controls
    let tx = 0, ty = 0, tt = 0, tok = false;
    document.addEventListener('touchstart', function (e) {
      const t = e.touches[0]; tx = t.clientX; ty = t.clientY; tt = Date.now();
      tok = e.touches.length === 1 && !!S && S.phase !== 'setup' && !document.body.classList.contains('modal-open') && !e.target.closest('input, textarea, select, .scrollbox, .actionbar, #tabs, #hud');
    }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!tok) return; tok = false;
      const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2 && Date.now() - tt < 700) stepTab(dx < 0 ? 1 : -1);
    }, { passive: true });
    let wasNarrow = isNarrow();
    window.addEventListener('resize', function () { syncHudHeight(); const n = isNarrow(); if (n !== wasNarrow) { wasNarrow = n; render(); } });
    window.addEventListener('scroll', syncHudHeight, { passive: true });
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
