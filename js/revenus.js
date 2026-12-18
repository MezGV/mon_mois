/* ---------- revenus ---------- */
function salaryAt(i) {        // salaire du mois i : saisi pour ce mois, sinon salaire par défaut
  const m = state.income.monthly[mStr(i)];
  if (m) return Object.assign({source: 'mois'}, m);
  const d = state.income.default;
  if (d && mIdx(d.from) <= i) return Object.assign({source: 'defaut'}, d);
  return null;
}
const extrasAt = i => state.income.extras.filter(x => x.month === mStr(i));
function salaryTotal(i) {     // salaire principal du mois et salaires supplémentaires cumulés
  const base = salaryAt(i);
  if (!base) return null;
  const extras = extrasAt(i), all = [base, ...extras];
  const sum = fn => r2(all.reduce((a, x) => a + fn(x), 0));
  const imposable = sum(x => x.imposable), impot = sum(taxOf);
  const rate = all.every(x => x.rate === base.rate) || !imposable ? base.rate : r2(impot / imposable * 100);
  return {net: sum(x => x.net), imposable, rate, impot, source: base.source, base, extras};
}
// les revenus affichent le mois du bilan (viewMonth - 1), comme la séance ; Dépenses et Planning affichent viewMonth
function openIncome(M) {
  viewMonth = M + 1; render(); location.hash = '#revenus';
}
const giftsFunding = P => state.income.others.filter(g => g.dest === 'mois' && mIdx(g.month) === P);
const giftsSaving = M => state.income.others.filter(g => g.dest === 'epargne' && mIdx(g.month) === M);
function incomeOf(s) {        // revenus d'une séance validée (compatible avec les anciennes séances)
  const n = x => { const k = parseNum(x); return k === null || Number.isNaN(k) ? 0 : k; };
  if (s.income) return s.income;
  const sl = s.salary || {};
  return {net: n(sl.net), imposable: n(sl.imposable), rate: null, impot: n(sl.impot), giftsMois: [], giftsEp: []};
}
const pctTxt = v => String(v).replace('.', ',') + ' %';
const taxOf = x => r2(x.imposable * x.rate / 100);
function renderIncome() {
  const i = viewMonth - 1, s = salaryAt(i), t = byRole('tampon')[0], e = byRole('epargne')[0], def = state.income.default;
  const recv = state.income.others.filter(g => mIdx(g.month) === i);
  const ex = extrasAt(i);
  const tot = (s ? s.net : 0) + ex.reduce((a, x) => a + x.net, 0) + recv.reduce((a, g) => a + g.amount, 0);
  $('incSummary').innerHTML = `${monthNav('id="iPrev"', 'id="iNext"', mLabel(i))}
    <div class="big">${eur.format(tot)}</div>
    <p class="mut small tc m0 mb2">de revenus ce mois</p>
    <div class="calc">${s ? `<div><span>Salaire net à payer <span class="tag">${s.source === 'mois' ? 'saisi' : 'par défaut'}</span></span><span>${eur.format(s.net)}</span></div>
      <div><span class="mut">Imposable ${eur.format(s.imposable)} · taux ${pctTxt(s.rate)}</span><span class="mut">impôts ${eur.format(taxOf(s))}</span></div>`
      : '<div><span class="mut">Aucun salaire pour ce mois</span><span></span></div>'}
    ${recv.map(g => `<div><span>${esc(g.name)} → ${g.dest === 'mois' ? 'alimente ce mois' : esc(e ? e.name : 'épargne')}</span><span>${eur.format(g.amount)}</span></div>`).join('')}</div>
    ${ex.length ? `<div class="list mt3">${ex.map(x => `<button class="row" type="button" data-x="${esc(x.id)}"><span class="dot tam"></span>
      <span class="t"><b>${esc(x.label)}</b><span>Imposable ${eur.format(x.imposable)} · taux ${pctTxt(x.rate)}</span></span>
      <span class="v">${eur.format(x.net)}</span><span class="chev"></span></button>`).join('')}</div>` : ''}
    <div class="stack"><button class="btn ${s && s.source === 'mois' ? 'sec' : ''}" id="editMonthSal" type="button">${s && s.source === 'mois' ? 'Modifier' : 'Saisir'} le salaire de ${esc(mLabel(i).toLowerCase())}</button>
      <button class="linkbtn" id="addExtra" type="button">Ajouter un revenu complémentaire</button></div>`;
  $('addExtra').onclick = () => editExtra(i, null);
  $('incSummary').querySelectorAll('[data-x]').forEach(b => b.onclick = () => editExtra(i, b.dataset.x));
  $('iPrev').onclick = () => { viewMonth--; render(); };
  $('iNext').onclick = () => { viewMonth++; render(); };
  $('editMonthSal').onclick = () => editMonthSalary(i);

  $('incSalary').innerHTML = def ? `<div class="calc">
      <div><span>Net à payer</span><span>${eur.format(def.net)}</span></div>
      <div><span>Net imposable</span><span>${eur.format(def.imposable)}</span></div>
      <div><span>Taux de prélèvement</span><span>${pctTxt(def.rate)}</span></div>
      <div><span>Impôts (calculés)</span><span>${eur.format(taxOf(def))}</span></div></div>
      <p class="hint">S’applique à partir de ${esc(mLabel(mIdx(def.from)).toLowerCase())} à chaque mois sans salaire saisi.</p>
      <div class="stack"><button class="btn sec" id="editSal" type="button">Modifier le salaire par défaut</button></div>`
    : `<p class="mut m0">Aucun salaire par défaut. Il sert pour les mois sans saisie, notamment pour se projeter.</p>
      <div class="stack"><button class="btn sec" id="editSal" type="button">Définir le salaire par défaut</button></div>`;
  $('editSal').onclick = editSalary;
  renderSim();
  // reprise des salaires saisis dans d'anciennes séances
  const old = !def && !Object.keys(state.income.monthly).length && state.sessions.filter(x => x.salary && parseNum(x.salary.net) > 0);
  if (old && old.length) {
    $('incSalary').insertAdjacentHTML('beforeend', `<div class="note">${old.length} salaire${old.length > 1 ? 's ont' : ' a'} été saisi${old.length > 1 ? 's' : ''} dans d’anciens bilans.
      <div class="stack"><button class="btn" id="takeOld" type="button">Les reprendre</button></div></div>`);
    $('takeOld').onclick = () => {
      const n = x => parseNum(x) || 0;
      old.sort((a, b) => a.month.localeCompare(b.month)).forEach(x => {
        const imp = n(x.salary.imposable), tax = n(x.salary.impot);
        const rate = x.salary.rate !== undefined && x.salary.rate !== '' ? n(x.salary.rate) : (imp ? Math.round(tax / imp * 1000) / 10 : 0);
        state.income.monthly[x.month] = {net: n(x.salary.net), imposable: imp, rate};
      });
      const last = old[old.length - 1];
      state.income.default = Object.assign({from: mStr(mIdx(last.month) + 1)}, state.income.monthly[last.month]);
      save(); render(); toast('Salaires repris et salaire par défaut défini.');
    };
  }

  const months = [...new Set([...Object.keys(state.income.monthly), ...state.income.extras.map(x => x.month)])].sort().reverse();
  const show = months.slice(0, 6), more = months.slice(6);
  const mrow = m => { const extras = extrasAt(mIdx(m));
    const x = salaryTotal(mIdx(m)) || {net: r2(extras.reduce((a, y) => a + y.net, 0)), imposable: r2(extras.reduce((a, y) => a + y.imposable, 0)),
      rate: extras[0].rate, impot: r2(extras.reduce((a, y) => a + taxOf(y), 0))};
    return `<button class="hrow" type="button" data-m="${esc(m)}"><div class="top"><span>${esc(mLabel(mIdx(m)))}</span><span>${eur.format(x.net)}</span></div>
      <div class="kv"><span>Imp. ${eur.format(x.imposable)}</span><span>Taux ${pctTxt(x.rate)}</span><span>Impôts ${eur.format(x.impot)}</span>${extras.map(y => `<span>dont ${esc(y.label)}</span>`).join('')}</div></button>`; };
  $('incMonths').innerHTML = months.length ? '<div class="list">' + show.map(mrow).join('') + '</div>'
    + (more.length ? `<details class="done"><summary>Plus anciens (${more.length})</summary><div class="list">${more.map(mrow).join('')}</div></details>` : '')
    : '<p class="empty">Aucun salaire saisi. Saisissez chaque mois votre salaire réel depuis le résumé ci-dessus ou depuis le Bilan.</p>';
  $('incMonths').querySelectorAll('.hrow').forEach(b => b.onclick = () => editMonthSalary(mIdx(b.dataset.m)));

  const all = [...state.income.others].sort((a, b) => b.month.localeCompare(a.month));
  const up = all.filter(g => mIdx(g.month) >= i), past = all.filter(g => mIdx(g.month) < i);
  const row = g => `<button class="row" type="button" data-id="${esc(g.id)}">
      <span class="dot ${g.dest === 'mois' ? 'tam' : 'epa'}"></span>
      <span class="t"><b>${esc(g.name)}</b><span>${g.source ? esc(g.source) + ' · ' : ''}${g.dest === 'mois' ? 'Alimente ' + esc(mLabel(mIdx(g.month), true)) : 'Épargne · ' + esc(mLabel(mIdx(g.month), true))}</span></span>
      <span class="v">${eur.format(g.amount)}</span><span class="chev"></span></button>`;
  $('incOthers').innerHTML = (up.length ? '<div class="list">' + up.reverse().map(row).join('') + '</div>' : '<p class="empty">Aucun don ou revenu à venir.</p>')
    + (past.length ? `<details class="done"><summary>Passés (${past.length})</summary><div class="list">${past.map(row).join('')}</div></details>` : '');
  $('incOthers').querySelectorAll('.row').forEach(b => b.onclick = () => editOther(b.dataset.id));
}
$('addInc').onclick = () => editOther(null);
$('impBtn').onclick = () => importSheet();

function salaryForm(title, intro, x, withMonth, extraBtn, withLabel) {
  const f = v => v || v === 0 ? String(v).replace('.', ',') : '';
  openSheet(`<h3>${esc(title)}</h3>${intro ? `<p class="hint mt1">${intro}</p>` : ''}
    <form id="salForm" novalidate>
      ${withMonth ? `<label class="f" for="salFrom">À partir de</label><input type="month" id="salFrom" value="${esc(x && x.from ? x.from : mStr(viewMonth - 1))}">` : ''}
      ${withLabel ? `<label class="f" for="salLabel">Libellé</label><input type="text" id="salLabel" maxlength="40" value="${esc(x && x.label ? x.label : '')}" placeholder="Ex. : prime">` : ''}
      <label class="f" for="salNet">Net à payer</label><div class="suffix"><input inputmode="decimal" id="salNet" value="${f(x && x.net)}" placeholder="0"></div>
      <label class="f" for="salImp">Net imposable</label><div class="suffix"><input inputmode="decimal" id="salImp" value="${f(x && x.imposable)}" placeholder="0"></div>
      <label class="f" for="salRate">Taux de prélèvement à la source</label><div class="suffix pct"><input inputmode="decimal" id="salRate" value="${f(x && x.rate)}" placeholder="0"></div>
      <p class="hint" id="salTax"></p>
      <p class="err" id="salErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>${extraBtn || ''}
      </div></form>`);
  const tax = () => { const a = parseAmount($('salImp').value), b = parseAmount($('salRate').value);
    $('salTax').textContent = a > 0 && b > 0 ? 'Impôts prélevés calculés : ' + eur.format(r2(a * b / 100)) : ''; };
  $('salImp').oninput = tax; $('salRate').oninput = tax; tax();
  return onOk => { $('salForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('salErr').textContent = m);
    const net = parseAmount($('salNet').value), imposable = parseAmount($('salImp').value), rate = parseAmount($('salRate').value);
    if (withMonth && !/^\d{4}-\d{2}$/.test($('salFrom').value)) return err('Indiquez le mois de début.');
    const label = withLabel ? $('salLabel').value.trim().replace(/\s+/g, ' ') : '';
    if (withLabel && !label) return err('Indiquez un libellé.');
    if (Number.isNaN(net) || net <= 0) return err('Indiquez le net à payer (montant supérieur à 0).');
    if (Number.isNaN(imposable)) return err('Net imposable invalide.');
    if (Number.isNaN(rate) || rate > 60) return err('Taux invalide (en %, ex. : 7,5).');
    onOk(Object.assign(withMonth ? {from: $('salFrom').value} : {}, withLabel ? {label} : {}, {net, imposable, rate}));
  }; };
}
function editSalary() {
  const d = state.income.default;
  salaryForm('Salaire par défaut', 'Utilisé pour chaque mois sans salaire saisi, à partir du mois choisi.', d, true)(v => {
    state.income.default = v; save(); closeSheet(); render(); toast('Salaire par défaut enregistré.');
  });
}
function editMonthSalary(i) {
  const key = mStr(i), cur = state.income.monthly[key], base = cur || salaryAt(i) || state.income.default;
  salaryForm('Salaire de ' + mLabel(i).toLowerCase(), cur ? '' : 'Prérempli avec le salaire par défaut : corrigez avec les montants de votre fiche de paie.',
    base, false, cur ? '<button class="btn danger" type="button" id="salDel">Revenir au salaire par défaut</button>' : '')(v => {
    state.income.monthly[key] = v; save(); closeSheet(); render(); toast('Salaire de ' + mLabel(i, true) + ' enregistré.');
  });
  if (cur) $('salDel').onclick = () => { delete state.income.monthly[key]; save(); closeSheet(); render(); toast('Salaire par défaut rétabli.', () => { state.income.monthly[key] = cur; save(); render(); }); };
}
function editExtra(i, id) {
  const list = state.income.extras, cur = id ? list.find(x => x.id === id) : null, s = salaryAt(i);
  salaryForm((cur ? 'Modifier' : 'Autre salaire') + ' · ' + mLabel(i).toLowerCase(), cur ? '' : 'S’ajoute au salaire principal du mois.',
    cur || {rate: s ? s.rate : null}, false, cur ? '<button class="btn danger" type="button" id="salDel">Supprimer</button>' : '', true)(v => {
    if (cur) Object.assign(cur, v); else list.push(Object.assign({id: uid(), month: mStr(i)}, v));
    save(); closeSheet(); render(); toast(cur ? 'Salaire modifié.' : 'Salaire ajouté.');
  });
  if (cur) $('salDel').onclick = () => {
    const idx = list.indexOf(cur); list.splice(idx, 1); save(); closeSheet(); render();
    toast('Salaire supprimé.', () => { list.splice(idx, 0, cur); save(); render(); });
  };
}
/* ---------- import de l'historique ---------- */
const MOIS = {janv: 1, jan: 1, janvier: 1, fevr: 2, fev: 2, fevrier: 2, mars: 3, mar: 3, avr: 4, avril: 4, mai: 5, juin: 6, juil: 7, juillet: 7,
  aout: 8, sept: 9, sep: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12};
function parseMonth(v) {
  let s = String(v || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[\st]+\d{1,2}:\d{2}(:\d{2})?.*$/, '');                 // heure éventuelle : 01/01/2026 00:00
  s = /^\d/.test(s) ? s.replace(/\./g, '/') : s.replace(/\./g, '');   // 01.03.2026 ou janv. 2026
  let m;
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) return mk(+m[1], +m[2]);
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})$/))) return mk(+m[1], +m[2]);
  if ((m = s.match(/^(\d{1,2})[-/](\d{4})$/))) return mk(+m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) return mk(+m[3], +m[2]);
  if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/))) return mk(2000 + +m[3], +m[2]);
  if ((m = s.match(/^([a-z]+)[\s-]*(\d{4})$/)) && MOIS[m[1]]) return mk(+m[2], MOIS[m[1]]);
  if ((m = s.match(/^([a-z]+)[\s-]*(\d{2})$/)) && MOIS[m[1]]) return mk(2000 + +m[2], MOIS[m[1]]);
  return null;
  function mk(y, mo) { return y > 1990 && y < 2100 && mo >= 1 && mo <= 12 ? y + '-' + String(mo).padStart(2, '0') : null; }
}
const numImp = v => { const s = String(v ?? '').replace(/[\s  €%]/g, '').replace(',', '.').replace('−', '-'); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? r2(n) : NaN; };
function parseImport(text) {
  const rows = [];
  String(text).split(/\r?\n/).forEach((line, n) => {
    if (!line.trim()) return;
    const sep = line.includes('\t') ? '\t' : ';';
    const c = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    const month = parseMonth(c[0]);
    if (!month) { if (!rows.length && n === 0) return; rows.push({line: n + 1, raw: line, err: 'mois illisible'}); return; } // 1re ligne = en-tête
    const [net, imp, sav] = [1, 2, 4].map(k => numImp(c[k]));
    const rs = String(c[3] ?? '').replace(/[\s\u00a0\u202f%]/g, '').replace(',', '.'), rawRate = rs === '' ? 0 : Number.isFinite(Number(rs)) ? Number(rs) : NaN;
    // taux en fraction (0,09 = 9 %), sauf s'il est écrit avec le signe %
    const rate = rawRate === null || Number.isNaN(rawRate) ? rawRate : /%/.test(c[3]) ? rawRate : Math.round(rawRate * 100000) / 1000;
    const err = net === null || Number.isNaN(net) || net <= 0 ? 'net à payer invalide'
      : imp === null || Number.isNaN(imp) || imp < 0 ? 'net imposable invalide'
      : rate === null || Number.isNaN(rate) || rate < 0 || rate > 60 ? 'taux invalide'
      : Number.isNaN(sav) ? 'épargne invalide' : '';
    rows.push({line: n + 1, raw: line, month, net, imposable: imp, rate, savings: sav, err});
  });
  const seen = {};
  rows.forEach(r => { if (!r.err) { if (seen[r.month]) r.err = 'mois en double'; seen[r.month] = 1; } });
  return rows;
}
function importSheet() {
  openSheet(`<h3>Importer l’historique</h3>
    <p class="hint mt1">Une ligne par mois, colonnes séparées par des tabulations (copier-coller depuis Numbers ou Excel) ou des points-virgules (CSV) :</p>
    <div class="note mono">mois ; net à payer ; net imposable ; taux ; épargne<br>01/2025 ; 2 000,00 ; 2 150,00 ; 0,05 ; 150,00</div>
    <p class="hint">Taux en fraction : 0,09 pour 9 % (« 9 % » avec le signe est aussi accepté). Taux vide = pas d’impôts. L’épargne est facultative et peut être négative. Une ligne d’en-tête est ignorée.</p>
    <label class="f" for="impText">Coller les lignes</label>
    <textarea id="impText" class="mono" rows="6" placeholder="01/2025;2000;2150;0,05;150"></textarea>
    <div class="stack"><button class="btn sec" id="impFileBtn" type="button">Ou choisir un fichier CSV</button>
      <input type="file" id="impFile" accept=".csv,.txt,text/csv,text/plain" hidden></div>
    <div id="impPrev"></div>
    <label class="chk"><input type="checkbox" id="impRepl">Remplacer les mois déjà présents</label>
    <p class="hint mt0">Les bilans que vous avez réellement validés ne sont jamais remplacées.</p>
    <p class="err" id="impErr"></p>
    <div class="stack"><button class="btn" id="impGo" type="button">Importer</button>
    </div>`);
  let rows = [];
  const realSes = m => state.sessions.find(s => s.month === m && !s.imported && s.status === 'valid');
  const draftSes = m => state.sessions.find(s => s.month === m && s.status === 'draft');
  const prev = () => {
    rows = parseImport($('impText').value);
    const ok = rows.filter(r => !r.err), bad = rows.filter(r => r.err);
    const exists = r => state.income.monthly[r.month] || state.sessions.some(s => s.month === r.month);
    $('impGo').textContent = ok.length ? `Importer ${ok.length} mois` : 'Importer';
    if (!rows.length) { $('impPrev').innerHTML = ''; return; }
    $('impPrev').innerHTML = `<h2>Aperçu <span class="mut small">${ok.length} valide${ok.length > 1 ? 's' : ''}${bad.length ? ' · ' + bad.length + ' en erreur' : ''}</span></h2>
      <div class="list scroll">${rows.map(r => r.err
        ? `<div class="hrow static"><div class="top"><span class="neg">Ligne ${r.line} : ${esc(r.err)}</span></div><div class="kv"><span>${esc(r.raw.slice(0, 60))}</span></div></div>`
        : `<div class="hrow static"><div class="top"><span>${esc(mLabel(mIdx(r.month)))}${exists(r) ? ' <span class="tag">' + (realSes(r.month) ? 'bilan réel, ignoré' : draftSes(r.month) ? 'brouillon remplacé' : 'déjà présent') + '</span>' : ''}</span>
            <span class="${r.savings < 0 ? 'neg' : ''}">${r.savings === null ? '' : eur.format(r.savings)}</span></div>
          <div class="kv"><span>Net ${eur.format(r.net)}</span><span>Imp. ${eur.format(r.imposable)}</span><span>${r.rate ? 'Taux ' + pctTxt(r.rate) : 'Sans impôts'}</span></div></div>`).join('')}</div>`;
  };
  $('impText').oninput = prev;
  $('impFileBtn').onclick = () => $('impFile').click();
  $('impFile').onchange = async () => { const f = $('impFile').files[0]; $('impFile').value = ''; if (!f) return; $('impText').value = await f.text(); prev(); };
  $('impGo').onclick = () => {
    const ok = rows.filter(r => !r.err);
    if (!ok.length) return void ($('impErr').textContent = 'Collez ou choisissez au moins une ligne valide avant d’importer.');
    const repl = $('impRepl').checked, before = JSON.stringify({m: state.income.monthly, s: state.sessions});
    let nSal = 0, nSav = 0;
    ok.forEach(r => {
      if (realSes(r.month)) return;            // une séance réellement validée n'est jamais touchée
      if (repl || !state.income.monthly[r.month]) { state.income.monthly[r.month] = {net: r.net, imposable: r.imposable, rate: r.rate}; nSal++; }
      if (r.savings === null) return;
      const cur = state.sessions.find(s => s.month === r.month);
      if (cur && cur.imported && !repl) return;           // un brouillon de séance est toujours remplacé
      if (cur) state.sessions.splice(state.sessions.indexOf(cur), 1);
      state.sessions.push({month: r.month, status: 'valid', imported: true, validatedAt: new Date().toISOString(), savings: r.savings,
        income: {net: r.net, imposable: r.imposable, rate: r.rate, impot: r2(r.imposable * r.rate / 100), source: 'mois', giftsMois: [], giftsEp: []},
        balances: {}, checks: {}, lines: [], transfers: []});
      nSav++;
    });
    save(); closeSheet(); render();
    toast(`${nSal} salaire${nSal > 1 ? 's' : ''} et ${nSav} mois d’épargne importés.`, () => {
      const b = JSON.parse(before); state.income.monthly = b.m; state.sessions = b.s; save(); render(); });
  };
}
function editOther(id) {
  const g = id ? state.income.others.find(x => x.id === id) : null, dest = g ? g.dest : 'mois';
  openSheet(`<h3>${g ? 'Modifier' : 'Nouveau don ou revenu'}</h3><form id="oForm" novalidate>
    <label class="f" for="oName">Nom</label><input type="text" id="oName" maxlength="50" value="${esc(g ? g.name : '')}" placeholder="Ex. : Don pour Noël">
    <label class="f" for="oSrc">Origine (facultatif)</label><input type="text" id="oSrc" maxlength="50" value="${esc(g ? g.source || '' : '')}" placeholder="Ex. : Parents">
    <label class="f" for="oAmt">Montant</label><div class="suffix"><input inputmode="decimal" id="oAmt" value="${g ? String(g.amount).replace('.', ',') : ''}" placeholder="0"></div>
    <label class="f">Destination</label>
    <div class="seg two" role="radiogroup">
      <label><input type="radio" name="od" value="mois" ${dest === 'mois' ? 'checked' : ''}>Alimenter un mois</label>
      <label><input type="radio" name="od" value="epargne" ${dest === 'epargne' ? 'checked' : ''}>Épargne</label></div>
    <label class="f" for="oMonth" id="oMLab"></label><input type="month" id="oMonth" value="${esc(g ? g.month : mStr(viewMonth - 1))}">
    <p class="hint" id="oHint"></p>
    <p class="err" id="oErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${g ? '<button class="btn danger" type="button" id="oDel">Supprimer</button>' : ''}
    </div></form>`);
  const sync = () => {
    const m = $('sheet').querySelector('input[name=od]:checked').value === 'mois';
    $('oMLab').textContent = m ? 'Mois financé' : 'Mois de réception';
    $('oHint').textContent = m ? 'Versé sur le compte tampon, au plus tard au bilan qui prépare ce mois. Il y est déduit du calcul de l’épargne.'
      : 'Versé directement sur le compte épargne. Il n’entre pas dans l’épargne du mois.';
  };
  $('sheet').querySelectorAll('input[name=od]').forEach(x => x.onchange = sync); sync();
  $('oForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('oErr').textContent = m);
    const name = $('oName').value.trim().replace(/\s+/g, ' '), amount = parseAmount($('oAmt').value), month = $('oMonth').value;
    if (!name) return err('Indiquez un nom.');
    if (Number.isNaN(amount) || amount <= 0) return err('Indiquez un montant supérieur à 0.');
    if (!/^\d{4}-\d{2}$/.test(month)) return err('Indiquez le mois.');
    const data = {name, source: $('oSrc').value.trim(), amount, month, dest: $('sheet').querySelector('input[name=od]:checked').value};
    if (g) Object.assign(g, data); else state.income.others.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(g ? 'Revenu modifié.' : 'Revenu ajouté.');
  };
  if (g) $('oDel').onclick = () => {
    const idx = state.income.others.indexOf(g); state.income.others.splice(idx, 1); save(); closeSheet(); render();
    toast('Revenu supprimé.', () => { state.income.others.splice(idx, 0, g); save(); render(); });
  };
}

/* ---------- simulateur de paie : points × valeur du point × ancienneté → brut → cotisations → net → net imposable → impôt → taux ---------- */
const SIM_YEAR = 2026;      // année proposée par défaut ; les taux et barèmes sont à saisir
const SIM_KEYS = ['pmss', 'vp', 'vd', 'a1', 'a2', 'cet', 'csgd', 'csgnd', 'crds', 'ass', 'b1', 'x1', 'b2', 'x2', 'b3', 'x3', 'b4', 'x4', 'abp', 'abmin', 'abmax', 'qf', 'd1', 'd2', 'dr'];
const simDefaults = () => Object.assign({yr: String(SIM_YEAR), iry: String(SIM_YEAR)}, ...SIM_KEYS.map(k => ({[k]: ''})));
// Valeurs en vigueur en 2026 (cotisations au 1er janvier 2026, barème de l'impôt sur les revenus 2025)
const SIM_2026 = {yr: '2026', iry: '2026', pmss: '4005', vp: '6,9', vd: '0,4', a1: '4,01', a2: '9,72', cet: '0,14', ass: '98,25', csgd: '6,8', csgnd: '2,4', crds: '0,5',
  b1: '11600', x1: '11', b2: '29579', x2: '30', b3: '84577', x3: '41', b4: '181917', x4: '45', abp: '10', abmin: '509', abmax: '14555', qf: '1807', d1: '897', d2: '1483', dr: '45,25'};
// sections des fenêtres de valeurs : [titre, aide, lignes] ; une ligne = 1 ou 2 champs [clé, libellé, unité]
const SIM_PARAMS = [
  ['', '', [[['pmss', 'Plafond mensuel de la Sécurité sociale', '€']]]],
  ['Retraite de base', 'Plafonnée : jusqu’au plafond. Déplafonnée : sur tout le brut.', [[['vp', 'Plafonnée', '%'], ['vd', 'Déplafonnée', '%']]]],
  ['Retraite complémentaire et CEG', 'Tranche 1 : jusqu’au plafond. Tranche 2 : de 1 à 8 plafonds. CET : seulement si le brut dépasse le plafond.',
    [[['a1', 'Tranche 1', '%'], ['a2', 'Tranche 2', '%']], [['cet', 'CET', '%']]]],
  ['CSG et CRDS', 'Assiette : part du brut, jusqu’à 4 plafonds. Seule la CSG déductible réduit le net imposable.',
    [[['ass', 'Assiette', '%']], [['csgd', 'CSG déductible', '%'], ['csgnd', 'CSG non déductible', '%']], [['crds', 'CRDS', '%']]]]];
const SIM_IR = [
  ['Barème par part', 'Seuils par part de quotient familial. En dessous du seuil de la tranche 1 : 0 %.',
    [1, 2, 3, 4].map(n => [['b' + n, 'Tranche ' + n + ' : seuil', '€'], ['x' + n, 'Tranche ' + n + ' : taux', '%']])],
  ['Abattement pour frais', 'Appliqué au net imposable annuel, borné par le minimum et le maximum.', [[['abp', 'Taux', '%']], [['abmin', 'Minimum par an', '€'], ['abmax', 'Maximum par an', '€']]]],
  ['Quotient familial', '', [[['qf', 'Plafonnement par demi-part supplémentaire', '€']]]],
  ['Décote', 'Montant de la décote selon le foyer, puis taux appliqué à l’impôt.', [[['d1', 'Personne seule', '€'], ['d2', 'Couple', '€']], [['dr', 'Taux', '%']]]]];
const simNum = v => { const s = String(v ?? '').replace(/[\s €%]/g, '').replace(',', '.'); if (s === '') return 0; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
const EMP_KIND = {prevoyance: 'Prévoyance', sante: 'Complémentaire santé', retraite: 'Retraite complémentaire', autre: 'Autre cotisation'};
const EMP_SAL_ONLY = ['retraite', 'autre'];
const EMP_BASE = {brut: 'Tout le brut', t1: 'Tranche 1', t2: 'Tranche 2', fixe: 'Montant fixe par mois'};
const simEmp = () => state.income.simEmp || [];
// cotisations et net sur une période de `months` mois (plafonds multipliés d'autant : 1 pour un bulletin, 12 pour l'année)
function simCot(B, months, q) {
  const g = k => simNum(q[k]), P = g('pmss') * months;
  const t1 = Math.min(B, P), t2 = Math.max(0, Math.min(B, 8 * P) - P), span = {brut: B, t1, t2: Math.max(0, Math.min(B, 4 * P) - P)};
  let base = r2(Math.min(B, 4 * P) * g('ass') / 100 + Math.max(0, B - 4 * P)), reint = 0;
  const emp = {};
  simEmp().forEach(x => {          // part employeur : soumise à CSG/CRDS ; réintégrée au net imposable pour la complémentaire santé
    const k = x.base === 'fixe' ? months : (span[x.base] ?? B) / 100, er = EMP_SAL_ONLY.includes(x.kind) ? 0 : r2(simNum(x.emp) * k);
    emp[x.id] = {sal: r2(simNum(x.sal) * k), emp: er}; base += er; if (x.kind === 'sante') reint += er;
  });
  const std = [['Vieillesse plafonnée', g('vp'), g('vp') / 100 * t1], ['Vieillesse déplafonnée', g('vd'), g('vd') / 100 * B],
    ['Retraite complémentaire et CEG T1', g('a1'), g('a1') / 100 * t1], ['Retraite complémentaire et CEG T2', g('a2'), g('a2') / 100 * t2], ['CET', g('cet'), B > P ? g('cet') / 100 * (t1 + t2) : 0],
    ['CSG déductible à l’impôt sur le revenu', g('csgd'), g('csgd') / 100 * base],
    ['CSG/CRDS non déductible à l’impôt sur le revenu', g('csgnd') + g('crds'), (g('csgnd') + g('crds')) / 100 * base]];
  std.forEach(l => l[2] = r2(l[2]));          // chaque ligne du bulletin est arrondie au centime
  const stdCot = std.reduce((a, l) => a + l[2], 0), empCot = Object.values(emp).reduce((a, e) => a + e.sal, 0), cot = stdCot + empCot, net = B - cot;
  return {B, std, emp, stdCot, empCot, cot, net, imposable: r2(net + std[6][2] + reint)};
}
function simIR(rev, parts, couple, q) {          // impôt du foyer : quotient familial, plafonnement, décote
  const g = k => simNum(q[k]), bs = [0, g('b1'), g('b2'), g('b3'), g('b4'), Infinity], tx = [0, g('x1'), g('x2'), g('x3'), g('x4')];
  const bar = x => tx.reduce((s, t, i) => s + Math.max(0, Math.min(x, bs[i + 1]) - bs[i]) * t / 100, 0), tax = pt => bar(rev / pt) * pt;
  const slices = tx.map((t, i) => ({rate: t, base: Math.max(0, Math.min(rev / parts, bs[i + 1]) - bs[i]) * parts})).filter(z => z.rate > 0 && z.base > 0).map(z => Object.assign(z, {amount: z.base * z.rate / 100}));
  const base = couple ? 2 : 1, raw = tax(parts);
  let t = raw, cap = 0;
  if (parts > base) { const floor = tax(base) - (parts - base) * 2 * g('qf'); if (floor > t) { cap = floor - t; t = floor; } }
  const dec = Math.min(t, Math.max(0, g(couple ? 'd2' : 'd1') - g('dr') / 100 * t));
  return {raw, cap, dec, tax: t - dec, slices};
}
function simModel(p, q, primes) {
  const n = k => simNum(p[k]);
  if (['pts', 'pv', 'anc', 'parts', 'oth2', 'ratem', 'm13p'].some(k => Number.isNaN(n(k))) || Object.keys(simDefaults()).some(k => k !== 'yr' && k !== 'iry' && Number.isNaN(simNum(q[k])))) return null;
  const Bm = n('pts') * n('pv') * (1 + n('anc') / 100), mo = simCot(Bm, 1, q);
  const comps = [];
  if (p.m13 === '1') comps.push({label: '13e mois', id: 'm13', B: Bm * (n('m13p') || 100) / 100, times: 1});
  primes.forEach(x => { const v = k => simNum(x[k]);
    const B = x.mode === 'pts' ? v('pts') * n('pv') : v('pct') / 100 * (x.base === 'libre' ? v('baseVal') : Bm), t = v('times') || 1;
    comps.push({label: x.label || 'Prime', B: B * t, times: t, id: x.id, one: B}); });
  let prev = simCot(12 * Bm, 12, q);
  comps.forEach(c => { const cur = simCot(prev.B + c.B, 12, q); c.cot = cur.cot - prev.cot; c.net = cur.net - prev.net; c.imposable = cur.imposable - prev.imposable; prev = cur; });
  const ann = prev, other = n('oth2'), couple = p.sit === 'couple';
  const abat = Math.min(ann.imposable, Math.max(simNum(q.abmin), Math.min(simNum(q.abmax), ann.imposable * simNum(q.abp) / 100)));
  const rni = ann.imposable - abat + other, parts = n('parts') || (couple ? 2 : 1), ir = simIR(rni, parts, couple, q);
  const income = ann.imposable + other, auto = income > 0 ? ir.tax / income * 100 : 0, rate = n('ratem') > 0 ? n('ratem') : Math.round(auto * 10 + 1e-9) / 10;
  const tax = x => r2(x * rate / 100), pay = mo.net - tax(mo.imposable);
  comps.forEach(c => { c.tax = tax(c.imposable); c.pay = c.net - c.tax; });
  const year = 12 * pay + comps.reduce((a, c) => a + c.pay, 0);
  return {brut: Bm, mo, comps, ann, abat, other, rni, parts, ir, auto, rate, manual: n('ratem') > 0, pay, taxM: tax(mo.imposable), year, brutYear: ann.B};
}
let simSel = '';          // mois simulé : '' = mois normal, sinon identifiant du 13e mois ('m13') ou d'une prime
function renderSim() {
  const p = state.income.sim = Object.assign({pts: '', pv: '', anc: '', sit: 'seul', parts: '1', oth2: '', ratem: '', m13: '0', m13p: '100'}, state.income.sim || {});
  const q = state.income.simParams = Object.assign(simDefaults(), state.income.simParams || {});
  const primes = state.income.simPrimes = Array.isArray(state.income.simPrimes) ? state.income.simPrimes : [];
  if (!Array.isArray(state.income.simEmp)) state.income.simEmp = [];
  const fld = (k, label, sub, cls, ph) => `<div class="fl"><span>${label}${sub ? '<small>' + sub + '</small>' : ''}</span>
    <div class="suffix ${cls}"><input inputmode="decimal" data-sim="${k}" value="${esc(p[k])}" placeholder="${ph}"></div></div>`;
  $('incSim').innerHTML = `<h2 class="first">Profil fiscal</h2>
    <div class="card"><div class="calc"><div><span>Situation</span><span id="sProSit"></span></div><div><span>Nombre de parts</span><span id="sProParts"></span></div>
      <div id="sProOth"><span>Autres revenus du foyer</span><span id="sProOthV"></span></div><div id="sProRate"><span>Taux imposé</span><span id="sProRateV"></span></div></div>
      <div class="stack"><button class="btn sec" id="sEditPro" type="button">Modifier le profil</button></div></div>
    <h2>Rémunération</h2>
    <div class="card"><div class="fgrid">
    ${fld('pts', 'Coefficient', 'nombre de points', 'nosfx', '0')}
    ${fld('pv', 'Valeur du point', 'en euros, trois décimales', '', '0,000')}
    ${fld('anc', 'Ancienneté', 'majoration du brut', 'pct', '0')}</div>
    <div class="calc mt3"><div class="strong"><span>Brut mensuel</span><span id="sBrut"></span></div></div></div>
    <h2>13e mois et primes</h2>
    <div class="card"><label class="chk mt0"><input type="checkbox" data-sim="m13" ${p.m13 === '1' ? 'checked' : ''}>Verser un 13e mois</label>
      <div id="sM13" ${p.m13 === '1' ? '' : 'hidden'}><div class="fgrid mt2">${fld('m13p', '13e mois', 'en % du brut mensuel', 'pct', '100')}</div></div>
      <div id="sPrimes" class="list mt3"></div>
      <div class="stack"><button class="btn sec" id="sAddPr" type="button">Ajouter une prime</button></div></div>
    <h2>Cotisations salariales</h2>
    <div class="card"><div class="grp in mt0"><span>Cotisations standard</span><span id="sStd"></span></div>
      <div class="calc" id="sLines"></div>
      <p class="hint">Taux réglementaires, communs à tous les employeurs : modifiables dans « Valeurs de l’année ».</p>
      <div class="grp in mt3"><span>Propres à votre employeur</span><span id="sEmpTot"></span></div>
      <div id="empList" class="list"></div>
      <p class="hint" id="empNone">Prévoyance, complémentaire santé, retraite complémentaire et autres retenues : à reprendre de votre bulletin de paie.</p>
      <div class="stack"><button class="btn sec" id="sAddEmp" type="button">Ajouter une cotisation</button></div>
      <div class="calc mt3"><div class="tot"><span>Total des cotisations</span><span id="sCot"></span></div></div></div>
    <h2>Construction du net à payer</h2>
    <div class="card"><div id="sSelW" class="mb2"><label class="f mt0" for="sSel">Mois simulé</label><select id="sSel"></select></div>
      <div class="calc flow" id="sBuild"></div>
      <div class="calc flow" id="sIR"></div>
      <div class="calc flow"><div><span>Taux moyen calculé</span><span id="sAuto"></span></div><div class="strong"><span>Taux retenu</span><span id="sRate"></span></div></div>
      <div class="calc flow" id="sPayB"></div>
      <div class="hero neu line mt3"><span class="lbl" id="sPayLbl">Net à payer par mois</span><span class="num" id="sPay"></span><span class="lbl" id="sHeroSub"></span></div>
      <div class="calc flow mt3" id="sComps"></div>
      <div class="calc flow"><div class="tot"><span>Net à payer sur l’année</span><span id="sYear"></span></div></div>
      <p class="err" id="simErr"></p>
      <div class="stack"><button class="btn sec" id="sUse" type="button">Utiliser comme salaire par défaut</button></div></div>
    <h2>Valeurs de l’année</h2>
    <div class="list"><button class="row" type="button" data-yr="cot"><span class="t"><b>Cotisations</b><span id="sYrCot"></span></span><span class="chev"></span></button>
      <button class="row" type="button" data-yr="ir"><span class="t"><b>Barème de l’impôt</b><span id="sYrIr"></span></span><span class="chev"></span></button></div>
    <div class="stack"><button class="btn sec" id="sResetYr" type="button">Réinitialiser aux valeurs 2026</button></div>`;
  let r = null;
  const show = () => {
    r = simModel(p, q, primes); const has = !!r && r.brut > 0, d = '–', v = x => has ? eur.format(r2(x)) : d, set = (id, t) => $(id).textContent = t;
    const couple = p.sit === 'couple', parts = simNum(p.parts) || (couple ? 2 : 1), oth = simNum(p.oth2) || 0, rm = simNum(p.ratem) || 0;
    set('sProSit', couple ? 'Couple' : 'Personne seule'); set('sProParts', String(parts).replace('.', ','));
    $('sProOth').hidden = !oth; set('sProOthV', eur.format(oth)); $('sProRate').hidden = !rm; set('sProRateV', pctTxt(rm));
    set('sYrCot', 'Au 1er janvier ' + (q.yr || '') + ' · plafond ' + eur.format(simNum(q.pmss) || 0)); set('sYrIr', 'Impôt ' + (q.iry || '') + ' · tranches de ' + pctTxt(simNum(q.x1) || 0) + ' à ' + pctTxt(simNum(q.x4) || 0));
    set('simErr', r ? '' : 'Une valeur n’est pas un nombre valide.');
    const opts = has ? r.comps : [];
    if (simSel && !opts.some(c => c.id === simSel)) simSel = '';
    $('sSelW').hidden = !opts.length;
    $('sSel').innerHTML = '<option value="">Mois normal</option>' + opts.map(c => `<option value="${esc(c.id)}" ${c.id === simSel ? 'selected' : ''}>${c.id === 'm13' ? 'Mois du 13e mois' : 'Mois avec ' + esc(c.label)}</option>`).join('');
    const cm = opts.find(c => c.id === simSel) || null, nb = cm ? cm.times : 1, zero = {B: 0, cot: 0, net: 0, imposable: 0, tax: 0, pay: 0};
    const ex = cm ? Object.fromEntries(Object.keys(zero).map(f => [f, cm[f] / nb])) : zero;      // part d'un seul versement
    const mB = has ? r.brut + ex.B : 0, mCot = has ? r.mo.cot + ex.cot : 0, mNet = has ? r.mo.net + ex.net : 0, mImp = has ? r.mo.imposable + ex.imposable : 0, mTax = has ? r.taxM + ex.tax : 0, mPay = has ? r.pay + ex.pay : 0;
    set('sBrut', v(has && r.brut)); set('sCot', has ? '−' + eur.format(r2(mCot)) : d); 
    const reint = has ? r2(mImp - mNet) : 0;
    $('sBuild').innerHTML = has ? `<div><span>Brut mensuel</span><span>${eur.format(r2(r.brut))}</span></div>
      ${cm ? `<div><span>${esc(cm.label)}</span><span>+${eur.format(r2(ex.B))}</span></div>
      <div class="strong"><span>Brut du mois</span><span>${eur.format(r2(mB))}</span></div>` : ''}
      <div><span>Cotisations salariales</span><span>−${eur.format(r2(mCot))}</span></div>
      <div class="strong"><span>Net avant impôts</span><span>${eur.format(r2(mNet))}</span></div>
      ${reint > 0.005 ? `<div><span>Éléments réintégrés à l’impôt</span><span>+${eur.format(reint)}</span></div>` : ''}
      <div class="strong"><span>Net imposable</span><span>${eur.format(r2(mImp))}</span></div>` : '<div><span class="mut">Renseignez le coefficient et la valeur du point.</span><span></span></div>';
    $('sPayB').innerHTML = has ? `<div><span>Net avant impôts</span><span>${eur.format(r2(mNet))}</span></div>
      <div><span>Impôts prélevés <span class="mut">${pctTxt(r2(r.rate))} du net imposable</span></span><span>−${eur.format(r2(mTax))}</span></div>` : '';
    set('sRate', has ? pctTxt(r2(r.rate)) + (r.manual ? ' (imposé)' : '') : d); set('sAuto', has ? pctTxt(r2(r.auto)) : d); set('sPay', v(has && mPay)); set('sYear', v(has && r.year));
    set('sPayLbl', cm ? (cm.id === 'm13' ? 'Net à payer le mois du 13e mois' : 'Net à payer le mois avec ' + cm.label) : 'Net à payer par mois');
    set('sHeroSub', has ? (cm ? 'Mois normal ' + eur.format(r2(r.pay)) + ' + ' + cm.label + ' ' + eur.format(r2(ex.pay)) : r.comps.length ? 'Chaque mois, hors 13e mois et primes' : 'Chaque mois') : 'Renseignez le coefficient et la valeur du point.');
    const row = l => `<div><span>${esc(l[0])}${l[1] !== null ? ' <span class="mut">' + pctTxt(r2(l[1])) + '</span>' : ''}</span><span>${eur.format(r2(l[2]))}</span></div>`;
    $('sLines').innerHTML = has ? r.mo.std.filter(l => l[2] > 0).map(row).join('') + (cm ? `<div><span>${esc(cm.label)} <span class="mut">cotisations</span></span><span>${eur.format(r2(ex.cot))}</span></div>` : '') : '<div><span class="mut">Renseignez le coefficient et la valeur du point.</span><span></span></div>';
    set('sStd', has ? eur.format(r2(r.mo.stdCot + ex.cot)) : d); set('sEmpTot', has ? eur.format(r2(r.mo.empCot)) : d);
    $('empList').hidden = !simEmp().length; $('empNone').hidden = simEmp().length > 0;
    $('empList').innerHTML = simEmp().map(x => { const a = has && r.mo.emp[x.id], fix = x.base === 'fixe', val = k => fix ? eur.format(simNum(x[k]) || 0) : pctTxt(simNum(x[k]) || 0);
      return `<button class="row" type="button" data-emp="${esc(x.id)}"><span class="dot dep"></span><span class="t"><b>${esc(x.label || EMP_KIND[x.kind])}</b><span>${x.label ? EMP_KIND[x.kind] + ' · ' : ''}${EMP_BASE[x.base]} · salarié ${val('sal')}${EMP_SAL_ONLY.includes(x.kind) ? '' : ' · employeur ' + val('emp')}</span></span>
        <span class="v">${a ? eur.format(r2(a.sal)) : ''}</span><span class="chev"></span></button>`; }).join('');
    $('sIR').innerHTML = has ? `<div><span>Net imposable annuel</span><span>${eur.format(r2(r.ann.imposable))}</span></div>
      <div><span>Abattement de ${pctTxt(r2(simNum(q.abp)))}</span><span>−${eur.format(r2(r.abat))}</span></div>
      ${r.other ? `<div><span>Autres revenus du foyer</span><span>${eur.format(r2(r.other))}</span></div>` : ''}
      <div class="strong"><span>Revenu net imposable</span><span>${eur.format(r2(r.rni))}</span></div>
      ${r.ir.slices.map(z => `<div><span class="mut">${pctTxt(z.rate)} sur ${eur.format(r2(z.base))}</span><span>${eur.format(r2(z.amount))}</span></div>`).join('')}
      <div><span>Impôt selon le barème <span class="mut">${String(r2(r.parts)).replace('.', ',')} part${r.parts > 1 ? 's' : ''}</span></span><span>${eur.format(r2(r.ir.raw))}</span></div>
      ${r.ir.cap > 0.005 ? `<div><span>Plafonnement du quotient familial</span><span>+${eur.format(r2(r.ir.cap))}</span></div>` : ''}
      ${r.ir.dec > 0.005 ? `<div><span>Décote</span><span>−${eur.format(r2(r.ir.dec))}</span></div>` : ''}
      <div class="strong"><span>Impôt annuel du foyer</span><span>${eur.format(r2(r.ir.tax))}</span></div>` : '<div><span class="mut">Le calcul apparaît dès que le brut est connu.</span><span></span></div>';
    $('sComps').innerHTML = has ? `<div><span>12 mois <span class="mut">net à payer × 12</span></span><span>${eur.format(r2(12 * r.pay))}</span></div>` + r.comps.map(c => `<div><span>${esc(c.label)} <span class="mut">brut ${eur.format(r2(c.B))}</span></span><span>${eur.format(r2(c.pay))}</span></div>`).join('') : '';
    $('sPrimes').innerHTML = primes.length ? primes.map(x => { const c = has && r.comps.find(y => y.id === x.id);
      return `<button class="row" type="button" data-pr="${esc(x.id)}"><span class="dot tam"></span><span class="t"><b>${esc(x.label || 'Prime')}</b><span>${x.mode === 'pts' ? esc(String(x.pts || 0).replace('.', ',')) + ' points' : pctTxt(simNum(x.pct) || 0) + ' ' + (x.base === 'libre' ? 'd’une valeur brute' : 'du brut mensuel')}${simNum(x.times) > 1 ? ' · ' + simNum(x.times) + ' fois par an' : ''}</span></span>
        <span class="v">${c ? eur.format(r2(c.B)) : ''}</span><span class="chev"></span></button>`; }).join('') : '';
    $('sPrimes').hidden = !primes.length;
    $('sUse').disabled = !has;
  };
  $('incSim').querySelectorAll('[data-sim]').forEach(i => { const h = () => { p[i.dataset.sim] = i.type === 'checkbox' ? (i.checked ? '1' : '0') : i.value;
      if (i.dataset.sim === 'm13') $('sM13').hidden = !i.checked; save(); show(); }; i.oninput = h; if (i.type === 'checkbox') i.onchange = h; });
  $('sSel').onchange = () => { simSel = $('sSel').value; show(); };
  $('sResetYr').onclick = () => confirmSheet('Réinitialiser les valeurs ?', 'Les cotisations et le barème de l’impôt reprennent les valeurs en vigueur en 2026. Les cotisations propres à votre employeur ne changent pas.', 'Réinitialiser', () => {
    const prev = state.income.simParams;
    state.income.simParams = Object.assign(simDefaults(), SIM_2026);
    save(); renderSim(); toast('Valeurs 2026 rétablies.', () => { state.income.simParams = prev; save(); renderSim(); });
  });
  $('sEditPro').onclick = () => profSheet();
  $('sAddPr').onclick = () => primeSheet(null);
  $('sAddEmp').onclick = () => empSheet(null);
  $('empList').onclick = e => { const b = e.target.closest('[data-emp]'); if (b) empSheet(b.dataset.emp); };
  $('sPrimes').onclick = e => { const b = e.target.closest('[data-pr]'); if (b) primeSheet(b.dataset.pr); };
  $('incSim').querySelectorAll('[data-yr]').forEach(b => b.onclick = () => paramSheet(b.dataset.yr));
  $('sUse').onclick = () => {
    if (!r || r.brut <= 0) return;
    confirmSheet('Utiliser cette simulation ?', `Net à payer ${eur.format(r2(r.pay))}, imposable ${eur.format(r2(r.mo.imposable))}, taux ${pctTxt(r2(r.rate))}. Cela remplace le salaire par défaut à partir de ${mLabel(viewMonth).toLowerCase()}.`, 'Remplacer', () => {
      const prev = state.income.default;
      state.income.default = {from: mStr(viewMonth), net: r2(r.pay), imposable: r2(r.mo.imposable), rate: r2(r.rate)};
      save(); render(); toast('Salaire par défaut mis à jour.', () => { state.income.default = prev; save(); render(); });
    });
  };
  show();
}
function profSheet() {
  const p = state.income.sim, v = k => esc(String(p[k] ?? ''));
  openSheet(`<h3>Profil fiscal</h3>
    <form id="pfForm" novalidate>
      <label class="f" for="pfSit">Situation du foyer fiscal</label><select id="pfSit"><option value="seul" ${p.sit !== 'couple' ? 'selected' : ''}>Personne seule</option><option value="couple" ${p.sit === 'couple' ? 'selected' : ''}>Couple</option></select>
      <label class="f" for="pfParts">Nombre de parts</label><div class="suffix nosfx"><input inputmode="decimal" id="pfParts" value="${v('parts')}" placeholder="1"></div>
      <p class="hint">Quotient familial : 1 pour une personne seule, 2 pour un couple, puis 0,5 par enfant (1 à partir du troisième).</p>
      <label class="f" for="pfOth">Autres revenus du foyer</label><div class="suffix"><input inputmode="decimal" id="pfOth" value="${v('oth2')}" placeholder="0"></div>
      <p class="hint">Revenus nets imposables par an, hors votre salaire (conjoint, autres sources).</p>
      <label class="f" for="pfRate">Taux de prélèvement imposé</label><div class="suffix pct"><input inputmode="decimal" id="pfRate" value="${v('ratem')}" placeholder="auto"></div>
      <p class="hint">Facultatif : remplace le taux calculé, par exemple le taux indiqué par l’administration fiscale.</p>
      <p class="err" id="pfErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button></div></form>`);
  $('pfForm').onsubmit = ev => {
    ev.preventDefault();
    const o = {sit: $('pfSit').value, parts: $('pfParts').value.trim(), oth2: $('pfOth').value.trim(), ratem: $('pfRate').value.trim()};
    if (['parts', 'oth2', 'ratem'].some(k => Number.isNaN(simNum(o[k])))) return void ($('pfErr').textContent = 'Une valeur n’est pas un nombre valide.');
    Object.assign(p, o); closeSheet(); save(); renderSim(); toast('Profil enregistré.');
  };
}
function paramSheet(group) {
  const q = state.income.simParams, cot = group === 'cot', yk = cot ? 'yr' : 'iry', def = simDefaults();
  const secs = cot ? SIM_PARAMS : SIM_IR;
  const keys = [yk, ...secs.flatMap(s => s[2].flat().map(f => f[0]))];
  const fld = ([k, l, u]) => `<div><label class="f" for="pm_${k}">${l}</label><div class="suffix ${u === '%' ? 'pct' : ''}"><input inputmode="decimal" id="pm_${k}" value="${esc(q[k])}"></div></div>`;
  const fields = `<label class="f" for="pm_${yk}">${cot ? 'Année' : 'Année de l’impôt'}</label><div class="suffix nosfx"><input inputmode="numeric" id="pm_${yk}" value="${esc(q[yk])}"></div>`
    + secs.map(([t, h, rows]) => `${t ? `<h3 class="sub">${t}</h3>` : ''}${rows.map(r => r.length > 1 ? `<div class="two">${r.map(fld).join('')}</div>` : fld(r[0])).join('')}${h ? `<p class="hint">${h}</p>` : ''}`).join('');
  openSheet(`<h3>${cot ? 'Cotisations' : 'Barème de l’impôt'}</h3>
    <form id="pmForm" novalidate>
      <p class="hint mt0">${cot ? 'Barèmes du secteur privé au 1er janvier. Modifiez-les à chaque changement d’année.' : 'Barème de l’impôt sur le revenu de l’année, appliqué aux revenus de l’année précédente. Vérifiez les montants de la décote chaque année.'}</p>
      ${fields}
      <p class="err" id="pmErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button><button class="btn sec" type="button" id="pmReset">Vider les valeurs</button></div></form>`);
  $('pmReset').onclick = () => { keys.forEach(k => $('pm_' + k).value = def[k]); };
  $('pmForm').onsubmit = ev => {
    ev.preventDefault();
    if (keys.slice(1).some(k => Number.isNaN(simNum($('pm_' + k).value)))) return void ($('pmErr').textContent = 'Une valeur n’est pas un nombre valide.');
    keys.forEach(k => q[k] = $('pm_' + k).value.trim()); closeSheet(); save(); renderSim(); toast('Valeurs enregistrées.');
  };
}
function empSheet(id) {
  const list = state.income.simEmp, x = id ? list.find(y => y.id === id) : null, v = k => x && x[k] !== undefined ? esc(String(x[k])) : '', kind = x ? x.kind : 'prevoyance';
  const hints = {prevoyance: 'La part employeur s’ajoute à la base de la CSG/CRDS, sans alourdir le net imposable.', sante: 'La part employeur s’ajoute à la base de la CSG/CRDS et au net imposable.', retraite: 'Complète la retraite complémentaire standard (taux supérieur, tranche supplémentaire…). Retenue sur le salarié uniquement.', autre: 'Retenue sur le salarié uniquement (APEC, cotisation syndicale…).'};
  openSheet(`<h3>${x ? 'Modifier la cotisation' : 'Ajouter une cotisation'}</h3>
    <form id="emForm" novalidate>
      <label class="f" for="emKind">Type</label><select id="emKind">${Object.entries(EMP_KIND).map(([k, l]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="hint" id="emHint"></p>
      <label class="f" for="emLab">Libellé</label><input type="text" id="emLab" maxlength="40" value="${v('label')}" placeholder="Ex. : T1, TA, mutuelle">
      <label class="f" for="emBase">Calculée sur</label><select id="emBase">${Object.entries(EMP_BASE).map(([k, l]) => `<option value="${k}" ${(x ? x.base : 't1') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="hint" id="emBaseHint"></p>
      <label class="f" for="emSal">Part salarié</label><div class="suffix" id="emSalBox"><input inputmode="decimal" id="emSal" value="${v('sal')}" placeholder="0"></div>
      <div id="emEmpRow"><label class="f" for="emEmp">Part employeur</label><div class="suffix" id="emEmpBox"><input inputmode="decimal" id="emEmp" value="${v('emp')}" placeholder="0"></div></div>
      <p class="hint">Sur un bulletin où les lignes sont fusionnées, indiquez les valeurs totales.</p>
      <p class="err" id="emErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>${x ? '<button class="btn danger" type="button" id="emDel">Supprimer</button>' : ''}</div></form>`);
  const cur = () => $('emKind').value;
  const sync = () => { const k = cur(), pct = $('emBase').value !== 'fixe';
    $('emHint').textContent = hints[k]; $('emEmpRow').hidden = EMP_SAL_ONLY.includes(k);
    $('emBaseHint').textContent = pct ? (['t1', 't2'].includes($('emBase').value) ? 'Tranche 1 : jusqu’au plafond de la Sécurité sociale. Tranche 2 : du plafond à quatre plafonds.' : '') : 'Montant en euros prélevé chaque mois.';
    $('emSalBox').classList.toggle('pct', pct); $('emEmpBox').classList.toggle('pct', pct); $('emBaseHint').hidden = !$('emBaseHint').textContent; };
  $('emKind').onchange = sync; $('emBase').onchange = sync; sync();
  if ($('emDel')) $('emDel').onclick = () => { const k = list.indexOf(x); list.splice(k, 1); closeSheet(); save(); renderSim(); toast('Cotisation supprimée.', () => { list.splice(k, 0, x); save(); renderSim(); }); };
  $('emForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('emErr').textContent = m), k = cur();
    const o = {id: x ? x.id : uid(), kind: k, label: $('emLab').value.trim().replace(/\s+/g, ' '), base: $('emBase').value, sal: $('emSal').value.trim(), emp: EMP_SAL_ONLY.includes(k) ? '' : $('emEmp').value.trim()};
    if (Number.isNaN(simNum(o.sal)) || Number.isNaN(simNum(o.emp))) return err('Une valeur n’est pas un nombre valide.');
    if (!simNum(o.sal) && !simNum(o.emp)) return err('Indiquez au moins une valeur.');
    if (k === 'autre' && !o.label) return err('Indiquez un libellé.');
    if (x) Object.assign(x, o); else list.push(o);
    closeSheet(); save(); renderSim(); toast(x ? 'Cotisation modifiée.' : 'Cotisation ajoutée.');
  };
}
function primeSheet(id) {
  const list = state.income.simPrimes, x = id ? list.find(y => y.id === id) : null, v = k => x && x[k] !== undefined ? esc(String(x[k])) : '';
  const mode = x ? x.mode : 'pct', base = x ? x.base : 'mens';
  const radios = (name, opts, cur) => `<div class="seg two" role="radiogroup">${opts.map(([val, l]) => `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}>${l}</label>`).join('')}</div>`;
  openSheet(`<h3>${x ? 'Modifier la prime' : 'Ajouter une prime'}</h3>
    <form id="prForm" novalidate>
      <label class="f" for="prLab">Libellé</label><input type="text" id="prLab" maxlength="40" value="${v('label')}" placeholder="Ex. : prime de fin d’année">
      <label class="f">Calcul</label>${radios('prMode', [['pct', 'Pourcentage'], ['pts', 'Nombre de points']], mode)}
      <div id="prPct" ${mode === 'pct' ? '' : 'hidden'}>
        <label class="f" for="prPc">Pourcentage</label><div class="suffix pct"><input inputmode="decimal" id="prPc" value="${v('pct')}" placeholder="0"></div>
        <label class="f">Appliqué à</label>${radios('prBase', [['mens', 'Brut mensuel'], ['libre', 'Valeur brute libre']], base)}
        <div id="prFree" ${base === 'libre' ? '' : 'hidden'}><label class="f" for="prBv">Valeur brute</label><div class="suffix"><input inputmode="decimal" id="prBv" value="${v('baseVal')}" placeholder="0"></div></div></div>
      <div id="prPts" ${mode === 'pts' ? '' : 'hidden'}><label class="f" for="prPt">Nombre de points</label><div class="suffix nosfx"><input inputmode="decimal" id="prPt" value="${v('pts')}" placeholder="0"></div>
        <p class="hint">Multiplié par la valeur du point du simulateur.</p></div>
      <label class="f" for="prN">Versements par an</label><div class="suffix nosfx"><input inputmode="decimal" id="prN" value="${x ? v('times') : '1'}" placeholder="1"></div>
      <p class="err" id="prErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>${x ? '<button class="btn danger" type="button" id="prDel">Supprimer</button>' : ''}</div></form>`);
  const cur = n => document.querySelector(`#prForm input[name=${n}]:checked`).value;
  document.querySelectorAll('#prForm input[type=radio]').forEach(i => i.onchange = () => { const m = cur('prMode'); $('prPct').hidden = m !== 'pct'; $('prPts').hidden = m !== 'pts'; $('prFree').hidden = cur('prBase') !== 'libre'; });
  if ($('prDel')) $('prDel').onclick = () => { const k = list.indexOf(x); list.splice(k, 1); closeSheet(); save(); renderSim(); toast('Prime supprimée.', () => { list.splice(k, 0, x); save(); renderSim(); }); };
  $('prForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('prErr').textContent = m), m = cur('prMode'), b = cur('prBase');
    const o = {id: x ? x.id : uid(), label: $('prLab').value.trim().replace(/\s+/g, ' '), mode: m, base: b, pct: $('prPc').value.trim(), baseVal: $('prBv').value.trim(), pts: $('prPt').value.trim(), times: $('prN').value.trim() || '1'};
    if (!o.label) return err('Indiquez un libellé.');
    const need = m === 'pct' ? ['pct'].concat(b === 'libre' ? ['baseVal'] : []) : ['pts'];
    if (need.some(k => !simNum(o[k]) || Number.isNaN(simNum(o[k])))) return err('Indiquez une valeur supérieure à 0.');
    if (Number.isNaN(simNum(o.times)) || simNum(o.times) < 1) return err('Le nombre de versements doit être d’au moins 1.');
    if (x) Object.assign(x, o); else list.push(o);
    closeSheet(); save(); renderSim(); toast(x ? 'Prime modifiée.' : 'Prime ajoutée.');
  };
}
/* sous-onglets de Revenus */
document.querySelectorAll('#incMode input').forEach(i => i.onchange = () => {
  const sim = i.value === 'sim' && i.checked; $('incMain').hidden = sim; $('incSim').hidden = !sim; window.scrollTo(0, 0);
});
