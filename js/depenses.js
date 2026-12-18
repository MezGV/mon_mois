/* ---------- mois ---------- */
let viewMonth = nowIdx + 1;
const FREQ = {M: ['Mensuelle', 1], T: ['Trimestrielle', 3], A: ['Annuelle', 12], P: ['Ponctuelle', 0]};

/* ---------- logique des dépenses ---------- */
function occurs(e, i) {
  if (isPeage(e)) return i === mIdx(e.start) || peageKept(e, i);
  const s = mIdx(e.start);
  if (i < s) return false;
  if (e.freq === 'P') return i === s;
  if (e.end && i > mIdx(e.end)) return false;
  return (i - s) % FREQ[e.freq][1] === 0;
}
const calcOf = e => e.calc || 'fixe';
function amountRowAt(e, i) { let r = e.amounts[0]; for (const a of e.amounts) if (mIdx(a.from) <= i) r = a; return r; }
const eur3 = new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 3});
const parse3 = v => { const n = parseAmount(String(v ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.') === '' ? '' : String(Number(String(v).replace(/[\s\u00a0€]/g, '').replace(',', '.')) * 1000)); return Number.isNaN(n) ? NaN : Math.round(n) / 1000; };
const litresTxt = r => r && r.litres !== undefined && r.litres !== null ? `${String(r.litres).replace('.', ',')} L × ${eur3.format(r.ppl)}` : '';
function isPaused(e, i) {          // tickets / péage : périodes à 0 €
  let p = false; (e.pauses || []).forEach(x => { if (mIdx(x.from) <= i) p = x.paused; }); return p;
}
function ticketPrice(e) {
  const t = e.tariffId && state.tariffs.find(x => x.id === e.tariffId);
  return t ? t.price : (e.price || 0);
}
const ticketQty = (e, i) => e.qty && e.qty[mStr(i)] !== undefined ? e.qty[mStr(i)] : null;     // null = non saisi
const isPeage = e => calcOf(e) === 'peage';
function feeAt(e, i) { if (isPeage(e)) return e.fee || 0; let v = 0; (e.fees || []).forEach(f => { if (mIdx(f.from) <= i) v = f.amount; }); return v; }
function peageNextStart(e) {      // mois du péage suivant (qui met fin au maintien à 0 €)
  const D = mIdx(e.start); let n = Infinity;
  state.expenses.forEach(x => { if (x !== e && isPeage(x)) { const k = mIdx(x.start); if (k > D && k < n) n = k; } });
  return n;
}
function lastFee() { const l = state.expenses.filter(isPeage).sort((a, b) => b.start.localeCompare(a.start))[0]; return l && l.fee !== undefined ? l.fee : 2.2; }
const peageKept = (e, i) => !!e.keep && i > mIdx(e.start) && i < peageNextStart(e);
const peageUse = (e, i) => i === mIdx(e.start) ? (e.use === undefined ? null : e.use) : (peageKept(e, i) ? 0 : null);   // null = non saisi
const peageTotal = (e, i) => { if (i !== mIdx(e.start)) return 0; const u = e.use; return u ? r2(u + (e.fee || 0)) : 0; };
function peageDeduct(M) {         // péages prélevés en M+1 (utilisés en M) : à retirer des soldes de fin M
  const per = {};
  state.expenses.forEach(e => { if (isPeage(e) && mIdx(e.start) === M + 1) per[e.accountId] = r2((per[e.accountId] || 0) + peageTotal(e, M + 1)); });
  return per;
}
function amountAt(e, i) {
  if (calcOf(e) === 'tickets' && isPaused(e, i)) return 0;
  if (calcOf(e) === 'tickets') { const q = ticketQty(e, i); return q ? r2(q * ticketPrice(e)) : 0; }
  if (calcOf(e) === 'peage') return peageTotal(e, i);
  let v = e.amounts[0].amount;
  for (const a of e.amounts) if (mIdx(a.from) <= i) v = a.amount;
  return v;
}
function nextOcc(e, i) { for (let k = i; k < i + 13; k++) if (occurs(e, k)) return k; return null; }
function isDone(e, i) { if (isPeage(e)) return i > mIdx(e.start) && !peageKept(e, i); return e.freq === 'P' ? mIdx(e.start) < i : !!(e.end && mIdx(e.end) < i); }
function monthTotals(i) {
  const per = {};
  state.expenses.forEach(e => { if (calcOf(e) !== 'peage' && occurs(e, i)) per[e.accountId] = (per[e.accountId] || 0) + amountAt(e, i); });
  mealLines(i).forEach(l => { if (l.accountId) per[l.accountId] = (per[l.accountId] || 0) + l.amount; });
  return per;
}

/* ---------- écran dépenses ---------- */
let expFilter = 'all';
let expGroup = 'acc';          // regroupement des prélèvements : par compte ou par catégorie
const endedLast = e => isDone(e, viewMonth) && !isDone(e, viewMonth - 1);       // terminée le mois précédent
const pEndedLast = p => pDone(p, viewMonth) && !pDone(p, viewMonth - 1);
const started = (e, i) => mIdx(e.start) <= i;                                    // dépense / provision déjà commencée au mois i
const lastMonth = e => e.freq === 'P' ? mIdx(e.start) : e.end ? mIdx(e.end) : 0;   // tri des dépenses terminées, plus récentes d'abord
function expMissing(e, i) {        // tickets / péage sans montant saisi pour le mois
  const c = calcOf(e);
  if (!occurs(e, i) || isDone(e, i) || (!isPeage(e) && isPaused(e, i))) return false;
  return c === 'tickets' ? ticketQty(e, i) === null : c === 'peage' ? i === mIdx(e.start) && peageUse(e, i) === null : false;
}
function renderExpenses() {
  const deps = byRole('depenses'), per = monthTotals(viewMonth), ep = byRole('epargne')[0];
  const parts = state.provisions.map(p => ({p, v: r2(pPart(p, viewMonth))})).filter(x => x.v > 0);
  const pays = state.provisions.map(p => ({p, v: pPayout(p, viewMonth)})).filter(x => x.v > 0);
  const ptot = r2(parts.reduce((a, x) => a + x.v, 0));
  const total = Object.values(per).reduce((s, v) => s + v, 0) + ptot;
  const max = Math.max(1, ptot, ...deps.map(a => per[a.id] || 0));
  const accName = id => (state.accounts.find(a => a.id === id) || {}).name || '?';
  $('expSummary').innerHTML = `${monthNav('id="mPrev"', 'id="mNext"', mLabel(viewMonth))}
    <div class="big">${eur.format(total)}</div>
    <p class="mut small tc m0">à financer${viewMonth === nowIdx + 1 ? ' le mois prochain' : ' ce mois'}</p>
    ${deps.length || ptot ? '<div class="bars">' + deps.map(a => `<div class="bar"><div class="lab"><b>${esc(a.name)}</b><span>${eur.format(per[a.id] || 0)}</span></div>
      <div class="track"><div class="fill" style="--w:${((per[a.id] || 0) / max * 100).toFixed(1)}%"></div></div></div>`).join('')
      + (ptot ? `<div class="bar"><div class="lab"><b>Provisions → ${esc(ep ? ep.name : 'Épargne')}</b><span>${eur.format(ptot)}</span></div>
      <div class="track"><div class="fill epa" style="--w:${(ptot / max * 100).toFixed(1)}%"></div></div></div>` : '') + '</div>' : ''}
    ${pays.length ? '<div class="note"><b>Provisions mises en dépense ce mois</b><div class="calc mt1">' + pays.map(x =>
      `<div><span>${esc(x.p.name)} <span class="mut">→ ${esc(accName(x.p.payAccountId))}</span></span><span>${eur.format(x.v)}</span></div>`).join('') + '</div></div>' : ''}`;
  $('mPrev').onclick = () => { viewMonth--; render(); };
  $('mNext').onclick = () => { viewMonth++; render(); };

  const block = !deps.length ? 'Créez d’abord un compte de dépenses dans Paramètres.'
    : !state.categories.length ? 'Créez d’abord les catégories dans Paramètres.' : '';
  $('expBlock').textContent = block;
  $('addExp').disabled = !!block;

  const nDep = state.expenses.filter(e => !isDone(e, viewMonth) && started(e, viewMonth)).length, nProv = state.provisions.filter(p => !pDone(p, viewMonth) && started(p, viewMonth)).length;
  const nTodo = state.expenses.filter(e => expMissing(e, viewMonth)).length;
  const nDone = state.expenses.filter(endedLast).length + state.provisions.filter(pEndedLast).length;
  $('expFilter').innerHTML = [['all', 'Tout', ''], ['dep', 'Prélèvements', nDep], ['prov', 'Provisions', nProv], ['todo', 'À saisir', nTodo], ['done', 'Terminées', nDone]].map(([k, l, n]) =>
    (k === 'todo' || k === 'done') && !n && expFilter !== k ? '' : `<button type="button" role="tab" data-f="${k}" class="${expFilter === k ? 'on' : ''} ${k === 'todo' ? 'warn' : ''}" aria-selected="${expFilter === k}">${l}${n !== '' ? ' <b>' + n + '</b>' : ''}</button>`).join('');
  $('expFilter').querySelectorAll('button').forEach(b => b.onclick = () => { expFilter = b.dataset.f; render(); });
  if (expFilter === 'prov') { $('expList').innerHTML = ''; return; }
  const meals = expFilter === 'todo' || expFilter === 'done' ? [] : mealLines(viewMonth);
  if (!state.expenses.length && !meals.length) { $('expList').innerHTML = block || expFilter === 'all' ? '' : '<p class="empty">Aucune dépense planifiée pour l’instant.</p>'; return; }
  const byCat = expGroup === 'cat';
  // repère affiché sur chaque ligne : l'information qui ne sert pas de titre de groupe
  const lead = (accountId, categoryId) => byCat ? `<span class="badge">${esc(accName(accountId))}</span>` : catBadge(categoryId);
  const mealRow = l => `<a class="row" href="#calendrier"${/voyage|déplacement/.test(l.label) ? ' data-out' : ''}>
      <span class="t"><b>${esc(l.label)}</b><span>${l.accountId ? lead(l.accountId, foodCatId()) : catBadge(foodCatId())} ${esc(l.detail)}</span></span>
      <span class="v">${eur.format(l.amount)}</span><span class="chev"></span></a>`;
  const catName = id => (state.categories.find(c => c.id === id) || {}).name || 'Sans catégorie';
  const rowHtml = e => {
    const here = occurs(e, viewMonth), nx = nextOcc(e, viewMonth), done = isDone(e, viewMonth);
    const ref = here ? viewMonth : (nx ?? mIdx(e.start));
    const when = done ? (e.freq === 'P' ? mLabel(mIdx(e.start), true) : 'Terminée ' + mLabel(mIdx(e.end), true))
      : here ? '' : nx != null ? 'prochaine : ' + mLabel(nx, true) : '';
    const c = calcOf(e);
    if ((c === 'tickets' || c === 'peage') && !done) {
      const q = ticketQty(e, viewMonth), u = peageUse(e, viewMonth), pz = c === 'tickets' && isPaused(e, viewMonth);
      if (c === 'peage' && peageKept(e, viewMonth)) return `<button class="row off" type="button" data-id="${esc(e.id)}">
        <span class="t"><b>${esc(e.name)}</b><span>${lead(e.accountId, e.categoryId)} Péage · maintenu à 0 € (dernier : ${esc(mLabel(mIdx(e.start), true))})</span></span>
        <span class="v">${eur.format(0)}</span><span class="chev"></span></button>`;
      if (pz) return `<button class="row off" type="button" data-id="${esc(e.id)}">
        <span class="t"><b>${esc(e.name)}</b><span>${lead(e.accountId, e.categoryId)} ${c === 'tickets' ? 'Transports en commun' : 'Péage'} · à 0 € ce mois</span></span>
        <span class="v">${eur.format(0)}</span><span class="chev"></span></button>`;
      const sub = c === 'tickets' ? (q === null ? 'Transports en commun · nombre de tickets à saisir' : `Transports en commun · ${q} tickets × ${eur.format(ticketPrice(e))}`)
        : (u === null ? 'Péage · montant prélevé à saisir' : `Péage · ${eur.format(u)}${u ? ' + frais ' + eur.format(feeAt(e, viewMonth)) : ''} · retiré au bilan de fin ${mLabel(viewMonth - 1, true)}`);
      const miss = here && (c === 'tickets' ? q === null : u === null);
      return `<button class="row ${here ? '' : 'off'}" type="button" data-id="${esc(e.id)}">
        <span class="t"><b>${esc(e.name)}</b><span>${lead(e.accountId, e.categoryId)} <span class="${miss ? 'neg' : ''}">${esc(sub)}</span></span></span>
        <span class="v">${here && !(c === 'peage' ? u === null : q === null) ? eur.format(amountAt(e, viewMonth)) : ''}</span><span class="chev"></span></button>`;
    }
    return `<button class="row ${here ? '' : 'off'}" type="button" data-id="${esc(e.id)}">
      <span class="t"><b>${esc(e.name)}</b><span>${lead(e.accountId, e.categoryId)} ${(c === 'fixe' || c === 'essence') && !done && amountAt(e, ref) === 0 ? 'à 0 € · ' : ''}${c === 'fixe' ? FREQ[e.freq][0] : c === 'essence' ? 'Essence ' + (litresTxt(amountRowAt(e, ref)) || 'montant libre') + ' · ' + FREQ[e.freq][0].toLowerCase() : c === 'tickets' ? 'Transports en commun' : 'Péage'}${when ? ' · ' + esc(when) : ''}</span></span>
      <span class="v">${eur.format(amountAt(e, ref))}</span><span class="chev"></span></button>`;
  };
  let active = state.expenses.filter(e => !isDone(e, viewMonth) && started(e, viewMonth)), done = state.expenses.filter(e => isDone(e, viewMonth));
  if (expFilter === 'todo') { active = active.filter(e => expMissing(e, viewMonth)); done = []; }
  const doneView = expFilter === 'done';
  if (doneView) { active = []; done = done.filter(endedLast); }
  const byName = (a, b) => a.name.localeCompare(b.name, 'fr');
  const known = id => state.categories.some(c => c.id === id);
  const groups = byCat
    ? [...state.categories, {id: null, name: 'Sans catégorie'}].map(c => ({name: c.name, color: c.color || 'var(--mut)',
        has: e => c.id ? e.categoryId === c.id : !known(e.categoryId), meal: l => !!l.accountId && c.id === foodCatId()}))
    : deps.map(a => ({name: a.name, total: per[a.id] || 0, has: e => e.accountId === a.id, meal: l => l.accountId === a.id}));
  let html = groups.map(g => {
    const list = active.filter(e => deps.some(a => a.id === e.accountId) && g.has(e)).sort((x, y) => occurs(y, viewMonth) - occurs(x, viewMonth) || byName(x, y));
    const ml = meals.filter(g.meal);
    if (!list.length && !ml.length) return '';
    // total d'une catégorie : mêmes règles que les totaux par compte (péages exclus)
    const total = g.total ?? r2(list.reduce((t, e) => t + (calcOf(e) !== 'peage' && occurs(e, viewMonth) ? amountAt(e, viewMonth) : 0), 0) + ml.reduce((t, l) => t + l.amount, 0));
    return `<div class="grp"><span>${g.color ? `<i class="dot" style="--c:${esc(g.color)}"></i>` : ''}${esc(g.name)}</span><span>${eur.format(total)}</span></div><div class="list">${ml.map(mealRow).join('')}${list.map(rowHtml).join('')}</div>`;
  }).join('');
  const orphan = meals.filter(l => !l.accountId);
  if (orphan.length) html += `<div class="grp"><span>Repas sans compte (non comptés)</span></div><div class="list">${orphan.map(mealRow).join('')}</div>`;
  if (done.length) html += doneView
    ? `<div class="grp"><span>Prélèvements terminés en ${esc(mLabel(viewMonth - 1).toLowerCase())}</span><span>${done.length}</span></div><div class="list">${done.sort((a, b) => lastMonth(b) - lastMonth(a)).map(rowHtml).join('')}</div>`
    : `<details class="done"><summary>Terminées (${done.length})</summary><div class="list">${done.sort(byName).map(rowHtml).join('')}</div></details>`;
  if (doneView && !html && !state.provisions.some(pEndedLast)) html = `<p class="empty">Rien ne s\u2019est terminé en ${esc(mLabel(viewMonth - 1).toLowerCase())}.</p>`;
  if (expFilter === 'todo' && !html) html = '<p class="empty">Rien à saisir pour ce mois.</p>';
  $('expList').innerHTML = html;
  $('expList').querySelectorAll('.row[data-id]').forEach(b => b.onclick = () => editExpense(b.dataset.id));
  // lignes de repas : ouvrent Planning › Repas, à la liste des voyages et déplacements pour les forfaits
  $('expList').querySelectorAll('a.row').forEach(a => a.onclick = () => {
    dayMode = 'repas'; renderDays();
    if (a.hasAttribute('data-out')) setTimeout(() => $('outList').scrollIntoView({block: 'center'}), 50);
  });
}
$('addExp').onclick = () => { if (!$('addExp').disabled) editExpense(null); };
$('expGroup').onchange = () => {
  expGroup = $('expGroup').value; $('expGroupTxt').textContent = $('expGroup').selectedOptions[0].text; render();
};
$('addAny').onclick = () => {
  const be = $('expBlock').textContent, bp = $('provBlock').textContent;
  openSheet(`<h3>Ajouter</h3><div class="stack">
    <button class="btn sec choice" type="button" id="chExp" ${be ? 'disabled' : ''}><b>Dépense planifiée</b><small>${esc(be || 'Prélèvement : loyer, abonnement, essence, transports, péage…')}</small></button>
    <button class="btn sec choice" type="button" id="chProv" ${bp ? 'disabled' : ''}><b>Provision</b><small>${esc(bp || 'Dépense future à mettre de côté sur plusieurs mois : taxe foncière, assurance…')}</small></button>
    </div>`);
  $('chExp').onclick = () => { closeSheet(); editExpense(null); };
  $('chProv').onclick = () => { closeSheet(); editProvision(null); };
};

function editExpense(id) {
  const e = id ? state.expenses.find(x => x.id === id) : null;
  const deps = byRole('depenses');
  const cats = [...state.categories].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const calc = e ? calcOf(e) : 'fixe', freq = e ? e.freq : 'M';
  const start = e ? e.start : mStr(viewMonth);
  const fmtAmt = v => v || v === 0 ? String(v).replace('.', ',') : '';
  const changes = e && calc === 'fixe' ? e.amounts.slice(1) : [];
  const essRows = e && calc === 'essence' ? e.amounts : [{from: start, litres: '', ppl: ''}];
  const tars = [...state.tariffs].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const tSel = e && e.tariffId && tars.some(t => t.id === e.tariffId) ? e.tariffId : (e && calc === 'tickets' ? 'libre' : (tars[0] ? tars[0].id : 'libre'));
  const vm = mLabel(viewMonth, true);
  openSheet(`<h3>${e ? 'Modifier la dépense' : 'Nouvelle dépense'}</h3>
    <form id="expForm" novalidate>
      <label class="f" for="eName">Nom</label>
      <input type="text" id="eName" maxlength="50" autocomplete="off" value="${esc(e ? e.name : '')}" placeholder="Ex. : Assurance auto">
      <label class="f" for="eCalc">Type de dépense</label>
      <select id="eCalc" aria-label="Type de dépense">${[['fixe', 'Montant'], ['essence', 'Essence'], ['tickets', 'Transports en commun'], ['peage', 'Péage']].map(([k, l]) =>
        `<option value="${k}" ${k === calc ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="hint" id="calcHint"></p>
      <label class="f" for="eCat">Catégorie</label>
      <select id="eCat"><option value="">Choisir…</option>${cats.map(c => `<option value="${esc(c.id)}" ${e && e.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <label class="f" for="eAcc">Compte prélevé</label>
      <select id="eAcc">${deps.length > 1 ? '<option value="">Choisir…</option>' : ''}${deps.map(a => `<option value="${esc(a.id)}" ${e && e.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <div id="freqWrap"><label class="f">Fréquence</label>
      <div class="seg four" role="radiogroup">${Object.keys(FREQ).map(k => `<label><input type="radio" name="freq" value="${k}" ${k === freq ? 'checked' : ''}>${FREQ[k][0]}</label>`).join('')}</div></div>
      <div class="two"><div><label class="f" for="eStart" id="startLab">Mois de début</label><input type="month" id="eStart" value="${esc(start)}"></div>
      <div id="endWrap"><label class="f" for="eEnd">Mois de fin</label><input type="month" id="eEnd" value="${esc(e && e.end ? e.end : '')}"></div></div>
      <div id="fixWrap"><label class="f">Montant</label>
        <div class="amts" id="amts">
          <div class="amt"><span class="first">Dès le début</span><div class="suffix"><input inputmode="decimal" data-amt="0" value="${fmtAmt(e && calc === 'fixe' ? e.amounts[0].amount : '')}" placeholder="0" aria-label="Montant initial"></div><span></span></div>
        </div>
        <button class="linkbtn" type="button" id="addChange">+ Le montant change (0 € accepté)</button></div>
      <div id="pzWrap"><label class="f">Périodes à 0 €</label>
        <div class="amts" id="pzs"></div>
        <button class="linkbtn" type="button" id="addPz">+ Mettre à 0 € ou reprendre à partir d’un mois</button></div>
      <div id="essWrap"><label class="f">Montant</label>
        <div class="amts" id="ess"></div>
        <button class="linkbtn" type="button" id="addEss">+ Le montant change (0 € accepté)</button></div>
      <div id="tkWrap">
        <label class="f" for="tTar">Prix du ticket</label>
        <select id="tTar">${tars.map(t => `<option value="${esc(t.id)}" ${tSel === t.id ? 'selected' : ''}>${esc(t.name)} · ${eur.format(t.price)}</option>`).join('')}
          <option value="libre" ${tSel === 'libre' ? 'selected' : ''}>Prix libre…</option></select>
        <div id="tFreeWrap" class="mt2"><div class="suffix"><input inputmode="decimal" id="tPrice" value="${fmtAmt(e && !e.tariffId ? e.price : '')}" placeholder="Prix d’un ticket"></div></div>
        ${tars.length ? '' : '<p class="hint">Astuce : enregistrez vos tarifs dans Paramètres > Budget > Tarifs pour les retrouver ici.</p>'}
        <label class="f" for="tQty">Nombre de tickets en ${esc(vm)}</label>
        <input inputmode="numeric" id="tQty" value="${esc(e && ticketQty(e, viewMonth) !== null ? ticketQty(e, viewMonth) : '')}" placeholder="à saisir">
        <p class="hint" id="tOut"></p></div>
      <div id="pgWrap">
        <label class="f" for="pUse">Montant prélevé</label>
        <div class="suffix"><input inputmode="decimal" id="pUse" value="${fmtAmt(e && isPeage(e) && e.use !== null && e.use !== undefined ? e.use : '')}" placeholder="à saisir (0 si non utilisé)"></div>
        <label class="f" for="pFee">Frais de dossier</label>
        <div class="suffix"><input inputmode="decimal" id="pFee" value="${fmtAmt(e && isPeage(e) ? e.fee : lastFee())}"></div>
        <label class="chk"><input type="checkbox" id="pKeep" ${!e || e.keep ? 'checked' : ''}>Maintenir affichée à 0 € sur le(s) mois suivant(s)</label>
        <p class="hint">Un péage ne vaut que pour son mois de prélèvement. Il est retiré des soldes au bilan de fin du mois précédent. Coché, il reste affiché à 0 € les mois suivants, jusqu\u2019à l\u2019ajout d\u2019un nouveau péage.</p>
        ${e && isPeage(e) && peageKept(e, viewMonth) ? `<div class="stack"><button class="btn" type="button" id="pNew">Nouveau péage en ${esc(mLabel(viewMonth).toLowerCase())}</button></div>` : ''}</div>
      <p class="err" id="eErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>
      ${e ? '<button class="btn danger" type="button" id="eDel">Supprimer la dépense</button>' : ''}
      </div>
    </form>`);
  const addChangeRow = (from, amount) => {
    const d = document.createElement('div'); d.className = 'amt chg';
    d.innerHTML = `<input type="month" aria-label="À partir de" value="${esc(from || '')}">
      <div class="suffix"><input inputmode="decimal" value="${fmtAmt(amount)}" placeholder="0" aria-label="Nouveau montant"></div>
      <button class="iconbtn" type="button" aria-label="Retirer ce changement"><ui-ic class="ic i-x" aria-hidden="true"></ui-ic></button>`;
    d.querySelector('button').onclick = () => d.remove();
    $('amts').appendChild(d);
  };
  const addFeeRow = (from, amount, first) => {
    const d = document.createElement('div'); d.className = 'amt fee';
    d.innerHTML = (first ? '<span class="first">Dès le début</span>' : `<input type="month" aria-label="À partir de" value="${esc(from || '')}">`) +
      `<div class="suffix"><input inputmode="decimal" value="${fmtAmt(amount)}" placeholder="0" aria-label="Frais de dossier"></div>` +
      (first ? '<span></span>' : '<button class="iconbtn" type="button" aria-label="Retirer"><ui-ic class="ic i-x" aria-hidden="true"></ui-ic></button>');
    if (!first) d.querySelector('button').onclick = () => d.remove();
    $('fees').appendChild(d);
  };
  changes.forEach(c => addChangeRow(c.from, c.amount));
  const addEssRow = (r, first) => {
    const d = document.createElement('div'); d.className = 'salrow ess';
    const lit = r && r.litres !== undefined && r.litres !== null && r.litres !== '';
    const mode = r && !lit && r.amount !== undefined ? 'm' : 'l';
    d.innerHTML = `<div class="hd">${first ? '<span class="first">Dès le début</span><span></span>' : `<input type="month" aria-label="À partir de" value="${esc(r && r.from || '')}"><button class="iconbtn" type="button" aria-label="Retirer"><ui-ic class="ic i-x" aria-hidden="true"></ui-ic></button>`}</div>
      <select class="emode" aria-label="Mode de calcul"><option value="l" ${mode === 'l' ? 'selected' : ''}>Litres × prix au litre</option><option value="m" ${mode === 'm' ? 'selected' : ''}>Montant libre</option></select>
      <div class="three el"><div><label>Litres</label><input inputmode="decimal" class="eL" value="${lit ? fmtAmt(r.litres) : ''}"></div>
        <div><label>Prix / litre</label><div class="suffix"><input inputmode="decimal" class="eP" value="${lit ? fmtAmt(r.ppl) : ''}"></div></div>
        <div><label>Total</label><div class="eT"></div></div></div>
      <div class="em"><div class="suffix"><input inputmode="decimal" class="eM" value="${mode === 'm' ? fmtAmt(r.amount) : ''}" placeholder="Montant"></div></div>`;
    const upd = () => {
      const m = d.querySelector('.emode').value;
      d.querySelector('.el').hidden = m !== 'l'; d.querySelector('.em').hidden = m !== 'm';
      const L = parseAmount(d.querySelector('.eL').value), P = parse3(d.querySelector('.eP').value);
      d.querySelector('.eT').textContent = d.querySelector('.eL').value && d.querySelector('.eP').value && !Number.isNaN(L) && !Number.isNaN(P) ? eur.format(r2(L * P)) : '–';
    };
    d.querySelectorAll('select,input').forEach(x => { x.oninput = upd; x.onchange = upd; });
    if (!first) d.querySelector('.hd button').onclick = () => d.remove();
    upd(); $('ess').appendChild(d);
  };
  essRows.forEach((r, k) => addEssRow(r, k === 0));
  $('addEss').onclick = () => { const rows = $('ess').querySelectorAll('.ess'), last = rows[rows.length - 1];
    const m = last.querySelector('.emode').value;
    addEssRow(m === 'l' ? {litres: last.querySelector('.eL').value.replace(',', '.'), ppl: last.querySelector('.eP').value.replace(',', '.')} : {amount: last.querySelector('.eM').value.replace(',', '.')}, false); };
  const addPzRow = (from, paused) => {
    const d = document.createElement('div'); d.className = 'amt pz';
    d.innerHTML = `<input type="month" aria-label="À partir de" value="${esc(from || '')}">
      <select aria-label="État"><option value="1" ${paused !== false ? 'selected' : ''}>À 0 €</option><option value="0" ${paused === false ? 'selected' : ''}>Reprise</option></select>
      <button class="iconbtn" type="button" aria-label="Retirer"><ui-ic class="ic i-x" aria-hidden="true"></ui-ic></button>`;
    d.querySelector('button').onclick = () => d.remove();
    $('pzs').appendChild(d);
  };
  (e && e.pauses || []).forEach(x => addPzRow(x.from, x.paused));
  $('addPz').onclick = () => { const last = [...$('pzs').querySelectorAll('select')].pop(); addPzRow('', last ? last.value !== '1' : true); };
  $('addChange').onclick = () => addChangeRow('', '');
  if ($('pNew')) $('pNew').onclick = () => {
    const n = {id: uid(), name: e.name, calc: 'peage', categoryId: e.categoryId, accountId: e.accountId, freq: 'P', start: mStr(viewMonth), end: null,
      amounts: [{from: mStr(viewMonth), amount: 0}], use: null, fee: e.fee || 0, keep: !!e.keep};
    state.expenses.push(n); save(); closeSheet(); render(); editExpense(n.id);
  };
  const price = () => $('tTar').value === 'libre' ? parseAmount($('tPrice').value) : (state.tariffs.find(t => t.id === $('tTar').value) || {}).price;
  const tOut = () => { const q = Number($('tQty').value), pr = price();
    $('tOut').textContent = $('tQty').value && q >= 0 && pr > 0 ? `${q} × ${eur.format(pr)} = ${eur.format(r2(q * pr))}` : ''; };
  const sync = () => {
    const c = $('eCalc').value;
    const p = (c === 'fixe' || c === 'essence') && $('sheet').querySelector('input[name=freq]:checked').value === 'P';
    $('freqWrap').hidden = !(c === 'fixe' || c === 'essence');
    $('fixWrap').hidden = !(c === 'fixe');
    $('essWrap').hidden = !(c === 'essence');
    $('addEss').hidden = c === 'essence' && $('sheet').querySelector('input[name=freq]:checked').value === 'P';
    $('tkWrap').hidden = !(c === 'tickets');
    $('pgWrap').hidden = !(c === 'peage');
    $('pzWrap').hidden = !(c === 'tickets');
    $('tFreeWrap').hidden = $('tTar').value !== 'libre';
    $('startLab').textContent = c === 'peage' ? 'Mois du prélèvement' : p ? 'Mois de la dépense' : 'Mois de début';
    $('endWrap').classList.toggle('inv', p || c === 'peage');
    $('addChange').hidden = !!p;
    $('amts').querySelectorAll('.chg').forEach(r => r.hidden = !!p);
    $('calcHint').textContent = c === 'tickets' ? 'Montant du mois = nombre de tickets × prix du ticket. Le nombre se saisit chaque mois (ici ou au bilan).'
      : c === 'peage' ? 'Un péage par mois de prélèvement : montant + frais de dossier, retiré des soldes au bilan du mois précédent (hors budget).' : '';
    tOut();
  };
  $('sheet').querySelectorAll('input[name=freq]').forEach(i => i.onchange = sync);
  $('tTar').onchange = sync; $('tPrice').oninput = tOut; $('tQty').oninput = tOut;
  $('eCalc').onchange = () => { sync();   // présélection de la catégorie associée
    if (e) return; const i = $('eCalc');
    const ct = state.categories.find(x => (x.calcs || []).includes(i.value));
    const cur = state.categories.find(x => x.id === $('eCat').value);
    if (ct) $('eCat').value = ct.id;
    else if (cur && (cur.calcs || []).length && !(cur.calcs || []).includes(i.value)) $('eCat').value = '';   // catégorie d'un autre type : on la retire
  };
  sync();
  $('expForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('eErr').textContent = m);
    const name = $('eName').value.trim().replace(/\s+/g, ' ');
    const c = $('eCalc').value;
    const f = c === 'fixe' || c === 'essence' ? $('sheet').querySelector('input[name=freq]:checked').value : 'M';
    const st = $('eStart').value, en = f === 'P' ? '' : $('eEnd').value;
    if (!name) return err('Indiquez un nom.');
    if (!$('eCat').value) return err('Choisissez une catégorie.');
    if (!$('eAcc').value) return err('Choisissez le compte prélevé.');
    if (!/^\d{4}-\d{2}$/.test(st)) return err('Indiquez le mois de début.');
    if (en && mIdx(en) < mIdx(st)) return err('Le mois de fin est avant le mois de début.');
    const data = {name, calc: c, categoryId: $('eCat').value, accountId: $('eAcc').value, freq: f, start: st, end: en || null};
    if (c === 'fixe') {
      const a0 = parseAmount($('amts').querySelector('[data-amt]').value);
      if (Number.isNaN(a0) || a0 < 0 || $('amts').querySelector('[data-amt]').value.trim() === '') return err('Indiquez un montant valide (ex. : 45, 12,90 ou 0).');
      const amounts = [{from: st, amount: a0}];
      if (f !== 'P') {
        for (const r of $('amts').querySelectorAll('.chg')) {
          const [mi, ai] = r.querySelectorAll('input');
          if (!mi.value && !ai.value) continue;
          const v = parseAmount(ai.value);
          if (!/^\d{4}-\d{2}$/.test(mi.value)) return err('Chaque changement de montant doit avoir un mois.');
          if (Number.isNaN(v) || v < 0 || ai.value.trim() === '') return err('Un nouveau montant est invalide (0 accepté).');
          if (mIdx(mi.value) <= mIdx(st)) return err('Un changement de montant doit être après le mois de début.');
          if (en && mIdx(mi.value) > mIdx(en)) return err('Un changement de montant est après le mois de fin.');
          if (amounts.some(x => x.from === mi.value)) return err('Deux changements tombent le même mois.');
          amounts.push({from: mi.value, amount: v});
        }
        amounts.sort((x, y) => mIdx(x.from) - mIdx(y.from));
      }
      data.amounts = amounts;
    } else if (c === 'essence') {
      const amounts = [];
      for (const [k, r] of [...$('ess').querySelectorAll('.ess')].entries()) {
        if (k > 0 && f === 'P') break;
        const from = k === 0 ? st : r.querySelector('input[type=hidden],input[type=month]').value;
        if (k > 0 && (!/^\d{4}-\d{2}$/.test(from) || mIdx(from) <= mIdx(st))) return err('Chaque changement doit avoir un mois après le début.');
        if (en && mIdx(from) > mIdx(en)) return err('Un changement est après le mois de fin.');
        if (amounts.some(x => x.from === from)) return err('Deux changements tombent le même mois.');
        if (r.querySelector('.emode').value === 'l') {
          const L = parseAmount(r.querySelector('.eL').value), P = parse3(r.querySelector('.eP').value);
          if (r.querySelector('.eL').value.trim() === '' || Number.isNaN(L) || L < 0) return err('Nombre de litres invalide (0 accepté).');
          if (r.querySelector('.eP').value.trim() === '' || Number.isNaN(P) || P <= 0) return err('Prix au litre invalide (ex. : 1,85).');
          amounts.push({from, litres: L, ppl: P, amount: r2(L * P)});
        } else {
          const v = parseAmount(r.querySelector('.eM').value);
          if (r.querySelector('.eM').value.trim() === '' || Number.isNaN(v) || v < 0) return err('Montant invalide (0 accepté).');
          amounts.push({from, amount: v});
        }
      }
      data.amounts = amounts.sort((x, y) => mIdx(x.from) - mIdx(y.from));
    } else data.amounts = [{from: st, amount: 0}];
    if (c === 'tickets') {
      const lib = $('tTar').value === 'libre', pr = price();
      if (!(pr > 0)) return err(lib ? 'Indiquez le prix du ticket.' : 'Choisissez un tarif.');
      data.tariffId = lib ? null : $('tTar').value; data.price = lib ? pr : null;
      const raw = $('tQty').value.trim();
      if (raw !== '' && !/^\d{1,3}$/.test(raw)) return err('Nombre de tickets invalide.');
      data.qty = Object.assign({}, e && e.qty);
      if (raw === '') delete data.qty[mStr(viewMonth)]; else data.qty[mStr(viewMonth)] = Number(raw);
    }
    if (c === 'peage') {
      const raw = $('pUse').value.trim(), u = parseAmount(raw), fee = parseAmount($('pFee').value);
      if (raw !== '' && Number.isNaN(u)) return err('Montant de péage invalide.');
      if (Number.isNaN(fee)) return err('Frais de dossier invalides.');
      Object.assign(data, {freq: 'P', end: null, use: raw === '' ? null : u, fee, keep: $('pKeep').checked});
    }
    if (c === 'tickets') {
      const pz = [];
      for (const r of $('pzs').querySelectorAll('.pz')) {
        const mi = r.querySelector('input'), sv = r.querySelector('select').value;
        if (!/^\d{4}-\d{2}$/.test(mi.value)) return err('Chaque période à 0 € doit avoir un mois.');
        if (pz.some(x => x.from === mi.value)) return err('Deux périodes commencent le même mois.');
        pz.push({from: mi.value, paused: sv === '1'});
      }
      data.pauses = pz.sort((x, y) => mIdx(x.from) - mIdx(y.from));
    }
    if (e) Object.assign(e, data); else state.expenses.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(e ? 'Dépense modifiée.' : 'Dépense ajoutée.');
  };
  if (e) $('eDel').onclick = () => {
    const idx = state.expenses.indexOf(e);
    state.expenses.splice(idx, 1); save(); closeSheet(); render();
    toast('Dépense supprimée.', () => { state.expenses.splice(idx, 0, e); save(); render(); });
  };
}
