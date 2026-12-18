/* ---------- séance mensuelle ---------- */
// La séance de fin du mois M (salaire M) prépare le mois M+1 = viewMonth.
const sesFor = M => state.sessions.find(s => s.month === mStr(M));
function paidFrom() {          // premier mois dont la part de provision n'est pas encore versée
  const v = state.sessions.filter(s => s.status === 'valid').map(s => mIdx(s.month) + 2);
  return Math.max(nowIdx + 1, ...v);
}
function parseNum(v) {
  const s = String(v ?? '').replace(/[\s €]/g, '').replace(',', '.').replace('−', '-');
  if (s === '' || s === '-') return null;
  const n = Number(s); return Number.isFinite(n) ? r2(n) : NaN;
}
function computeSession(M, d) {
  const P = M + 1, t = byRole('tampon')[0], e = byRole('epargne')[0], deps = byRole('depenses');
  const sal = salaryTotal(M), net = sal ? sal.net : null, bal = id => parseNum(d.balances[id]);
  const gifts = giftsFunding(P).map(g => ({g, v: g.amount}));
  const giftSum = r2(gifts.reduce((s, x) => s + x.v, 0));
  const missing = [];
  if (!t) missing.push('un compte tampon'); if (!e) missing.push('un compte épargne');
  if (!sal) missing.push('le salaire de ' + mLabel(M).toLowerCase() + ' (onglet Revenus)');
  [t, ...deps].filter(Boolean).forEach(a => { const b = bal(a.id); if (b === null || Number.isNaN(b)) missing.push('le solde de ' + a.name); });
  state.expenses.forEach(x => {
    if (calcOf(x) === 'tickets' && occurs(x, P) && !isPaused(x, P) && ticketQty(x, P) === null) missing.push('le nombre de tickets « ' + x.name + ' »');
    if (isPeage(x) && mIdx(x.start) === P && peageUse(x, P) === null) missing.push('le péage « ' + x.name + ' » prélevé en ' + mLabel(P, true) + ' (0 si non utilisé)');
  });
  const ded = peageDeduct(M), dd = id => ded[id] || 0;
  const per = monthTotals(P), tr = [], lines = [];
  let savings = null;
  if (!missing.length) {
    let sum = 0;
    const det = (b, pe, bu) => 'solde\u00a0' + eur.format(b) + (pe ? ' − péages\u00a0' + eur.format(pe) : '') + (bu ? ' − tampon\u00a0' + eur.format(bu) : '');
    deps.forEach(a => { const r = r2(bal(a.id) - dd(a.id) - (a.buffer || 0)); sum += r; lines.push([a.name + ' : ' + det(bal(a.id), dd(a.id), a.buffer || 0), r]); });
    const rt = r2(bal(t.id) - (t.buffer || 0)); sum += rt; lines.push([t.name + ' : ' + det(bal(t.id), 0, t.buffer || 0), rt]);
    lines.push([sal.extras.length ? 'Salaires nets à payer : ' + ['principal\u00a0' + eur.format(sal.base.net), ...sal.extras.map(x => x.label + '\u00a0' + eur.format(x.net))].join(' + ') : 'Salaire net à payer', -net]);
    if (giftSum) lines.push(['Dons alimentant ' + mLabel(P, true), -giftSum]);
    savings = r2(sum - net - giftSum);
  }
  deps.forEach(a => {
    const b = bal(a.id), need = per[a.id] || 0;
    const amt = b === null || Number.isNaN(b) ? null : r2(Math.max(0, need + (a.buffer || 0) - (b - dd(a.id))));
    tr.push({key: 'b:' + a.id, kind: 'Budget', from: t ? t.name : 'Tampon', to: a.name, amount: amt,
      detail: `Dépenses ${eur.format(need)} + tampon ${eur.format(a.buffer || 0)} − solde ${b === null || Number.isNaN(b) ? '?' : eur.format(b)}${dd(a.id) ? ' + péages à prélever ' + eur.format(dd(a.id)) : ''}`});
  });
  const parts = state.provisions.map(p => ({p, v: r2(pPart(p, P))})).filter(x => x.v > 0);
  if (parts.length) tr.push({key: 'p', kind: 'Provisions', from: t ? t.name : 'Tampon', to: e ? e.name : 'Épargne',
    amount: r2(parts.reduce((s, x) => s + x.v, 0)), detail: parts.map(x => x.p.name + ' ' + eur.format(x.v)).join(' · ')});
  state.provisions.forEach(p => { const v = pPayout(p, P); if (v > 0) {
    const acc = state.accounts.find(a => a.id === p.payAccountId);
    tr.push({key: 'd:' + p.id, kind: 'Mise en dépense', from: e ? e.name : 'Épargne', to: acc ? acc.name : '?', amount: r2(v), detail: p.name});
  }});
  if (savings !== null) tr.push(savings >= 0
    ? {key: 's', kind: 'Épargne', from: t.name, to: e.name, amount: savings, detail: 'Épargne du mois'}
    : {key: 's', kind: 'Épargne', from: e.name, to: t.name, amount: -savings, detail: 'Épargne négative : on reprend sur l’épargne'});
  return {missing, savings, lines, transfers: tr};
}
function newDraft(M) { return {month: mStr(M), status: 'draft', balances: {}, checks: {}}; }

let sesTimer;
function saveSoon() { clearTimeout(sesTimer); sesTimer = setTimeout(save, 400); }

const sesOpen = {};            // bilans passés ou à venir ouverts en saisie
const endOf = i => new Date(Math.floor(i / 12), i % 12 + 1, 0).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
function renderSeance() {
  const P = viewMonth, M = P - 1, s = sesFor(M), cur = nowIdx, when = M < cur ? 'past' : M > cur ? 'future' : 'now';
  const st = !s ? (when === 'past' ? ['Non fait', 'todo'] : when === 'future' ? ['À venir', 'todo'] : ['À faire', 'todo'])
    : s.imported ? ['Importé', 'imp'] : s.status === 'valid' ? ['Validé le ' + new Date(s.validatedAt).toLocaleDateString('fr-FR'), 'ok'] : ['En cours de saisie', 'run'];
  $('sesHead').innerHTML = `${monthNav('id="sPrev"', 'id="sNext"', 'Fin ' + mLabel(M).toLowerCase(), {sub: 'Prépare ' + mLabel(P).toLowerCase()})}
    <div class="bhead"><span class="pill ${st[1]}">${esc(st[0])}</span>
      ${when !== 'now' ? `<button class="linkbtn" id="sNow" type="button" aria-label="Revenir au bilan de fin ${esc(mLabel(cur).toLowerCase())}">Revenir à ${esc(mLabel(cur, true).toLowerCase())}</button>` : ''}</div>
    <div class="steps" id="sesSteps"></div>`;
  $('sPrev').onclick = () => { viewMonth--; render(); };
  $('sNext').onclick = () => { viewMonth++; render(); };
  if (when !== 'now') $('sNow').onclick = () => { viewMonth = cur + 1; render(); };
  if (s && s.status === 'valid') renderValidated(s, when);
  else if (!s && when !== 'now' && !sesOpen[M]) renderNoSession(M, when);
  else renderDraft(M, s, when);
  renderHistory();
}
// Fenêtre de calcul d'un solde : solde relevé, puis montants ajoutés ou retirés (avec un libellé)
function balCalc(a, M, cur, calc, onSave) {
  const fa = v => v === null || v === undefined || Number.isNaN(v) ? '' : String(v).replace('.', ',').replace('-', '');
  const base0 = calc ? calc.base : parseNum(cur), lines = calc ? calc.lines.map(x => ({...x})) : [];
  const sa = salaryAcc(), isSal = !!sa && sa.id === a.id, sm = salaryTotal(M);   // ce compte reçoit-il le salaire ?
  let addSal = !!(calc && calc.salary), salAmt = calc && calc.salary ? (sm ? sm.net : calc.salary) : (sm ? sm.net : null);
  let neg = base0 !== null && !Number.isNaN(base0) && base0 < 0;
  openSheet(`<h3>Solde ${esc(a.name)}</h3><p class="hint mt1">Relevé au ${esc(endOf(M))}. Ajoutez ou retirez des montants pour anticiper le mois à venir.</p>
    <form id="bcForm" novalidate>
      <label class="f" for="bcBase">Solde relevé</label>
      <div class="bcl short"><button class="sg" type="button" id="bcSign" aria-label="Signe du solde"></button>
        <div class="suffix"><input inputmode="decimal" id="bcBase" value="${esc(fa(base0))}" placeholder="0"></div></div>
      ${isSal ? `<div class="card sub mt3">
        <label class="f mt0">Ajouter le salaire de ${esc(mLabel(M).toLowerCase())} ?</label>
        <div class="seg two" role="radiogroup" id="bcSal">
          <label><input type="radio" name="bcs" value="0" ${addSal ? '' : 'checked'}>Non, déjà sur le relevé</label>
          <label><input type="radio" name="bcs" value="1" ${addSal ? 'checked' : ''}>Oui, pas encore versé</label></div>
        <div id="bcSalAmtW" ${addSal ? '' : 'hidden'}><label class="f" for="bcSalAmt">Salaire net à ajouter</label>
          <div class="suffix"><input inputmode="decimal" id="bcSalAmt" value="${salAmt === null ? '' : esc(String(salAmt).replace('.', ','))}" placeholder="0"></div>
          <p class="hint">${sm ? (sm.source === 'mois' ? 'Salaire saisi pour ce mois (fiche de paie).' : 'Salaire par défaut, faute de fiche de paie saisie pour ce mois : il sera remplacé automatiquement quand vous saisirez le salaire réel.') : 'Aucun salaire défini pour ce mois : indiquez le montant.'}${sm && sm.extras.length ? ' Total incluant : ' + esc(sm.extras.map(x => x.label).join(', ')) + '.' : ''}</p></div></div>`
        : `<p class="hint mt2">Le salaire est versé sur ${sa ? '« ' + esc(sa.name) + ' »' : 'un autre compte'} : c’est en ouvrant ce solde-là que l’on peut l’ajouter (modifiable dans Paramètres › Budget › Salaire).</p>`}
      <label class="f">Montants à ajouter ou retirer</label>
      <div id="bcLines"></div>
      <div class="stack mt1"><button class="btn sec" type="button" id="bcAdd">Ajouter un montant</button></div>
      <div class="bctot"><span>Solde retenu</span><b id="bcTot"></b></div>
      <p class="err" id="bcErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>
      ${cur !== undefined && cur !== '' ? '<button class="btn danger" type="button" id="bcClear">Effacer ce solde</button>' : ''}
      </div></form>`);
  const num = v => { const n = parseNum(v); return n === null ? 0 : n; };
  const salV = () => addSal && isSal ? Math.abs(num($('bcSalAmt').value)) : 0;
  const total = () => r2((neg ? -1 : 1) * num($('bcBase').value) + salV() + lines.reduce((t, x) => t + (x.sign < 0 ? -1 : 1) * num(x.amt), 0));
  const tot = () => { const t = total(); $('bcTot').textContent = eur.format(t); $('bcTot').classList.toggle('neg', t < 0); };
  const sign = () => { $('bcSign').innerHTML = neg ? '<ui-ic class="ic i-minus" aria-hidden="true"></ui-ic>' : '<ui-ic class="ic i-plus" aria-hidden="true"></ui-ic>'; $('bcSign').classList.toggle('m', neg); };
  const draw = () => {
    $('bcLines').innerHTML = lines.length ? lines.map((x, n) => `<div class="bcl">
        <button class="sg ${x.sign < 0 ? 'm' : ''}" type="button" data-s="${n}" aria-label="${x.sign < 0 ? 'Retirer' : 'Ajouter'}">${x.sign < 0 ? '<ui-ic class="ic i-minus" aria-hidden="true"></ui-ic>' : '<ui-ic class="ic i-plus" aria-hidden="true"></ui-ic>'}</button>
        <input type="text" data-l="${n}" maxlength="40" value="${esc(x.label || '')}" placeholder="${x.sign < 0 ? 'Ex. : prélèvement à venir' : 'Ex. : remboursement'}">
        <div class="suffix"><input inputmode="decimal" data-a="${n}" value="${esc(x.amt || '')}" placeholder="0"></div>
        <button class="rm" type="button" data-r="${n}" aria-label="Supprimer"><ui-ic class="ic i-x" aria-hidden="true"></ui-ic></button></div>`).join('')
      : '<p class="empty mt1">Aucun : le solde retenu est le solde relevé.</p>';
    $('bcLines').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const x = lines[+b.dataset.s]; x.sign = x.sign < 0 ? 1 : -1; draw(); });
    $('bcLines').querySelectorAll('[data-l]').forEach(i => i.oninput = () => { lines[+i.dataset.l].label = i.value; });
    $('bcLines').querySelectorAll('[data-a]').forEach(i => i.oninput = () => { lines[+i.dataset.a].amt = i.value; tot(); });
    $('bcLines').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { lines.splice(+b.dataset.r, 1); draw(); });
    tot();
  };
  $('bcSign').onclick = () => { neg = !neg; sign(); tot(); };
  if (isSal) { $('bcSal').querySelectorAll('input').forEach(i => i.onchange = () => { addSal = i.value === '1'; $('bcSalAmtW').hidden = !addSal; tot(); });
    $('bcSalAmt').oninput = tot; }
  $('bcBase').oninput = () => { const v = $('bcBase').value; if (/^\s*[-−]/.test(v)) { neg = true; $('bcBase').value = v.replace(/^\s*[-−]\s*/, ''); sign(); } tot(); };
  $('bcAdd').onclick = () => { lines.push({sign: 1, label: '', amt: ''}); draw(); const l = $('bcLines').querySelectorAll('[data-l]'); l[l.length - 1].focus(); };
  if ($('bcClear')) $('bcClear').onclick = () => { closeSheet(); onSave('', null); };
  sign(); draw();
  $('bcForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('bcErr').textContent = m), b = parseNum($('bcBase').value);
    if (b === null) return err('Indiquez le solde relevé.');
    if (Number.isNaN(b)) return err('Solde relevé invalide (ex. : 1 250,40).');
    if (lines.some(x => (x.label || '').trim() && String(x.amt || '').trim() === '')) return err('Indiquez le montant de chaque ligne nommée, ou supprimez-la.');
    const kept = lines.filter(x => String(x.amt || '').trim() !== '');
    if (kept.some(x => { const v = parseNum(x.amt); return Number.isNaN(v) || v < 0; })) return err('Un montant est invalide.');
    const base = r2((neg ? -1 : 1) * Math.abs(b)), t = total();
    const ls = kept.map(x => ({sign: x.sign < 0 ? -1 : 1, label: (x.label || '').trim(), amt: String(x.amt).trim()}));
    if (addSal && isSal) { const sv = parseNum($('bcSalAmt').value); if (sv === null || Number.isNaN(sv) || sv <= 0) return err('Indiquez le salaire à ajouter.'); }
    const sv = salV();                 // lu avant de fermer la fenêtre
    const auto = !!sv && !!sm && Math.abs(sv - sm.net) < 0.005;       // montant proposé (salaire du mois ou par défaut) : suivi automatiquement
    closeSheet();
    onSave(String(t).replace('.', ','), ls.length || sv ? Object.assign({base, lines: ls}, sv ? {salary: sv, salaryAuto: auto} : {}) : null);
  };
}
// compte qui reçoit le salaire : réglé dans Paramètres, sinon le compte tampon
const salaryAcc = () => { const id = state.settings.salaryAccountId; return state.accounts.find(a => a.id === id) || byRole('tampon')[0] || null; };
function renderSalSet() {
  const cur = salaryAcc();
  $('salSet').innerHTML = state.accounts.length ? `<label class="f mt0" for="salAcc">Compte sur lequel le salaire est versé</label>
    <select id="salAcc">${state.accounts.map(a => `<option value="${esc(a.id)}" ${cur && cur.id === a.id ? 'selected' : ''}>${esc(a.name)}${a.role === 'tampon' ? ' (tampon)' : ''}</option>`).join('')}</select>
    <p class="hint">Au bilan, en ouvrant le solde de ce compte, l’application propose d’ajouter le salaire du mois s’il n’apparaît pas encore sur le relevé.</p>`
    : '<p class="empty m0">Créez d’abord un compte.</p>';
  if ($('salAcc')) $('salAcc').onchange = () => { state.settings.salaryAccountId = $('salAcc').value; save(); render(); toast('Compte du salaire enregistré.'); };
}
function renderNoSession(M, when) {
  $('sesSteps').innerHTML = '';
  const sal = salaryTotal(M);
  $('sesBody').innerHTML = `<section class="card step"><div class="infobox">${when === 'past'
      ? `<b>Aucun bilan pour fin ${esc(mLabel(M).toLowerCase())}</b>Ce mois n’a pas été clôturé dans l’application : les soldes des comptes au ${esc(endOf(M))} et les virements ne sont pas connus.`
      : `<b>Bilan à faire le ${esc(endOf(M))}</b>Vous pourrez alors saisir les soldes des comptes et obtenir les virements pour ${esc(mLabel(M + 1).toLowerCase())}.`}</div>
    <div class="calc mt3"><div><span>Salaire de ${esc(mLabel(M, true).toLowerCase())}</span><span>${sal ? eur.format(sal.net) : '–'}</span></div>
      <div><span class="mut">${!sal ? 'Aucun salaire défini' : sal.source === 'mois' ? 'Saisi d’après la fiche de paie' : 'Salaire par défaut (pas de fiche de paie saisie)'}</span><span></span></div></div>
    <div class="stack"><button class="btn sec" id="sesOpen" type="button">${when === 'past' ? 'Saisir ce bilan après coup' : 'Préparer ce bilan à l’avance'}</button></div></section>`;
  $('sesOpen').onclick = () => { sesOpen[M] = true; render(); };
}
function drawSteps(list) {      // [[libellé, état ok|todo|na]]
  $('sesSteps').innerHTML = list.filter(x => x[1] !== 'na').map(([l, k], n) =>
    `<span class="stp ${k}"><i>${k === 'ok' ? '<ui-ic class="ic i-check" aria-hidden="true"></ui-ic>' : n + 1}</i>${esc(l)}</span>`).join('<span class="stl"></span>');
}
const KIND_CLS = {'Budget': 'k-bud', 'Provisions': 'k-pro', 'Mise en dépense': 'k-dep', 'Épargne': 'k-epa'};
function transferList(list, checks, onToggle) {
  const done = list.filter(x => checks[x.key]).length, total = r2(list.reduce((a, x) => a + (x.amount || 0), 0));
  const html = `<div class="trhead"><span>${done}/${list.length} fait${done > 1 ? 's' : ''}</span><span class="track"><span class="fill" style="--w:${list.length ? done / list.length * 100 : 0}%"></span></span></div>
    <div class="list">` + list.map((x, n) => `<label class="tr ${checks[x.key] ? 'ok' : ''}">
    <input type="checkbox" data-n="${n}" ${checks[x.key] ? 'checked' : ''} ${x.amount === null ? 'disabled' : ''}>
    <span><span class="kind ${KIND_CLS[x.kind] || ''}">${esc(x.kind)}</span><b>${esc(x.from)} <span class="arr2">→</span> ${esc(x.to)}</b><small>${esc(x.detail)}</small></span>
    <span class="amt2">${x.amount === null ? '–' : eur.format(x.amount)}</span></label>`).join('') + '</div>';
  return {html, total, bind: root => root.querySelectorAll('.tr input').forEach(i => i.onchange = () => {
    const x = list[Number(i.dataset.n)]; onToggle(x.key, i.checked); i.closest('.tr').classList.toggle('ok', i.checked);
    const k = root.querySelectorAll('.tr input:checked').length;
    const h = root.querySelector('.trhead'); if (h) { h.firstElementChild.textContent = `${k}/${list.length} fait${k > 1 ? 's' : ''}`; h.querySelector('.fill').style.setProperty('--w', (k / list.length * 100) + '%'); }
  })};
}
function heroHtml(savings, lines, note) {
  const neg = savings < 0;
  const isAcc = ([l]) => l.includes(' : solde ');     // comptes courants regroupés, compte tampon à part (dernière ligne de compte)
  if (lines && lines.some(isAcc)) {
    const accs = lines.filter(isAcc), deps = accs.slice(0, -1);
    const row = (v, of) => [(v < 0 ? 'Déficit ' : 'Excédent ') + of, v];
    const [tl, tv] = accs[accs.length - 1], k = tl.indexOf('tampon\u00a0', tl.indexOf(' : solde\u00a0'));
    const buf = k < 0 ? 0 : parseAmount(tl.slice(k + 7));      // solde réel du tampon, puis montant conservé en déduction
    lines = [...(deps.length ? [row(r2(deps.reduce((t, [, v]) => t + v, 0)), 'des comptes courants')] : []),
      ['Solde du compte tampon', r2(tv + buf)], ...(buf ? [['Montant conservé sur le tampon', -buf]] : []), ...lines.filter(x => !isAcc(x))];
  }
  const hero = lines && lines.length ? '' : `<div class="hero ${neg ? 'bad' : 'good'}"><span class="lbl">Épargne du mois${note ? ' · ' + esc(note) : ''}</span>
    <span class="num">${savings > 0 ? '+' : ''}${eur.format(savings)}</span></div>`;
  return `${hero}
    ${lines && lines.length ? `<div class="eq">${lines.map(([l, v]) => { const k = l.indexOf(' : '), nm = k < 0 ? l : l.slice(0, k), dt = k < 0 ? '' : l.slice(k + 3);
        return `<div class="eqr"><span class="eqn"><b>${esc(nm)}</b>${dt ? `<small>${esc(dt)}</small>` : ''}</span><span class="eqv ${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${eur.format(v)}</span></div>`; }).join('')}
      <div class="eqr tot"><span class="eqn"><b>Épargne du mois</b></span><span class="eqv ${neg ? 'neg' : 'gain'}">${savings > 0 ? '+' : ''}${eur.format(savings)}</span></div></div>` : ''}`;
}
function tamponLeft(transfers, balRaw) {      // ce qui reste sur le compte tampon après les virements
  const t = byRole('tampon')[0], b = parseNum(balRaw);
  if (!t || b === null || Number.isNaN(b) || transfers.some(x => x.amount === null)) return null;
  let v = b; transfers.forEach(x => { if (x.from === t.name) v -= x.amount; if (x.to === t.name) v += x.amount; });
  return {name: t.name, v: r2(v), buf: t.buffer || 0};
}
const stepHead = (n, title, state) => `<div class="sh"><i>${n}</i><h3>${title}</h3>${state ? `<span class="st ${state[1]}">${esc(state[0])}</span>` : ''}</div>`;
function renderDraft(M, s, when) {
  const d = s || newDraft(M), t = byRole('tampon')[0], e = byRole('epargne')[0], deps = byRole('depenses');
  const accs = [t, ...deps, e].filter(Boolean);
  const field = (id, label, val, sub) => `<div class="fl sg"><span>${label}${sub ? '<small>' + sub + '</small>' : ''}</span>
    <div class="sgn"><button class="sgnbtn ${/^\s*[-−]/.test(val ?? '') ? 'isneg' : ''}" type="button" data-sign="${id}" aria-label="Solde négatif" aria-pressed="${/^\s*[-−]/.test(val ?? '')}"><span><ui-ic class="ic i-plus" aria-hidden="true"></ui-ic></span><span><ui-ic class="ic i-minus" aria-hidden="true"></ui-ic></span></button>
    <div class="suffix"><input inputmode="decimal" id="${id}" value="${esc(val ?? '')}" placeholder="à saisir"${/^\s*[-−]/.test(val ?? '') ? ' class="neg"' : ''}></div></div></div>`;
  // salaire ajouté au solde et suivi automatiquement : suit le salaire du mois (par défaut tant que la fiche de paie n'est pas saisie)
  const smNow = salaryTotal(M);
  Object.entries(d.balCalc || {}).forEach(([id, c]) => {
    if (!c.salaryAuto || !smNow || Math.abs(c.salary - smNow.net) < 0.005) return;
    c.salary = smNow.net;
    d.balances[id] = String(r2(c.base + c.salary + c.lines.reduce((t, x) => t + (x.sign < 0 ? -1 : 1) * (parseNum(x.amt) || 0), 0))).replace('.', ',');
    saveSoon();
  });
  const salDef = c => c && c.salary && c.salaryAuto && smNow && smNow.source === 'defaut';
  // solde : bouton qui ouvre la fenêtre de calcul (solde relevé ± montants à anticiper)
  const balField = (a, sub) => { const v = parseNum(d.balances[a.id]), calc = (d.balCalc || {})[a.id], n = calc ? calc.lines.length + (calc.salary ? 1 : 0) : 0;
    return `<div class="fl"><span>${esc(a.name)}${sub ? '<small>' + sub + '</small>' : ''}</span>
      <button class="balbtn ${v === null || Number.isNaN(v) ? 'empty' : v < 0 ? 'neg' : ''}" type="button" data-bal="${esc(a.id)}">${v === null || Number.isNaN(v) ? 'à saisir' : eur.format(v)}${n ? `<small${salDef(calc) ? ' class="sdef"' : ''}>${calc.salary ? (salDef(calc) ? '+ salaire par défaut' : '+ salaire') + (n > 1 ? ' · ' + (n - 1) + ' ajust.' : '') : n + ' ajustement' + (n > 1 ? 's' : '')}</small>` : ''}</button></div>`; };
  const sal = salaryTotal(M), gF = giftsFunding(M + 1), gE = giftsSaving(M);
  const fv = v => v === null ? '' : String(v).replace('.', ',');
  const mInputs = [
    ...state.expenses.filter(x => calcOf(x) === 'tickets' && occurs(x, M + 1) && !isPaused(x, M + 1)).map(x => ({id: 'q_' + x.id, e: x, kind: 'q', eur: false, val: fv(ticketQty(x, M + 1)),
      label: x.name, sub: 'tickets · ' + eur.format(ticketPrice(x)) + ' l’unité'})),
    ...state.expenses.filter(x => isPeage(x) && mIdx(x.start) === M + 1).map(x => ({id: 'u_' + x.id, e: x, kind: 'u', eur: true,
      val: (u => u === null ? '' : fv(u ? r2(u + feeAt(x, M + 1)) : 0))(peageUse(x, M + 1)),      // montant total prélevé, frais inclus
      label: x.name, sub: 'péage · frais inclus'}))];
  let n = 0;
  const salState = !sal ? ['Manquant', 'bad'] : sal.source === 'mois' ? ['Saisi', 'ok'] : ['Par défaut', 'warn'];
  $('sesBody').innerHTML = `
    ${when && when !== 'now' ? `<div class="note warnbox mt3">${when === 'past' ? `Saisie après coup : indiquez les soldes relevés au ${esc(endOf(M))}.` : `Préparation à l’avance : les soldes seront à relever le ${esc(endOf(M))}.`}</div>` : ''}
    <section class="card step">${stepHead(++n, 'Revenus', salState)}
      <div class="calc">
      ${sal ? `<div class="strong"><span>Salaire net à payer</span><span>${eur.format(sal.base.net)}</span></div>
      <div><span class="mut">Imposable ${eur.format(sal.base.imposable)} · taux ${pctTxt(sal.base.rate)}</span><span class="mut">impôts ${eur.format(taxOf(sal.base))}</span></div>
      ${sal.extras.map(x => `<div class="strong"><span>${esc(x.label)}</span><span>${eur.format(x.net)}</span></div>
      <div><span class="mut">Imposable ${eur.format(x.imposable)} · taux ${pctTxt(x.rate)}</span><span class="mut">impôts ${eur.format(taxOf(x))}</span></div>`).join('')}`
        : '<div><span class="neg">Aucun salaire défini pour ce mois</span><span></span></div>'}
      ${gF.map(g => `<div><span>${esc(g.name)} · alimente ${esc(mLabel(M + 1, true))}</span><span>${eur.format(g.amount)}</span></div>`).join('')}
      ${gE.map(g => `<div><span>${esc(g.name)} · vers l’épargne</span><span>${eur.format(g.amount)}</span></div>`).join('')}</div>
      ${sal && sal.source === 'defaut' ? `<div class="note warnbox slim"><b>Salaire par défaut</b> · à remplacer par la fiche de paie de ${esc(mLabel(M).toLowerCase())}</div>` : ''}
      <div class="stack"><button class="btn ${sal && sal.source === 'mois' ? 'sec' : ''}" id="sesSal" type="button">${sal && sal.source === 'mois' ? 'Gérer les salaires' : 'Saisir le salaire'} de ${esc(mLabel(M).toLowerCase())}</button></div></section>
    ${mInputs.length ? `<section class="card step">${stepHead(++n, 'Saisies du mois', null)}<div class="fgrid" id="sesInputs">${mInputs.map(x => `<div class="fl"><span>${esc(x.label)}<small>${esc(x.sub)}</small></span>
      <div class="${x.eur ? 'suffix' : ''}"><input inputmode="${x.eur ? 'decimal' : 'numeric'}" id="${x.id}" value="${esc(x.val)}" placeholder="${x.eur ? '0' : 'nombre'}"></div></div>`).join('')}</div></section>` : ''}
    <section class="card step">${stepHead(++n, 'Soldes relevés au ' + esc(endOf(M)), null)}
      <div class="fgrid">${accs.map(a => balField(a, a.role === 'epargne' ? 'facultatif, pour l’historique' : (a.buffer ? 'y laisser ' + eur.format(a.buffer) : 'à vider entièrement'))).join('')}</div>
      <p class="hint">Touchez un solde pour le saisir, et y ajouter ou retirer des montants à anticiper (remboursement attendu, prélèvement à venir…).</p></section>
    <section class="card step">${stepHead(++n, 'Résultat', null)}<div id="sesRes"></div></section>
    <section class="card step">${stepHead(++n, 'Virements à faire', null)}<div id="sesTr"></div></section>
    <p class="err" id="sesErr"></p>
    <div class="stack"><button class="btn" id="sesValid" type="button">Valider le bilan</button>
    ${s || (when && when !== 'now') ? '<button class="btn danger" id="sesDrop" type="button">Abandonner la saisie</button>' : ''}</div>`;
  const ensure = () => { if (!sesFor(M)) state.sessions.push(d); return d; };
  const upd = () => {
    const c = computeSession(M, d);
    $('sesRes').innerHTML = c.savings === null
      ? `<div class="missbox"><b>À compléter</b><ul>${c.missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`
      : heroHtml(c.savings, c.lines);
    const tl = transferList(c.transfers, d.checks, (k, on) => { ensure(); d.checks[k] = on; saveSoon(); });
    const left = t ? tamponLeft(c.transfers, d.balances[t.id]) : null;
    $('sesTr').innerHTML = (c.transfers.length ? tl.html : '<p class="empty">Aucun virement.</p>')
      + (left ? `<div class="calc foot"><div><span>Reste sur ${esc(left.name)} après virements</span><span>${eur.format(left.v)}</span></div>
        <div><span class="mut">dont tampon conservé ${eur.format(left.buf)} · disponible pour le mois ${eur.format(r2(left.v - left.buf))}</span><span></span></div></div>` : '');
    tl.bind($('sesTr'));
    const balOk = [t, ...deps].filter(Boolean).every(a => { const b = parseNum(d.balances[a.id]); return b !== null && !Number.isNaN(b); });
    const inOk = !c.missing.some(m => /tickets|péage/.test(m));
    drawSteps([['Revenus', sal && sal.source === 'mois' ? 'ok' : 'todo'], ['Saisies', mInputs.length ? (inOk ? 'ok' : 'todo') : 'na'],
      ['Soldes', balOk ? 'ok' : 'todo'], ['Virements', c.transfers.length && c.transfers.every(x => d.checks[x.key]) ? 'ok' : 'todo']]);
    return c;
  };
  const bindIn = (id, set) => { $(id).oninput = () => { set($(id).value); ensure(); saveSoon(); upd(); }; };
  $('sesBody').querySelectorAll('[data-bal]').forEach(b => b.onclick = () => {
    const a = accs.find(x => x.id === b.dataset.bal);
    balCalc(a, M, d.balances[a.id], (d.balCalc || {})[a.id], (val, calc) => {
      ensure(); d.balances[a.id] = val; d.balCalc = d.balCalc || {};
      if (calc) d.balCalc[a.id] = calc; else delete d.balCalc[a.id];
      clearTimeout(sesTimer); save(); render(); });
  });
  mInputs.forEach(x => { $(x.id).oninput = () => {
    const raw = $(x.id).value.trim(), key = mStr(M + 1);
    const v = x.kind === 'q' ? (/^\d{1,3}$/.test(raw) ? Number(raw) : NaN) : parseAmount(raw);
    if (x.kind === 'q') { const map = (x.e.qty = x.e.qty || {}); if (raw === '') delete map[key]; else if (!Number.isNaN(v)) map[key] = v; }
    else { if (raw === '') x.e.use = null; else if (!Number.isNaN(v)) x.e.use = v > 0 ? r2(Math.max(0, v - feeAt(x.e, M + 1))) : 0; }      // saisie = total ; on stocke hors frais
    saveSoon(); upd();
  }; });
  $('sesSal').onclick = () => openIncome(M);

  upd();
  $('sesValid').onclick = () => {
    const c = upd();
    if (c.missing.length) return void ($('sesErr').textContent = 'À compléter : ' + c.missing.join(', ') + '.');
    const bad = Object.values(d.balances).some(v => Number.isNaN(parseNum(v)));
    if (bad) return void ($('sesErr').textContent = 'Un montant est invalide.');
    ensure();
    const income = {net: sal.net, imposable: sal.imposable, rate: sal.rate, impot: sal.impot, source: sal.source,
      extras: sal.extras.map(x => ({label: x.label, net: x.net})),
      giftsMois: gF.map(g => ({name: g.name, amount: g.amount})), giftsEp: gE.map(g => ({name: g.name, amount: g.amount}))};
    Object.assign(d, {status: 'valid', validatedAt: new Date().toISOString(), savings: c.savings, lines: c.lines, income,
      transfers: c.transfers.map(x => ({...x, done: true})),
      names: Object.fromEntries(state.accounts.map(a => [a.id, a.name]))});
    clearTimeout(sesTimer); save(); render(); scrollTo({top: 0}); toast('Bilan validé.');
    if (state.settings.backupAfterBilan !== false && storageOk)
      setTimeout(() => confirmSheet('Bilan validé : sauvegarder ?', 'Enregistrez une copie de vos données dans iCloud Drive (« Enregistrer dans Fichiers »). Ce rappel se règle dans Paramètres › Données.', 'Sauvegarder', () => doExport()), 400);
  };
  if ($('sesDrop')) $('sesDrop').onclick = () => {
    if (!sesFor(M)) { delete sesOpen[M]; return render(); }
    confirmSheet('Abandonner la saisie ?', 'Les montants saisis pour ce bilan seront effacés.', 'Abandonner', () => {
      state.sessions.splice(state.sessions.indexOf(sesFor(M)), 1); delete sesOpen[M]; save(); render();
    }, true);
  };
}
function renderValidated(s, when) {
  const inc = incomeOf(s);
  if (s.imported) {
    $('sesSteps').innerHTML = '';
    $('sesBody').innerHTML = `<div class="note mt3">Mois importé : seuls l’épargne et le salaire sont connus, pas les soldes ni les virements.</div>
      <section class="card step">${heroHtml(s.savings, null, 'donnée importée')}
      <div class="calc mt3"><div><span>Salaire net à payer</span><span>${eur.format(inc.net)}</span></div>
      <div><span>Net imposable</span><span>${eur.format(inc.imposable)}</span></div>
      <div><span>Taux · impôts</span><span>${pctTxt(inc.rate)} · ${eur.format(inc.impot)}</span></div></div></section>
      <div class="stack"><button class="btn danger" id="sesDel" type="button">Supprimer ce mois importé</button></div>`;
    $('sesDel').onclick = () => { const idx = state.sessions.indexOf(s); state.sessions.splice(idx, 1); save(); render();
      toast('Mois supprimé.', () => { state.sessions.splice(idx, 0, s); save(); render(); }); };
    return;
  }
  const trs = s.transfers.map(x => `<div class="tr fixed">
    <span><span class="kind ${KIND_CLS[x.kind] || ''}">${esc(x.kind)}</span><b>${esc(x.from)} <span class="arr2">→</span> ${esc(x.to)}</b><small>${esc(x.detail)}</small></span>
    <span class="amt2">${x.amount === null ? '–' : eur.format(x.amount)}</span></div>`).join('');
  $('sesSteps').innerHTML = '';      // bilan validé : plus d’étapes à suivre
  const nm = id => (s.names && s.names[id]) || (state.accounts.find(a => a.id === id) || {}).name || '?';
  const M = mIdx(s.month);
  const rows = Object.entries(s.balances || {}).filter(([, v]) => v !== '' && v !== undefined && !Number.isNaN(parseNum(v)) && parseNum(v) !== null).map(([id, v]) => {
    const name = nm(id), b = parseNum(v), unknown = s.transfers.some(x => x.amount === null && (x.from === name || x.to === name));
    const after = r2(s.transfers.reduce((a, x) => a + (x.amount || 0) * ((x.to === name) - (x.from === name)), b));
    return `<span class="n">${esc(name)}</span>
      <span class="v ${b < 0 ? 'neg' : ''}">${eur.format(b)}</span><span class="v b ${after < 0 ? 'neg' : ''}">${unknown ? '–' : eur.format(after)}</span>`;
  });
  $('sesBody').innerHTML = `<section class="card step">${stepHead('€', 'Résultat', null)}${heroHtml(s.savings, s.lines)}</section>
    <section class="card step">${stepHead('<ui-ic class="ic i-cols" aria-hidden="true"></ui-ic>', 'Soldes des comptes', null)}
      ${rows.length ? `<div class="btab"><span class="h">Compte</span><span class="h">Relevé le ${esc(fdm(s.month + '-' + String(new Date(Math.floor(M / 12), M % 12 + 1, 0).getDate())))}</span><span class="h">Après virements</span>
        <span class="sep"></span>${rows.join('')}</div>`
        : '<p class="empty">Aucun solde enregistré.</p>'}</section>
    <details class="card step vir" id="sesVir"><summary>${stepHead('<ui-ic class="ic i-swap" aria-hidden="true"></ui-ic>', 'Virements', null)}</summary>${s.transfers.length ? `<div class="list">${trs}</div>` : '<p class="empty">Aucun virement.</p>'}</details>
    <section class="card step">${stepHead('<ui-ic class="ic i-down" aria-hidden="true"></ui-ic>', 'Revenus du mois', null)}
      <div class="calc"><div class="strong"><span>Salaire net de ${esc(mLabel(M, true).toLowerCase())}${inc.source === 'defaut' ? ' (par défaut)' : ''}</span><span>${eur.format(r2(inc.net - (inc.extras || []).reduce((a, x) => a + x.net, 0)))}</span></div>
      ${(inc.extras || []).map(x => `<div class="strong"><span>${esc(x.label)}</span><span>${eur.format(x.net)}</span></div>`).join('')}
      <div><span class="mut">Imposable ${eur.format(inc.imposable)}${inc.rate ? ' · taux ' + pctTxt(inc.rate) : ''}</span><span class="mut">impôts ${eur.format(inc.impot)}</span></div>
      ${[...inc.giftsMois, ...inc.giftsEp].map(g => `<div><span>${esc(g.name)}</span><span>${eur.format(g.amount)}</span></div>`).join('')}</div></section>
    <div class="two mt3"><button class="btn sec" id="sesEdit" type="button">Corriger</button>
    <button class="btn danger" id="sesDel" type="button">Supprimer</button></div>`;
  $('sesEdit').onclick = () => confirmSheet('Corriger le bilan ?', 'Il repasse en saisie : les virements seront recalculés avec le plan actuel.', 'Corriger', () => {
    s.status = 'draft'; s.checks = Object.fromEntries(s.transfers.map(x => [x.key, x.done]));
    ['validatedAt', 'savings', 'lines', 'transfers', 'names', 'income'].forEach(k => delete s[k]); save(); render();
  });
  $('sesDel').onclick = () => {
    const idx = state.sessions.indexOf(s); state.sessions.splice(idx, 1); save(); render();
    toast('Bilan supprimé.', () => { state.sessions.splice(idx, 0, s); save(); render(); });
  };
}
function renderHistory() {
  const v = state.sessions.filter(s => s.status === 'valid').sort((a, b) => b.month.localeCompare(a.month));
  if (!v.length) { $('sesHist').innerHTML = '<p class="empty">Aucun bilan validé pour l’instant.</p>'; return; }
  const ep = byRole('epargne')[0], n = x => { const k = parseNum(x); return k === null || Number.isNaN(k) ? 0 : k; };
  const money = x => x === null ? '–' : eur.format(x);
  const k0 = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 0});
  const ke = x => k0.format(x) + ' €';
  const gsum = inc => [...inc.giftsMois, ...inc.giftsEp].reduce((a, g) => a + g.amount, 0);
  const rowList = v.map(s => {
    const eb = ep && s.balances[ep.id] !== undefined && s.balances[ep.id] !== '' ? parseNum(s.balances[ep.id]) : null;
    const inc = incomeOf(s), dons = gsum(inc);
    return `<button class="hrow" type="button" data-m="${esc(s.month)}">
      <div class="top"><span>${esc(mLabel(mIdx(s.month), true))}</span><span class="${s.savings < 0 ? 'neg' : ''}">${eur.format(s.savings)}</span></div>
      <div class="kv">${s.imported ? '<span>importé</span>' : ''}<span>Net ${ke(inc.net)}${inc.source === 'defaut' ? ' (défaut)' : ''}</span><span>Imp. ${ke(inc.imposable)}</span><span>Impôt ${ke(inc.impot)}${inc.rate ? ' (' + String(inc.rate).replace('.', ',') + ' %)' : ''}</span>${dons ? `<span>Dons ${ke(dons)}</span>` : ''}${eb === null || Number.isNaN(eb) ? '' : `<span>Épargne ${ke(eb)}</span>`}</div></button>`;
  });
  const rows = rowList.slice(0, 12).join(''), older = rowList.slice(12);
  const years = {};
  v.forEach(s => { const y = s.month.slice(0, 4), o = years[y] = years[y] || {sv: 0, net: 0, imp: 0, tax: 0, don: 0, n: 0}, inc = incomeOf(s);
    o.sv += s.savings; o.net += inc.net; o.imp += inc.imposable; o.tax += inc.impot; o.don += gsum(inc); o.n++; });
  const yrows = Object.keys(years).sort().reverse().map(y => { const o = years[y];
    return `<div class="hrow static"><div class="top"><span>${y} <span class="mut light">· ${o.n} mois</span></span>
      <span class="${o.sv < 0 ? 'neg' : ''}">${eur.format(o.sv)}</span></div>
      <div class="kv"><span>Net ${ke(o.net)}</span><span>Imp. ${ke(o.imp)}</span><span>Impôts ${ke(o.tax)}</span>
      <span>Taux ${o.imp ? (o.tax / o.imp * 100).toFixed(1).replace('.', ',') + ' %' : '–'}</span>${o.don ? `<span>Dons ${ke(o.don)}</span>` : ''}</div></div>`; }).join('');
  const last = [...v].slice(0, 12).reverse(), mx = Math.max(1, ...last.map(x => Math.abs(x.savings))), hasNeg = last.some(x => x.savings < 0);
  const chart = last.length > 1 ? `<div class="card schart"><div class="sh2"><b>Épargne · ${last.length} derniers mois</b><span class="mut">moyenne ${eur.format(r2(last.reduce((a, x) => a + x.savings, 0) / last.length))}</span></div>
    <div class="bars2 ${hasNeg ? 'mixed' : ''}">${last.map(x => `<div class="b2" title="${esc(mLabel(mIdx(x.month)))} : ${esc(eur.format(x.savings))}">
      <span class="pos"><span style="--h:${x.savings > 0 ? (x.savings / mx * 100).toFixed(1) : 0}%"></span></span>
      ${hasNeg ? `<span class="negz"><span style="--h:${x.savings < 0 ? (-x.savings / mx * 100).toFixed(1) : 0}%"></span></span>` : ''}
      <small>${esc(MSHORT[mIdx(x.month) % 12].replace('.', ''))}</small></div>`).join('')}</div></div>` : '';
  $('sesHist').innerHTML = chart + `<div class="list">${rows}</div>
    ${older.length ? `<details class="done"><summary>Plus anciens (${older.length})</summary><div class="list">${older.join('')}</div></details>` : ''}
    <h2>Cumuls par année</h2><div class="list">${yrows}</div>`;
  $('sesHist').querySelectorAll('button.hrow').forEach(r => r.onclick = () => { viewMonth = mIdx(r.dataset.m) + 1; render(); scrollTo({top: 0}); });
}
