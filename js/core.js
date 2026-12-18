const KEY = 'mes-finances.v1';
const eur = new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR'});
const ROLES = {
  tampon:   {label: 'Tampon',   cls: 'tam', desc: 'Reçoit le salaire ; source des virements du mois.'},
  depenses: {label: 'Dépenses', cls: 'dep', desc: 'Reçoit chaque mois un virement de budget.'},
  epargne:  {label: 'Épargne',  cls: 'epa', desc: 'Reçoit l’épargne et les provisions ; paie les provisions mises en dépense.'}
};
const VIEWS = {
  seance: ['Bilan', 'Bilan et virements de fin de mois'], depenses: ['Dépenses', 'Prélèvements et provisions'],
  calendrier: ['Planning', 'Jours travaillés, repas et congés'],
  revenus: ['Revenus', 'Salaire et dons'], reglages: ['Paramètres', 'Budget, congés et données']
};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const empty = () => ({app: 'mes-finances', version: 1, accounts: [], categories: [], expenses: [], provisions: [], vacations: [], dayOverrides: {}, income: {default: null, monthly: {}, others: [], extras: []}, tariffs: [], settings: defSettings(), sessions: [], meta: {lastExport: null},
  leaveTypes: [], leaves: [], leaveRules: [], leaveCfg: defLeaveCfg(), trips: [], outs: []});
// Catégorie obligatoire, utilisée automatiquement pour les repas (et disponible pour toute dépense)
const FOOD_CAT = 'Alimentation et entretien';
function ensureFoodCat(st) {
  if (!Array.isArray(st.categories)) st.categories = [];
  if (st.categories.some(c => c.fixed === 'food')) return;
  const same = st.categories.find(c => (c.name || '').toLowerCase() === FOOD_CAT.toLowerCase());
  if (same) same.fixed = 'food';
  else st.categories.push({id: 'cat-food', name: FOOD_CAT, color: '#7cb342', fixed: 'food'});
}
const foodCatId = () => (state.categories.find(c => c.fixed === 'food') || {}).id;
function defLeaveCfg() { return {cascade: [], fallback: null, halfLunch: 'maison', basis: 'absence'}; }
let lvCache = null, mealIdx = null;                // calcul des soldes de congés, refait après chaque modification
function defSettings() { return {voyColor: '#d6457f', dpColor: '#2f9e80', backupDays: 7, backupAfterBilan: true, theme: 'system', salaryAccountId: null, tt: [], cantine: 0, maison: 0, vacances: 0, deplacement: 0, cantineAccountId: null, maisonAccountId: null, vacancesAccountId: null, deplacementAccountId: null}; }

const mIdx = ym => { const [y, m] = ym.split('-').map(Number); return y * 12 + m - 1; };
const mStr = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');
const mLabel = (i, short) => { const s = new Date(Math.floor(i / 12), i % 12, 1).toLocaleDateString('fr-FR', {month: short ? 'short' : 'long', year: 'numeric'}); return s.charAt(0).toUpperCase() + s.slice(1); };
const nowIdx = (() => { const d = new Date(); return d.getFullYear() * 12 + d.getMonth(); })();
let storageOk = true;
let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const d = JSON.parse(raw); if (d && Array.isArray(d.accounts)) return normalize(d); }
  } catch (e) { storageOk = false; }
  const e = empty(); ensureFoodCat(e); return e;
}
function normalize(d) {
  const s = Object.assign(empty(), d);
  s.meta = Object.assign({lastExport: null}, d.meta || {});
  s.settings = Object.assign(defSettings(), d.settings || {});
  s.leaveCfg = Object.assign(defLeaveCfg(), d.leaveCfg || {});
  if (!Array.isArray(s.leaveCfg.cascade)) s.leaveCfg.cascade = [];
  ['leaveTypes', 'leaves', 'leaveRules', 'trips', 'outs'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  // voyages (state.outs) : objets indépendants des congés ; premier repas (midi/soir) le premier jour, dernier repas le dernier jour
  s.leaves.forEach(l => { (l.ext || []).forEach(p => s.outs.push(Object.assign({note: ''}, p))); delete l.ext; });
  [...s.outs, ...s.trips].forEach(p => { if (!p.id) p.id = uid(); if (!p.startMeal) p.startMeal = p.lunch === false ? 'soir' : 'midi';
    if (!p.endMeal) p.endMeal = p.dinner === false ? 'midi' : 'soir'; delete p.lunch; delete p.dinner; });
  ensureFoodCat(s);
  s.leaveRules.forEach(r => { if (r.kind === 'expire' && r.periodic === undefined && r.date) {   // ancien format : dates complètes
    const c = r.close || r.date; Object.assign(r, {periodic: true, closeMD: c.slice(5), dateMD: r.date.slice(5), fromY: +r.date.slice(0, 4), toY: r.to ? +r.to.slice(0, 4) : null});
    delete r.close; delete r.date; delete r.to; } });
  s.leaveRules.forEach(r => { if ((r.kind === 'annuel' || r.kind === 'transfert') && r.date && !r.dateMD) {
    r.dateMD = r.date.slice(5); r.fromY = +r.date.slice(0, 4);
    r.toY = r.to ? +r.to.slice(0, 4) - (r.date.slice(5, 7) > r.to.slice(5, 7) ? 1 : 0) : null;
    delete r.date; delete r.to; } });
  const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const nextMD = md => iso(new Date(2001, +md.slice(0, 2) - 1, +md.slice(3) + 1)).slice(5);
  s.leaveRules.forEach(r => { if (r.kind !== 'expire') return;       // ajout du début de période : le lendemain de la fin, un an plus tôt
    if (r.periodic !== false && r.closeMD && !r.startMD) r.startMD = nextMD(r.closeMD);
    if (r.periodic === false && r.close && !r.start) { const d = new Date(r.close + 'T12:00'); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() + 1);
      r.start = iso(d); } });
  if (!s.dayOverrides || typeof s.dayOverrides !== 'object') s.dayOverrides = {};
  s.income = Object.assign({default: null, monthly: {}, others: []}, d.income || {});
  // salaires supplémentaires d'un même mois (primes), en plus du salaire principal
  if (!Array.isArray(s.income.extras)) s.income.extras = [];
  s.meta.incExtras1 = true;
  if (!s.meta.peageShift1) {       // péages : clé = mois du prélèvement (avant : mois d'utilisation)
    (s.expenses || []).forEach(e => { if (e.calc === 'peage' && e.usage) {
      const u = {}; Object.keys(e.usage).forEach(k => { u[mStr(mIdx(k) + 1)] = e.usage[k]; }); e.usage = u; } });
    s.meta.peageShift1 = true;
  }
  if (!s.meta.peageSingle1) {      // un péage = un mois de prélèvement
    const out = [];
    (s.expenses || []).forEach(e => {
      if (e.calc !== 'peage') { out.push(e); return; }
      const fee = k => { let v = 2.2; (e.fees || []).forEach(f => { if (mIdx(f.from) <= mIdx(k)) v = f.amount; }); return v; };
      const ks = Object.keys(e.usage || {}).sort();
      const base = {name: e.name, calc: 'peage', categoryId: e.categoryId, accountId: e.accountId, freq: 'P', end: null};
      if (!ks.length) { out.push(Object.assign({}, base, {id: e.id, start: mStr(Math.max(mIdx(e.start), nowIdx + 1)), amounts: [{from: e.start, amount: 0}], use: null, fee: fee(mStr(nowIdx + 1)), keep: true})); return; }
      ks.forEach((k, n) => out.push(Object.assign({}, base, {id: n === ks.length - 1 ? e.id : e.id + '-' + k, start: k, amounts: [{from: k, amount: 0}],
        use: e.usage[k], fee: fee(k), keep: n === ks.length - 1})));
    });
    s.expenses = out; s.meta.peageSingle1 = true;
  }
  if (!s.meta.catRename1) {        // renommage unique des catégories de base
    [['Énergie', 'Énergie et eau'], ['Assurances', 'Assurances et banque']].forEach(([a, b]) => {
      const c = (s.categories || []).find(x => x.name === a);
      if (c && !(s.categories || []).some(x => x.name.toLowerCase() === b.toLowerCase())) c.name = b;
    });
    s.meta.catRename1 = true;
  }
  if (!s.meta.simEmp1 && s.income) {       // simulateur de paie : retenues propres à l'employeur regroupées en une liste
    const p = s.income.sim || {}, out = Array.isArray(s.income.simPrev) ? s.income.simPrev.map(x => ({id: x.id, kind: 'prevoyance', label: x.label || '', base: x.base || 'brut', sal: x.sal || '', emp: x.emp || ''})) : [];
    const add = (kind, label, base, sal, emp) => { const z = v => Number(String(v || 0).replace(',', '.')); if (z(sal) || z(emp)) out.push({id: uid(), kind, label, base, sal: sal || '', emp: emp || ''}); };
    add('autre', 'Autres cotisations', 'brut', p.oth); add('autre', 'Retenues fixes', 'fixe', p.fix); add('sante', 'Mutuelle', 'fixe', '', p.mut); add('prevoyance', 'Prévoyance', 'fixe', '', p.prev);
    if (s.income.sim || s.income.simPrev) s.income.simEmp = out;
    ['oth', 'fix', 'mut', 'prev'].forEach(k => delete p[k]); delete s.income.simPrev;
    s.meta.simEmp1 = true;
  }
  if (!s.meta.lvBasis1) {          // chaque congé standard garde sa propre base de répartition (le réglage par défaut ne vaut que pour les nouveaux)
    const b = s.leaveCfg.basis === 'debit' ? 'debit' : 'absence';
    s.leaves.forEach(l => { if (l.typeId === 'std' && l.basis !== 'absence' && l.basis !== 'debit') l.basis = b; });
    s.meta.lvBasis1 = true;
  }
  if (!s.meta.simRet1) {          // simulateur de paie : retraite complémentaire et CEG regroupés sur un seul taux
    const q = s.income && s.income.simParams, z = v => Number(String(v || 0).replace(',', '.')), f = n => String(Math.round(n * 100) / 100).replace('.', ',');
    if (q) [['a1', 'c1'], ['a2', 'c2']].forEach(([k, e]) => { if (q[e] !== undefined) { q[k] = f(z(q[k]) + z(q[e])); delete q[e]; } });
    s.meta.simRet1 = true;
  }
  const seenCalc = {};             // chaque type associé à une seule catégorie ; une catégorie peut en avoir plusieurs
  (s.categories || []).forEach((c, n) => { delete c.tariffId; delete c.fee; delete c.ppl;
    const oldPal = ['#3a6ff7', '#1f9d6b', '#e8731a', '#d6336c', '#7950f2', '#0c8599', '#b8860b', '#e03131', '#2f9e44', '#868e96', '#ae3ec9', '#1c7ed6'], newPal = ['#5b8def', '#3fa37a', '#e8954a', '#e06c8f', '#7a5ce0', '#3aa6b9', '#c9a227', '#e0675f', '#7cb342', '#8d99a6', '#b56cc9', '#4a90c2', '#d98ab8', '#a1887f', '#5fb3a1'];
    if (oldPal.includes(c.color)) c.color = newPal[oldPal.indexOf(c.color)];
    if (!/^#[0-9a-f]{6}$/i.test(c.color || '')) c.color = newPal[n % 15];
    const l = Array.isArray(c.calcs) ? c.calcs : (c.calc && c.calc !== 'fixe' ? [c.calc] : []); delete c.calc;
    c.calcs = l.filter(k => !seenCalc[k] && (seenCalc[k] = 1)); });
  if (Array.isArray(s.income.salary)) {      // ancien format : valeurs successives
    const l = [...s.income.salary].sort((a, b) => a.from.localeCompare(b.from));
    if (l.length && !s.income.default) {
      s.income.default = Object.assign({}, l[l.length - 1]);
      for (let k = 0; k < l.length - 1; k++)
        for (let m = mIdx(l[k].from); m < mIdx(l[k + 1].from) && m <= nowIdx; m++)
          if (!s.income.monthly[mStr(m)]) s.income.monthly[mStr(m)] = {net: l[k].net, imposable: l[k].imposable, rate: l[k].rate};
    }
    delete s.income.salary;
  }
  delete s.exportedAt;
  return s;
}
const HKEY = 'mes-finances.history', HMAX = 14;
function snapshotDaily(raw) {          // raw : les données telles qu'enregistrées avant cette ouverture ou cette modification
  if (!storageOk || !raw) return;
  try {
    const h = JSON.parse(localStorage.getItem(HKEY) || '[]'), n = new Date(), day = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
    if (h.length && h[h.length - 1].day === day) return;
    const d = JSON.parse(raw); if (!d || !Array.isArray(d.accounts) || (!d.accounts.length && !(d.expenses || []).length)) return;
    h.push({day, at: n.toISOString(), data: raw});
    while (h.length > HMAX) h.shift();
    for (;;) { try { localStorage.setItem(HKEY, JSON.stringify(h)); break; } catch (e) { if (h.length <= 1) break; h.shift(); } }   // stockage plein : on retire les plus anciennes
  } catch (e) { /* historique facultatif */ }
}
function save() {
  lvCache = null; mealIdx = null;
  try { snapshotDaily(localStorage.getItem(KEY)); } catch (e) {}
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
  catch (e) { storageOk = false; }
  renderBanner();
}
function parseAmount(v) {
  const s = String(v ?? '').replace(/[\s €]/g, '').replace(',', '.');
  if (s === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? r2(n) : NaN;
}
function usages(id) {
  const u = [];
  (state.expenses || []).forEach(e => { if (e.accountId === id) u.push('la dépense « ' + e.name + ' »'); });
  (state.provisions || []).forEach(p => { if (p.payAccountId === id) u.push('la provision « ' + p.name + ' »'); });
  const s = state.settings || {};
  if (['cantineAccountId', 'maisonAccountId', 'vacancesAccountId'].some(k => s[k] === id)) u.push('les paramètres des repas');
  return u;
}
const byRole = r => state.accounts.filter(a => a.role === r);

/* ---------- rendu ---------- */
function renderBanner() {
  if (!storageOk) { $('banner').innerHTML = '<div class="banner">Ce navigateur n’enregistre pas les données : elles seront perdues à la fermeture. Pensez à sauvegarder.</div>'; return; }
  const n = Number(state.settings.backupDays) || 0, last = state.meta.lastExport, snooze = state.meta.backupSnooze;
  const days = last ? Math.floor((Date.now() - new Date(last)) / 864e5) : null;
  const due = n > 0 && state.accounts.length && (days === null || days >= n) && !(snooze && new Date(snooze) > new Date());
  $('banner').innerHTML = due ? `<div class="banner soft" role="note"><span>${days === null ? 'Aucune sauvegarde dans iCloud pour l’instant.' : `Dernière sauvegarde il y a ${days} jours.`}</span>
    <button class="btn" type="button" id="bkNow">Sauvegarder</button><button class="btn sec" type="button" id="bkLater">Plus tard</button></div>` : '';
  if (!due) return;
  $('bkNow').onclick = () => doExport();
  $('bkLater').onclick = () => { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(4, 0, 0, 0); state.meta.backupSnooze = t.toISOString(); save(); renderBanner(); };
}
function node(a, cls, sub) {
  return a ? `<div class="node ${cls}">${esc(a.name)}<small>${sub}</small></div>`
           : `<div class="node ${cls} miss">${cls === 'tam' ? 'Compte tampon' : 'Compte épargne'}<small>à créer</small></div>`;
}
function renderFlow() {
  const t = byRole('tampon')[0], e = byRole('epargne')[0], deps = byRole('depenses');
  const depHtml = deps.length
    ? deps.map(a => `<div class="node dep">${esc(a.name)}<small>Budget du mois</small></div>`).join('')
    : '<div class="node dep miss">Comptes de dépenses<small>à créer</small></div>';
  $('flow').innerHTML = `<div class="flow">
    <div class="node sal">Salaire<small>fin du mois</small></div><i class="arr"></i>
    ${node(t, 'tam', t ? 'Tampon conservé : ' + eur.format(t.buffer || 0) : '')}<i class="arr"></i>
    <div class="dests">${depHtml}${node(e, 'epa', 'Épargne et provisions')}</div></div>`;
}
function renderAccounts() {
  if (!state.accounts.length) {
    $('accounts').innerHTML = `<div class="card"><p class="m0">Aucun compte pour l’instant.</p>
      <p class="hint">Créez les trois comptes de base (tampon avec 300 € conservés, épargne, compte courant), puis ajustez-les.</p>
      <div class="stack"><button class="btn sec" id="seedBtn" type="button">Créer les comptes de base</button></div></div>`;
    $('seedBtn').onclick = () => {
      state.accounts = [
        {id: uid(), name: 'Compte tampon', role: 'tampon', buffer: 300},
        {id: uid(), name: 'Épargne', role: 'epargne', buffer: 0},
        {id: uid(), name: 'Compte courant', role: 'depenses', buffer: 0}
      ];
      save(); render(); toast('3 comptes créés.');
    };
    return;
  }
  const order = ['tampon', 'depenses', 'epargne'];
  const sorted = [...state.accounts].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  $('accounts').innerHTML = '<div class="list">' + sorted.map(a => `
    <button class="row" type="button" data-id="${esc(a.id)}">
      <span class="dot ${ROLES[a.role].cls}"></span>
      <span class="t"><b>${esc(a.name)}</b><span>${ROLES[a.role].label}</span></span>
      <span class="v">${a.role === 'epargne' ? '' : (a.buffer ? 'Tampon ' + eur.format(a.buffer) : 'Sans tampon')}</span>
      <span class="chev"></span></button>`).join('') + '</div>';
  $('accounts').querySelectorAll('.row').forEach(b => b.onclick = () => editAccount(b.dataset.id));
}
function renderSnaps() {
  let h = []; try { h = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) {}
  $('snapList').innerHTML = h.length ? '<div class="list">' + h.slice().reverse().map((x, i) => {
    let sum = ''; try { const d = JSON.parse(x.data); const c = (n, w) => n ? n + ' ' + w + (n > 1 ? 's' : '') : '';
      sum = [c(d.accounts.length, 'compte'), c((d.expenses || []).length, 'dépense'), c((d.sessions || []).length, 'bilan'), c((d.leaves || []).length, 'congé')].filter(Boolean).join(' · '); } catch (e) { sum = 'Copie illisible'; }
    const when = new Date(x.day + 'T12:00').toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
    return `<button class="row" type="button" data-day="${esc(x.day)}"><span class="t"><b>${esc(when.charAt(0).toUpperCase() + when.slice(1))}</b><span>${esc(sum)}</span></span><span class="v act">Restaurer</span></button>`;
  }).join('') + '</div>' : '<p class="empty m0">La première copie sera faite demain, à la première utilisation de l’application.</p>';
  $('snapList').querySelectorAll('[data-day]').forEach(b => b.onclick = () => {
    const x = h.find(y => y.day === b.dataset.day); if (!x) return;
    const when = new Date(x.day + 'T12:00').toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
    confirmSheet('Revenir à la version du ' + when + ' ?', 'Vos données reviennent à leur état au début de cette journée. Vous pourrez annuler juste après.', 'Restaurer', () => {
      let d; try { d = JSON.parse(x.data); } catch (e) { return toastFail('Échec : copie illisible.'); }
      const prev = state; state = normalize(d); save(); render();
      toast('Version du ' + when + ' restaurée.', () => { state = prev; save(); render(); });
    });
  });
  $('bkDays').value = String([0, 3, 7, 14, 30].includes(Number(state.settings.backupDays)) ? Number(state.settings.backupDays) : 7);
  $('bkBilan').checked = state.settings.backupAfterBilan !== false;
}
$('bkDays').onchange = () => { state.settings.backupDays = Number($('bkDays').value); delete state.meta.backupSnooze; save(); renderBanner(); toast(Number($('bkDays').value) ? 'Rappel de sauvegarde enregistré.' : 'Rappel de sauvegarde désactivé.'); };
$('bkBilan').onchange = () => { state.settings.backupAfterBilan = $('bkBilan').checked; save(); };
function renderBackup() {
  renderSnaps();
  const d = state.meta.lastExport;
  if (!d) { $('lastExport').innerHTML = '<b>Aucune sauvegarde</b> pour l’instant.'; return; }
  const days = Math.floor((Date.now() - new Date(d)) / 864e5);
  const when = new Date(d).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
  $('lastExport').innerHTML = `Dernière sauvegarde : <b>${esc(when)}</b>` +
    (days > 31 ? ` <span class="neg">(il y a ${days} jours)</span>` : '');
}
function render() {
  applyTheme(); renderBanner(); renderSetMode(); renderSalSet(); renderAccounts(); renderCats(); renderTars(); renderBackup(); renderExpenses(); renderDays(); renderProvisions(); renderIncome(); renderSeance();
}
