let setMode = 'budget';
// apparence : système (suit l'appareil), clair ou sombre
function applyTheme() {
  try { const dk = state.settings.theme === 'dark' || (state.settings.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.removeAttribute('media'); m.content = dk ? '#111419' : '#f2f4f7'; }); } catch (e) {}
  const t = state.settings.theme, rs = document.documentElement.style, hx = v => /^#[0-9a-f]{6}$/i.test(v || '');
  if (hx(state.settings.voyColor)) rs.setProperty('--voy', state.settings.voyColor); else rs.removeProperty('--voy');
  if (hx(state.settings.dpColor)) rs.setProperty('--dpc', state.settings.dpColor); else rs.removeProperty('--dpc');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const r = $('themeSeg').querySelector(`input[value=${t === 'light' || t === 'dark' ? t : 'system'}]`); if (r) r.checked = true;
}
$('themeSeg').querySelectorAll('input').forEach(i => i.onchange = () => { state.settings.theme = i.value; save(); applyTheme(); });
function renderSetMode() {
  $('setMode').querySelector(`input[value=${setMode}]`).checked = true;
  $('smBudget').hidden = setMode !== 'budget'; $('smConges').hidden = setMode !== 'conges'; $('smData').hidden = setMode !== 'donnees';
}
$('setMode').querySelectorAll('input').forEach(i => i.onchange = () => { setMode = i.value; renderSetMode(); scrollTo({top: 0}); });
const goSettings = (mode, el) => { setMode = mode; location.hash = '#reglages'; renderSetMode(); setTimeout(() => el ? $(el).scrollIntoView({block: 'center'}) : scrollTo({top: 0}), 60); };
$('goMealSet').onclick = () => goSettings('budget', 'mealSet');
$('goLvSet').onclick = () => goSettings('conges');

/* ---------- catégories ---------- */
const DEFAULT_CATS = ['Logement', 'Énergie et eau', 'Assurances et banque', 'Abonnements', 'Transport', 'Santé', 'Impôts et taxes', 'Crédits', 'Divers'];
const CAT_COLORS = ['#5b8def', '#3fa37a', '#e8954a', '#e06c8f', '#7a5ce0', '#3aa6b9', '#c9a227', '#e0675f', '#7cb342', '#8d99a6', '#b56cc9', '#4a90c2', '#d98ab8', '#a1887f', '#5fb3a1'];
const okColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
function catBadge(id) {
  const c = state.categories.find(x => x.id === id);
  if (!c) return '<span class="badge">Sans catégorie</span>';
  return `<span class="badge" style="--c:${okColor(c.color) || 'var(--mut)'}">${esc(c.name)}</span>`;
}
const CALC_LBL = {fixe: 'Montant', essence: 'Essence', tickets: 'Transports en commun', peage: 'Péage'};
function renderCats() {
  const c = state.categories;
  if (!c.some(x => x.fixed !== 'food')) {
    const fc = c.find(x => x.fixed === 'food');
    $('cats').innerHTML = (fc ? `<div class="list mb2"><button class="row" type="button" data-id="${esc(fc.id)}"><span class="dot lg" style="--c:${okColor(fc.color) || 'var(--mut)'}"></span>
      <span class="t"><b>${esc(fc.name)}</b><span>Obligatoire · associée aux repas</span></span><span class="chev"></span></button></div>` : '')
      + `<div class="card"><p class="m0">${fc ? 'Aucune autre catégorie.' : 'Aucune catégorie.'}</p>
      <p class="hint">${DEFAULT_CATS.join(', ')}.</p>
      <div class="stack"><button class="btn sec" id="seedCats" type="button">Créer ces catégories</button></div></div>`;
    $('seedCats').onclick = () => { state.categories = c.filter(x => x.fixed === 'food').concat(DEFAULT_CATS.map((name, n) => ({id: uid(), name, color: CAT_COLORS[n % CAT_COLORS.length]})));
      save(); render(); toast(DEFAULT_CATS.length + ' catégories créées.'); };
    $('cats').querySelectorAll('.row').forEach(b => b.onclick = () => editCat(b.dataset.id));
    return;
  }
  const sorted = [...c].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  $('cats').innerHTML = '<div class="list">' + sorted.map(x => {
    const n = state.expenses.filter(e => e.categoryId === x.id).length + state.provisions.filter(e => e.categoryId === x.id).length;
    const ks = x.calcs || [];
    return `<button class="row" type="button" data-id="${esc(x.id)}"><span class="dot lg" style="--c:${okColor(x.color) || 'var(--mut)'}"></span><span class="t"><b>${esc(x.name)}</b>${x.fixed === 'food' ? '<span>Obligatoire · associée aux repas</span>' : ks.length ? `<span>Associée à : ${esc(ks.map(k => CALC_LBL[k]).join(', '))}</span>` : ''}</span>
      <span class="v">${n ? n + ' dépense' + (n > 1 ? 's' : '') : ''}</span><span class="chev"></span></button>`;
  }).join('') + '</div>';
  $('cats').querySelectorAll('.row').forEach(b => b.onclick = () => editCat(b.dataset.id));
}
function editCat(id) {
  const c = id ? state.categories.find(x => x.id === id) : null;
  openSheet(`<h3>${c ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h3>
    <form id="catForm" novalidate><label class="f" for="cName">Nom</label>
    <input type="text" id="cName" maxlength="30" autocomplete="off" value="${esc(c ? c.name : '')}" ${c && c.fixed === 'food' ? 'disabled' : ''}>
    ${c && c.fixed === 'food' ? '<p class="hint">Catégorie obligatoire : utilisée automatiquement pour les repas, et disponible pour vos dépenses. Seule sa couleur se modifie.</p>' : ''}
    <label class="f">Couleur du badge</label>
    <div class="swatches" role="radiogroup">${CAT_COLORS.map(col => `<label style="--c:${col}" aria-label="${col}"><input type="radio" name="ccol" value="${col}" ${(c ? okColor(c.color) : CAT_COLORS[state.categories.length % CAT_COLORS.length]) === col ? 'checked' : ''}></label>`).join('')}
      <label class="other" title="Autre couleur"><input type="radio" name="ccol" value="custom" ${c && okColor(c.color) && !CAT_COLORS.includes(c.color) ? 'checked' : ''}><input type="color" id="cCustom" value="${c && okColor(c.color) ? c.color : '#555555'}" aria-label="Autre couleur"></label></div>
    <p class="m0 mt2">Aperçu : <span id="cPrev"></span></p>
    <label class="f">Types de dépense associés</label>
    <div class="chips c3">${['essence', 'tickets', 'peage'].map(k => {
      const own = state.categories.find(x => x.id !== id && (x.calcs || []).includes(k));
      return `<label class="${own ? 'taken' : ''}"><input type="checkbox" name="ccalc" value="${k}" ${c && (c.calcs || []).includes(k) ? 'checked' : ''}>${CALC_LBL[k]}${own ? `<small>déjà : ${esc(own.name)}</small>` : ''}</label>`; }).join('')}</div>
    <p class="hint">Quand vous choisissez l’un de ces types dans une nouvelle dépense, cette catégorie est présélectionnée. Une catégorie peut avoir plusieurs types, mais chaque type n’est associé qu’à une seule catégorie.</p>
    <p class="err" id="cErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${c && c.fixed !== 'food' ? '<button class="btn danger" type="button" id="cDel">Supprimer la catégorie</button>' : ''}
    </div></form>`);
  const colVal = () => { const r = $('sheet').querySelector('input[name=ccol]:checked'); return r ? (r.value === 'custom' ? $('cCustom').value : r.value) : CAT_COLORS[0]; };
  const prev = () => { $('cPrev').innerHTML = `<span class="badge" style="--c:${okColor(colVal()) || 'var(--mut)'}">${esc($('cName').value.trim() || 'Catégorie')}</span>`; };
  $('sheet').querySelectorAll('input[name=ccol]').forEach(i => i.onchange = prev);
  $('cCustom').oninput = () => { $('sheet').querySelector('input[name=ccol][value=custom]').checked = true; prev(); };
  $('cName').addEventListener('input', prev); prev();
  $('catForm').onsubmit = ev => {
    ev.preventDefault();
    const name = $('cName').value.trim().replace(/\s+/g, ' ');
    if (!name) return void ($('cErr').textContent = 'Indiquez un nom.');
    if (state.categories.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return void ($('cErr').textContent = 'Cette catégorie existe déjà.');
    const ks = [...$('sheet').querySelectorAll('input[name=ccalc]:checked')].map(i => i.value);
    for (const k of ks) { const other = state.categories.find(x => x.id !== id && (x.calcs || []).includes(k));
      if (other) return void ($('cErr').textContent = `« ${other.name} » est déjà associée à ${CALC_LBL[k]}. Retirez d’abord cette association.`); }
    const data = {name: c && c.fixed === 'food' ? c.name : name, calcs: ks, color: okColor(colVal()) || CAT_COLORS[0]};
    if (c) Object.assign(c, data); else state.categories.push(Object.assign({id: uid()}, data));
    save(); closeSheet(); render(); toast(c ? 'Catégorie modifiée.' : 'Catégorie ajoutée.');
  };
  if (c && c.fixed !== 'food') $('cDel').onclick = () => {
    const n = state.expenses.filter(e => e.categoryId === c.id).length + state.provisions.filter(e => e.categoryId === c.id).length;
    if (n) return void ($('cErr').textContent = `Suppression impossible : ${n} dépense${n > 1 ? 's ou provisions utilisent' : ' ou provision utilise'} cette catégorie.`);
    const idx = state.categories.indexOf(c);
    state.categories.splice(idx, 1); save(); closeSheet(); render();
    toast('Catégorie supprimée.', () => { state.categories.splice(idx, 0, c); save(); render(); });
  };
}
$('addCat').onclick = () => editCat(null);

/* ---------- tarifs ---------- */
function renderTars() {
  const t = [...state.tariffs].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  $('tars').innerHTML = t.length ? '<div class="list">' + t.map(x => {
    const n = state.expenses.filter(e => e.tariffId === x.id).length;
    return `<button class="row" type="button" data-id="${esc(x.id)}"><span class="t"><b>${esc(x.name)}</b>${n ? `<span>${n} dépense${n > 1 ? 's' : ''}</span>` : ''}</span>
      <span class="v">${eur.format(x.price)}</span><span class="chev"></span></button>`; }).join('') + '</div>'
    : '<p class="empty">Aucun tarif. Ex. : ticket de métro, ticket de bus.</p>';
  $('tars').querySelectorAll('.row').forEach(b => b.onclick = () => editTar(b.dataset.id));
}
function editTar(id) {
  const x = id ? state.tariffs.find(t => t.id === id) : null;
  openSheet(`<h3>${x ? 'Modifier le tarif' : 'Nouveau tarif'}</h3><form id="tarForm" novalidate>
    <label class="f" for="trName">Nom</label><input type="text" id="trName" maxlength="40" value="${esc(x ? x.name : '')}" placeholder="Ex. : Ticket métro">
    <label class="f" for="trPrice">Prix</label><div class="suffix"><input inputmode="decimal" id="trPrice" value="${x ? String(x.price).replace('.', ',') : ''}" placeholder="0"></div>
    ${x ? '<p class="hint">Changer le prix met à jour toutes les dépenses qui utilisent ce tarif.</p>' : ''}
    <p class="err" id="trErr"></p>
    <div class="stack"><button class="btn" type="submit">Enregistrer</button>
    ${x ? '<button class="btn danger" type="button" id="trDel">Supprimer le tarif</button>' : ''}
    </div></form>`);
  $('tarForm').onsubmit = ev => {
    ev.preventDefault();
    const name = $('trName').value.trim().replace(/\s+/g, ' '), price = parseAmount($('trPrice').value);
    if (!name) return void ($('trErr').textContent = 'Indiquez un nom.');
    if (Number.isNaN(price) || price <= 0) return void ($('trErr').textContent = 'Indiquez un prix supérieur à 0.');
    if (x) Object.assign(x, {name, price}); else state.tariffs.push({id: uid(), name, price});
    save(); closeSheet(); render(); toast(x ? 'Tarif modifié.' : 'Tarif ajouté.');
  };
  if (x) $('trDel').onclick = () => {
    const n = state.expenses.filter(e => e.tariffId === x.id).length;
    if (n) return void ($('trErr').textContent = `Suppression impossible : ${n} dépense${n > 1 ? 's utilisent' : ' utilise'} ce tarif.`);
    const idx = state.tariffs.indexOf(x); state.tariffs.splice(idx, 1); save(); closeSheet(); render();
    toast('Tarif supprimé.', () => { state.tariffs.splice(idx, 0, x); save(); render(); });
  };
}
$('addTar').onclick = () => editTar(null);

function editAccount(id) {
  const a = id ? state.accounts.find(x => x.id === id) : null;
  const role = a ? a.role : (byRole('tampon').length ? (byRole('epargne').length ? 'depenses' : 'epargne') : 'tampon');
  openSheet(`<h3>${a ? 'Modifier le compte' : 'Nouveau compte'}</h3>
    <form id="accForm" novalidate>
      <label class="f" for="fName">Nom</label>
      <input type="text" id="fName" maxlength="40" autocomplete="off" value="${esc(a ? a.name : '')}" placeholder="Ex. : Compte courant">
      <label class="f">Rôle</label>
      <div class="seg" role="radiogroup">${Object.keys(ROLES).map(r =>
        `<label><input type="radio" name="role" value="${r}" ${r === role ? 'checked' : ''}>${ROLES[r].label}</label>`).join('')}</div>
      <p class="hint" id="roleHint"></p>
      <div id="bufWrap">
        <label class="f" for="fBuf">Montant tampon à conserver</label>
        <div class="suffix"><input inputmode="decimal" id="fBuf" autocomplete="off" value="${a && a.buffer ? String(a.buffer).replace('.', ',') : ''}" placeholder="0"></div>
        <p class="hint">Le minimum à laisser sur le compte. Vide = aucun tampon.</p>
      </div>
      <p class="err" id="fErr"></p>
      <div class="stack">
        <button class="btn" type="submit">Enregistrer</button>
        ${a ? '<button class="btn danger" type="button" id="fDel">Supprimer le compte</button>' : ''}
        
      </div>
    </form>`);
  const syncRole = () => {
    const r = $('sheet').querySelector('input[name=role]:checked').value;
    $('roleHint').textContent = ROLES[r].desc;
    $('bufWrap').hidden = r === 'epargne';
  };
  $('sheet').querySelectorAll('input[name=role]').forEach(i => i.onchange = syncRole);
  syncRole();
  $('accForm').onsubmit = ev => {
    ev.preventDefault();
    const name = $('fName').value.trim().replace(/\s+/g, ' ');
    const r = $('sheet').querySelector('input[name=role]:checked').value;
    const buf = r === 'epargne' ? 0 : parseAmount($('fBuf').value);
    const err = m => { $('fErr').textContent = m; };
    if (!name) return err('Indiquez un nom.');
    if (state.accounts.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return err('Un compte porte déjà ce nom.');
    if (r !== 'depenses') {
      const other = state.accounts.find(x => x.id !== id && x.role === r);
      if (other) return err(`Il ne peut y avoir qu’un compte ${ROLES[r].label.toLowerCase()} : « ${other.name} » l’est déjà.`);
    }
    if (Number.isNaN(buf)) return err('Montant tampon invalide (ex. : 300 ou 150,50).');
    if (a && r !== 'depenses' && usages(a.id).length)
      return err('Ce compte est utilisé par ' + usages(a.id).join(', ') + ' : il doit rester un compte de dépenses.');
    if (a) Object.assign(a, {name, role: r, buffer: buf});
    else state.accounts.push({id: uid(), name, role: r, buffer: buf});
    save(); closeSheet(); render(); toast(a ? 'Compte modifié.' : 'Compte ajouté.');
  };
  if (a) $('fDel').onclick = () => {
    const u = usages(a.id);
    if (u.length) { $('fErr').textContent = 'Suppression impossible : ce compte est utilisé par ' + u.join(', ') + '.'; return; }
    const idx = state.accounts.indexOf(a);
    state.accounts.splice(idx, 1); save(); closeSheet(); render();
    toast('Le compte « ' + a.name + ' » supprimé.', () => { state.accounts.splice(idx, 0, a); save(); render(); });
  };
}
$('addAcc').onclick = () => editAccount(null);

/* ---------- sauvegarde ---------- */
const today = () => new Date().toISOString().slice(0, 10);
const payload = () => JSON.stringify(Object.assign({}, state, {exportedAt: new Date().toISOString()}), null, 2);
function markExported() { state.meta.lastExport = new Date().toISOString(); delete state.meta.backupSnooze; save(); renderBackup(); renderBanner(); toast('Sauvegarde créée.'); }

$('exportBtn').onclick = () => doExport();
async function doExport() {
  const data = payload(), filename = 'mon-mois-' + today() + '.json';
  try {
    const file = new File([data], filename, {type: 'application/json'});
    if (navigator.canShare && navigator.canShare({files: [file]})) {
      await navigator.share({files: [file], title: filename});
      return markExported();
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    const url = URL.createObjectURL(new Blob([data], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    markExported();
  } catch (e) { toastFail('Échec : export indisponible. Utiliser « Copier les données ».'); }
}
$('copyBtn').onclick = () => {
  navigator.clipboard.writeText(payload()).then(() => toast('Données copiées.'), () => toastFail('Échec : copie refusée par le navigateur.'));
};
$('importBtn').onclick = () => $('fileIn').click();
$('fileIn').onchange = async () => {
  const f = $('fileIn').files[0]; $('fileIn').value = '';
  if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); } catch (e) { return toastFail('Échec : fichier illisible.'); }
  if (!d || d.app !== 'mes-finances' || !Array.isArray(d.accounts)) return toastFail('Échec : format de sauvegarde non reconnu.');
  const when = d.exportedAt ? new Date(d.exportedAt).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'}) : 'date inconnue';
  confirmSheet('Restaurer cette sauvegarde ?',
    `Sauvegarde du ${when} : ${d.accounts.length} compte(s). Les données actuelles seront remplacées.`,
    'Restaurer', () => {
      const prev = state; state = normalize(d); save(); render();
      toast('Sauvegarde restaurée.', () => { state = prev; save(); render(); });
    });
};
$('resetBtn').onclick = () => confirmSheet('Tout effacer ?',
  'Comptes, dépenses, provisions et historique seront supprimés de cet appareil.', 'Tout effacer', () => {
    const prev = state; state = empty(); ensureFoodCat(state); save(); render();
    toast('Données effacées.', () => { state = prev; save(); render(); });
  }, true);
