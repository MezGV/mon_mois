/* ---------- jours et repas ---------- */
const pad = n => String(n).padStart(2, '0');
const dKey = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
const holidayCache = {};
function holidays(y) {
  if (holidayCache[y]) return holidayCache[y];
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31) - 1, day = (h + l - 7 * m + 114) % 31 + 1;
  const easter = new Date(y, month, day);
  const plus = n => { const t = new Date(easter); t.setDate(t.getDate() + n); return dKey(t.getFullYear(), t.getMonth(), t.getDate()); };
  const map = {[dKey(y, 0, 1)]: 'Jour de l’an', [plus(1)]: 'Lundi de Pâques', [dKey(y, 4, 1)]: 'Fête du travail', [dKey(y, 4, 8)]: 'Victoire 1945',
    [plus(39)]: 'Ascension', [plus(50)]: 'Lundi de Pentecôte', [dKey(y, 6, 14)]: 'Fête nationale', [dKey(y, 7, 15)]: 'Assomption',
    [dKey(y, 10, 1)]: 'Toussaint', [dKey(y, 10, 11)]: 'Armistice', [dKey(y, 11, 25)]: 'Noël'};
  return (holidayCache[y] = map);
}
const vacMeals = v => (v.lunch !== false ? 1 : 0) + (v.dinner !== false ? 1 : 0);
function vacationOn(key) { return state.vacations.find(v => v.from <= key && key <= v.to); }
function defaultStatus(y, m, d) {
  const dow = new Date(y, m, d).getDay();
  if (dow === 0 || dow === 6 || holidays(y)[dKey(y, m, d)] || state.settings.tt.includes(dow)) return 'maison';
  return 'site';
}
// Un congé s'étend, pour les repas, aux week-ends et fériés qui le touchent (départ le vendredi soir, retour le dimanche…).
function leaveBlock(l) {
  let a = l.from, b = l.to, n = 0;
  while (n++ < 10 && !isWorkDay(addDays(a, -1))) a = addDays(a, -1);
  n = 0; while (n++ < 10 && !isWorkDay(addDays(b, 1))) b = addDays(b, 1);
  return [a, b];
}
function mealIndex() {              // jour → voyage, jour → déplacement, jour → congé (bloc week-ends compris)
  if (mealIdx) return mealIdx;
  const voy = {}, trip = {}, block = {};
  const fill = (map, from, to, p) => { for (let k = from; k <= to; k = addDays(k, 1)) map[k] = p; };
  state.leaves.forEach(l => { if (!l.from || !l.to) return; const [a, b] = leaveBlock(l); fill(block, a, b, l); });
  state.outs.forEach(p => { if (p.from && p.to && p.from <= p.to) fill(voy, p.from, p.to, p); });
  state.trips.forEach(p => { if (p.from && p.to && p.from <= p.to) fill(trip, p.from, p.to, p); });
  return (mealIdx = {voy, trip, block, out: voy});
}
// repas compris dans un voyage ou un déplacement : tous, sauf le midi du premier jour (départ le soir) et le soir du dernier (retour après le midi)
const inSlot = (p, key, ml) => !!p && !(ml === 'L' && key === p.from && p.startMeal === 'soir') && !(ml === 'D' && key === p.to && p.endMeal === 'midi');
const periodMeals = p => { let n = 0; for (let k = p.from; k <= p.to; k = addDays(k, 1)) n += inSlot(p, k, 'L') + inSlot(p, k, 'D'); return n; };
function baseStatus(y, m, d) {          // type de jour hors déplacement
  const key = dKey(y, m, d), base = state.dayOverrides[key] || defaultStatus(y, m, d), lv = leaveDay(key);
  // jour ouvré posé en congé : repas à la maison (sauf demi-journée sur site avec déjeuner à la cantine)
  if (lv && (base === 'maison' || (lv.am && lv.pm) || state.leaveCfg.halfLunch !== 'cantine')) return 'cg';
  return base === 'maison' && isWorkDay(key) ? 'tt' : base;     // jour ouvré à la maison = télétravail
}
function dayMeals(y, m, d) {            // [midi, soir] : {c: cant | mais | voy | dp | none, f: forfait}
  const key = dKey(y, m, d), v = vacationOn(key), mi = mealIndex();
  if (v) { const c = v.type === 'ext' ? 'voy' : 'mais', f = v.type === 'ext' ? v.forfait || 0 : 0;
    return [v.lunch !== false ? {c, f} : {c: 'none'}, v.dinner !== false ? {c, f} : {c: 'none'}]; }
  const b = baseStatus(y, m, d), t = mi.trip[key], o = mi.voy[key];
  return ['L', 'D'].map(ml => inSlot(t, key, ml) ? {c: 'dp', f: t.forfait || 0} : inSlot(o, key, ml) ? {c: 'voy', f: o.forfait || 0}
    : {c: ml === 'L' && b === 'site' ? 'cant' : 'mais'});
}
function dayStatus(y, m, d) {
  const key = dKey(y, m, d), v = vacationOn(key);
  if (v) return v.type === 'ext' ? 've' : 'vm';            // anciennes vacances
  if (mealIndex().trip[key]) return 'dp';
  return baseStatus(y, m, d);
}
function mealStats(i) {
  const y = Math.floor(i / 12), m = i % 12, n = new Date(y, m + 1, 0).getDate(), s = state.settings;
  const r = {site: 0, maison: 0, tt: 0, cg: 0, dp: 0, vm: 0, ve: 0, voy: 0, cantN: 0, maisonMeals: 0, voyMeals: 0, dpMeals: 0,
    cantine: 0, maisonAmt: 0, vacAmt: 0, dpAmt: 0};
  for (let d = 1; d <= n; d++) {
    const st = dayStatus(y, m, d), ms = dayMeals(y, m, d); r[st] = (r[st] || 0) + 1;
    if (ms.some(x => x.c === 'voy')) r.voy++;
    ms.forEach(x => { if (x.c === 'cant') r.cantN++; else if (x.c === 'mais') r.maisonMeals++;
      else if (x.c === 'voy') { r.voyMeals++; r.vacAmt += x.f; } else if (x.c === 'dp') { r.dpMeals++; r.dpAmt += x.f; } });
  }
  r.cantine = Math.round(r.cantN * (s.cantine || 0) * 100) / 100;
  r.maisonAmt = Math.round(r.maisonMeals * (s.maison || 0) * 100) / 100;
  r.vacAmt = r2(r.vacAmt); r.dpAmt = r2(r.dpAmt);
  return r;
}
function mealLines(i) {
  const r = mealStats(i), s = state.settings;
  const ok = id => id && state.accounts.some(a => a.id === id && a.role === 'depenses') ? id : null;
  return [
    {label: 'Cantine', detail: r.cantN + ' déjeuner' + (r.cantN > 1 ? 's' : ''), amount: r.cantine, accountId: ok(s.cantineAccountId)},
    {label: 'Repas à la maison', detail: r.maisonMeals + ' repas', amount: r.maisonAmt, accountId: ok(s.maisonAccountId)},
    {label: 'Repas en voyage (forfait)', detail: r.voyMeals + ' repas', amount: r.vacAmt, accountId: ok(s.vacancesAccountId)},
    {label: 'Repas en déplacement', detail: r.dpMeals + ' repas', amount: r.dpAmt, accountId: ok(s.deplacementAccountId)}
  ].filter(l => l.amount > 0);
}
const STATUS = {site: 'Sur site', tt: 'Télétravail', maison: 'Repos', cg: 'Congé', ce: 'Voyage (forfait)', dp: 'Déplacement', vm: 'Vacances maison', ve: 'Vacances extérieur'};
let dayMode = 'conges';
const DOW = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
function renderDays() {
  const i = viewMonth, y = Math.floor(i / 12), m = i % 12, n = new Date(y, m + 1, 0).getDate();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, now = new Date(), todayKey = dKey(now.getFullYear(), now.getMonth(), now.getDate());
  let cells = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(h => `<div class="h">${h}</div>`).join('') + '<div></div>'.repeat(first);
  for (let d = 1; d <= n; d++) {
    const key = dKey(y, m, d), st = dayStatus(y, m, d), hol = holidays(y)[key];
    const ovr = !!state.dayOverrides[key] && !vacationOn(key), lv = leaveDay(key);
    const half = x => x ? `<i class="${x.ov ? 'ov' : ''}" style="--c:${x.t ? lvColor(x.t) : 'var(--acc)'}"></i>` : '<i></i>';
    // la case prend la couleur du type de jour (Congé / Voyage), jamais celle du compteur débité
    const full = !!(lv && lv.am && lv.pm), tn = x => x ? 'var(--c-cg)' : 'transparent';
    // voyage : la case garde son type de jour (congé, repos, travail) et reçoit un cadre rose ; un tiret par repas (affichage Repas)
    const ms = dayMeals(y, m, d), voy = ms.some(x => x.c === 'voy'), work = () => { const b = state.dayOverrides[key] || defaultStatus(y, m, d); return b === 'maison' && isWorkDay(key) ? 'tt' : b; };
    let shown = st === 've' ? 'maison' : st;
    // demi-journée : l'autre moitié garde la couleur du jour travaillé (site, télétravail…)
    if (lv && !full && ['cg', 'vm'].includes(st)) shown = work();
    const lvTxt = lv ? ', congé ' + (lv.am && lv.pm ? 'journée' : lv.am ? 'matin' : 'après-midi') : '';
    cells += `<button class="day st-${shown}${lv ? (full ? ' lvfull' : ' lvhalf' + (lv.am && !lv.pm ? ' lvam' : '')) : ''}${ovr ? ' ovr' : ''}${key === todayKey ? ' today' : ''}" type="button" data-d="${d}"${lv ? ` style="--ca:${tn(lv.am)};--cp:${tn(lv.pm)}"` : ''}
      aria-label="${d} : ${STATUS[st]}${hol ? ', ' + hol : ''}${lvTxt}${voy ? ', voyage' : ''}">${d}${hol ? '<small>férié</small>' : ''}${lv ? `<span class="lv">${half(lv.am)}${half(lv.pm)}</span>` : ''}<span class="ml"><i class="m-${ms[0].c}"></i><i class="m-${ms[1].c}"></i></span></button>`;
  }
  const r = mealStats(i), cg = dayMode === 'conges', rp = dayMode === 'repas';
  $('dayMode').querySelector(`input[value=${dayMode}]`).checked = true;
  $('dmRepas').hidden = !rp; $('dmConges').hidden = !cg;
  $('calCard').innerHTML = `${monthNav('id="dPrev"', 'id="dNext"', mLabel(i))}
    <div class="cal${cg ? ' cgm' : ''}">${cells}</div>
    <div class="lgd">
      <div class="lgg"><b>Travail</b><div class="legend"><span><i class="st-site"></i>Sur site ${r.site}</span><span><i class="st-tt"></i>Télétravail ${r.tt}</span><span><i class="st-dp"></i>Déplacement ${r.dp}</span></div></div>
      <div class="lgg"><b>Congés</b><div class="legend"><span><i class="st-cg"></i>Congé ${r.cg}</span><span><i class="st-maison"></i>Repos ${r.maison}</span>
        ${r.vm ? `<span><i class="st-vm"></i>Vacances maison ${r.vm}</span>` : ''}${r.ve ? `<span><i class="st-ve"></i>Vacances extérieur ${r.ve}</span>` : ''}</div></div>
      ${rp ? `<div class="lgg"><b>Repas</b><div class="lvleg"><span><i class="m-voy"></i>Voyage ${r.voyMeals}</span><span><i class="m-dp"></i>Déplacement ${r.dpMeals}</span></div></div>` : ''}
      ${cg && state.leaveTypes.length ? `<div class="lgg"><b>Compteurs de congés</b><div class="lvleg">${state.leaveTypes.map((t, k) => [t, k]).sort((a, b) => { const c = state.leaveCfg.cascade, ra = c.indexOf(a[0].id), rb = c.indexOf(b[0].id); return (ra < 0 ? 1e3 : ra) - (rb < 0 ? 1e3 : rb) || a[1] - b[1]; }).map(([t]) => `<span><i style="--c:${lvColor(t.id)}"></i>${esc(t.name)}</span>`).join('')}</div></div>` : ''}
    </div>
    <p class="hint">${cg ? 'Touchez un jour pour poser ou modifier un congé. Demi-journée : triangle en bas à gauche = matin, en bas à droite = après-midi. Barre du bas : compteur débité, hachurée si le solde est insuffisant.'
      : 'Tirets du bas : repas en voyage ou en déplacement, le midi à gauche et le soir à droite. Touchez un jour pour ajouter un voyage ou un déplacement, ou pour le passer en sur site ou télétravail. Pointillés : jour modifié.'}</p>`;
  $('dPrev').onclick = () => { viewMonth--; render(); };
  $('dNext').onclick = () => { viewMonth++; render(); };
  $('calCard').querySelectorAll('.day').forEach(b => b.onclick = () => {
    const key = dKey(y, m, Number(b.dataset.d)), l = leaveOn(key);
    if (cg) return editLeave(l ? l.id : null, key);
    const mi = mealIndex();
    if (vacationOn(key)) return toastFail('Action impossible : jour inclus dans une ancienne période de vacances.');
    if (mi.trip[key]) return editPeriod('trip', null, mi.trip[key], null, key);
    if (mi.voy[key]) return editPeriod('out', null, mi.voy[key], null, key);
    if (mi.block[key]) { const [a, c] = leaveBlock(mi.block[key]); return editPeriod('out', null, null, {from: a, to: c}, key); }
    if (isWorkDay(key)) return dayChoice(key);
    editPeriod(isWorkDay(key) ? 'trip' : 'out', null, null, {from: key, to: key}, key);
  });
  renderLeaves();

  const s = state.settings, total = r.cantine + r.maisonAmt + r.vacAmt + r.dpAmt;
  $('mealCount').innerHTML = `<div class="calc">
    <div><span>Cantine : ${r.cantN} × ${eur.format(s.cantine || 0)}</span><span>${eur.format(r.cantine)}</span></div>
    <div><span>Maison : ${r.maisonMeals} repas × ${eur.format(s.maison || 0)}</span><span>${eur.format(r.maisonAmt)}</span></div>
    <div><span class="mut">dont ${r.cg} jour${r.cg > 1 ? 's' : ''} de congé à la maison</span><span></span></div>
    <div><span>Voyages (forfait) : ${r.voyMeals} repas</span><span>${eur.format(r.vacAmt)}</span></div>
    <div><span>Déplacements : ${r.dpMeals} repas</span><span>${eur.format(r.dpAmt)}</span></div>
    <div class="tot"><span>Total repas</span><span>${eur.format(total)}</span></div></div>`;

  const miss = [];
  if (!s.cantine && r.cantN) miss.push('le prix de la cantine');
  if (!s.maison && r.maisonMeals) miss.push('le prix d’un repas à la maison');
  if (mealLines(i).some(l => !l.accountId)) miss.push('un compte pour chaque type de repas');
  $('mealWarn').textContent = miss.length ? 'À compléter dans Paramètres › Budget › Repas : ' + miss.join(' et ') + '. Sans compte, le montant n’est pas compté dans les dépenses.' : '';

  const mFrom = dKey(y, m, 1), mTo = dKey(y, m, n), mi = mealIndex();
  const mT = (p, k) => p[k] === 'soir' ? 'soir' : 'midi';
  const extTxt = p => `${fdm(p.from)} ${mT(p, 'startMeal')} → ${fdm(p.to)} ${mT(p, 'endMeal')} · ${periodMeals(p)} repas × ${eur.format(p.forfait || 0)}`;
  const vds = [...state.outs.map(p => ['out', p]), ...state.trips.map(p => ['trip', p])].filter(([, p]) => p.from <= mTo && p.to >= mFrom)
    .sort((a, b) => a[1].from.localeCompare(b[1].from));
  $('outList').innerHTML = vds.length ? '<div class="list">' + vds.map(([k, p]) => `<button class="row" type="button" data-k="${k}" data-id="${esc(p.id)}">
      <span class="dot ${k === 'out' ? 'voy' : 'dpc'}"></span><span class="t"><b>${esc(p.note || (k === 'out' ? 'Voyage' : 'Déplacement'))}</b>
      <span>${k === 'out' ? 'Voyage' : 'Déplacement'} · ${esc(extTxt(p))}</span></span><span class="chev"></span></button>`).join('') + '</div>'
    : '<p class="empty">Aucun voyage ni déplacement ce mois-ci. Leurs repas sont comptés au forfait, à la place de la cantine ou de la maison.</p>';
  $('outList').querySelectorAll('.row').forEach(b => b.onclick = () => { const k = b.dataset.k;
    editPeriod(k, null, (k === 'out' ? state.outs : state.trips).find(x => x.id === b.dataset.id)); });
  $('oldVac').hidden = !state.vacations.length;
  const vs = [...state.vacations].sort((a, b) => a.from.localeCompare(b.from));
  const fd = k => new Date(k + 'T12:00').toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: 'numeric'});
  $('vacList').innerHTML = vs.length ? '<div class="list">' + vs.map(v => `<button class="row" type="button" data-id="${esc(v.id)}">
      <span class="dot ${v.type === 'ext' ? 'voy' : 'epa'}"></span>
      <span class="t"><b>${esc(fd(v.from))} → ${esc(fd(v.to))}</b><span>${v.type === 'ext' ? 'À l’extérieur · ' + eur.format(v.forfait) + ' par repas' : 'À la maison'} · ${
        vacMeals(v) === 2 ? 'midi et soir' : vacMeals(v) === 0 ? 'aucun repas compté' : (v.lunch !== false ? 'midi seul' : 'soir seul')}</span></span>
      <span class="chev"></span></button>`).join('') + '</div>' : '<p class="empty">Aucune période de vacances.</p>';
  $('vacList').querySelectorAll('.row').forEach(b => b.onclick = () => editVac(b.dataset.id));

  const accName = id => (state.accounts.find(a => a.id === id) || {}).name || 'non choisi';
  const tt = s.tt.length ? [1, 2, 3, 4, 5].filter(d => s.tt.includes(d)).map(d => DOW[d]).join(', ') : 'aucun';
  $('mealSet').innerHTML = `<div class="calc">
    <div><span>Télétravail</span><span>${esc(tt)}</span></div>
    <div><span>Cantine (par repas)</span><span>${eur.format(s.cantine || 0)}</span></div>
    <div><span>Forfait maison (par repas)</span><span>${eur.format(s.maison || 0)}</span></div>
    <div><span>Forfait voyage (par repas)</span><span>${eur.format(s.vacances || 0)}</span></div>
    <div><span>Forfait déplacement (par repas)</span><span>${eur.format(s.deplacement || 0)}</span></div>
    <div><span>Couleurs voyage / déplacement</span><span><i class="sw voy"></i> <i class="sw dpc"></i></span></div>
    <div><span>Compte cantine</span><span>${esc(accName(s.cantineAccountId))}</span></div>
    <div><span>Compte maison</span><span>${esc(accName(s.maisonAccountId))}</span></div>
    <div><span>Compte des repas en voyage</span><span>${esc(accName(s.vacancesAccountId))}</span></div>
    <div><span>Compte déplacements</span><span>${esc(accName(s.deplacementAccountId))}</span></div></div>
    <div class="stack"><button class="btn sec" id="editMeal" type="button">Modifier</button></div>`;
  $('editMeal').onclick = editMealSettings;
}
// jour ouvré touché (hors congé, voyage, déplacement) : bascule sur site / télétravail, ou création d'un voyage / déplacement
function dayChoice(key) {
  const dd = new Date(key + 'T12:00'), y = dd.getFullYear(), m = dd.getMonth(), n = dd.getDate();
  const tt = baseStatus(y, m, n) === 'tt';
  openSheet(`<h3>${esc(fdm(key, {weekday: 'long', year: 'numeric'}))}</h3><div class="stack">
    <button class="btn sec choice" type="button" id="dcSw"><b>Passer ${tt ? 'sur site' : 'en télétravail'}</b><small>Ce jour est actuellement ${tt ? 'en télétravail' : 'sur site'}</small></button>
    <button class="btn sec choice" type="button" id="dcTrip"><b>Voyage ou déplacement</b><small>Repas comptés au forfait, à la place de la cantine ou de la maison</small></button>
    </div>`);
  $('dcTrip').onclick = () => editPeriod('trip', null, null, {from: key, to: key});
  $('dcSw').onclick = () => {
    const had = key in state.dayOverrides, prev = state.dayOverrides[key], next = tt ? 'site' : 'maison';
    if (next === defaultStatus(y, m, n)) delete state.dayOverrides[key]; else state.dayOverrides[key] = next;
    save(); closeSheet(); render();
    toast('Jour passé ' + (tt ? 'sur site.' : 'en télétravail.'), () => {
      if (had) state.dayOverrides[key] = prev; else delete state.dayOverrides[key];
      save(); render();
    });
  };
}
function toggleDay(y, m, d) {
  const key = dKey(y, m, d);
  if (vacationOn(key)) return toastFail('Action impossible : jour inclus dans une période de vacances.');
  const next = dayStatus(y, m, d) === 'site' ? 'maison' : 'site';
  if (next === defaultStatus(y, m, d)) delete state.dayOverrides[key]; else state.dayOverrides[key] = next;
  save(); render();
}
// sélecteur de couleur en pastilles (comme pour les types de congés), couleurs réelles
const PICK_COLORS = ['#d6457f', '#2f9e80', '#e8954a', '#5b8def', '#7a5ce0', '#3aa6b9', '#c9a227', '#e0675f', '#7cb342', '#b56cc9', '#a1887f', '#8d99a6'];
const colPick = (n, cur) => `<div class="swatches full" role="radiogroup">${PICK_COLORS.map(c => `<label style="--c:${c}" aria-label="${c}"><input type="radio" name="${n}" value="${c}" ${cur === c ? 'checked' : ''}></label>`).join('')}
  <label class="other" title="Autre couleur"><input type="radio" name="${n}" value="custom" ${!PICK_COLORS.includes(cur) ? 'checked' : ''}><input type="color" id="${n}Custom" value="${cur}" aria-label="Autre couleur"></label></div>`;
const colPickWire = n => { $(n + 'Custom').oninput = () => { $('sheet').querySelector(`input[name=${n}][value=custom]`).checked = true; }; };
const colPickSet = (n, c) => { const r = $('sheet').querySelector(`input[name=${n}][value="${c}"]`); if (r) r.checked = true; else { $(n + 'Custom').value = c; $('sheet').querySelector(`input[name=${n}][value=custom]`).checked = true; } };
const colPickVal = n => { const r = $('sheet').querySelector(`input[name=${n}]:checked`); return !r || r.value === 'custom' ? $(n + 'Custom').value : r.value; };
function editMealSettings() {
  const s = state.settings, deps = byRole('depenses');
  const fa = v => v ? String(v).replace('.', ',') : '';
  const sel = (id, cur) => `<select id="${id}"><option value="">Choisir…</option>${deps.map(a => `<option value="${esc(a.id)}" ${cur === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
  openSheet(`<h3>Repas et télétravail</h3><form id="mealForm" novalidate>
    <label class="f">Jours de télétravail</label>
    <div class="chips">${[1, 2, 3, 4, 5].map(d => `<label><input type="checkbox" value="${d}" ${s.tt.includes(d) ? 'checked' : ''}>${DOW[d]}</label>`).join('')}</div>
    <label class="f" for="sCan">Prix d’un repas à la cantine</label><div class="suffix"><input inputmode="decimal" id="sCan" value="${fa(s.cantine)}" placeholder="0"></div>
    <label class="f" for="sMai">Forfait par repas à la maison</label><div class="suffix"><input inputmode="decimal" id="sMai" value="${fa(s.maison)}" placeholder="4"></div>
    <div class="two"><div><label class="f" for="sVac">Voyage</label><div class="suffix"><input inputmode="decimal" id="sVac" value="${fa(s.vacances)}" placeholder="12"></div></div>
      <div><label class="f" for="sDep">Déplacement</label><div class="suffix"><input inputmode="decimal" id="sDep" value="${fa(s.deplacement)}" placeholder="0"></div></div></div>
    <p class="hint">Forfaits par repas proposés par défaut pour chaque nouvelle période ; 0 si les repas en déplacement sont remboursés.</p>
    <label class="f">Couleur des voyages</label>${colPick('cv', s.voyColor || '#d6457f')}
    <label class="f">Couleur des déplacements</label>${colPick('cd', s.dpColor || '#2f9e80')}
    <button class="linkbtn" id="sColRst" type="button">Couleurs d’origine</button>
    <label class="f" for="sAc1">Compte de la cantine</label>${sel('sAc1', s.cantineAccountId)}
    <label class="f" for="sAc2">Compte des repas à la maison</label>${sel('sAc2', s.maisonAccountId)}
    <label class="f" for="sAc3">Compte des repas en voyage</label>${sel('sAc3', s.vacancesAccountId)}
    <label class="f" for="sAc4">Compte des repas en déplacement</label>${sel('sAc4', s.deplacementAccountId)}
    <p class="err" id="sErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button></div></form>`);
  colPickWire('cv'); colPickWire('cd');
  $('sColRst').onclick = () => { colPickSet('cv', '#d6457f'); colPickSet('cd', '#2f9e80'); };
  $('mealForm').onsubmit = ev => {
    ev.preventDefault();
    const c = parseAmount($('sCan').value), mm = parseAmount($('sMai').value), v = parseAmount($('sVac').value), dp = parseAmount($('sDep').value);
    if ([c, mm, v, dp].some(Number.isNaN)) return void ($('sErr').textContent = 'Un montant est invalide (ex. : 4 ou 5,20).');
    Object.assign(s, {tt: [...$('sheet').querySelectorAll('.chips input:checked')].map(x => Number(x.value)), cantine: c, maison: mm, vacances: v, deplacement: dp || 0,
      cantineAccountId: $('sAc1').value || null, maisonAccountId: $('sAc2').value || null, vacancesAccountId: $('sAc3').value || null,
      deplacementAccountId: $('sAc4').value || null, voyColor: colPickVal('cv'), dpColor: colPickVal('cd')});
    save(); closeSheet(); render(); toast('Paramètres enregistrés.');
  };
}
function editVac(id) {
  const v = id ? state.vacations.find(x => x.id === id) : null, s = state.settings;
  const type = v ? v.type : 'maison';
  openSheet(`<h3>${v ? 'Modifier les vacances' : 'Nouvelles vacances'}</h3><form id="vacForm" novalidate>
    <div class="two"><div><label class="f" for="vFrom">Du</label><input type="date" id="vFrom" value="${esc(v ? v.from : '')}"></div>
    <div><label class="f" for="vTo">Au (inclus)</label><input type="date" id="vTo" value="${esc(v ? v.to : '')}"></div></div>
    <label class="f">Lieu</label>
    <div class="seg two" role="radiogroup">
      <label><input type="radio" name="vt" value="maison" ${type === 'maison' ? 'checked' : ''}>À la maison</label>
      <label><input type="radio" name="vt" value="ext" ${type === 'ext' ? 'checked' : ''}>À l’extérieur</label></div>
    <label class="f">Repas à compter</label>
    <div class="chips c2">
      <label><input type="checkbox" id="vL" ${!v || v.lunch !== false ? 'checked' : ''}>Midi</label>
      <label><input type="checkbox" id="vD" ${!v || v.dinner !== false ? 'checked' : ''}>Soir</label></div>
    <p class="hint">Décochez un repas déjà payé (demi-pension, pension complète) ou offert.</p>
    <div id="vfWrap"><label class="f" for="vF">Forfait par repas</label>
      <div class="suffix"><input inputmode="decimal" id="vF" value="${String(v && v.type === 'ext' ? v.forfait : s.vacances).replace('.', ',')}"></div>
      <p class="hint">Appliqué chaque jour de la période, week-ends compris.</p></div>
    <p class="err" id="vErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${v ? '<button class="btn danger" type="button" id="vDel">Supprimer</button>' : ''}
    </div></form>`);
  const sync = () => { $('vfWrap').hidden = $('sheet').querySelector('input[name=vt]:checked').value !== 'ext'; };
  $('sheet').querySelectorAll('input[name=vt]').forEach(x => x.onchange = sync); sync();
  $('vacForm').onsubmit = ev => {
    ev.preventDefault();
    const err = msg => void ($('vErr').textContent = msg);
    const from = $('vFrom').value, to = $('vTo').value, t = $('sheet').querySelector('input[name=vt]:checked').value;
    if (!from || !to) return err('Indiquez les deux dates.');
    if (to < from) return err('La date de fin est avant la date de début.');
    if (state.vacations.some(x => x.id !== id && x.from <= to && from <= x.to)) return err('Ces dates chevauchent une autre période de vacances.');
    const f = t === 'ext' ? parseAmount($('vF').value) : 0;
    if (Number.isNaN(f)) return err('Forfait invalide.');
    const data = {from, to, type: t, forfait: f, lunch: $('vL').checked, dinner: $('vD').checked};
    if (v) Object.assign(v, data); else state.vacations.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(v ? 'Vacances modifiées.' : 'Vacances ajoutées.');
  };
  if (v) $('vDel').onclick = () => {
    const idx = state.vacations.indexOf(v);
    state.vacations.splice(idx, 1); save(); closeSheet(); render();
    toast('Vacances supprimées.', () => { state.vacations.splice(idx, 0, v); save(); render(); });
  };
}
/* ---------- repas pendant un congé, déplacements ---------- */
function editPeriod(kind, l, p, pre, day) {     // kind : 'out' (voyage) ou 'trip' (déplacement) ; pre : dates proposées ; day : jour touché
  const s = state.settings, fa = v => String(v || 0).replace('.', ',');
  const seg = (name, cur, a, b) => `<div class="seg two" role="radiogroup">
      <label><input type="radio" name="${name}" value="${a[0]}" ${cur !== b[0] ? 'checked' : ''}>${a[1]}</label>
      <label><input type="radio" name="${name}" value="${b[0]}" ${cur === b[0] ? 'checked' : ''}>${b[1]}</label></div>`;
  // jour ouvré touché, hors congé : réglage sur site / télétravail, appliqué tout de suite
  const dd = day ? new Date(day + 'T12:00') : null, wk = day && isWorkDay(day) && !leaveDay(day);
  const curDay = wk ? baseStatus(dd.getFullYear(), dd.getMonth(), dd.getDate()) : '';
  openSheet(`<h3>${p ? 'Modifier' : day ? esc(fdm(day, {weekday: 'long', year: 'numeric'})) : 'Nouveau voyage ou déplacement'}</h3>
    ${wk ? `<label class="f mt1">Ce jour-là</label>${seg('pdW', curDay === 'tt' ? 'tt' : 'site', ['site', 'Sur site'], ['tt', 'Télétravail'])}
      <h3 class="sub">${p ? (kind === 'out' ? 'Voyage' : 'Déplacement') : 'Voyage ou déplacement'}</h3>` : ''}
    <form id="pdForm" novalidate>
    <label class="f">Type</label>${seg('pdK', kind, ['out', 'Voyage'], ['trip', 'Déplacement'])}
    <label class="f" for="pdNote">Nom (facultatif)</label><input type="text" id="pdNote" maxlength="40" value="${esc(p ? p.note || '' : '')}">
    <div class="two"><div><label class="f" for="pdFrom">Départ le</label><input type="date" id="pdFrom" value="${esc(p ? p.from : pre ? pre.from : localToday())}"></div>
      <div><label class="f" for="pdTo">Retour le</label><input type="date" id="pdTo" value="${esc(p ? p.to : pre ? pre.to : localToday())}"></div></div>
    <label class="f">Premier repas compris, le jour du départ</label>${seg('pdS', p && p.startMeal, ['midi', 'Midi'], ['soir', 'Soir'])}
    <label class="f">Dernier repas compris, le jour du retour</label>${seg('pdE', p ? p.endMeal : 'soir', ['midi', 'Midi'], ['soir', 'Soir'])}
    <p class="note" id="pdSum"></p>
    <label class="f" for="pdF">Forfait par repas</label><div class="suffix"><input inputmode="decimal" id="pdF" value="${fa(p ? p.forfait : kind === 'out' ? s.vacances : s.deplacement)}"></div>
    <p class="hint" id="pdHint"></p>
    <p class="err" id="pdErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${p ? '<button class="btn danger" type="button" id="pdDel">Supprimer</button>' : ''}
    </div></form>`);
  if (wk) $('sheet').querySelectorAll('input[name=pdW]').forEach(r => r.onchange = () => {
    const def = defaultStatus(dd.getFullYear(), dd.getMonth(), dd.getDate()), next = r.value === 'tt' ? 'maison' : 'site';
    if (next === def) delete state.dayOverrides[day]; else state.dayOverrides[day] = next;
    save(); render(); toast(r.value === 'tt' ? 'Jour enregistré en télétravail.' : 'Jour enregistré sur site.');
  });
  const K = () => $('sheet').querySelector('input[name=pdK]:checked').value;
  let lastK = kind;
  const val = () => ({from: $('pdFrom').value, to: $('pdTo').value,
    startMeal: $('sheet').querySelector('input[name=pdS]:checked').value, endMeal: $('sheet').querySelector('input[name=pdE]:checked').value});
  const sync = () => {
    const k = K();
    if (k !== lastK && !p) { $('pdF').value = fa(k === 'out' ? s.vacances : s.deplacement); }   // forfait par défaut du type choisi
    lastK = k;
    $('pdNote').placeholder = k === 'out' ? 'Ex. : Week-end en famille' : 'Ex. : Formation';
    $('pdHint').textContent = (k === 'out' ? 'Tous les repas entre le premier et le dernier sont comptés au forfait voyage, à la place de la cantine ou de la maison, quels que soient les jours.'
      : 'Tous les repas entre le premier et le dernier sont comptés au forfait déplacement, jours travaillés ou non. Mettez 0 si les repas sont remboursés en note de frais.') + ' Un voyage et un déplacement ne peuvent pas se chevaucher.';
    const v = val(); $('pdSum').textContent = v.from && v.to && v.from <= v.to ? (() => { const n = periodMeals(v);
      return n ? `${n} repas au forfait, du ${v.startMeal} du ${fdm(v.from)} au ${v.endMeal} du ${fdm(v.to)}`.replace(/\.?$/, '.') : 'Aucun repas compris.'; })() : '';
  };
  $('pdForm').addEventListener('change', sync); sync();
  const home = p ? (state.outs.includes(p) ? state.outs : state.trips) : null;
  $('pdForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('pdErr').textContent = m), v = val(), k = K(), isOut = k === 'out';
    const f = $('pdF').value.trim() === '' ? 0 : parseAmount($('pdF').value);
    if (!v.from || !v.to) return err('Indiquez les deux dates.');
    if (v.to < v.from) return err('Le retour est avant le départ.');
    if (!periodMeals(v)) return err('Aucun repas compris : le départ le soir et le retour le midi du même jour ne laissent aucun repas.');
    if (Number.isNaN(f) || f < 0) return err('Forfait invalide.');
    // aucun repas en commun avec un autre voyage ou déplacement
    const clash = x => { if (x === p || x.from > v.to || v.from > x.to) return false;
      for (let d = v.from > x.from ? v.from : x.from; d <= (v.to < x.to ? v.to : x.to); d = addDays(d, 1))
        if ((inSlot(v, d, 'L') && inSlot(x, d, 'L')) || (inSlot(v, d, 'D') && inSlot(x, d, 'D'))) return true;
      return false; };
    if (state.trips.some(clash)) return err(isOut ? 'Un déplacement couvre déjà certains de ces repas : un voyage et un déplacement ne peuvent pas se chevaucher.' : 'Ces repas chevauchent un autre déplacement.');
    if (state.outs.some(clash)) return err(isOut ? 'Ces repas chevauchent un autre voyage.' : 'Un voyage couvre déjà certains de ces repas : un voyage et un déplacement ne peuvent pas se chevaucher.');
    const data = Object.assign(v, {forfait: f, note: $('pdNote').value.trim()}), list = isOut ? state.outs : state.trips;
    if (p) { Object.assign(p, data); if (home !== list) { home.splice(home.indexOf(p), 1); list.push(p); } }   // changement de type
    else list.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(isOut ? (p ? 'Voyage modifié.' : 'Voyage ajouté.') : (p ? 'Déplacement modifié.' : 'Déplacement ajouté.'));
  };
  if (p) $('pdDel').onclick = () => {
    const idx = home.indexOf(p); home.splice(idx, 1); save(); closeSheet(); render();
    toast(home === state.outs ? 'Voyage supprimé.' : 'Déplacement supprimé.', () => { home.splice(idx, 0, p); save(); render(); });
  };
}
$('addOut').onclick = () => { const k = dKey(Math.floor(viewMonth / 12), viewMonth % 12, 1); editPeriod('out', null, null, {from: k, to: k}); };
