/* ---------- congés ---------- */
// Un congé = {id, from, fromHalf: am|pm, to, toHalf: am|pm, typeId: id d'un type ou 'std', note}.
// Seules les demi-journées ouvrées (lun.–ven., hors fériés) sont décomptées, 0,5 j chacune.
const r3 = v => Math.round(v * 1000) / 1000;
const nfJ = new Intl.NumberFormat('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const fmtJ = v => nfJ.format(r2(v) + 0).replace('-', '−') + ' j';   // toujours deux décimales
const plJ = (v, one, many) => Math.abs(v) >= 2 ? many : one;      // accord : pluriel à partir de 2 (1,50 j reste au singulier)
const sgnJ = v => (v > 0 ? '+' : '') + fmtJ(v);
const parseDays = v => { const s = String(v ?? '').replace(/[\s j]/g, '').replace(',', '.').replace('−', '-');
  if (s === '' || s === '-') return null; const n = Number(s); return Number.isFinite(n) ? r2(n) : NaN; };
const localToday = () => { const n = new Date(); return dKey(n.getFullYear(), n.getMonth(), n.getDate()); };
const addDays = (k, n) => { const d = new Date(k + 'T12:00'); d.setDate(d.getDate() + n); return dKey(d.getFullYear(), d.getMonth(), d.getDate()); };
const dayNum = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 864e5;
const isWorkDay = k => { const d = new Date(k + 'T12:00'), w = d.getDay(); return w !== 0 && w !== 6 && !holidays(d.getFullYear())[k]; };
const fdm = (k, o) => new Date(k + 'T12:00').toLocaleDateString('fr-FR', Object.assign({day: 'numeric', month: 'short'}, o)).replace(/^1 /, '1er ');
const lvType = id => state.leaveTypes.find(t => t.id === id);
const lvCounted = t => !!t && t.counted !== false;
const lvColor = id => { const t = lvType(id); return (t && okColor(t.color)) || 'var(--mut)'; };
const lvName = id => id === 'std' ? 'Standard' : (lvType(id) || {name: 'Type supprimé'}).name;
const lvSpan = l => [dayNum(l.from) + (l.fromHalf === 'pm' ? .5 : 0), dayNum(l.to) + (l.toHalf === 'am' ? .5 : 1)];
const leaveOn = key => state.leaves.find(l => l.from <= key && key <= l.to);
function lvRange(l) {
  const wd = {weekday: 'short'};
  if (l.from === l.to) return fdm(l.from, Object.assign({year: 'numeric'}, wd)) + (l.fromHalf === 'pm' ? ' · après-midi' : l.toHalf === 'am' ? ' · matin' : '');
  return fdm(l.from, Object.assign(l.from.slice(0, 4) !== l.to.slice(0, 4) ? {year: 'numeric'} : {}, wd)) + (l.fromHalf === 'pm' ? ' (après-midi)' : '')
    + ' → ' + fdm(l.to, Object.assign({year: 'numeric'}, wd)) + (l.toHalf === 'am' ? ' (matin)' : '');
}
function leaveHalves(l) {          // demi-journées ouvrées couvertes par un congé
  const out = [];
  if (!l.from || !l.to || l.to < l.from) return out;
  for (let k = l.from; k <= l.to; k = addDays(k, 1)) {
    if (!isWorkDay(k)) continue;
    if (!(k === l.from && l.fromHalf === 'pm')) out.push({key: k, h: 'am'});
    if (!(k === l.to && l.toHalf === 'am')) out.push({key: k, h: 'pm'});
  }
  return out;
}
// Rejoue dans l'ordre chronologique les crédits (règles) et les débits (demi-journées) jusqu'à la date H.
// Le congé standard prend, pour chaque demi-journée, le premier type de la cascade qui a encore au moins 0,5 j.
// Chaque crédit forme un lot daté (sa date d'acquisition). Tout débit (congé, expiration, retrait, transfert)
// consomme les lots les plus anciens d'abord. Un transfert déplace les lots en gardant leur date d'acquisition.
// Une demi-journée posée est rattachée à son compteur le jour du congé (selon le solde disponible) mais n'est décomptée
// du compteur qu'en fin du mois suivant, comme sur la fiche de paie. Entre les deux, elle est « à décompter ».
// Ordre dans une journée : transferts (-1), crédits (0), décomptes (2), expirations en fin de journée (3), répartitions (4, soldes de fin de journée).
const bookKey = k => { const d = new Date(+k.slice(0, 4), +k.slice(5, 7) + 1, 0); return dKey(d.getFullYear(), d.getMonth(), d.getDate()); };   // dernier jour du mois suivant
// Répartition (congé standard) d'après les soldes au 1er du mois du congé (« absence ») ou au 1er du mois du décompte (« debit »).
// Le solde du 1er d'un mois est celui de la veille au soir (dernier jour du mois précédent), avant les crédits du 1er.
const lvBasis = l => (l.basis === 'absence' || l.basis === 'debit') ? l.basis : (state.leaveCfg.basis === 'debit' ? 'debit' : 'absence');
const BASIS = {absence: '1er du mois du congé', debit: '1er du mois du décompte (mois suivant)'};
const refKey = (k, b) => { const d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1 + (b === 'debit' ? 1 : 0), 0); return dKey(d.getFullYear(), d.getMonth(), d.getDate()); };   // veille du 1er de référence, en fin de journée
const mdOk = v => /^\d{2}-\d{2}$/.test(v || '');
function computeLedger(leaves, H) {
  leaves.forEach(l => { if (l.to && bookKey(l.to) > H) H = bookKey(l.to); });
  const ev = [], bal = {}, mv = {}, alloc = {}, per = {}, lots = {}, debt = {}, pend = {}, halves = [];
  state.leaveTypes.forEach(t => { if (lvCounted(t)) { bal[t.id] = 0; mv[t.id] = []; lots[t.id] = []; debt[t.id] = 0; pend[t.id] = 0; } });
  const okD = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  const yearly = (date, y) => { const [, mo, da] = date.split('-').map(Number); return dKey(y, mo - 1, Math.min(da, new Date(y, mo, 0).getDate())); };
  state.leaveRules.forEach(r => {
    if (bal[r.typeId] === undefined) return;
    if (r.kind === 'mensuel') {
      if (!/^\d{4}-\d{2}$/.test(r.from || '')) return;
      const i0 = mIdx(r.from), A = r.amount || 0;
      for (let i = i0; !r.to || i <= mIdx(r.to); i++) {
        const y = Math.floor(i / 12), m = i % 12, key = dKey(y, m, Math.min(r.day || 1, new Date(y, m + 1, 0).getDate()));
        if (key > H) break;
        const n = (i - i0) % 12;      // total annuel ÷ 12 : arrondis répartis pour retomber exactement sur le total
        ev.push({key, o: 0, r, amt: r.annual ? r2(r2(A * (n + 1) / 12) - r2(A * n / 12)) : A});
      }
    } else if (r.kind === 'annuel' || r.kind === 'transfert') {
      if (!mdOk(r.dateMD) || !r.fromY) return;
      if (r.kind === 'transfert' && (bal[r.target] === undefined || r.target === r.typeId)) return;
      for (let y = r.fromY; !r.toY || y <= r.toY; y++) {
        const key = yearly('2000-' + r.dateMD, y);
        if (key > H) break;
        ev.push({key, o: r.kind === 'transfert' ? -1 : 0, r, amt: r.amount || 0});
      }
    } else if (r.kind === 'expire') {
      if (r.periodic === false) { if (okD(r.start) && okD(r.close) && okD(r.date) && r.start <= r.close && r.close <= r.date && r.date <= H) ev.push({key: r.date, o: 3, r, lo: r.start, cut: r.close}); return; }
      if (!mdOk(r.startMD) || !mdOk(r.closeMD) || !mdOk(r.dateMD) || !r.fromY) return;
      const off = r.dateMD <= r.closeMD ? 1 : 0, offS = r.startMD <= r.closeMD ? 0 : 1;   // années relatives : fin d'acquisition, début
      for (let y = r.fromY; !r.toY || y <= r.toY; y++) {
        const key = yearly('2000-' + r.dateMD, y);
        if (key > H) break;
        ev.push({key, o: 3, r, lo: yearly('2000-' + r.startMD, y - off - offS), cut: yearly('2000-' + r.closeMD, y - off)});
      }
    } else if (r.kind === 'ponctuel' && okD(r.date) && r.date <= H) ev.push({key: r.date, o: 0, r, amt: r.amount || 0});
  });
  const all = [];
  leaves.forEach(l => { const b = lvBasis(l); leaveHalves(l).forEach(x => { const ref = refKey(x.key, b);
    all.push({d: x.key, h: x.h, l, ref});
    ev.push({key: ref, o: 4, h: x.h, l, d: x.key}); ev.push({key: bookKey(x.key), o: 2, h: x.h, l, d: x.key}); }); });
  ev.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.o - b.o || (a.d || '').localeCompare(b.d || '') || (a.h === 'pm') - (b.h === 'pm'));
  const cfg = state.leaveCfg, cas = cfg.cascade.filter(id => bal[id] !== undefined);
  const fb = cas.includes(cfg.fallback) ? cfg.fallback : cas[cas.length - 1];
  const pl = {};                     // demi-journées réparties mais pas encore décomptées, par compteur
  Object.keys(bal).forEach(id => { pl[id] = []; });
  const pick = (l, av) => { if (l.typeId !== 'std') return {tid: l.typeId, ov: false};
    const tid = cas.find(id => av(id) >= 0.5 - 1e-9); return tid ? {tid, ov: false} : {tid: fb || null, ov: true}; };
  const push = (tid, key, amt, ref, lab) => { bal[tid] = r3(bal[tid] + amt); mv[tid].push({key, amt, ref, lab, bal: bal[tid]}); };
  const take = (tid, v) => {         // retire v des lots les plus anciens ; renvoie ce qui manque
    const q = lots[tid];
    while (v > 1e-9 && q.length) { const x = q[0], k = Math.min(x.amt, v); x.amt = r3(x.amt - k); v = r3(v - k); if (x.amt <= 1e-9) q.shift(); }
    return Math.max(0, v);
  };
  const credit = (tid, key, v, ref, lab, arr) => {
    push(tid, key, v, ref, lab);
    (arr || [{key, amt: v}]).forEach(x => { const q = lots[tid]; let i = q.length; while (i && q[i - 1].key > x.key) i--; q.splice(i, 0, {key: x.key, amt: x.amt}); });
    if (debt[tid] > 1e-9) debt[tid] = take(tid, debt[tid]);      // un solde négatif est d'abord remboursé
  };
  const debit = (tid, key, v, ref, lab, d) => { push(tid, key, -v, ref, lab); if (d) mv[tid][mv[tid].length - 1].d = d; debt[tid] = r3(debt[tid] + take(tid, v)); };
  ev.forEach(e => {
    const r = e.r;
    if (r) {
      const tid = r.typeId;
      if (r.kind === 'transfert') {
        // les jours déjà réservés pour des congés pas encore décomptés restent sur le compteur (les plus anciens)
        const v = r3(bal[tid] - Math.max(0, pend[tid]));
        if (v > 1e-9) {
          let keep = Math.max(0, pend[tid]); const moved = [];
          lots[tid] = lots[tid].filter(x => { const k = Math.min(x.amt, keep); keep = r3(keep - k); const mvd = r3(x.amt - k);
            if (mvd > 1e-9) moved.push({key: x.key, amt: mvd}); x.amt = k; return k > 1e-9; });
          push(tid, e.key, -v, r, 'Transfert vers ' + lvName(r.target));
          credit(r.target, e.key, v, r, 'Transfert depuis ' + lvName(tid), moved); }
      } else if (r.kind === 'expire') {
        // les congés déjà pris mais pas encore décomptés réservent d'abord les jours les plus anciens : ils ne sont pas perdus
        const inW = x => x.key >= e.lo && x.key <= e.cut;
        // réservé : demi-journées prises au plus tard ce jour, déjà réparties, ou pas encore (répartition provisoire)
        let res = pl[tid].reduce((a, x) => a + (x.d <= e.key ? 0.5 : 0), 0);
        const tmp = {}; Object.keys(bal).forEach(id => { tmp[id] = 0; });
        all.filter(x => x.d <= e.key && x.ref >= e.key).forEach(x => {
          const q = pick(x.l, id => bal[id] - pend[id] - tmp[id]);
          if (q.tid && tmp[q.tid] !== undefined) { tmp[q.tid] += 0.5; if (q.tid === tid) res += 0.5; } });
        const free = lots[tid].map(x => { const k = Math.min(x.amt, Math.max(0, res)); res = r3(res - k); return r3(x.amt - k); });
        let rem = r3(lots[tid].reduce((a, x, i) => a + (inW(x) ? free[i] : 0), 0) - Math.max(0, r.amount || 0));
        if (rem > 1e-9) {
          push(tid, e.key, -rem, r, `Expiration : acquis du ${fdm(e.lo, {year: 'numeric'})} au ${fdm(e.cut, {year: 'numeric'})}, non pris`);
          Object.assign(mv[tid][mv[tid].length - 1], {lo: e.lo, cut: e.cut});
          lots[tid].forEach((x, i) => { if (rem > 1e-9 && inW(x)) { const k = Math.min(free[i], rem); x.amt = r3(x.amt - k); rem = r3(rem - k); } });
          lots[tid] = lots[tid].filter(x => x.amt > 1e-9);
        }
      } else if (e.amt >= 0) credit(tid, e.key, e.amt, r); else debit(tid, e.key, -e.amt, r);
      return;
    }
    const l = e.l;
    if (e.o === 2) {                 // décompte en fin du mois suivant
      const a = alloc[e.d + '|' + e.h];
      if (a && a.t && bal[a.t] !== undefined) { pend[a.t] = r3(pend[a.t] - 0.5); const q = pl[a.t], i = q.findIndex(x => x.d === e.d); if (i >= 0) q.splice(i, 1);
        // filet de sécurité : un compteur qui n'a plus une demi-journée n'est pas débité, on passe au suivant de la cascade
        if (l.typeId === 'std' && bal[a.t] < 0.5 - 1e-9) {
          const alt = cas.find(id => id !== a.t && bal[id] - pend[id] >= 0.5 - 1e-9), pr = per[l.id];
          if (alt) { pr.by[a.t] -= 0.5; if (pr.by[a.t] <= 1e-9) delete pr.by[a.t]; pr.by[alt] = (pr.by[alt] || 0) + 0.5;
            const hv = halves.find(x => x.t === a.t && x.d === e.d && x.h === e.h); if (hv) hv.t = alt; a.t = alt; }
          else { a.ov = true; pr.ov = true; }
        }
        debit(a.t, e.key, 0.5, l, null, e.d); }
      return;
    }
    // o === 4 : répartition de la demi-journée e.d d'après les soldes en fin de la veille du 1er de référence
    const p = per[l.id] || (per[l.id] = {total: 0, by: {}, ov: false, ref: e.key}), av = id => bal[id] - pend[id];
    let {tid, ov} = pick(l, av);
    if (tid && bal[tid] !== undefined) { pend[tid] = r3(pend[tid] + 0.5); pl[tid].push({d: e.d}); if (av(tid) < -1e-9) ov = true; halves.push({t: tid, d: e.d, h: e.h, b: bookKey(e.d), r: e.key, ex: l.typeId !== 'std'}); }
    p.total += 0.5; if (tid) p.by[tid] = (p.by[tid] || 0) + 0.5; if (ov) p.ov = true;
    alloc[e.d + '|' + e.h] = {t: tid, l: l.id, ov};
  });
  return {H, bal, mv, alloc, per, halves};
}
function ledger(need) {
  let H = Math.max(Math.floor(viewMonth / 12) + 1, new Date().getFullYear() + 2) + '-12-31';
  if (need && need > H) H = need;
  if (!lvCache || lvCache.H < H) lvCache = computeLedger(state.leaves, H);
  return lvCache;
}
// à décompter : demi-journées prises au plus tard ce jour-là, décomptées après ; disponible = compteur − à décompter
// à décompter sur un compteur : prises, pas encore décomptées, et déjà réparties sur ce compteur (ou d'un type choisi)
const pendingAt = (L, tid, key) => L.halves.reduce((a, x) => a + (x.t === tid && x.d <= key && x.b > key && (x.ex || x.r <= key) ? 0.5 : 0), 0);
// prises mais pas encore réparties (congé standard réparti au 1er du mois du décompte) : {jours, date de répartition}
const unassignedAt = (L, key) => { const h = L.halves.filter(x => !x.ex && x.d <= key && x.r > key);
  return {n: h.length * 0.5, refs: [...new Set(h.map(x => x.r))].sort()}; };
const availAt = (L, tid, key) => r3(balanceAt(L, tid, key) - pendingAt(L, tid, key));
function balanceAt(L, tid, key) { let b = 0; for (const m of L.mv[tid] || []) { if (m.key > key) break; b = m.bal; } return b; }
function leaveDay(key) { const L = ledger(), a = L.alloc[key + '|am'], p = L.alloc[key + '|pm']; return a || p ? {am: a, pm: p} : null; }
const lvBadge = id => `<span class="badge" style="--c:${lvColor(id)}">${esc(lvName(id))}</span>`;
const dayTxt = d => d === 1 ? '1er' : d > 28 ? d + ' (ou dernier jour)' : String(d);
const yA = k => k ? 'A−' + k : 'A';
function expPhrase(st, cl, dt, y) {     // « acquis du 1er janvier A−1 au 31 décembre A−1, perdus le 31 décembre A » (ou années réelles si y est donné)
  const off = dt <= cl ? 1 : 0, offS = st <= cl ? 0 : 1, Y = k => y ? String(y - k) : yA(k);
  return `acquis du ${dLong('2000-' + st)} ${Y(off + offS)} au ${dLong('2000-' + cl)} ${Y(off)}, perdus le ${dLong('2000-' + dt)} ${Y(0)}`;
}
const dLong = k => fdm(k, {month: 'long'}).replace(/^1 /, '1er ');
function ruleTitle(r) {
  const n = lvName(r.typeId);
  if (r.kind === 'mensuel') return r.annual ? `${n} : ${fmtJ(r.amount)} par an, crédités par douzièmes` : `${n} : ${sgnJ(r.amount)} par mois`;
  if (r.kind === 'annuel') return `${n} : ${sgnJ(r.amount)} par an`;
  if (r.kind === 'transfert') return `${n} → ${lvName(r.target)} : transfert du solde`;
  if (r.kind === 'expire') return `${n} : expiration des jours non pris`;
  return `${n} : ${sgnJ(r.amount)}`;
}
function ruleSub(r) {
  const until = r.to ? ' jusqu’à ' + mLabel(mIdx(r.to), true).toLowerCase() : '';
  const lab = r.label ? r.label + ' · ' : '', years = ` · depuis ${r.fromY}${r.toY ? ' jusqu’en ' + r.toY : ''}`;
  if (r.kind === 'mensuel') return lab + (r.annual ? `Soit ${fmtJ(r3(r.amount / 12))} environ le ` : 'Le ') + `${dayTxt(r.day || 1)} du mois, depuis ${mLabel(mIdx(r.from), true).toLowerCase()}${until}`;
  if (r.kind === 'annuel') return lab + `Chaque année le ${dLong('2000-' + r.dateMD)}` + years;
  if (r.kind === 'transfert') return lab + `Chaque année le ${dLong('2000-' + r.dateMD)}, en début de journée ; ${lvName(r.typeId)} repart de zéro` + years;
  if (r.kind === 'expire') {
    const keep = r.amount ? ` (${fmtJ(r.amount)} conservés au plus)` : '';
    if (r.periodic === false) return lab + `Acquis du ${fdm(r.start, {year: 'numeric'})} au ${fdm(r.close, {year: 'numeric'})}, perdus le ${fdm(r.date, {year: 'numeric'})} s’ils ne sont pas pris` + keep;
    return lab + 'Chaque année : ' + expPhrase(r.startMD, r.closeMD, r.dateMD) + ' s’ils ne sont pas pris'
      + keep + years;
  }
  return lab + fdm(r.date, {year: 'numeric'});
}
let balMode = 'mois', balMonth = null;
// même tabulation pour tous les compteurs, au plus près des intitulés : largeur du plus long intitulé et du plus long montant
const lnsCtx = document.createElement('canvas').getContext('2d');
function alignLns(root) {            // mesuré sur le texte : fonctionne même si la section n'est pas affichée
  const box = root.querySelector('.list'); if (!box) return;
  const fam = getComputedStyle(document.body).fontFamily;
  const w = (sel, wt) => { lnsCtx.font = `${wt} 13px ${fam}`; return Math.ceil(Math.max(0, ...[...box.querySelectorAll(sel)].map(e => lnsCtx.measureText(e.textContent).width))); };
  const kw = w('.lns .k', 400), nw = w('.lns .n', 500);
  if (kw) { box.style.setProperty('--kw', (kw + 2) + 'px'); box.style.setProperty('--nw', (nw + 4) + 'px'); }
}
// Période d'un compteur qui contient la date td, d'après ses règles : entre deux transferts (compteur alimenté), sinon la période
// d'acquisition d'une règle d'expiration, sinon entre deux crédits annuels, sinon l'année civile.
function lvPeriod(tid, td) {
  const rs = state.leaveRules.filter(r => r.typeId === tid), y = +td.slice(0, 4), ok = v => /^\d{2}-\d{2}$/.test(v || '');
  const at = (md, yy) => { const d = new Date(yy, +md.slice(0, 2) - 1, 1); d.setDate(Math.min(+md.slice(3), new Date(yy, +md.slice(0, 2), 0).getDate()));
    return dKey(d.getFullYear(), d.getMonth(), d.getDate()); };
  const yearly = (r, why) => {            // occurrences annuelles : dernière passée (incluse) → veille de la suivante
    let last = null, next = null;
    for (let yy = y - 1; yy <= y + 1; yy++) { if (yy < r.fromY || (r.toY && yy > r.toY)) continue; const k = at(r.dateMD, yy);
      if (k <= td) last = k; else if (!next) next = k; }
    if (!last && !next) return null;
    return {from: last || at(r.dateMD, (next ? +next.slice(0, 4) : y) - 1), to: addDays(next || at(r.dateMD, +last.slice(0, 4) + 1), -1),
      why: next ? why(next) : ''};
  };
  const tr = rs.find(r => r.kind === 'transfert' && ok(r.dateMD));
  if (tr) { const p = yearly(tr, n => `transfert vers ${lvName(tr.target)} le ${fdm(n, {year: 'numeric'})}`); if (p) return p; }
  const ex = rs.find(r => r.kind === 'expire' && r.periodic !== false && ok(r.startMD) && ok(r.closeMD) && ok(r.dateMD));
  if (ex) {
    const offS = ex.startMD <= ex.closeMD ? 0 : 1, off = ex.dateMD <= ex.closeMD ? 1 : 0;
    for (let yc = y - 1; yc <= y + 1; yc++) { const f = at(ex.startMD, yc - offS), t = at(ex.closeMD, yc);
      if (f <= td && td <= t) return {from: f, to: t, why: `jours non pris perdus le ${fdm(at(ex.dateMD, yc + off), {year: 'numeric'})}`}; }
  }
  const an = rs.find(r => r.kind === 'annuel' && ok(r.dateMD));
  if (an) { const p = yearly(an, n => `prochain crédit le ${fdm(n, {year: 'numeric'})}`); if (p) return p; }
  return {from: y + '-01-01', to: y + '-12-31', why: 'année civile'};
}
function renderLeaves() {
  const L = ledger(), td = localToday();
  // ordre d'affichage : celui de la cascade du congé standard, puis les autres types dans leur ordre de création
  const rank = id => { const i = state.leaveCfg.cascade.indexOf(id); return i < 0 ? 1e3 : i; };
  const types = state.leaveTypes.map((t, i) => [t, i]).sort((a, b) => rank(a[0].id) - rank(b[0].id) || a[1] - b[1]).map(x => x[0]), counted = types.filter(lvCounted);
  const y = Math.floor(viewMonth / 12), m = viewMonth % 12, mEnd = dKey(y, m, new Date(y, m + 1, 0).getDate());
  // soldes
  if (!types.length) {
    $('lvBal').innerHTML = `<div class="card"><p class="m0">Aucun type de congé pour l’instant.</p>
      <p class="hint">Créez les types de base : Congés payés et RTT (le congé standard prend d’abord les RTT, puis les congés payés) et Sans solde (sans compteur). Vous pourrez les modifier.</p>
      <div class="stack"><button class="btn sec" id="seedLv" type="button">Créer ces types</button></div></div>`;
    $('seedLv').onclick = seedLeaveTypes;
  } else if (!counted.length) $('lvBal').innerHTML = '<p class="empty">Aucun type avec suivi de solde.</p>';
  else {
    if (balMode === 'autre' && balMonth === null) balMonth = viewMonth;
    const pm = balMode === 'periode', other = balMode === 'autre';
    const bi = other ? balMonth : viewMonth, mEnd = dKey(Math.floor(bi / 12), bi % 12, new Date(Math.floor(bi / 12), bi % 12 + 1, 0).getDate());
    const ml = mLabel(bi, true).toLowerCase(), mStart = mEnd.slice(0, 8) + '01';
    const red = v => v < 0 ? ' class="v neg"' : ' class="v"';
    const sw = `<div class="seg mb2" id="balSeg" role="radiogroup" aria-label="Affichage des compteurs">
      <label><input type="radio" name="bm" value="mois" ${!pm && !other ? 'checked' : ''}>Mois affiché</label>
      <label><input type="radio" name="bm" value="autre" ${other ? 'checked' : ''}>Personnalisé</label>
      <label><input type="radio" name="bm" value="periode" ${pm ? 'checked' : ''}>Période</label></div>
      ${other ? `<div class="card slim mb2">${monthNav('id="bmPrev"', 'id="bmNext"', 'Fin ' + mLabel(bi).toLowerCase(), {id: 'bmNav'})}</div>` : ''}`;
    const rows = counted.map(t => {
      const mv = L.mv[t.id] || [];
      if (!pm) {           // compteur à la fin du mois affiché, comme sur la fiche de paie de ce mois
        const c = balanceAt(L, t.id, mEnd), inM = mv.filter(x => x.key.slice(0, 7) === mEnd.slice(0, 7));
        const cr = r3(inM.filter(x => x.amt > 0).reduce((a, x) => a + x.amt, 0)), db = r3(-inM.filter(x => x.amt < 0).reduce((a, x) => a + x.amt, 0));
        // débit à venir : congés pris dans le mois affiché, décomptés à la fin du mois suivant, sur ce compteur selon la répartition paramétrée
        const fu = L.halves.reduce((a, x) => a + (x.t === t.id && x.d.slice(0, 7) === mEnd.slice(0, 7) ? 0.5 : 0), 0);
        const ln = (lab, v, c) => `<span class="k">${lab}</span><span class="n ${c}">${v}</span><span class="x"></span>`;      // même tabulation, près des intitulés
        const lines = (cr ? ln(plJ(cr, 'Crédit', 'Crédits') + ' du mois', '+' + fmtJ(cr), 'cr') : '') + (db ? ln(plJ(db, 'Débit', 'Débits') + ' du mois', '−' + fmtJ(db), '') : '')
          + (fu ? ln(plJ(fu, 'Débit', 'Débits') + ' à venir', '−' + fmtJ(fu), 'fu') : '');
        return `<button class="row cnt" type="button" data-id="${esc(t.id)}"><span class="dot lg" style="--c:${lvColor(t.id)}"></span>
          <span class="t"><b>${esc(t.name)}</b>${lines ? `<span class="lns">${lines}</span>` : ''}</span>
          <span${red(c)}>${fmtJ(c)}</span><span class="chev"></span></button>`;
      }
      // période (selon les règles du compteur) qui contient le mois affiché ; valeurs sur toute la période, solde final à sa fin
      const P = lvPeriod(t.id, mEnd), opening = x => x.key === P.from && x.ref.kind === 'transfert' && x.amt < 0;   // le transfert du 1er jour clôt la période précédente
      // Vue période : chaque congé compte à sa date de prise (comme décompté à la fin de la période), quel que soit le mois de décompte.
      const inP = mv.filter(x => x.key >= P.from && x.key <= P.to && !opening(x) && x.ref.kind), sum = f => inP.filter(f).reduce((a, x) => a + x.amt, 0);
      const taken0 = k => L.halves.reduce((a, x) => a + (x.t === t.id && x.d <= k && x.b > k ? 0.5 : 0), 0);   // pris, pas encore décomptés à la date k
      const before = addDays(P.from, -1);
      const start = r3(balanceAt(L, t.id, before) + mv.filter(opening).reduce((a, x) => a + x.amt, 0) - taken0(before));
      const acq = sum(x => x.amt > 0), taken = L.halves.reduce((a, x) => a + (x.t === t.id && x.d >= P.from && x.d <= P.to ? 0.5 : 0), 0),
        exp = -sum(x => x.amt < 0 && x.ref.kind === 'expire'), out = -sum(x => x.amt < 0 && x.ref.kind === 'transfert'), adj = -sum(x => x.amt < 0 && x.ref.kind === 'ponctuel');
      const now = r3(start + acq - taken - exp - out - adj);      // solde final, tous les congés de la période déduits
      // alerte applicable : prochaine expiration à partir du mois affiché (de janvier au mois d'expiration, celle de la période précédente)
      const nx = mv.find(x => x.key >= mStart && x.ref && x.ref.kind === 'expire');
      // période d'acquisition des jours expirés, en bref : « acquis en 2026 » ou « acquis juin 2025 – mai 2026 »
      const my = k => new Date(k + 'T12:00').toLocaleDateString('fr-FR', {month: 'short', year: 'numeric'});
      const win = x => x.lo.slice(5) === '01-01' && x.cut.slice(5) === '12-31' && x.lo.slice(0, 4) === x.cut.slice(0, 4) ? 'acquis en ' + x.lo.slice(0, 4) : `acquis ${my(x.lo)} – ${my(x.cut)}`;
      const expWins = [...new Set(inP.filter(x => x.ref.kind === 'expire' && x.lo).map(win))];
      const ln = (lab, v, c, x) => `<span class="k">${lab}</span><span class="n ${c || ''}">${v}</span><span class="x">${x ? esc(x) : ''}</span>`;
      const lines = (start ? ln('Début', fmtJ(start)) : '') + (acq ? ln('Acquis', '+' + fmtJ(acq), 'cr') : '') + (taken ? ln('Pris', '−' + fmtJ(taken)) : '')
        + (exp ? ln(plJ(exp, 'Expiré', 'Expirés'), '−' + fmtJ(exp), '', expWins.length ? '(' + expWins.join(' ; ') + ')' : '') : '')
        + (out ? ln(plJ(out, 'Transféré', 'Transférés'), '−' + fmtJ(out)) : '') + (adj ? ln(plJ(adj, 'Retiré', 'Retirés'), '−' + fmtJ(adj)) : '');
      return `<button class="row cnt" type="button" data-id="${esc(t.id)}"><span class="dot lg" style="--c:${lvColor(t.id)}"></span>
        <span class="t"><b>${esc(t.name)}</b><span class="per">Du ${esc(fdm(P.from, {year: 'numeric'}))} au ${esc(fdm(P.to, {year: 'numeric'}))}${P.why ? ' · ' + esc(P.why) : ''}</span>
          ${lines ? `<span class="lns">${lines}</span>` : ''}
</span>
        <span${red(now)}>${fmtJ(now)}</span><span class="chev"></span>
        ${nx ? `<span class="lvwarn" role="note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span><b>${fmtJ(-nx.amt)} à poser d’ici le ${esc(fdm(nx.key, {month: 'long', year: 'numeric'}))}</b>
            <small>${nx.lo ? esc(win(nx).replace(/^a/, 'A')) + ' · ' : ''}non reportés au-delà</small></span></span>` : ''}</button>`;
    });
    const uaTxt = '';
    $('lvBal').innerHTML = sw + '<div class="list">' + rows.join('') + '</div>' + uaTxt + '<p class="hint">' + (pm
      ? `Pour chaque compteur, la période définie par ses règles (transfert, expiration ou crédit annuel) qui comprend ${esc(ml)}. Mouvements de toute la période, prévus compris ; chaque congé compte à sa date de prise, même s’il est décompté sur la fiche de paie du mois suivant. À droite, le solde final de la période.`
      : `À droite, le compteur à la fin de ${esc(ml)}, tel qu’il figure sur la fiche de paie de ce mois. Un congé est décompté à la fin du mois qui le suit ; « Débit à venir » : congés pris en ${esc(ml)}, qui seront décomptés à la fin du mois suivant, sur le compteur donné par la répartition paramétrée (au 1er du mois ${state.leaveCfg.basis === 'debit' ? 'du décompte' : 'du congé'} par défaut).`)
      + ' Touchez un type pour voir ses mouvements.</p>';
    $('balSeg').querySelectorAll('input').forEach(i => i.onchange = () => { balMode = i.value; renderLeaves(); });
    if (other) {          // mois personnalisé : indépendant du calendrier
      $('bmPrev').onclick = () => { balMonth--; renderLeaves(); };
      $('bmNext').onclick = () => { balMonth++; renderLeaves(); };
      $('bmNav').querySelector('h3').onclick = () => monthPicker(balMonth, i => { balMonth = i; renderLeaves(); }, {title: 'Soldes à la fin de…'});
    }
    $('lvBal').querySelectorAll('.row').forEach(b => b.onclick = () => lvMoves(b.dataset.id));
    alignLns($('lvBal'));
  }
  // congés posés
  const ls = [...state.leaves].sort((a, b) => a.from.localeCompare(b.from) || (a.fromHalf === 'pm') - (b.fromHalf === 'pm'));
  const up = ls.filter(l => l.to >= td), past = ls.filter(l => l.to < td).reverse();
  const row = l => {
    const p = L.per[l.id] || {total: 0, by: {}, ov: false}, ids = Object.keys(p.by);
    const cols = ids.length ? ids.map(lvColor) : [l.typeId === 'std' ? 'var(--mut)' : lvColor(l.typeId)];
    const dot = cols.length > 1 ? `linear-gradient(90deg,${cols.map((c, n) => `${c} ${n * 100 / cols.length}% ${(n + 1) * 100 / cols.length}%`).join(',')})` : cols[0];
    const det = l.typeId === 'std' ? 'Standard' + (ids.length ? ' : ' + ids.map(id => lvName(id) + ' ' + fmtJ(p.by[id])).join(' + ') : '') : lvName(l.typeId);
    return `<button class="row" type="button" data-id="${esc(l.id)}"><span class="dot" style="--c:${dot}"></span>
      <span class="t"><b>${esc(lvRange(l))}</b><span>${esc(det)}${l.note ? ' · ' + esc(l.note) : ''}${!p.total ? ' · aucun jour ouvré' : ''}${p.ov ? ' · <span class="neg">solde insuffisant</span>' : ''}</span></span>
      <span class="v">${fmtJ(p.total)}</span><span class="chev"></span></button>`;
  };
  $('lvList').innerHTML = (up.length ? '<div class="list">' + up.slice(0, 6).map(row).join('') + '</div>' : '<p class="empty">Aucun congé à venir.</p>')
    + (up.length > 6 ? `<details class="done"><summary>Plus tard (${up.length - 6})</summary><div class="list">${up.slice(6).map(row).join('')}</div></details>` : '')
    + (past.length ? `<details class="done"><summary>Passés (${past.length})</summary><div class="list">${past.map(row).join('')}</div></details>` : '');
  $('lvList').querySelectorAll('.row').forEach(b => b.onclick = () => editLeave(b.dataset.id));
  // régularisations : mouvements ponctuels sur un compteur (solde de départ, récupération, correction)
  const rg = state.leaveRules.filter(r => r.kind === 'ponctuel').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rrow = r => `<button class="row${lvCounted(lvType(r.typeId)) ? '' : ' off'}" type="button" data-id="${esc(r.id)}"><span class="dot" style="--c:${lvColor(r.typeId)}"></span>
      <span class="t"><b>${esc(r.label || 'Régularisation')}</b><span>${esc(lvName(r.typeId))} · ${esc(r.date ? fdm(r.date, {year: 'numeric'}) : '')}</span></span>
      <span class="v ${r.amount < 0 ? 'neg' : 'gain'}">${sgnJ(r.amount)}</span><span class="chev"></span></button>`;
  $('lvReg').innerHTML = rg.length ? '<div class="list">' + rg.slice(0, 5).map(rrow).join('') + '</div>'
      + (rg.length > 5 ? `<details class="done"><summary>Plus anciennes (${rg.length - 5})</summary><div class="list">${rg.slice(5).map(rrow).join('')}</div></details>` : '')
    : '<p class="empty">Aucune régularisation. Elle sert à saisir un solde de départ, des jours de récupération ou une correction, en plus ou en moins.</p>';
  $('lvReg').querySelectorAll('.row').forEach(b => b.onclick = () => editReg(b.dataset.id));
  // cascade
  const cas = state.leaveCfg.cascade.filter(id => lvCounted(lvType(id)));
  const fb = cas.includes(state.leaveCfg.fallback) ? state.leaveCfg.fallback : cas[cas.length - 1];
  $('lvCascade').innerHTML = (cas.length ? `<div class="cas">${cas.map((id, n) => `${n ? '<span class="mut">→</span>' : ''}${lvBadge(id)}`).join('')}</div>
      <p class="hint">Chaque demi-journée d’un congé standard est débitée sur le premier type de la liste qui a encore au moins une demi-journée de solde. Si tous sont épuisés, elle est débitée sur ${lvBadge(fb)} (solde négatif).</p>`
      : '<p class="mut m0">Aucun type dans le congé standard : choisissez l’ordre de débit.</p>')
    + '<div class="stack"><button class="btn sec" id="editCas" type="button">Modifier l’ordre</button></div>';
  $('editCas').onclick = editCascade;
  const bs = state.leaveCfg.basis === 'debit' ? 'debit' : 'absence';
  $('lvCascade').insertAdjacentHTML('beforeend', `<label class="f">Répartition calculée d’après les compteurs au</label>
    <div class="seg two" role="radiogroup" id="basisSeg">
      <label><input type="radio" name="lbs" value="absence" ${bs === 'absence' ? 'checked' : ''}>1er du mois du congé</label>
      <label><input type="radio" name="lbs" value="debit" ${bs === 'debit' ? 'checked' : ''}>1er du mois du décompte</label></div>
    <p class="hint">Valeur proposée pour les nouveaux congés uniquement : les congés déjà posés gardent leur propre réglage, modifiable dans chaque congé. Le décompte réel a toujours lieu à la fin du mois qui suit le congé (fiche de paie).</p>`);
  $('basisSeg').querySelectorAll('input').forEach(i => i.onchange = () => { state.leaveCfg.basis = i.value; save(); render(); toast('Valeur par défaut enregistrée.'); });
  const hl = state.leaveCfg.halfLunch === 'cantine' ? 'cantine' : 'maison';
  $('lvMealSet').innerHTML = `<label class="f mt0">Demi-journée de congé un jour sur site : le déjeuner est pris</label>
    <div class="seg two" role="radiogroup" id="hlSeg">
      <label><input type="radio" name="hl" value="maison" ${hl === 'maison' ? 'checked' : ''}>À la maison</label>
      <label><input type="radio" name="hl" value="cantine" ${hl === 'cantine' ? 'checked' : ''}>À la cantine</label></div>
    <p class="hint">Une journée de congé compte deux repas à la maison. Les voyages, avec leurs repas au forfait, se saisissent dans Planning › Repas.</p>`;
  $('hlSeg').querySelectorAll('input').forEach(i => i.onchange = () => { state.leaveCfg.halfLunch = i.value; save(); render(); toast('Paramètre enregistré.'); });
  // types
  $('lvTypes').innerHTML = types.length ? '<div class="list">' + types.map(t => {
    const pos = cas.indexOf(t.id), n = state.leaves.filter(l => l.typeId === t.id).length;
    return `<button class="row" type="button" data-id="${esc(t.id)}"><span class="dot lg" style="--c:${lvColor(t.id)}"></span>
      <span class="t"><b>${esc(t.name)}</b><span>${!lvCounted(t) ? 'Sans suivi de solde' : pos >= 0 ? 'Congé standard : rang ' + (pos + 1) : 'Hors congé standard'}</span></span>
      <span class="v">${n ? n + ' congé' + (n > 1 ? 's' : '') : ''}</span><span class="chev"></span></button>`; }).join('') + '</div>'
    : '<p class="empty">Aucun type.</p>';
  $('lvTypes').querySelectorAll('.row').forEach(b => b.onclick = () => editLvType(b.dataset.id));
  // règles
  const rs = state.leaveRules.filter(r => r.kind !== 'ponctuel').sort((a, b) => lvName(a.typeId).localeCompare(lvName(b.typeId), 'fr') || a.kind.localeCompare(b.kind));
  $('lvRules').innerHTML = rs.length ? '<div class="list">' + rs.map(r => `<button class="row${lvCounted(lvType(r.typeId)) ? '' : ' off'}" type="button" data-id="${esc(r.id)}">
      <span class="dot" style="--c:${lvColor(r.typeId)}"></span><span class="t"><b>${esc(ruleTitle(r))}</b><span>${esc(ruleSub(r))}</span></span><span class="chev"></span></button>`).join('') + '</div>'
    : '<p class="empty">Aucune règle. Exemples : un crédit chaque mois ou chaque année, le transfert d’un compteur vers un autre, l’expiration des jours non pris. Les soldes de départ et corrections se saisissent dans Planning › Congés › Régularisations.</p>';
  if (rs.some(r => r.kind === 'expire' && r.periodic !== false)) $('lvRules').insertAdjacentHTML('beforeend', '<p class="hint">A : année de l’expiration.</p>');
  $('lvRules').querySelectorAll('.row').forEach(b => b.onclick = () => editLvRule(b.dataset.id));
}
function editReg(id) {
  const r = id ? state.leaveRules.find(x => x.id === id && x.kind === 'ponctuel') : null, counted = state.leaveTypes.filter(lvCounted);
  if (!counted.length) return toastFail('Action impossible : aucun type de congé avec suivi de solde (Paramètres › Congés).');
  let neg = !!(r && r.amount < 0);
  const fa = v => v || v === 0 ? Math.abs(Number(v)).toFixed(2).replace('.', ',') : '';
  openSheet(`<h3>${r ? 'Modifier la régularisation' : 'Nouvelle régularisation'}</h3><form id="rgForm" novalidate>
    <label class="f" for="rgType">Compteur</label><select id="rgType">${counted.map(t => `<option value="${esc(t.id)}" ${r && r.typeId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
    <label class="f" for="rgDate">Date</label><input type="date" id="rgDate" value="${esc(r && r.date ? r.date : localToday())}">
    <label class="f" for="rgAmt">Jours</label>
    <div class="sgn"><button class="sgnbtn${neg ? ' isneg' : ''}" type="button" id="rgSgn" aria-label="Retirer des jours" aria-pressed="${neg}"><span><ui-ic class="ic i-plus" aria-hidden="true"></ui-ic></span><span><ui-ic class="ic i-minus" aria-hidden="true"></ui-ic></span></button>
      <div class="suffix jours"><input inputmode="decimal" id="rgAmt" value="${fa(r && r.amount)}" placeholder="0,00"${neg ? ' class="neg"' : ''}></div></div>
    <p class="hint" id="rgHint"></p>
    <label class="f" for="rgLab">Motif (facultatif)</label><input type="text" id="rgLab" maxlength="40" value="${esc(r ? r.label || '' : '')}" placeholder="Ex. : Solde de départ">
    <p class="err" id="rgErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${r ? '<button class="btn danger" type="button" id="rgDel">Supprimer</button>' : ''}
    </div></form>`);
  const hint = () => { $('rgHint').textContent = neg ? 'Les jours sont retirés du compteur à cette date.' : 'Les jours sont ajoutés au compteur à cette date.'; };
  $('rgSgn').onclick = () => { neg = !neg; $('rgSgn').classList.toggle('isneg', neg); $('rgSgn').setAttribute('aria-pressed', neg); $('rgAmt').classList.toggle('neg', neg); hint(); };
  hint();
  if (r) $('rgDel').onclick = () => { const i = state.leaveRules.indexOf(r); state.leaveRules.splice(i, 1); save(); closeSheet(); render();
    toast('Régularisation supprimée.', () => { state.leaveRules.splice(i, 0, r); save(); render(); }); };
  $('rgForm').onsubmit = ev => {
    ev.preventDefault();
    const err = m => void ($('rgErr').textContent = m), a = parseDays($('rgAmt').value), date = $('rgDate').value;
    if (a === null || Number.isNaN(a) || a === 0) return err('Indiquez un nombre de jours (ex. : 2,50).');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Indiquez la date.');
    const data = {typeId: $('rgType').value, kind: 'ponctuel', amount: (neg ? -1 : 1) * Math.abs(a), date, label: $('rgLab').value.trim()};
    if (r) Object.assign(r, data); else state.leaveRules.push({id: uid(), ...data});
    save(); closeSheet(); render(); toast(r ? 'Régularisation modifiée.' : 'Régularisation ajoutée.');
  };
}
$('addReg').onclick = () => editReg(null);
function seedLeaveTypes() {
  const cp = {id: uid(), name: 'Congés payés', color: '#5b8def', counted: true};
  const rtt = {id: uid() + 'r', name: 'RTT', color: '#3fa37a', counted: true};
  const ss = {id: uid() + 's', name: 'Sans solde', color: '#8d99a6', counted: false};
  state.leaveTypes.push(cp, rtt, ss);
  state.leaveCfg.cascade = [rtt.id, cp.id]; state.leaveCfg.fallback = cp.id;
  save(); render(); toast('3 types de congés créés.');
}
function editLeave(id, date) {
  const l = id ? state.leaves.find(x => x.id === id) : null;
  if (!state.leaveTypes.length) { dayMode = 'conges'; render(); return toastFail('Action impossible : aucun type de congé défini.'); }
  const single = l ? l.from === l.to : true, d0 = l ? l.from : (date || localToday());
  const part = l && single ? (l.fromHalf === 'pm' ? 'pm' : l.toHalf === 'am' ? 'am' : 'full') : 'full';
  const cur = l && (l.typeId === 'std' || lvType(l.typeId)) ? l.typeId : 'std';
  const rad = (name, v, on, lab) => `<label><input type="radio" name="${name}" value="${v}" ${on ? 'checked' : ''}>${lab}</label>`;
  openSheet(`<h3>${l ? 'Modifier le congé' : 'Poser un congé'}</h3><form id="lvForm" novalidate>
    <label class="f" for="lvType">Type de congé</label>
    <select id="lvType"><option value="std" ${cur === 'std' ? 'selected' : ''}>Standard (selon l’ordre de débit)</option>
      ${state.leaveTypes.map(t => `<option value="${esc(t.id)}" ${cur === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
    <p class="hint" id="lvTypeHint"></p>
    <div id="lvBasisW"><label class="f" for="lvBasis">Répartition d’après les compteurs au</label>
      <select id="lvBasis">${Object.entries(BASIS).map(([k, v]) => `<option value="${k}" ${lvBasis(l || {}) === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
    <div class="seg two mt3" role="radiogroup" aria-label="Durée">${rad('lm', 'one', single, 'Un jour')}${rad('lm', 'per', !single, 'Plusieurs jours')}</div>
    <div id="lvOne">
      <label class="f" for="lvDay">Date</label><input type="date" id="lvDay" value="${esc(d0)}">
      <div class="seg mt2" role="radiogroup" aria-label="Moment">${rad('lp', 'am', part === 'am', 'Matin')}${rad('lp', 'pm', part === 'pm', 'Après-midi')}${rad('lp', 'full', part === 'full', 'Journée')}</div>
    </div>
    <div id="lvPer">
      <div class="two"><div><label class="f" for="lvFrom">Du</label><input type="date" id="lvFrom" value="${esc(l ? l.from : d0)}"></div>
        <div><label class="f" for="lvTo">Au (inclus)</label><input type="date" id="lvTo" value="${esc(l ? l.to : d0)}"></div></div>
      <label class="f">Le premier jour</label>
      <div class="seg two" role="radiogroup">${rad('lf', 'am', !l || l.fromHalf !== 'pm', 'Journée entière')}${rad('lf', 'pm', l && l.fromHalf === 'pm', 'À partir de l’après-midi')}</div>
      <label class="f">Le dernier jour</label>
      <div class="seg two" role="radiogroup">${rad('lt', 'pm', !l || l.toHalf !== 'am', 'Journée entière')}${rad('lt', 'am', l && l.toHalf === 'am', 'Le matin seulement')}</div>
    </div>
    <label class="f" for="lvNote">Note (facultatif)</label><input type="text" id="lvNote" maxlength="50" value="${esc(l ? l.note || '' : '')}" placeholder="Ex. : Ski">
    <div class="note" id="lvPrev"></div>
    <p class="err" id="lvErr"></p>
    <div class="stack"><button class="btn" type="submit">${l ? 'Enregistrer' : 'Poser le congé'}</button>
    ${l ? '<button class="btn danger" type="button" id="lvDel">Supprimer le congé</button>' : ''}
    </div></form>`);
  const val = n => $('sheet').querySelector(`input[name=${n}]:checked`).value;
  const read = () => {
    if (val('lm') === 'one') { const k = $('lvDay').value, p = val('lp'); return {from: k, to: k, fromHalf: p === 'pm' ? 'pm' : 'am', toHalf: p === 'am' ? 'am' : 'pm'}; }
    return {from: $('lvFrom').value, to: $('lvTo').value, fromHalf: val('lf'), toHalf: val('lt')};
  };
  const bad = d => !d.from || !d.to || d.to < d.from || (d.from === d.to && d.fromHalf === 'pm' && d.toHalf === 'am');
  const sync = () => {
    const one = val('lm') === 'one', tid = $('lvType').value;
    $('lvOne').hidden = !one; $('lvPer').hidden = one; $('lvBasisW').hidden = tid !== 'std';
    const cas = state.leaveCfg.cascade.filter(i => lvCounted(lvType(i)));
    $('lvTypeHint').innerHTML = tid === 'std' ? (cas.length ? 'Débité dans l’ordre : ' + cas.map(lvBadge).join(' → ') : 'Aucun ordre de débit défini.')
      : lvCounted(lvType(tid)) ? '' : 'Sans décompte de solde.';
    const d = read(), box = $('lvPrev');
    if (bad(d)) { box.hidden = true; return; }
    box.hidden = false;
    const draft = Object.assign({id: '__draft', typeId: tid, basis: $('lvBasis').value || undefined}, d);
    const L2 = computeLedger(state.leaves.filter(x => x.id !== id).concat(draft), ledger().H);
    const p = L2.per.__draft || {total: 0, by: {}, ov: false}, ids = Object.keys(p.by);
    if (!p.total) { box.textContent = 'Aucun jour ouvré : les week-ends et jours fériés ne sont pas décomptés.'; return; }
    const bks = [...new Set(leaveHalves(d).map(x => bookKey(x.key)))].map(k => fdm(k, {year: 'numeric'}));
    box.innerHTML = `<b>${fmtJ(p.total)} ouvrés</b>, décomptés ${bks.length > 1 ? 'les ' + bks.slice(0, -1).join(', ') + ' et ' + bks[bks.length - 1] : 'le ' + bks[0]} (fiche de paie du mois suivant)`
      + (tid === 'std' ? `<br><span class="mut">Répartition d’après les compteurs au ${[...new Set(leaveHalves(d).map(x => addDays(refKey(x.key, lvBasis(draft)), 1)))].map(k => fdm(k, {year: 'numeric'})).join(', ')}</span>` : '') + ids.map(i => `<br>${lvBadge(i)} ${fmtJ(p.by[i])}`
        + (lvCounted(lvType(i)) ? ` <span class="mut">· reste ${fmtJ(availAt(L2, i, d.to))} disponibles au ${fdm(d.to)}</span>` : ' <span class="mut">· sans décompte</span>')).join('')
      + (p.ov ? `<br><span class="neg">${!ids.length ? 'Aucun type dans le congé standard : réglez l’ordre de débit.' : 'Solde insuffisant : il deviendra négatif.'}</span>` : '');
  };
  $('lvForm').addEventListener('change', sync); $('lvForm').addEventListener('input', sync); sync();
  $('lvForm').onsubmit = ev => {
    ev.preventDefault();
    const err = msg => void ($('lvErr').textContent = msg), d = read();
    if (!d.from || !d.to) return err('Indiquez les dates.');
    if (d.to < d.from) return err('La date de fin est avant la date de début.');
    if (bad(d)) return err('Le dernier jour se termine avant le début du congé.');
    const [s1, e1] = lvSpan(d), clash = state.leaves.find(x => { if (x.id === id) return false; const [s2, e2] = lvSpan(x); return s1 < e2 && s2 < e1; });
    if (clash) return err('Ces dates chevauchent le congé du ' + lvRange(clash) + '.');
    const data = Object.assign(d, {typeId: $('lvType').value, note: $('lvNote').value.trim()}), bs = $('lvBasis').value;
    if (data.typeId === 'std') data.basis = bs || lvBasis({}); else if (l) delete l.basis;
    if (l) Object.assign(l, data); else state.leaves.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(l ? 'Congé modifié.' : 'Congé enregistré.');
  };
  if (l) $('lvDel').onclick = () => {
    const idx = state.leaves.indexOf(l); state.leaves.splice(idx, 1); save(); closeSheet(); render();
    toast('Congé supprimé.', () => { state.leaves.splice(idx, 0, l); save(); render(); });
  };
}
$('addLeave').onclick = () => editLeave(null);
function editLvType(id) {
  const t = id ? lvType(id) : null, cur = t ? okColor(t.color) : CAT_COLORS[(state.leaveTypes.length * 4 + 2) % CAT_COLORS.length];
  const inCas = t ? state.leaveCfg.cascade.includes(t.id) : true;
  openSheet(`<h3>${t ? 'Modifier le type' : 'Nouveau type de congé'}</h3><form id="ltForm" novalidate>
    <label class="f" for="ltName">Nom</label><input type="text" id="ltName" maxlength="30" autocomplete="off" value="${esc(t ? t.name : '')}" placeholder="Ex. : Récupération">
    <label class="f">Couleur</label>
    <div class="swatches" role="radiogroup">${CAT_COLORS.map(col => `<label style="--c:${col}" aria-label="${col}"><input type="radio" name="ltcol" value="${col}" ${cur === col ? 'checked' : ''}></label>`).join('')}
      <label class="other" title="Autre couleur"><input type="radio" name="ltcol" value="custom" ${cur && !CAT_COLORS.includes(cur) ? 'checked' : ''}><input type="color" id="ltCustom" value="${cur || '#555555'}" aria-label="Autre couleur"></label></div>
    <label class="chk"><input type="checkbox" id="ltCount" ${!t || lvCounted(t) ? 'checked' : ''}>Suivre un solde de jours</label>
    <p class="hint mt0">Décochez pour un congé sans compteur : sans solde, maladie, événement familial…</p>
    <div id="ltCasWrap"><label class="chk"><input type="checkbox" id="ltCas" ${inCas ? 'checked' : ''}>Utilisé par le congé standard</label>
      <p class="hint mt0">Son rang se règle dans « Congé standard ».</p></div>
    <p class="err" id="ltErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${t ? '<button class="btn danger" type="button" id="ltDel">Supprimer le type</button>' : ''}
    </div></form>`);
  const sync = () => { $('ltCasWrap').hidden = !$('ltCount').checked; };
  $('ltCount').onchange = sync; sync();
  $('ltCustom').oninput = () => { $('sheet').querySelector('input[name=ltcol][value=custom]').checked = true; };
  $('ltForm').onsubmit = ev => {
    ev.preventDefault();
    const name = $('ltName').value.trim().replace(/\s+/g, ' ');
    if (!name) return void ($('ltErr').textContent = 'Indiquez un nom.');
    if (state.leaveTypes.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return void ($('ltErr').textContent = 'Ce type existe déjà.');
    const r = $('sheet').querySelector('input[name=ltcol]:checked');
    const color = okColor(r ? (r.value === 'custom' ? $('ltCustom').value : r.value) : '') || CAT_COLORS[0], counted = $('ltCount').checked;
    const tid = t ? t.id : uid();
    if (t) Object.assign(t, {name, color, counted}); else state.leaveTypes.push({id: tid, name, color, counted});
    const c = state.leaveCfg.cascade, k = c.indexOf(tid);
    if (counted && $('ltCas').checked) { if (k < 0) c.push(tid); } else if (k >= 0) c.splice(k, 1);
    save(); closeSheet(); render(); toast(t ? 'Type modifié.' : 'Type ajouté.');
  };
  if (t) $('ltDel').onclick = () => {
    const n = state.leaves.filter(l => l.typeId === t.id).length;
    if (n) return void ($('ltErr').textContent = `Suppression impossible : ${n} congé${n > 1 ? 's utilisent' : ' utilise'} ce type.`);
    const snap = JSON.stringify({a: state.leaveTypes, b: state.leaveRules, c: state.leaveCfg});
    state.leaveTypes = state.leaveTypes.filter(x => x.id !== t.id);
    state.leaveRules = state.leaveRules.filter(x => x.typeId !== t.id && x.target !== t.id);
    state.leaveCfg.cascade = state.leaveCfg.cascade.filter(x => x !== t.id);
    if (state.leaveCfg.fallback === t.id) state.leaveCfg.fallback = null;
    save(); closeSheet(); render();
    toast('Type supprimé.', () => { const s = JSON.parse(snap); state.leaveTypes = s.a; state.leaveRules = s.b; state.leaveCfg = s.c; save(); render(); });
  };
}
$('addLvType').onclick = () => editLvType(null);
function editCascade() {
  const cfg = state.leaveCfg, counted = state.leaveTypes.filter(lvCounted);
  if (!counted.length) return toastFail('Action impossible : aucun type avec suivi de solde.');
  const ord = [...cfg.cascade.filter(id => counted.some(t => t.id === id)).map(id => ({id, on: true})),
    ...counted.filter(t => !cfg.cascade.includes(t.id)).map(t => ({id: t.id, on: false}))];
  let fb = cfg.fallback;
  openSheet(`<h3>Ordre du congé standard</h3>
    <p class="hint mt1">Chaque demi-journée est débitée sur le premier type coché qui a encore au moins une demi-journée de solde, puis sur le suivant.</p>
    <div id="casList" class="mt3"></div>
    <label class="f" for="casFb">Si tous les soldes sont épuisés, débiter</label><select id="casFb"></select>
    <p class="hint">Ce solde devient négatif et le congé est signalé.</p>
    <div class="stack"><button class="btn" id="casOk" type="button">Enregistrer</button></div>`);
  const draw = () => {
    const on = ord.filter(o => o.on);
    $('casList').innerHTML = ord.map((o, n) => `<div class="ord"><input type="checkbox" data-n="${n}" ${o.on ? 'checked' : ''} aria-label="Utiliser ${esc(lvName(o.id))}">
      <span>${lvBadge(o.id)}${o.on ? ` <span class="mut small">n° ${on.indexOf(o) + 1}</span>` : ' <span class="mut small">non utilisé</span>'}</span>
      <button class="iconbtn" type="button" data-up="${n}" aria-label="Monter" ${n ? '' : 'disabled'}><ui-ic class="ic i-up" aria-hidden="true"></ui-ic></button>
      <button class="iconbtn" type="button" data-dn="${n}" aria-label="Descendre" ${n < ord.length - 1 ? '' : 'disabled'}><ui-ic class="ic i-down" aria-hidden="true"></ui-ic></button></div>`).join('');
    if (!on.some(o => o.id === fb)) fb = null;
    $('casFb').innerHTML = `<option value="">Le dernier de la liste${on.length ? ' (' + esc(lvName(on[on.length - 1].id)) + ')' : ''}</option>`
      + on.map(o => `<option value="${esc(o.id)}" ${fb === o.id ? 'selected' : ''}>${esc(lvName(o.id))}</option>`).join('');
    $('casList').querySelectorAll('input').forEach(i => i.onchange = () => { ord[+i.dataset.n].on = i.checked; draw(); });
    const mv = (n, k) => { const [x] = ord.splice(n, 1); ord.splice(n + k, 0, x); draw(); };
    $('casList').querySelectorAll('[data-up]').forEach(b => b.onclick = () => mv(+b.dataset.up, -1));
    $('casList').querySelectorAll('[data-dn]').forEach(b => b.onclick = () => mv(+b.dataset.dn, 1));
  };
  draw();
  $('casFb').onchange = () => { fb = $('casFb').value || null; };
  $('casOk').onclick = () => {
    cfg.cascade = ord.filter(o => o.on).map(o => o.id); cfg.fallback = fb;
    save(); closeSheet(); render(); toast('Ordre enregistré.');
  };
}
const MLONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const mdSel = (id, md) => { const [m, d] = md.split('-').map(Number);
  return `<div class="two"><select id="${id}d" aria-label="Jour">${Array.from({length: 31}, (_, k) => `<option value="${k + 1}" ${k + 1 === d ? 'selected' : ''}>${k + 1 === 1 ? '1er' : k + 1}</option>`).join('')}</select>
    <select id="${id}m" aria-label="Mois">${MLONG.map((x, k) => `<option value="${k + 1}" ${k + 1 === m ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`; };
const mdVal = id => { const m = Number($(id + 'm').value), d = Math.min(Number($(id + 'd').value), new Date(2001, m, 0).getDate()); return pad(m) + '-' + pad(d); };
function editLvRule(id) {
  const r = id ? state.leaveRules.find(x => x.id === id) : null, counted = state.leaveTypes.filter(lvCounted);
  if (!counted.length) { dayMode = 'conges'; render(); return toastFail('Action impossible : aucun type de congé avec suivi de solde.'); }
  const kind = r ? r.kind : 'mensuel', fa = v => v || v === 0 ? Number(v).toFixed(2).replace('.', ',') : '';
  const y0 = new Date().getFullYear(), opt = (sel, cur) => counted.map(t => `<option value="${esc(t.id)}" ${cur === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  const KINDS = [['mensuel', 'Crédit mensuel'], ['annuel', 'Crédit annuel'],
    ['transfert', 'Transfert annuel'], ['expire', 'Expiration des jours non pris']];
  openSheet(`<h3>${r ? 'Modifier la règle' : 'Nouvelle règle'}</h3><form id="lrForm" novalidate>
    <label class="f" for="lrKind">Règle</label>
    <select id="lrKind">${KINDS.map(([k, lab]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${lab}</option>`).join('')}</select>
    <p class="hint" id="lrHint"></p>
    <label class="f" for="lrType" id="lrTypeLab">Compteur</label><select id="lrType">${opt('', r ? r.typeId : '')}</select>
    <div id="lrT"><label class="f" for="lrTarget">Vers le compteur</label><select id="lrTarget">${opt('', r && r.target ? r.target : (counted[1] || counted[0]).id)}</select></div>
    <div id="lrMode"><label class="f">Montant saisi</label>
      <div class="seg two" role="radiogroup">
        <label><input type="radio" name="lmo" value="m" ${!r || !r.annual ? 'checked' : ''}>Par mois</label>
        <label><input type="radio" name="lmo" value="a" ${r && r.annual ? 'checked' : ''}>Total annuel ÷ 12</label></div></div>
    <div id="lrA"><label class="f" for="lrAmt" id="lrAmtLab"></label><div class="suffix jours"><input inputmode="decimal" id="lrAmt" value="${fa(r && r.amount)}" placeholder="0,00"></div>
      <p class="hint" id="lrAmtHint"></p></div>
    <div id="lrM">
      <label class="f" for="lrDay">Jour du mois où le crédit tombe</label><input inputmode="numeric" id="lrDay" value="${r && r.day ? r.day : 1}">
      <label class="f" for="lrFrom">Premier mois crédité</label><input type="month" id="lrFrom" value="${esc(r && r.from ? r.from : mStr(nowIdx))}">
    </div>
    <div id="lrX">
      <label class="f">Fréquence</label>
      <div class="seg two" role="radiogroup">
        <label><input type="radio" name="lxp" value="p" ${!r || r.kind !== 'expire' || r.periodic !== false ? 'checked' : ''}>Chaque année</label>
        <label><input type="radio" name="lxp" value="o" ${r && r.kind === 'expire' && r.periodic === false ? 'checked' : ''}>Une seule fois</label></div>
      <div id="lrXp">
        <label class="f">Jours acquis du</label>${mdSel('lrSx', r && r.startMD || '01-01')}
        <label class="f">au</label>${mdSel('lrCx', r && r.closeMD || '12-31')}
        <label class="f">Expirent le</label>${mdSel('lrDx', r && r.dateMD || '12-31')}
        <p class="note" id="lrXex"></p>
        <div class="two"><div><label class="f" for="lrFy">Première expiration en</label><input inputmode="numeric" id="lrFy" value="${r && r.fromY || y0 + 1}"></div>
          <div><label class="f" for="lrTy">Dernière en (facultatif)</label><input inputmode="numeric" id="lrTy" value="${r && r.toY || ''}" placeholder="Aucune"></div></div>
      </div>
      <div id="lrXo">
        <div class="two"><div><label class="f" for="lrOs">Jours acquis du</label><input type="date" id="lrOs" value="${esc(r && r.periodic === false ? r.start : y0 + '-01-01')}"></div>
          <div><label class="f" for="lrOc">au</label><input type="date" id="lrOc" value="${esc(r && r.periodic === false ? r.close : y0 + '-12-31')}"></div></div>
        <label class="f" for="lrOd">Expirent le</label><input type="date" id="lrOd" value="${esc(r && r.periodic === false ? r.date : (y0 + 1) + '-12-31')}">
      </div>
    </div>
    <div id="lrY"><label class="f" id="lrYLab">Chaque année le</label>${mdSel('lrYx', r && r.dateMD && r.kind !== 'expire' ? r.dateMD : '01-01')}
      <div class="two"><div><label class="f" for="lrYf" id="lrYfLab">Première année</label><input inputmode="numeric" id="lrYf" value="${r && r.fromY && r.kind !== 'expire' ? r.fromY : y0 + 1}"></div>
        <div><label class="f" for="lrYt">Dernière année (facultatif)</label><input inputmode="numeric" id="lrYt" value="${r && r.toY && r.kind !== 'expire' ? r.toY : ''}" placeholder="Aucune"></div></div></div>
    <div id="lrD"><label class="f" for="lrDate">Date</label><input type="date" id="lrDate" value="${esc(r && r.date && r.kind === 'ponctuel' ? r.date : localToday())}"></div>
    <div id="lrE"><label class="f" for="lrTo">Dernier mois (facultatif)</label><input type="month" id="lrTo" value="${esc(r && r.to ? r.to : '')}"></div>
    <label class="f" for="lrLab">Libellé (facultatif)</label><input type="text" id="lrLab" maxlength="40" value="${esc(r ? r.label || '' : '')}" placeholder="Ex. : Acquisition des CP">
    <p class="err" id="lrErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${r ? '<button class="btn danger" type="button" id="lrDel">Supprimer la règle</button>' : ''}
    </div></form>`);
  const K = {
    mensuel: 'Crédite le compteur chaque mois. Saisissez le montant mensuel (ex. : 2,08 j), ou le total annuel (ex. : 25,00 j) qui est alors réparti en douzièmes.',
    annuel: 'Crédite des jours une fois par an, chaque année au même jour. Ex. : 10,00 j chaque 1er janvier.',
    ponctuel: 'Un mouvement unique : solde de départ, jours de récupération, correction. Un nombre négatif retire des jours.',
    transfert: 'Chaque année à ce jour, en début de journée, tout le solde du compteur est versé sur l’autre compteur, qui garde les dates d’acquisition ; le compteur repart de zéro.',
    expire: 'Retire les jours acquis pendant une période et non pris à la date d’expiration. Les congés posés consomment toujours les jours les plus anciens d’abord.'
  };
  let lastK = kind;
  const sync = () => {
    if (!r && $('lrKind').value !== lastK) {      // jour proposé à la création selon la règle
      lastK = $('lrKind').value;
      const md = [1, 1];
      $('lrYxm').value = md[0]; $('lrYxd').value = md[1];
      $('lrYf').value = new Date() < new Date(y0, md[0] - 1, md[1]) ? y0 : y0 + 1;
    }
    const k = $('lrKind').value, ann = $('sheet').querySelector('input[name=lmo]:checked').value === 'a';
    $('lrHint').textContent = K[k];
    $('lrTypeLab').textContent = k === 'transfert' ? 'Compteur alimenté (vidé à chaque transfert)' : 'Compteur';
    $('lrT').hidden = k !== 'transfert'; $('lrMode').hidden = k !== 'mensuel'; $('lrA').hidden = k === 'transfert';
    $('lrAmtLab').textContent = {mensuel: ann ? 'Total annuel' : 'Jours crédités chaque mois', annuel: 'Jours crédités chaque année',
      ponctuel: 'Jours (négatif pour retirer)', expire: 'Report maximum conservé'}[k] || '';
    const a = parseDays($('lrAmt').value);
    $('lrAmtHint').textContent = k === 'mensuel' && ann && a > 0 ? 'Soit ' + fmtJ(r3(a / 12)) + ' environ par mois (arrondis répartis sur l’année).'
      : k === 'expire' ? 'Laissez 0 pour retirer tout le solde non pris.' : '';
    $('lrM').hidden = k !== 'mensuel'; $('lrD').hidden = k !== 'ponctuel'; $('lrY').hidden = k !== 'annuel' && k !== 'transfert'; $('lrX').hidden = k !== 'expire'; $('lrE').hidden = k !== 'mensuel';
    const per = $('sheet').querySelector('input[name=lxp]:checked').value === 'p';
    $('lrXp').hidden = !per; $('lrXo').hidden = per;
    if (k === 'expire' && per) { const fy = Number($('lrFy').value) || y0 + 1;
      $('lrXex').textContent = `Ex. : les jours ${expPhrase(mdVal('lrSx'), mdVal('lrCx'), mdVal('lrDx'), fy)} au soir s’ils n’ont pas été pris.`; }
    $('lrYLab').textContent = k === 'transfert' ? 'Transfert chaque année le' : 'Crédit chaque année le';
    $('lrYfLab').textContent = k === 'transfert' ? 'Premier transfert en' : 'Premier crédit en';
  };
  $('lrForm').addEventListener('change', sync); $('lrAmt').addEventListener('input', sync); $('lrFy').addEventListener('input', sync); sync();
  $('lrForm').onsubmit = ev => {
    ev.preventDefault();
    const err = msg => void ($('lrErr').textContent = msg), k = $('lrKind').value, to = k === 'mensuel' ? ($('lrTo').value || null) : null;
    let amount = k === 'transfert' ? 0 : parseDays($('lrAmt').value);
    if (k === 'expire' && amount === null) amount = 0;
    if (amount === null || Number.isNaN(amount)) return err('Indiquez un nombre de jours (ex. : 2,08).');
    if (k !== 'ponctuel' && amount < 0) return err('Le nombre de jours doit être positif.');
    if (['mensuel', 'annuel', 'ponctuel'].includes(k) && amount === 0) return err('Le nombre de jours ne peut pas être nul.');
    const data = {typeId: $('lrType').value, kind: k, amount, label: $('lrLab').value.trim(), to};
    if (k === 'mensuel') {
      const day = Number($('lrDay').value), from = $('lrFrom').value;
      if (!Number.isInteger(day) || day < 1 || day > 31) return err('Jour du mois invalide (1 à 31).');
      if (!/^\d{4}-\d{2}$/.test(from)) return err('Indiquez le premier mois crédité.');
      if (to && to < from) return err('Le dernier mois est avant le premier.');
      Object.assign(data, {day, from, annual: $('sheet').querySelector('input[name=lmo]:checked').value === 'a'});
    } else if (k === 'expire') {
      if ($('sheet').querySelector('input[name=lxp]:checked').value === 'p') {
        const startMD = mdVal('lrSx'), closeMD = mdVal('lrCx'), dateMD = mdVal('lrDx'), fromY = Number($('lrFy').value), toY = $('lrTy').value.trim() ? Number($('lrTy').value) : null;
        if (!Number.isInteger(fromY) || fromY < 2000 || fromY > 2100) return err('Année de première expiration invalide.');
        if (toY !== null && (!Number.isInteger(toY) || toY < fromY)) return err('Année de dernière expiration invalide.');
        if (startMD === closeMD) return err('La période d’acquisition doit durer plus d’un jour.');
        Object.assign(data, {periodic: true, startMD, closeMD, dateMD, fromY, toY, to: null});
      } else {
        const start = $('lrOs').value, close = $('lrOc').value, date = $('lrOd').value, ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
        if (!ok(start) || !ok(close) || !ok(date)) return err('Indiquez les trois dates.');
        if (start > close) return err('La période d’acquisition se termine avant de commencer.');
        if (close > date) return err('L’expiration doit suivre la fin de la période d’acquisition.');
        Object.assign(data, {periodic: false, start, close, date, to: null});
      }
    } else if (k === 'ponctuel') {
      const date = $('lrDate').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Indiquez la date.');
      data.date = date;
    } else {
      const dateMD = mdVal('lrYx'), fromY = Number($('lrYf').value), toY = $('lrYt').value.trim() ? Number($('lrYt').value) : null;
      if (!Number.isInteger(fromY) || fromY < 2000 || fromY > 2100) return err('Première année invalide.');
      if (toY !== null && (!Number.isInteger(toY) || toY < fromY)) return err('Dernière année invalide.');
      Object.assign(data, {dateMD, fromY, toY});
      if (k === 'transfert') {
        data.target = $('lrTarget').value;
        if (data.target === data.typeId) return err('Choisissez deux compteurs différents.');
      }
    }
    if (r) { ['day', 'from', 'date', 'close', 'target', 'annual', 'periodic', 'start', 'startMD', 'closeMD', 'dateMD', 'fromY', 'toY'].forEach(x => delete r[x]); Object.assign(r, data); }
    else state.leaveRules.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(r ? 'Règle modifiée.' : 'Règle ajoutée.');
  };
  if (r) $('lrDel').onclick = () => {
    const idx = state.leaveRules.indexOf(r); state.leaveRules.splice(idx, 1); save(); closeSheet(); render();
    toast('Règle supprimée.', () => { state.leaveRules.splice(idx, 0, r); save(); render(); });
  };
}
$('addLvRule').onclick = () => editLvRule(null);
function lvMoves(tid) {
  let y = Math.floor(viewMonth / 12);
  openSheet(`<h3>${esc(lvName(tid))} : mouvements</h3><div id="mvBody"></div>
    <div class="stack"><button class="btn sec" type="button" id="mvClose">Fermer</button></div>`);
  $('mvClose').onclick = closeSheet;
  const lab = x => x.lab ? x.lab : !x.ref.kind ? (x.ref.note || (x.ref.typeId === 'std' ? 'Congé standard' : 'Congé'))
    : x.ref.kind === 'expire' ? 'Expiration' : (x.ref.label || {mensuel: 'Crédit mensuel', annuel: 'Crédit annuel', ponctuel: 'Régularisation'}[x.ref.kind]);
  // couleur selon l'action : crédit / transfert reçu en vert, congé décompté en encre, expiration en rouge, transfert sortant en gris
  const col = x => x.ref.kind === 'expire' ? 'neg' : x.ref.kind === 'transfert' && x.amt < 0 ? 'mut' : x.amt < 0 ? '' : 'gain';
  const when = x => !x.ref.kind
    ? `Pris ${x.d1 !== x.d2 ? 'du ' + fdm(x.d1) + ' au ' + fdm(x.d2) : 'le ' + fdm(x.d1)} · décompté le ${fdm(x.key)}`
    : fdm(x.key);
  const draw = () => {
    const L = ledger(y + '-12-31'), from = y + '-01-01', to = y + '-12-31', td = localToday(), rows = [];
    (L.mv[tid] || []).forEach(x => {
      if (x.key < from || x.key > to) return;
      const last = rows[rows.length - 1];
      if (last && !x.ref.kind && last.ref === x.ref && last.key === x.key) { last.amt = r3(last.amt + x.amt); last.d2 = x.d; last.bal = x.bal; return; }
      rows.push(Object.assign({}, x, {d1: x.d, d2: x.d}));
    });
    $('mvBody').innerHTML = `${monthNav('data-y="-1"', 'data-y="1"', String(y), {unit: 'Année', cls: 'mt3'})}
      <div class="calc mt2"><div><span class="mut">Compteur au 1er janvier</span><span>${fmtJ(balanceAt(L, tid, (y - 1) + '-12-31'))}</span></div></div>
      ${rows.length ? '<div class="list mt2">' + rows.map(x => `<div class="hrow mvrow static"><div class="top"><span>${esc(lab(x))}</span>
          <span class="${col(x)}">${sgnJ(x.amt)}</span></div>
          <div class="kv"><span class="wrap">${esc(when(x))}${x.key > td ? ' · prévu' : ''}</span><span>Compteur ${fmtJ(x.bal)}</span></div></div>`).join('') + '</div>'
        : '<p class="empty">Aucun mouvement cette année.</p>'}
      <div class="calc mt2"><div class="tot"><span>Compteur au 31 décembre</span><span>${fmtJ(balanceAt(L, tid, to))}</span></div></div>
      <p class="hint">Les congés apparaissent à leur date de décompte : la fin du mois qui suit le congé.</p>`;
    $('mvBody').querySelectorAll('[data-y]').forEach(b => b.onclick = () => { y += Number(b.dataset.y); draw(); });
  };
  draw();
}
$('dayMode').querySelectorAll('input').forEach(i => i.onchange = () => { dayMode = i.value; renderDays(); });
