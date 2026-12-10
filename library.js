import { bindMorphControls, createMorphChoice, mountMorphMenus, syncMorphChoices } from './morph-menu.js';

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const sidebar = matchMedia('(min-width: 56rem)');
const storeKey = 'el-margen-library-1';
const states = { 'por-leer': 'Por leer', leyendo: 'En curso', terminados: 'Terminado' };
const genres = ['Narrativa', 'Ensayo'].map(genre => [genre, genre]);
const views = {
  biblioteca: ['Tu biblioteca', 'Organiza tus libros y retoma la lectura donde la dejaste.'],
  'por-leer': ['Por leer', 'Los libros que estás guardando para después.'],
  leyendo: ['En curso', 'Tus lecturas abiertas y la página en la que vas.'],
  terminados: ['Terminados', 'Vuelve a descubrir los libros que ya leíste.']
};
const art = ['island', 'arches', 'paths', 'house', 'orbit', 'reed', 'pages'];
const examples = [
  ['La invención de Morel', 'Adolfo Bioy Casares', 128, 76, 'leyendo', 'Narrativa', true],
  ['Pedro Páramo', 'Juan Rulfo', 144, 144, 'terminados', 'Narrativa', true],
  ['Los detectives salvajes', 'Roberto Bolaño', 624, 0, 'por-leer', 'Narrativa', false],
  ['La casa de los espíritus', 'Isabel Allende', 480, 0, 'por-leer', 'Narrativa', false],
  ['El Aleph', 'Jorge Luis Borges', 224, 224, 'terminados', 'Narrativa', false],
  ['El infinito en un junco', 'Irene Vallejo', 452, 96, 'leyendo', 'Ensayo', true],
  ['La tregua', 'Mario Benedetti', 208, 0, 'por-leer', 'Narrativa', false]
].map(([title, author, pages, page, status, genre, favorite], i) => ({
  id: `book-${i}`, title, author, pages, page, status, genre, favorite, art: art[i], added: -i, updated: -i
}));
const dialog = $('#dialog');
const nav = $('.shelf-nav');
const indicator = $('.nav-indicator', nav);
const viewLinks = $$('a[data-view]', nav);
const filterContent = $('#filter-options-template').content.cloneNode(true);
$('#filter-form', filterContent).prepend(createMorphChoice({
  id: 'genre', name: 'genre', label: 'Género', options: [['all', 'Todos los géneros'], ...genres]
}));
const closeMenus = mountMorphMenus($('.tool-menus'), [
  { id: 'sort', label: 'Ordenar', icon: '#i-sort', content: $('#sort-options-template').content.cloneNode(true) },
  { id: 'filter', label: 'Filtros', icon: '#i-filter', content: filterContent }
], {
  viewportBottom: () => sidebar.matches ? document.documentElement.clientHeight : nav.getBoundingClientRect().top,
  isSuspended: () => dialog.open
});
const closeDialogMenus = bindMorphControls(dialog, { isSuspended: () => !dialog.open || dialog.hasAttribute('data-closing') });
const shelf = $('#shelf');
const search = $('#search');
const filter = $('#filter-form');
const feature = $('.feature');
const resume = $('#resume-book');
const cards = new Map();
const ghosts = new Map();
const counterFrames = new WeakMap();
let saved;
try { saved = JSON.parse(localStorage.getItem(storeKey)); } catch { saved = null; }
let books = Array.isArray(saved?.books) ? saved.books : examples;
let theme = saved?.theme === 'dark' ? 'dark' : 'light';
let view = validView(location.hash.slice(1));
let detail = null;
let drag = null;
let blockNavClick = false;

function validView(id) { return Object.hasOwn(views, id) ? id : 'biblioteca'; }
function save() {
  try { localStorage.setItem(storeKey, JSON.stringify({ books, theme })); }
  catch { announce('Los cambios se conservarán solo mientras esta página esté abierta.'); }
}
function announce(message) { $('#announcement').textContent = message; }
function normalize(value) { return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es'); }
function timing(property) { return getComputedStyle(document.documentElement).getPropertyValue(property).trim(); }
function animate(node, frames, duration, easing = timing('--calm-ease'), id = 'interface') {
  if (reduced.matches) return null;
  node.getAnimations().find(item => item.id === id)?.cancel();
  return node.animate(frames, { duration, easing, id, fill: 'backwards' });
}

function setTheme() {
  document.documentElement.dataset.theme = theme;
  $('#theme-color').content = theme === 'dark' ? '#101913' : '#f2f6ef';
  const button = $('#theme');
  const next = theme === 'dark' ? 'Modo claro' : 'Modo oscuro';
  button.setAttribute('aria-label', next);
  button.setAttribute('aria-pressed', String(theme === 'dark'));
  $('span', button).textContent = next;
  $('use', button).setAttribute('href', theme === 'dark' ? '#i-sun' : '#i-moon');
}
$('#theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  setTheme();
  save();
  animate(document.querySelector('.shell'), [{ opacity: .88 }, { opacity: 1 }], 270);
});

function count(element, value) {
  cancelAnimationFrame(counterFrames.get(element));
  const from = Number(element.textContent);
  if (reduced.matches || from === value) {
    element.textContent = value;
    return;
  }
  let start;
  const tick = time => {
    start ??= time;
    const progress = reduced.matches ? 1 : Math.min(1, (time - start) / 440);
    element.textContent = Math.round(from + (value - from) * (1 - (1 - progress) ** 5));
    if (progress < 1) counterFrames.set(element, requestAnimationFrame(tick));
    else counterFrames.delete(element);
  };
  counterFrames.set(element, requestAnimationFrame(tick));
}

function visibleBooks() {
  const query = normalize(search.value.trim());
  const genre = filter.elements.genre.value;
  const favorites = filter.elements.favorites.checked;
  const sort = $('input[name="sort"]:checked').value;
  return books.filter(book => (
    (view === 'biblioteca' || book.status === view) &&
    (!query || normalize(`${book.title} ${book.author}`).includes(query)) &&
    (genre === 'all' || genre === book.genre) && (!favorites || book.favorite)
  )).sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
    if (sort === 'progress') return b.page / b.pages - a.page / a.pages || b.added - a.added;
    return b.added - a.added;
  });
}

function bookCard(book) {
  let card = cards.get(book.id);
  if (!card) {
    card = $('#book-template').content.firstElementChild.cloneNode(true);
    card.dataset.id = book.id;
    cards.set(book.id, card);
  }
  card.dataset.status = book.status;
  $('.book-title', card).textContent = book.title;
  $('.book-author', card).textContent = book.author;
  $('.book-cover', card).dataset.art = book.art;
  $('.book-status', card).textContent = states[book.status];
  const progress = $('.progress-track', card);
  progress.hidden = book.status !== 'leyendo';
  progress.firstElementChild.style.setProperty('--progress', book.page / book.pages);
  const favorite = $('.favorite', card);
  favorite.setAttribute('aria-pressed', String(book.favorite));
  favorite.setAttribute('aria-label', `${book.favorite ? 'Quitar de favoritos:' : 'Añadir a favoritos:'} ${book.title}`);
  return card;
}

function fadeRemoved(card, rect) {
  if (reduced.matches || rect.bottom <= 0 || rect.top >= innerHeight) return;
  const copy = card.cloneNode(true);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'fixed', zIndex: '1', pointerEvents: 'none', left: `${rect.left}px`,
    top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`
  });
  document.body.append(copy);
  ghosts.set(card.dataset.id, copy);
  const done = () => {
    copy.remove();
    if (ghosts.get(card.dataset.id) === copy) ghosts.delete(card.dataset.id);
  };
  animate(copy, [{ opacity: Number(getComputedStyle(card).opacity) }, { opacity: 0 }], 190).finished.then(done, done);
}

function renderFeature() {
  const current = books.filter(book => book.status === 'leyendo').sort((a, b) => b.updated - a.updated)[0];
  feature.hidden = view !== 'biblioteca' || !current;
  if (!current) return;
  resume.dataset.id = current.id;
  $('#feature-title').textContent = current.title;
  $('#feature-author').textContent = current.author;
  $('#feature-pages').textContent = `Página ${current.page} de ${current.pages}`;
  $('#feature-progress-bar').style.setProperty('--progress', current.page / current.pages);
}

function render() {
  const matches = visibleBooks();
  const ids = new Set(matches.map(book => book.id));
  const prior = new Map();
  for (const card of shelf.children) {
    const rect = card.getBoundingClientRect();
    prior.set(card.dataset.id, { rect, opacity: Number(getComputedStyle(card).opacity) });
    if (!ids.has(card.dataset.id)) fadeRemoved(card, rect);
  }
  for (const card of [...shelf.children]) {
    card.getAnimations().find(item => item.id === 'interface')?.cancel();
    if (!ids.has(card.dataset.id)) card.remove();
  }
  let next = shelf.firstElementChild;
  for (const book of matches) {
    const ghost = ghosts.get(book.id);
    if (ghost) {
      prior.set(book.id, { rect: ghost.getBoundingClientRect(), opacity: Number(getComputedStyle(ghost).opacity) });
      ghost.remove();
      ghosts.delete(book.id);
    }
    const card = bookCard(book);
    if (card !== next) shelf.insertBefore(card, next);
    next = card.nextElementSibling;
  }

  renderFeature();
  $('#shelf-count').textContent = `${matches.length} ${matches.length === 1 ? 'libro' : 'libros'}`;
  $('#empty').hidden = matches.length > 0;
  if (!matches.length) {
    const filtered = Boolean(search.value.trim()) || filter.elements.genre.value !== 'all' || filter.elements.favorites.checked;
    $('#empty-title').textContent = filtered ? 'No hay coincidencias' : 'Esta estantería está vacía';
    $('#empty-text').textContent = filtered ? 'Prueba otra búsqueda o restablece los filtros.' : 'Añade un libro o cambia el estado de una lectura desde su ficha.';
    $('#empty-action .shared-title').textContent = filtered ? 'Quitar filtros' : 'Añadir libro';
    $('#empty-action').dataset.clear = String(filtered);
  }
  for (const name of Object.keys(views)) {
    $(`[data-count="${name}"]`).textContent = name === 'biblioteca' ? books.length : books.filter(book => book.status === name).length;
  }
  count($('#pages-read'), books.reduce((total, book) => total + book.page, 0));

  for (const card of shelf.children) {
    const before = prior.get(card.dataset.id);
    if (!before) {
      animate(card, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 220);
      continue;
    }
    const now = card.getBoundingClientRect();
    const x = before.rect.left - now.left;
    const y = before.rect.top - now.top;
    const travel = Math.hypot(x, y);
    if (travel < .5 && before.opacity === 1) continue;
    const from = { transform: `translate(${x}px, ${y}px)`, opacity: before.opacity };
    const to = { transform: 'none', opacity: 1 };
    const frames = [from, to];
    if (travel >= 84 && Math.min(before.rect.top, now.top) < innerHeight && Math.max(before.rect.bottom, now.bottom) > 0) {
      from.filter = to.filter = 'blur(0px)';
      frames.splice(1, 0, { offset: .5, filter: `blur(${Math.min(2.5, travel / 85)}px)` });
    }
    animate(card, frames, Math.min(520, 300 + travel * .4));
  }
}

const activeLink = () => $('[aria-current="page"]', nav);
const translate = (x, y) => `translate3d(${x}px, ${y}px, 0)`;
function moveIndicator(immediate = false, speed) {
  const link = activeLink();
  const x = link.offsetLeft;
  const y = link.offsetTop;
  const target = translate(x, y);
  const before = getComputedStyle(indicator).transform;
  indicator.getAnimations().forEach(animation => animation.cancel());
  Object.assign(indicator.style, { width: `${link.offsetWidth}px`, height: `${link.offsetHeight}px`, transform: target });
  if (immediate || before === 'none' || reduced.matches) return;
  if (speed === undefined) {
    animate(indicator, [{ transform: before }, { transform: target }], 380);
    return;
  }
  const distance = new DOMMatrixReadOnly(before).m42 - y;
  const duration = 420;
  const frequency = .019;
  const velocity = Math.max(-.75, Math.min(.75, speed));
  const frames = Array.from({ length: 51 }, (_, i) => {
    const time = duration * i / 50;
    const offset = (distance + (velocity + frequency * distance) * time) * Math.exp(-frequency * time);
    return { transform: i === 50 ? target : translate(x, y + offset) };
  });
  animate(indicator, frames, duration, 'linear');
}

function changeView(id, { initial = false, speed } = {}) {
  const previous = view;
  view = validView(id);
  for (const link of viewLinks) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  moveIndicator(initial, speed);
  if (!initial && previous === view) return;
  closeMenus();
  const [title, description] = views[view];
  $('#page-title').textContent = title;
  $('#page-description').textContent = description;
  $('#shelf-title').textContent = view === 'biblioteca' ? 'Mi estantería' : 'Libros';
  document.title = `${title} · El Margen`;
  if (!initial) window.scrollTo(0, 0);
  render();
  if (!initial) {
    $('#page-title').focus({ preventScroll: true });
    const direction = Object.keys(views).indexOf(view) >= Object.keys(views).indexOf(previous) ? 1 : -1;
    animate($('.collection-heading'), [
      { opacity: .4, transform: `translateX(${direction * 12}px)` }, { opacity: 1, transform: 'none' }
    ], 420);
  }
}
function navigate(id, options) {
  if (location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
  changeView(id, options);
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[data-view]');
  if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  navigate(link.dataset.view);
});
window.addEventListener('popstate', () => changeView(location.hash.slice(1)));
window.addEventListener('hashchange', () => changeView(location.hash.slice(1)));
new ResizeObserver(() => { if (!drag?.tracking) moveIndicator(true); }).observe(nav);

nav.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  blockNavClick = false;
  if (!sidebar.matches || !event.target.closest('a[aria-current]') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, tracking: false };
});
nav.addEventListener('dragstart', event => { if (sidebar.matches && event.target.closest('a[aria-current]')) event.preventDefault(); });
window.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const delta = event.clientY - drag.startY;
  if (!drag.tracking) {
    if (Math.abs(delta) < 6) return;
    if (Math.abs(event.clientX - drag.startX) > Math.abs(delta)) { drag = null; return; }
    const from = new DOMMatrixReadOnly(getComputedStyle(indicator).transform);
    const scale = parseFloat(getComputedStyle(nav).scale) || 1;
    indicator.getAnimations().forEach(animation => animation.cancel());
    Object.assign(drag, { tracking: true, origin: from.m42, x: from.m41, y: from.m42, scale, time: event.timeStamp, velocity: 0 });
    nav.dataset.dragging = '';
    nav.setPointerCapture(event.pointerId);
  }
  const position = drag.origin + delta / drag.scale;
  const edge = Math.max(viewLinks[0].offsetTop, Math.min(viewLinks.at(-1).offsetTop, position));
  const excess = position - edge;
  const y = edge + excess * .24 / (1 + Math.abs(excess) / 44);
  const elapsed = event.timeStamp - drag.time;
  if (elapsed > 0) drag.velocity = (y - drag.y) / elapsed;
  Object.assign(drag, { y, time: event.timeStamp });
  indicator.style.transform = translate(drag.x, y);
});
function endDrag(event, cancelled = false) {
  if (!drag || drag.id !== event.pointerId) return;
  const previous = drag;
  drag = null;
  if (!previous.tracking) return;
  delete nav.dataset.dragging;
  blockNavClick = true;
  if (nav.hasPointerCapture(previous.id)) nav.releasePointerCapture(previous.id);
  if (cancelled) { moveIndicator(); return; }
  const nearest = viewLinks.reduce((best, link) => Math.abs(link.offsetTop - previous.y) < Math.abs(best.offsetTop - previous.y) ? link : best);
  navigate(nearest.dataset.view, { speed: event.timeStamp - previous.time < 80 ? previous.velocity : 0 });
}
window.addEventListener('pointerup', event => endDrag(event));
window.addEventListener('pointercancel', event => endDrag(event, true));
nav.addEventListener('lostpointercapture', event => endDrag(event, true));
nav.addEventListener('click', event => {
  if (!blockNavClick || event.detail === 0) return;
  blockNavClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
sidebar.addEventListener('change', () => {
  if (drag) endDrag({ pointerId: drag.id }, true);
  moveIndicator(true);
});

document.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.pointerType !== 'touch') return;
  $('[data-pressed]')?.removeAttribute('data-pressed');
  event.target.closest('button:enabled:not(.trigger)')?.setAttribute('data-pressed', '');
});
for (const type of ['pointerup', 'pointercancel', 'blur']) {
  window.addEventListener(type, () => $('[data-pressed]')?.removeAttribute('data-pressed'));
}
search.addEventListener('input', render);
$('#sort-panel').addEventListener('change', render);
filter.addEventListener('change', render);
filter.addEventListener('reset', () => requestAnimationFrame(() => { syncMorphChoices(filter); render(); }));
$('#empty-action').addEventListener('click', event => {
  if (event.currentTarget.dataset.clear === 'true') {
    search.value = '';
    filter.reset();
  } else openDialog(event.currentTarget);
});

const typography = ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'];
const shared = ['title', 'author', 'cover', 'status', 'progress', 'icon'];
const sharedBoxes = new Set(['cover', 'progress']);
const maskEdges = ['top', 'right', 'bottom', 'left'];
function textBox(element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const box = range.getBoundingClientRect();
  return box.width ? box : element.getBoundingClientRect();
}
function captureOrigin(origin) {
  if (!origin?.isConnected) return null;
  const anchor = origin === resume ? $('.feature-copy', origin) : origin;
  const bounds = anchor.getBoundingClientRect();
  const surfaceBounds = anchor === origin ? bounds : origin.getBoundingClientRect();
  if (!bounds.width || surfaceBounds.bottom <= 0 || surfaceBounds.top >= innerHeight) return null;
  const parts = new Map();
  for (const name of shared) {
    const element = $(`.shared-${name}`, origin);
    if (!element?.getClientRects().length) continue;
    const style = getComputedStyle(element);
    parts.set(name, {
      box: sharedBoxes.has(name) || name === 'icon' ? element.getBoundingClientRect() : textBox(element),
      font: Object.fromEntries(typography.map(prop => [prop, style[prop]])),
      color: style.color,
      radius: style.borderRadius
    });
  }
  return {
    bounds, surfaceBounds, parts, radius: getComputedStyle(origin).borderTopLeftRadius,
    fill: getComputedStyle(origin, '::after').backgroundColor,
    edge: getComputedStyle(origin, '::before').backgroundColor
  };
}
function positionDialog() {
  if (!detail || !dialog.open || dialog.hasAttribute('data-closing')) return;
  const box = $('.dialog-surface').getBoundingClientRect();
  const area = document.documentElement;
  const anchor = detail.anchor;
  const fit = (center, size, limit) => Math.max(12, Math.min(center - size / 2, limit - size - 12));
  dialog.style.setProperty('--dialog-left', `${fit(anchor.x, box.width, area.clientWidth)}px`);
  dialog.style.setProperty('--dialog-top', `${fit(anchor.y, box.height, area.clientHeight)}px`);
  dialog.dataset.positioned = '';
}
new ResizeObserver(positionDialog).observe($('.dialog-content'));
window.addEventListener('resize', () => {
  if (!detail || dialog.hasAttribute('data-closing')) return;
  updateDialogAnchor(captureOrigin(detail.origin));
  positionDialog();
});
function updateDialogAnchor(source) {
  const bounds = source?.bounds;
  detail.anchor = bounds ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    : { x: document.documentElement.clientWidth / 2, y: document.documentElement.clientHeight / 2 };
  if (detail.book && bounds) dialog.style.setProperty('--dialog-width', `${bounds.width}px`);
}
function mask(element, insets, radius) {
  for (const [i, edge] of maskEdges.entries()) element.style.setProperty(`--mask-${edge}`, `${insets[i]}px`);
  element.style.setProperty('--mask-radius', radius);
  return getComputedStyle(element).clipPath;
}
function sharedTextFrames(element, origin) {
  const style = getComputedStyle(element);
  const from = {};
  const to = {};
  for (const property of [...typography, 'color']) {
    const value = property === 'color' ? origin.color : origin.font[property];
    if (value === style[property]) continue;
    from[property] = value;
    to[property] = style[property];
  }
  Object.assign(element.style, from);
  const box = textBox(element);
  for (const property of Object.keys(from)) element.style[property] = '';
  from.transform = `translate(${origin.box.left - box.left}px, ${origin.box.top - box.top}px)`;
  to.transform = 'none';
  return [from, to];
}
function playMorph(source, opening) {
  const surface = $('.dialog-surface');
  const frame = $('.dialog-frame');
  const fill = $('.dialog-fill');
  const body = $('.detail-body', dialog);
  const heading = $('.detail-heading', dialog);
  const current = new Map();
  for (const [element, animation] of detail.animations) {
    const style = getComputedStyle(element);
    const properties = Object.keys(animation.effect.getKeyframes()[0]).filter(key => !['offset', 'computedOffset', 'easing', 'composite'].includes(key));
    current.set(element, Object.fromEntries(properties.map(key => [key, style[key]])));
  }
  detail.animations.forEach(animation => animation.cancel());
  detail.animations.clear();
  // Shared type can change size without shifting the rest of the dialog.
  heading.style.blockSize = `${heading.getBoundingClientRect().height}px`;
  const result = surface.getBoundingClientRect();
  const bounds = source?.surfaceBounds;
  const collapsed = bounds ? [bounds.top - result.top, result.right - bounds.right, result.bottom - bounds.bottom, bounds.left - result.left] : [6, 6, 6, 6];
  const rest = [0, 0, 0, 0];
  const radius = bounds ? `min(${source.radius}, ${bounds.height / 2}px, ${bounds.width / 2}px)` : 'var(--radius)';
  const cover = collapsed.map((edge, i) => Math.min(detail.cover[i], edge));
  if (cover.some((edge, i) => edge !== detail.cover[i])) current.delete(fill);
  detail.cover = cover;
  frame.style.inset = cover.map(edge => `${edge}px`).join(' ');
  const inner = (edges, r) => mask(fill, edges.map((edge, i) => edge - cover[i] + 1), `calc(${r} - 1px)`);
  const title = $('#dialog-title', dialog);
  const oldTitle = source?.parts.get('title')?.box;
  const titleAt = textBox(title);
  const long = oldTitle && Math.hypot(oldTitle.left - titleAt.left, oldTitle.top - titleAt.top) >= 84;
  const oldAuthor = source?.parts.get('author')?.box;
  const bodyBox = body.getBoundingClientRect();
  const bodyDelay = opening && oldAuthor?.bottom > bodyBox.top ? 120 : 0;
  const scaleContent = bounds && !detail.book;
  const bodyStart = { opacity: 0, filter: long ? `blur(${timing('--content-blur')})` : 'none' };
  const bodyEnd = { opacity: 1, filter: long ? 'blur(0px)' : 'none' };
  if (scaleContent) {
    const scale = Number(timing('--panel-closed-scale'));
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    const pivot = `${centerX - bodyBox.left}px ${centerY - bodyBox.top}px`;
    const scaledTop = centerY + (bodyBox.top - centerY) * scale;
    // Reveal the fields below the shared label and icon throughout the morph.
    const offset = Math.max(0, bounds.bottom - scaledTop);
    Object.assign(bodyStart, { scale, transformOrigin: pivot, translate: `0px ${offset}px` });
    Object.assign(bodyEnd, { scale: 1, transformOrigin: pivot, translate: '0px 0px' });
  }
  const panelColor = getComputedStyle(fill).backgroundColor;
  const parts = [
    [surface, { clipPath: mask(surface, collapsed, radius), opacity: source ? 1 : 0 }, { clipPath: mask(surface, rest, 'var(--radius)'), opacity: 1 }],
    [fill, { clipPath: inner(collapsed, radius), backgroundColor: source?.fill ?? panelColor },
      { clipPath: inner(rest, 'var(--radius)'), backgroundColor: panelColor }],
    [body, bodyStart, bodyEnd]
  ];
  if (source) {
    parts.push([frame, { backgroundColor: source.edge }, { backgroundColor: getComputedStyle(frame).backgroundColor }]);
  }
  for (const name of shared) {
    const element = $(`.shared-${name}`, dialog);
    if (!element?.getClientRects().length) continue;
    const origin = source?.parts.get(name);
    if (!origin?.box.width || !origin.box.height) {
      parts.push([element, { opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }]);
      continue;
    }
    element.style.transformOrigin = '0 0';
    if (sharedBoxes.has(name)) {
      const box = element.getBoundingClientRect();
      const from = origin.box;
      // Resize within a fixed slot so the cover art and bar ends retain their shape.
      parts.push([element,
        { transform: `translate(${from.left - box.left}px, ${from.top - box.top}px)`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: origin.radius },
        { transform: 'none', width: `${box.width}px`, height: `${box.height}px`, borderRadius: getComputedStyle(element).borderRadius }
      ]);
    } else if (name === 'icon') {
      const box = element.getBoundingClientRect();
      const from = origin.box;
      parts.push([element, {
        transform: `translate(${from.left - box.left}px, ${from.top - box.top}px) scale(${from.width / box.width}, ${from.height / box.height})`,
        color: origin.color
      }, { transform: 'none', color: getComputedStyle(element).color }]);
    } else {
      parts.push([element, ...sharedTextFrames(element, origin)]);
    }
  }
  const duration = source ? parseFloat(timing(opening ? '--enter-duration' : '--exit-duration')) : 260;
  const easing = source ? timing(opening ? '--enter-ease' : '--exit-ease') : timing('--calm-ease');
  for (const [element, start, end] of parts) {
    const from = opening ? start : current.get(element) ?? end;
    const to = opening ? end : start;
    const frames = [from, to];
    if (source && source.fill !== panelColor && from.color && to.color && from.color !== to.color) {
      // Avoid blending the text into the changing surface during the handoff.
      const offset = opening ? .35 : .65;
      frames.splice(1, 0, { offset, color: from.color }, { offset, color: to.color });
    }
    const quickReveal = element === body && !scaleContent;
    detail.animations.set(element, element.animate(frames, {
      duration: quickReveal ? Math.min(duration, opening ? 180 : 120) : duration,
      delay: quickReveal ? bodyDelay : 0,
      easing: quickReveal ? 'linear' : easing,
      fill: opening ? 'backwards' : 'both'
    }));
  }
  return Promise.allSettled([...detail.animations.values()].map(animation => animation.finished)).then(() => {
    if (opening && !dialog.hasAttribute('data-closing')) heading.style.blockSize = '';
  });
}

function openDialog(origin, book = null) {
  if (detail || dialog.open) return;
  closeMenus();
  const source = captureOrigin(origin);
  const content = $('#dialog-content');
  content.replaceChildren($(book ? '#detail-template' : '#add-template').content.cloneNode(true));
  detail = { origin, book, draftStatus: book?.status, cover: [0, 0, 0, 0], animations: new Map() };
  updateDialogAnchor(source);
  if (book) {
    $('#dialog-title').textContent = book.title;
    $('#dialog-author').textContent = book.author;
    const cover = $('.detail-cover');
    if (origin === resume) {
      cover.classList.add('detail-cover--feature');
      cover.replaceChildren($('#feature-cover-template').content.cloneNode(true));
      const heading = $('.detail-heading', content);
      heading.classList.add('detail-heading--feature');
      heading.after(cover.parentElement);
    } else cover.dataset.art = book.art;
    $('#dialog-genre').textContent = book.genre;
    const badge = $('.detail-status', content);
    badge.dataset.status = book.status;
    badge.textContent = states[book.status];
    if (book.status === 'leyendo') {
      const progress = $('.detail-progress', content);
      progress.parentElement.hidden = false;
      progress.classList.toggle('detail-progress--feature', origin === resume);
      progress.firstElementChild.style.setProperty('--progress', book.page / book.pages);
    }
    $('[data-status-choice]', content).replaceWith(createMorphChoice({
      id: 'book-status', name: 'status', label: 'Estado', options: Object.entries(states), value: book.status
    }));
    const { page } = $('#progress-form').elements;
    page.value = book.page;
    page.max = book.pages;
    $('#dialog-pages').textContent = `/ ${book.pages}`;
  } else {
    $('[data-genre-choice]', content).replaceWith(createMorphChoice({
      id: 'book-genre', name: 'genre', label: 'Género', options: genres
    }));
  }
  dialog.showModal();
  positionDialog();
  $('#dialog-title').focus({ preventScroll: true });
  if (!reduced.matches) {
    playMorph(source, true);
    if (source) origin.dataset.sharing = '';
  }
}
function updateStatusBadge(status, returning = false) {
  const badge = $('.detail-status', dialog);
  const previous = badge.getAnimations().find(animation => animation.id === 'status-badge');
  const style = getComputedStyle(badge);
  const visible = { filter: style.filter, opacity: style.opacity };
  const sharp = { filter: 'blur(0px)', opacity: 1 };
  const blurred = { filter: `blur(${timing('--content-blur')})`, opacity: .15 };
  const changed = badge.dataset.status !== status;
  const reveal = from => {
    badge.dataset.status = status;
    badge.textContent = states[status];
    animate(badge, [from, sharp], returning ? 180 : 500, returning ? timing('--press-ease') : 'ease-out', 'status-badge');
  };
  if (!changed && !previous) return;
  if (reduced.matches) {
    previous?.cancel();
    reveal(sharp);
  } else if (!changed || returning) {
    reveal(changed ? blurred : visible);
  } else {
    const exit = animate(badge, [visible, blurred], 180, 'ease-in', 'status-badge');
    exit.finished.then(() => reveal(blurred), () => {});
  }
}

function closeDialog(afterClose) {
  if (!dialog.open || dialog.hasAttribute('data-closing')) return;
  closeDialogMenus();
  detail.afterClose = afterClose;
  if (reduced.matches) { finishDialog(); return; }
  const source = captureOrigin(detail.origin);
  if (detail.book) updateStatusBadge(detail.book.status, true);
  dialog.dataset.closing = '';
  playMorph(source, false).then(finishDialog);
}
dialog.addEventListener('cancel', event => {
  event.preventDefault();
  if (!closeDialogMenus()) closeDialog();
});
function finishDialog() {
  const { origin, animations, afterClose } = detail;
  // Restore the trigger before removing the modal from the top layer.
  delete origin.dataset.sharing;
  dialog.close();
  animations.forEach(animation => animation.cancel());
  delete dialog.dataset.closing;
  delete dialog.dataset.positioned;
  dialog.removeAttribute('style');
  $('.dialog-surface').removeAttribute('style');
  $('.dialog-fill').removeAttribute('style');
  $('.dialog-frame').removeAttribute('style');
  detail = null;
  afterClose?.();
  if (origin.isConnected && origin.getClientRects().length) origin.focus({ preventScroll: true });
  else search.focus({ preventScroll: true });
}
dialog.addEventListener('click', event => { if (event.target.closest('[data-close]')) closeDialog(); });
dialog.addEventListener('change', event => {
  if (!detail.book || event.target.form?.id !== 'progress-form') return;
  const { page, status } = event.target.form.elements;
  const pages = detail.book.pages;
  if (event.target.name === 'status') {
    if (status.value === 'terminados') page.value = pages;
    if (status.value === 'por-leer') page.value = 0;
    if (status.value === 'leyendo' && Number(page.value) >= pages) page.value = Math.max(0, pages - 1);
  } else if (page.validity.valid) {
    status.value = Number(page.value) >= pages ? 'terminados' : Number(page.value) > 0 ? 'leyendo' : 'por-leer';
    syncMorphChoices(dialog);
  }
  if (detail.draftStatus === status.value) return;
  detail.draftStatus = status.value;
  const panel = $('#book-status-panel', dialog);
  for (const animation of panel.getAnimations({ subtree: true })) {
    if (animation.id === 'status-option') animation.cancel();
  }
  const blur = parseFloat(timing('--content-blur'));
  const closeDuration = parseFloat(timing('--exit-duration'));
  // Leave some blur at the end of the menu morph so the closed button resolves too.
  animate($('input:checked + .choice-caption', panel), [
    { filter: `blur(${blur}px)` },
    { filter: `blur(${blur / 2}px)`, offset: .6, easing: 'ease-out' },
    { filter: 'blur(0px)' }
  ], closeDuration + 320, 'linear', 'status-option');
  updateStatusBadge(status.value);
});
dialog.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(event.target);
  if (event.target.id === 'progress-form') {
    const book = detail.book;
    closeDialog(() => {
      book.page = Number(fields.get('page'));
      book.status = fields.get('status');
      book.updated = Date.now();
      save();
      render();
      announce(`Progreso de ${book.title} guardado.`);
    });
  } else if (event.target.id === 'add-form') {
    const title = String(fields.get('title')).trim();
    const author = String(fields.get('author')).trim();
    if (!title || !author) {
      const invalid = event.target.elements[title ? 'author' : 'title'];
      invalid.value = '';
      invalid.reportValidity();
      return;
    }
    const now = Date.now();
    const id = globalThis.crypto?.randomUUID?.() ?? `book-${now}-${Math.random().toString(36).slice(2, 8)}`;
    closeDialog(() => {
      books.push({
        id, title, author, pages: Number(fields.get('pages')), page: 0, status: 'por-leer',
        genre: fields.get('genre'), favorite: false, art: art[books.length % art.length], added: now, updated: now
      });
      save();
      search.value = '';
      filter.elements.genre.value = 'all';
      filter.elements.favorites.checked = false;
      syncMorphChoices(filter);
      if (view === 'biblioteca') render();
      else navigate('biblioteca');
      announce(`Añadiste ${title} a tu biblioteca.`);
    });
  }
});
$('#add-book').addEventListener('click', event => openDialog(event.currentTarget));
resume.addEventListener('click', () => openDialog(resume, books.find(book => book.id === resume.dataset.id)));
shelf.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const book = books.find(item => item.id === button.closest('.book').dataset.id);
  if (button.matches('.book-trigger')) openDialog(button, book);
  else {
    book.favorite = !book.favorite;
    save();
    render();
    if (button.isConnected) animate($('.icon', button), [
      { transform: 'scale(.92)' }, { transform: 'scale(1.13)', offset: .48 }, { transform: 'none' }
    ], 210, timing('--press-ease'), 'favorite');
    else search.focus({ preventScroll: true });
    announce(`${book.title} ${book.favorite ? 'añadido a' : 'quitado de'} favoritos.`);
  }
});

reduced.addEventListener('change', () => {
  if (!reduced.matches) return;
  if (detail?.book && !dialog.hasAttribute('data-closing')) {
    updateStatusBadge($('#progress-form').elements.status.value);
  }
  for (const animation of document.getAnimations()) {
    if (['interface', 'favorite', 'status-badge', 'status-option'].includes(animation.id)) animation.cancel();
  }
  detail?.animations.forEach(animation => animation.cancel());
});
setTheme();
changeView(view, { initial: true });
