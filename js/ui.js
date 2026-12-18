/* ---------- feuilles ---------- */
let lastFocus = null, sheetTimer, sheetH = 0;
const isOpen = id => $(id).classList.contains('on');
const XBAR = '<div class="xbar"><button class="xbtn" type="button" aria-label="Fermer"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12"/></svg></button></div>';
// le titre reste au-dessus de la zone défilante, qui reçoit le reste du contenu
function fillPanel(id, html) {
  const panel = $(id);
  panel.innerHTML = XBAR + '<div class="sbody">' + html + '</div>';
  const body = panel.lastElementChild, title = body.querySelector(':scope > h3');
  if (title) panel.insertBefore(title, body);
}
function openSheet(html) {
  clearTimeout(sheetTimer);
  if (!isOpen('scrim')) lastFocus = document.activeElement;
  fillPanel('sheet', html); $('scrim').classList.add('on');
  $('sheet').setAttribute('tabindex', '-1'); $('sheet').focus({preventScroll: true});   // aucun champ présélectionné
}
function closeSheet() {
  $('scrim').classList.remove('on'); sheetH = 0;
  clearTimeout(sheetTimer); sheetTimer = setTimeout(() => { $('sheet').innerHTML = ''; }, 300);   // contenu conservé pendant la sortie
  if (lastFocus) lastFocus.focus({preventScroll: true});
}
$('scrim').addEventListener('click', e => { if (e.target === $('scrim')) closeSheet(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (isOpen('mpScrim')) closeMp(); else if (isOpen('scrim')) closeSheet();
});

/* fermeture par la croix */
$('sheet').addEventListener('click', e => { if (e.target.closest('.xbtn')) closeSheet(); });
$('mp').addEventListener('click', e => { if (e.target.closest('.xbtn')) closeMp(); });
/* la hauteur de la feuille suit en douceur son contenu ; la barre d'actions reste collée au bas pendant le repli */
const sheetSize = new ResizeObserver(() => {
  const panel = $('sheet'), from = sheetH, to = isOpen('scrim') ? panel.offsetHeight : 0;
  sheetH = to;
  if (!from || !to || Math.abs(to - from) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const timing = {duration: 320, easing: 'cubic-bezier(.32,.72,0,1)'};
  const bar = panel.querySelector('.sbody > form > .stack:last-child, .sbody > .stack:last-child');
  sheetSize.unobserve(panel);
  panel.animate([{height: from + 'px'}, {height: to + 'px'}], timing).onfinish = () => sheetSize.observe(panel);
  if (bar && from > to) bar.animate([{transform: `translateY(${from - to}px)`}, {transform: 'none'}], timing);
});
sheetSize.observe($('sheet'));

function confirmSheet(title, text, okLabel, onOk, danger) {
  openSheet(`<h3>${esc(title)}</h3><p class="mut">${esc(text)}</p>
    <div class="stack"><button class="btn ${danger ? 'danger ok' : ''}" id="cOk" type="button">${esc(okLabel)}</button>
    </div>`);
  $('cOk').onclick = () => { closeSheet(); onOk(); };
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, undo, failed) {
  $('toast').classList.toggle('fail', !!failed);
  $('toastMsg').textContent = msg;
  $('toastUndo').hidden = !undo;
  $('toastUndo').onclick = () => { $('toast').classList.remove('on'); if (undo) undo(); };
  $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), undo ? 6000 : failed ? 4500 : 2500);
}
const toastFail = msg => toast(msg, null, true);   // action refusée ou en échec

/* ---------- erreurs de saisie ---------- */
// un message d'erreur est annoncé et amené à l'écran, puis effacé dès que la saisie reprend
new MutationObserver(ms => ms.forEach(m => {
  m.addedNodes.forEach(n => { if (n.nodeType === 1) n.querySelectorAll('.err:not(#mealWarn)').forEach(p => p.setAttribute('role', 'alert')); });
  if (m.target.matches('.err[role=alert]') && m.target.textContent) m.target.scrollIntoView({block: 'center'});
})).observe(document.body, {childList: true, subtree: true});
['input', 'change'].forEach(type => document.addEventListener(type, e => {
  const zone = e.target.closest && e.target.closest('#sheet, #sesBody');
  if (zone) zone.querySelectorAll('.err[role=alert]').forEach(p => { if (p.textContent) p.textContent = ''; });
}, true));

/* ---------- flèches et chevrons dans le texte ---------- */
// « → » et « › » sont placés différemment selon la police : ils sont dessinés et centrés, le caractère restant dans le texte
function drawGlyphs(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
  for (let n = root.nodeType === 3 ? root : walk.nextNode(); n; n = walk.nextNode()) {
    if (/[→›]/.test(n.data) && n.parentElement && !n.parentElement.closest('.gl, option, script, style, textarea, svg')) found.push(n);
    if (n === root) break;
  }
  found.forEach(n => {
    const frag = document.createDocumentFragment();
    n.data.split(/([→›])/).forEach(part => {
      if (part !== '→' && part !== '›') return frag.append(part);
      const s = document.createElement('span'); s.className = 'gl ' + (part === '→' ? 'gl-to' : 'gl-nav'); s.textContent = part; frag.append(s);
    });
    if (/flex|grid/.test(getComputedStyle(n.parentElement).display)) {     // un seul bloc : les espaces restent
      const box = document.createElement('span'); box.append(frag); n.replaceWith(box);
    } else n.replaceWith(frag);
  });
}
new MutationObserver(ms => ms.forEach(m => {
  if (m.type === 'characterData') drawGlyphs(m.target); else m.addedNodes.forEach(n => { if (n.isConnected) drawGlyphs(n); });
})).observe(document.body, {childList: true, characterData: true, subtree: true});
drawGlyphs(document.body);

/* ---------- navigation ---------- */
function route() {
  if (location.hash === '#provisions') { expFilter = 'prov'; history.replaceState(null, '', '#depenses'); }
  if (location.hash === '#conges') { dayMode = 'conges'; history.replaceState(null, '', '#calendrier'); renderDays(); }
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : (state.accounts.length ? 'seance' : 'reglages');
  document.querySelectorAll('section[data-view]').forEach(s => s.classList.toggle('on', s.dataset.view === v));
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.getAttribute('href') === '#' + v;
    t.classList.toggle('on', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  $('title').textContent = VIEWS[v][0]; $('sub').textContent = VIEWS[v][1];
}
/* ---------- sélecteur de mois ---------- */
const MSHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
let mpCb = null, mpYear = 0, mpSel = null, mpOpts = {};
function monthPicker(cur, onPick, opts = {}) {
  mpCb = onPick; mpOpts = opts; mpSel = cur === null || cur === undefined ? null : cur;
  mpYear = Math.floor((mpSel ?? nowIdx) / 12);
  drawMp(); $('mpScrim').classList.add('on');
}
function drawMp() {
  const now = nowIdx;
  fillPanel('mp', `<h3>${esc(mpOpts.title || 'Choisir un mois')}</h3>
    ${monthNav('data-y="-1"', 'data-y="1"', String(mpYear), {unit: 'Année', cls: 'mt3'})}
    <div class="mgrid">${MSHORT.map((m, k) => { const i = mpYear * 12 + k;
      return `<button type="button" data-i="${i}" class="${i === mpSel ? 'sel' : ''}${i === now ? ' now' : ''}">${m}</button>`; }).join('')}</div>
    <div class="stack"><div class="two">
      <button class="btn sec" type="button" data-i="${now}">Ce mois-ci</button>
      <button class="btn sec" type="button" data-i="${now + 1}">Mois prochain</button></div>
      ${mpOpts.clearable ? '<button class="btn danger" type="button" id="mpClear">Aucun mois</button>' : ''}
      </div>`);
  $('mp').querySelectorAll('[data-y]').forEach(b => b.onclick = () => { mpYear += Number(b.dataset.y); drawMp(); });
  $('mp').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { closeMp(); mpCb(Number(b.dataset.i)); });
  if (mpOpts.clearable) $('mpClear').onclick = () => { closeMp(); mpCb(null); };
}
function closeMp() { $('mpScrim').classList.remove('on'); }
// fige la page à sa position tant qu'une feuille ou le sélecteur de mois est ouvert (body fixe) : sur iOS, le clavier fait sinon défiler la page derrière
let lockY = 0;
const syncScrollLock = () => {
  const root = document.documentElement, lock = $('scrim').classList.contains('on') || $('mpScrim').classList.contains('on');
  if (lock === root.classList.contains('modal-open')) return;
  if (lock) { lockY = window.scrollY; root.style.setProperty('--lock-y', -lockY + 'px'); root.classList.add('modal-open'); }
  else { root.classList.remove('modal-open'); window.scrollTo(0, lockY); }
};
['scrim', 'mpScrim'].forEach(id => new MutationObserver(syncScrollLock).observe($(id), {attributes: true, attributeFilter: ['class']}));
$('mpScrim').addEventListener('click', e => { if (e.target === $('mpScrim')) closeMp(); });
// remplace chaque champ <input type="month"> par un bouton qui ouvre le sélecteur
function enhanceMonths(root) {
  root.querySelectorAll('input[type=month]').forEach(inp => {
    const lab = inp.id ? document.querySelector(`label[for="${inp.id}"]`) : null;
    const optional = /facultatif|fin/i.test(lab ? lab.textContent : '') || inp.id === 'eEnd';
    inp.type = 'hidden';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mpick';
    const show = () => { b.textContent = /^\d{4}-\d{2}$/.test(inp.value) ? mLabel(mIdx(inp.value)) : (optional ? 'Aucun' : 'Choisir…'); b.classList.toggle('empty', !inp.value); };
    show();
    if (inp.getAttribute('aria-label')) b.setAttribute('aria-label', inp.getAttribute('aria-label'));
    if (inp.id) { b.id = inp.id + '_btn'; if (lab) lab.setAttribute('for', b.id); }
    b.onclick = () => monthPicker(/^\d{4}-\d{2}$/.test(inp.value) ? mIdx(inp.value) : null, i => {
      inp.value = i === null ? '' : mStr(i); show(); inp.dispatchEvent(new Event('change'));
    }, {clearable: optional, title: lab ? lab.textContent : (inp.getAttribute('aria-label') || 'Choisir un mois')});
    inp.after(b);
  });
}
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) enhanceMonths(n.matches && n.matches('input[type=month]') ? n.parentNode : n); })))
  .observe(document.body, {childList: true, subtree: true});
// sélecteur de mois (ou d'année) : le même objet .monthnav partout ; prev et next : attributs du bouton, title et sub : texte brut
function monthNav(prev, next, title, {sub = '', unit = 'Mois', cls = '', id = ''} = {}) {
  const fem = unit === 'Année', btn = (attr, sign, word) => `<button class="iconbtn" type="button" ${attr} aria-label="${unit} ${word}${fem ? 'e' : ''}">${sign}</button>`;
  return `<div class="monthnav${cls ? ' ' + cls : ''}"${id ? ` id="${id}"` : ''}>${btn(prev, '<ui-ic class="ic i-left" aria-hidden="true"></ui-ic>', 'précédent')}
    <div class="mtitle"><h3>${esc(title)}</h3>${sub ? `<span>${esc(sub)}</span>` : ''}</div>${btn(next, '<ui-ic class="ic i-right" aria-hidden="true"></ui-ic>', 'suivant')}</div>`;
}
// toucher le titre d'un mois dans un onglet ouvre le sélecteur
document.addEventListener('click', ev => {
  const h = ev.target.closest('main .monthnav h3');
  if (!h || h.closest('#bmNav')) return;             // le mois personnalisé des soldes a son propre sélecteur
  const fin = !!h.closest('#sesHead, #incSummary');      // bilan et revenus : mois de fin ; le reste : mois suivant
  monthPicker(fin ? viewMonth - 1 : viewMonth, i => { viewMonth = fin ? i + 1 : i; render(); }, {title: h.closest('#sesHead') ? 'Bilan de fin de…' : 'Aller au mois'});
});

window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {      // onglet déjà ouvert : retour en haut
  if (location.hash === t.getAttribute('href')) window.scrollTo({top: 0, behavior: 'smooth'}); }));   // chaque onglet s'ouvre en haut
document.querySelectorAll('nav.tabs .tab').forEach(t => t.addEventListener('click', () => {
  if (t.getAttribute('href') === (location.hash || '#')) window.scrollTo({top: 0, behavior: 'smooth'});   // onglet déjà ouvert : remonte en haut
}));
