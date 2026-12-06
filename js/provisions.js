/* ---------- logique des provisions ---------- */
const r2 = v => Math.round(v * 100) / 100;
const pLen = p => mIdx(p.due) - mIdx(p.start);
const pW = p => p.weights.reduce((s, w) => s + w, 0);
function pBase(p, k) {            // montant de référence du cycle k
  let v = p.amount;
  for (let c = 0; c < k; c++) { const re = p.reals && p.reals[c]; v = r2((re ? re.amount : v) * (1 + (p.rate || 0) / 100)); }
  return v;
}
const pFinal = (p, k) => (p.reals && p.reals[k]) ? p.reals[k].amount : pBase(p, k);
const pMaxK = p => !p.renew ? 0 : p.lastDue ? Math.floor((mIdx(p.lastDue) - mIdx(p.due)) / pLen(p)) : Infinity;
function pCycle(p, i) {           // cycle de versement qui contient le mois i
  const s = mIdx(p.start), L = pLen(p);
  if (i < s) return null;
  const k = Math.floor((i - s) / L);
  return k > pMaxK(p) ? null : k;
}
function pPart(p, i) {
  const k = pCycle(p, i); if (k === null) return 0;
  const s = mIdx(p.start) + k * pLen(p), j = i - s, W = pW(p), base = pBase(p, k), re = p.reals && p.reals[k];
  if (!W) return 0;
  if (!re || i < re.from) return base * p.weights[j] / W;
  let paid = 0, remW = 0;
  p.weights.forEach((w, jj) => { if (s + jj < re.from) paid += base * w / W; else remW += w; });
  return remW ? (re.amount - paid) * p.weights[j] / remW : 0;
}
function pPayout(p, i) {
  const d = mIdx(p.due), L = pLen(p);
  if (i < d || (i - d) % L) return 0;
  const k = (i - d) / L;
  return k > pMaxK(p) ? 0 : pFinal(p, k);
}
function pProgress(p, i) {        // cycle affiché pour le mois i et montant provisionné à la fin de i
  const s = mIdx(p.start), L = pLen(p);
  let k = i < s ? 0 : Math.floor((i - s) / L);
  k = Math.min(k, pMaxK(p));
  const cs = s + k * L; let done = 0;
  for (let m = cs; m <= Math.min(i, cs + L - 1); m++) done += pPart(p, m);
  return {k, due: mIdx(p.due) + k * L, target: pFinal(p, k), done};
}
const pDone = (p, i) => pMaxK(p) !== Infinity && i > mIdx(p.due) + pMaxK(p) * pLen(p);

/* ---------- écran provisions ---------- */
function renderProvisions() {
  const i = viewMonth, ps = state.provisions;
  const parts = ps.map(p => ({p, v: r2(pPart(p, i))})).filter(x => x.v > 0);
  const pays = ps.map(p => ({p, v: pPayout(p, i)})).filter(x => x.v > 0);
  const tot = parts.reduce((s, x) => s + x.v, 0);
  const ep = byRole('epargne')[0], accName = id => (state.accounts.find(a => a.id === id) || {}).name || '?';
  const block = !ep ? 'Créez d’abord un compte épargne dans Paramètres.' : !byRole('depenses').length ? 'Créez d’abord un compte de dépenses dans Paramètres.' : !state.categories.length ? 'Créez d’abord les catégories dans Paramètres.' : '';
  $('provBlock').textContent = block;
  $('addProv').disabled = !!block;
  if (expFilter === 'dep' || expFilter === 'todo') { $('provList').innerHTML = ''; return; }
  if (!ps.length) { $('provList').innerHTML = expFilter === 'prov' ? '<p class="empty">Aucune provision pour l’instant.</p>' : ''; return; }

  const row = p => {
    const g = pProgress(p, i), part = r2(pPart(p, i)), pct = g.target ? Math.min(100, g.done / g.target * 100) : 0;
    const real = p.reals && p.reals[g.k];
    return `<button class="row prow2 ${part ? '' : 'off'}" type="button" data-id="${esc(p.id)}">
      <span class="t"><b>${esc(p.name)}</b><span>${p.categoryId ? catBadge(p.categoryId) + ' ' : ''}Dépense ${esc(mLabel(g.due, true))} · ${eur.format(g.target)}${real ? ' (réel)' : ''}${p.renew ? ' · reconduite +' + String(p.rate || 0).replace('.', ',') + ' %' + (p.lastDue ? ' jusqu\u2019en ' + mLabel(mIdx(p.lastDue), true) : '') : ''}</span>
        <span class="pg"><span class="track"><span class="fill" style="--w:${pct.toFixed(1)}%"></span></span>
        <span class="lab"><span>${eur.format(r2(g.done))}</span> · <span class="pct">${Math.round(pct)} %</span></span></span></span>
      <span class="v">${part ? eur.format(part) : pDone(p, i) ? eur.format(g.target) : eur.format(0)}</span><span class="chev"></span></button>`;
  };
  const act = ps.filter(p => !pDone(p, i) && started(p, i)).sort((a, b) => pProgress(a, i).due - pProgress(b, i).due);
  const done = ps.filter(p => pDone(p, i));
  const ptot = r2(act.reduce((a, p) => a + pPart(p, i), 0));
  let html = act.length ? `<div class="grp"><span>Provisions → ${esc(ep ? ep.name : 'Épargne')}</span><span>${eur.format(ptot)}</span></div><div class="list">` + act.map(row).join('') + '</div>' : '';
  if (expFilter === 'done') { const dl = done.filter(pEndedLast);
    html = dl.length ? `<div class="grp"><span>Provisions terminées en ${esc(mLabel(i - 1).toLowerCase())}</span><span>${dl.length}</span></div><div class="list">${dl.map(row).join('')}</div>` : ''; }
  else if (done.length) html += `<details class="done"><summary>Terminées (${done.length})</summary><div class="list">${done.map(row).join('')}</div></details>`;
  $('provList').innerHTML = html;
  $('provList').querySelectorAll('.prow2').forEach(b => b.onclick = () => editProvision(b.dataset.id));
}
$('addProv').onclick = () => { if (!$('addProv').disabled) editProvision(null); };

function editProvision(id) {
  const p = id ? state.provisions.find(x => x.id === id) : null, deps = byRole('depenses');
  const st0 = p ? p.start : mStr(viewMonth), du0 = p ? p.due : mStr(viewMonth + 12);
  let weights = p ? [...p.weights] : Array(12).fill(1);
  let wStart = mIdx(st0);
  const fa = v => (v || v === 0) && v !== '' ? String(v).replace('.', ',') : '';
  // cycles proposés pour le montant réel : la prochaine dépense (ou celle du mois) et la précédente si elle est récente
  const cyc = [];
  if (p) {
    const L = pLen(p), d0 = mIdx(p.due), mk = pMaxK(p);
    let k = viewMonth <= d0 ? 0 : Math.ceil((viewMonth - d0) / L);
    if (k > mk) k = mk;
    if (k - 1 >= 0 && viewMonth - (d0 + (k - 1) * L) <= 6) cyc.push(k - 1);
    cyc.push(k);
  }
  const cycNote = k => { const due = mIdx(p.due) + k * pLen(p), re = p.reals && p.reals[k];
    return `<div class="calc mt1"><div><span><b>Dépense de ${esc(mLabel(due).toLowerCase())}</b>${due < viewMonth ? ' (passée)' : due === viewMonth ? ' (ce mois)' : ''}<br>
      <span class="mut">${re ? 'Réel : ' + eur.format(re.amount) : 'Estimé : ' + eur.format(pBase(p, k))}</span></span>
      <span><button class="btn sec sm" type="button" data-real="${k}">${re ? 'Modifier le réel' : 'Montant réel'}</button></span></div></div>`; };
  openSheet(`<h3>${p ? 'Modifier la provision' : 'Nouvelle provision'}</h3>
    ${p ? `<div class="note"><b>Montant réel de la dépense</b>${cyc.map(cycNote).join('')}</div>` : ''}
    <form id="provForm" novalidate>
      <label class="f" for="pName">Nom</label>
      <input type="text" id="pName" maxlength="50" autocomplete="off" value="${esc(p ? p.name : '')}" placeholder="Ex. : Taxe foncière">
      <label class="f" for="pAmt">Montant estimé${p && p.renew ? ' (premier cycle)' : ''}</label>
      <div class="suffix"><input inputmode="decimal" id="pAmt" value="${fa(p ? p.amount : '')}" placeholder="0"></div>
      <label class="f" for="pCat">Catégorie</label>
      <select id="pCat"><option value="">Choisir…</option>${[...state.categories].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(c => `<option value="${esc(c.id)}" ${p && p.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <label class="f" for="pAcc">Compte qui paie la dépense</label>
      <select id="pAcc">${deps.length > 1 ? '<option value="">Choisir…</option>' : ''}${deps.map(a => `<option value="${esc(a.id)}" ${p && p.payAccountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <div class="two"><div><label class="f" for="pStart">1er versement</label><input type="month" id="pStart" value="${esc(st0)}"></div>
      <div><label class="f" for="pDue">Mois de la dépense</label><input type="month" id="pDue" value="${esc(du0)}"></div></div>
      <label class="f">Parts par mois <span class="mut" id="wTot"></span></label>
      <div class="wts" id="wts"></div>
      <label class="chk"><input type="checkbox" id="pRenew" ${p && p.renew ? 'checked' : ''}>Reconduire chaque cycle</label>
      <div id="rateWrap"><label class="f" for="pRate">Augmentation à chaque reconduction</label>
        <input inputmode="decimal" id="pRate" value="${fa(p ? p.rate : 0)}" placeholder="0">
        <p class="hint">En %. Le cycle suivant reprend la même durée et les mêmes parts.</p>
        <label class="f" for="pLast">Dernière dépense reconduite</label><select id="pLast"></select>
        <p class="hint">Seuls les mois qui tombent sur la fin d\u2019un cycle sont proposés.</p></div>
      <p class="err" id="pErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>
      ${p ? '<button class="btn danger" type="button" id="pDel">Supprimer la provision</button>' : ''}
      </div>
    </form>`);
  const drawW = () => {
    const s = $('pStart').value, d = $('pDue').value;
    if (!/^\d{4}-\d{2}$/.test(s) || !/^\d{4}-\d{2}$/.test(d) || mIdx(d) <= mIdx(s) || mIdx(d) - mIdx(s) > 60) {
      $('wts').innerHTML = '<p class="hint">Choisissez un mois de dépense après le 1er versement (60 mois au plus).</p>'; $('wTot').textContent = ''; return;
    }
    const ns = mIdx(s), L = mIdx(d) - ns, old = weights, os = wStart;
    weights = Array.from({length: L}, (_, j) => { const o = ns + j - os; return o >= 0 && o < old.length ? old[o] : 1; });
    wStart = ns;
    const W = weights.reduce((a, b) => a + b, 0), amt = parseAmount($('pAmt').value) || 0;
    $('wTot').textContent = '· ' + W + ' parts';
    $('wts').innerHTML = weights.map((w, j) => `<div class="wt"><span>${esc(mLabel(ns + j, true))}</span>
      <button class="iconbtn" type="button" data-j="${j}" data-d="-1" aria-label="Retirer une part"><ui-ic class="ic i-minus" aria-hidden="true"></ui-ic></button><b>${w}</b>
      <button class="iconbtn" type="button" data-j="${j}" data-d="1" aria-label="Ajouter une part"><ui-ic class="ic i-plus" aria-hidden="true"></ui-ic></button>
      <span class="pv">${W ? eur.format(amt * w / W) : '–'}</span></div>`).join('');
    $('wts').querySelectorAll('button').forEach(b => b.onclick = () => {
      const j = Number(b.dataset.j); weights[j] = Math.max(0, Math.min(12, weights[j] + Number(b.dataset.d))); drawW();
    });
  };
  let lastSel = p ? p.lastDue || '' : '';
  const drawLast = () => {
    const s = $('pStart').value, d = $('pDue').value;
    if (!/^\d{4}-\d{2}$/.test(s) || !/^\d{4}-\d{2}$/.test(d) || mIdx(d) <= mIdx(s)) { $('pLast').innerHTML = '<option value="">Sans fin</option>'; return; }
    const L = mIdx(d) - mIdx(s), opts = Array.from({length: 30}, (_, k) => mStr(mIdx(d) + (k + 1) * L));
    if (lastSel && !opts.includes(lastSel)) lastSel = '';
    $('pLast').innerHTML = '<option value="">Sans fin</option>' + opts.map((m, k) =>
      `<option value="${m}" ${m === lastSel ? 'selected' : ''}>${esc(mLabel(mIdx(m)))} (${k + 2} cycles)</option>`).join('');
  };
  $('pLast').onchange = () => { lastSel = $('pLast').value; };
  ['pStart', 'pDue'].forEach(x => $(x).onchange = () => { drawW(); drawLast(); });
  drawLast();
  $('pAmt').oninput = drawW;
  const syncR = () => { $('rateWrap').hidden = !$('pRenew').checked; };
  $('pRenew').onchange = syncR; syncR(); drawW();
  $('provForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('pErr').textContent = m);
    const name = $('pName').value.trim().replace(/\s+/g, ' '), amount = parseAmount($('pAmt').value);
    const s = $('pStart').value, d = $('pDue').value, renew = $('pRenew').checked;
    const rate = renew ? parseAmount($('pRate').value) : 0;
    if (!name) return err('Indiquez un nom.');
    if (Number.isNaN(amount) || amount <= 0) return err('Indiquez un montant estimé valide.');
    if (!$('pAcc').value) return err('Choisissez le compte qui paie la dépense.');
    if (!/^\d{4}-\d{2}$/.test(s) || !/^\d{4}-\d{2}$/.test(d)) return err('Indiquez les deux mois.');
    if (mIdx(d) <= mIdx(s)) return err('Le mois de la dépense doit être après le 1er versement.');
    if (mIdx(d) - mIdx(s) > 60) return err('60 mois de versements au plus.');
    if (!weights.some(w => w > 0)) return err('Au moins un mois doit avoir une part.');
    if (Number.isNaN(rate)) return err('Pourcentage d’augmentation invalide.');
    if (!$('pCat').value) return err('Choisissez une catégorie.');
    const data = {name, amount, categoryId: $('pCat').value, payAccountId: $('pAcc').value, start: s, due: d, weights: [...weights], renew, rate, lastDue: renew ? $('pLast').value || null : null};
    if (p) Object.assign(p, data); else state.provisions.push(Object.assign({id: uid(), reals: {}}, data));
    save(); closeSheet(); render(); toast(p ? 'Provision modifiée.' : 'Provision ajoutée.');
  };
  if (p) {
    $('pDel').onclick = () => {
      const idx = state.provisions.indexOf(p);
      state.provisions.splice(idx, 1); save(); closeSheet(); render();
      toast('Provision supprimée.', () => { state.provisions.splice(idx, 0, p); save(); render(); });
    };
    $('sheet').querySelectorAll('[data-real]').forEach(b => b.onclick = () => editReal(p, Number(b.dataset.real)));
  }
}
function editReal(p, k) {
  const re = p.reals && p.reals[k], from = re ? re.from : paidFrom();
  const due = mIdx(p.due) + k * pLen(p), cs = due - pLen(p);
  let paid = 0; for (let m = cs; m < Math.min(from, due); m++) paid += pPart(Object.assign({}, p, {reals: {}}), m);
  openSheet(`<h3>Montant réel</h3>
    <p class="mut">${esc(p.name)}, dépense de ${esc(mLabel(due))}. Estimation : ${eur.format(pBase(p, k))}.</p>
    <form id="realForm" novalidate>
      <label class="f" for="rAmt">Montant réel</label>
      <div class="suffix"><input inputmode="decimal" id="rAmt" value="${re ? String(re.amount).replace('.', ',') : ''}" placeholder="0"></div>
      <p class="hint">Les parts jusqu’à ${esc(mLabel(from - 1))} sont considérées comme versées (${eur.format(r2(paid))}). ${from < due ? 'Les parts suivantes sont recalculées.' : 'Plus aucune part à venir : l’écart sera pris sur l’épargne au paiement.'}</p>
      <p class="err" id="rErr"></p>
      <div class="stack"><button class="btn" type="submit">Enregistrer</button>
      ${re ? '<button class="btn danger" type="button" id="rDel">Revenir à l’estimation</button>' : ''}
      </div></form>`);
  $('realForm').onsubmit = ev => {
    ev.preventDefault();
    const v = parseAmount($('rAmt').value);
    if (Number.isNaN(v) || v <= 0) return void ($('rErr').textContent = 'Indiquez un montant supérieur à 0.');
    p.reals = p.reals || {}; p.reals[k] = {amount: v, from};
    save(); closeSheet(); render(); toast('Montant réel enregistré.');
  };
  if (re) $('rDel').onclick = () => { delete p.reals[k]; save(); closeSheet(); render(); toast('Estimation rétablie.'); };
}
