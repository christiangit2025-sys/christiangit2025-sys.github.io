/**
 * Romaneio de Reposição — controlador principal.
 * Liga o formulário, a lista de itens, os 4 menus e a geração do PDF.
 */
import { APP_VERSION, CATEGORIES, CATEGORY_BY_ID, catalogImageId } from './config.js';
import * as store from './store.js';
import * as images from './images.js';
import { buildRomaneio, groupItems } from './pdf.js';
import { buildExport, parseImport, restoreImages } from './io.js';
import {
  capFirst, clean, esc, foldKey, itemKey, normalizeModel, parseQty, splitList,
} from './normalize.js';
import { $, $$, ask, confirmBox, downloadBlob, icons, toast } from './ui.js';

/* ---------- Estado ---------- */

const savedTab = (() => {
  try {
    return localStorage.getItem('romaneio.v1.tab');
  } catch {
    return null; // navegador sem acesso ao armazenamento
  }
})();

const state = {
  catId: CATEGORY_BY_ID[savedTab] ? savedTab : CATEGORIES[0].id,
  settings: store.loadSettings(),
  drafts: store.loadAllDrafts(),
  forms: {}, // formulário em andamento de cada menu (só na memória)
  view: 'inicio', // 'inicio' (menu inicial) ou o id de um menu
  newCase: false, // a próxima foto é de uma capa nova (cartão "Capa nova")
  editingId: null,
  formImageId: null,
  formImageAuto: null, // 'catalogo' | 'lembrada' quando a foto entrou sozinha; null quando foi escolhida à mão
  photoOptOut: null, // produto em que a pessoa tirou a foto automática (não colocar de novo)
  thumbs: new Map(), // imageId -> dataUrl (miniaturas da lista)
  busy: false,
};

const cat = () => CATEGORY_BY_ID[state.catId];
const draft = () => state.drafts[state.catId];
const isTouch = matchMedia('(pointer: coarse)').matches;

const el = {
  tabs: $('#tabs'),
  brandSub: $('#brandSub'),
  home: $('#home'),
  homeError: $('#homeError'),
  menuGrid: $('#menuGrid'),
  menuView: $('#menuView'),
  actionBar: $('#actionBar'),
  mUnidade: $('#mUnidade'),
  mResponsavel: $('#mResponsavel'),
  mNumero: $('#mNumero'),
  mDataHora: $('#mDataHora'),
  mDataAuto: $('#mDataAuto'),
  mDataNow: $('#mDataNow'),
  mObs: $('#mObs'),
  addCatPill: $('#addCatPill'),
  exampleBox: $('#exampleBox'),
  form: $('#itemForm'),
  fProduto: $('#fProduto'),
  fTipo: $('#fTipo'),
  fVariacao: $('#fVariacao'),
  fQtd: $('#fQtd'),
  fObs: $('#fObs'),
  fKeep: $('#fKeep'),
  formError: $('#formError'),
  btnAdd: $('#btnAdd'),
  btnCancelEdit: $('#btnCancelEdit'),
  addPreview: $('#addPreview'),
  imageZone: $('#imageZone'),
  imagePreview: $('#imagePreview'),
  itemList: $('#itemList'),
  totals: $('#totals'),
  btnPdf: $('#btnPdf'),
  inCamera: $('#inCamera'),
  inFile: $('#inFile'),
  inJson: $('#inJson'),
  banner: $('#storageBanner'),
};

const FIELD_KEYS = ['produto', 'tipo', 'variacao'];
const fieldInput = { produto: el.fProduto, tipo: el.fTipo, variacao: el.fVariacao };

/* ---------- Persistência ---------- */

function persistDraft() {
  if (!store.saveDraft(cat(), draft())) {
    toast('Não consegui salvar o rascunho neste aparelho (armazenamento cheio ou bloqueado).', { variant: 'error', ms: 7000 });
  }
}

function persistSettings() {
  store.saveSettings(state.settings);
}

/* ---------- Helpers de dados ---------- */

const totalsOf = (items) => ({ linhas: items.length, unidades: items.reduce((s, i) => s + i.qtd, 0) });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const toLocalInput = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function referencedImageIds() {
  const ids = new Set();
  for (const d of Object.values(state.drafts)) for (const it of d.items) if (it.imageId) ids.add(it.imageId);
  if (state.formImageId) ids.add(state.formImageId);
  return ids;
}

/** Fotos que a limpeza da biblioteca não pode apagar. */
function keepIds() {
  const ids = referencedImageIds();
  for (const id of store.rememberedPhotoIds()) ids.add(id);
  return ids;
}

/* ---------- Catálogo de fotos e foto automática ---------- */

const catalogOf = (c = cat()) => c.catalog.map((e) => ({ ...e, id: catalogImageId(c, e) }));

images.registerCatalog(CATEGORIES.flatMap((c) => catalogOf(c).map((e) => ({ id: e.id, url: e.foto }))));

function catalogEntryFor(produto, c = cat()) {
  const key = foldKey(produto);
  return key ? catalogOf(c).find((e) => foldKey(e.produto) === key) ?? null : null;
}

/** Foto sugerida para um produto: a última que você usou nele, senão a do catálogo. */
function suggestedPhoto(produto, c = cat()) {
  const remembered = store.photoFor(c, produto);
  if (remembered) return { id: remembered, source: 'lembrada' };
  const entry = catalogEntryFor(produto, c);
  return entry ? { id: entry.id, source: 'catalogo' } : null;
}

/** Coloca a foto sozinha quando o nome do produto é reconhecido. */
function autoPhoto() {
  const produto = el.fProduto.value;
  if (state.formImageId && !state.formImageAuto) return; // foto escolhida à mão: não troca
  if (state.photoOptOut && foldKey(produto) === state.photoOptOut) return;
  const suggestion = suggestedPhoto(produto);
  const next = suggestion?.id ?? null;
  if (next === state.formImageId) return;
  state.formImageId = next;
  state.formImageAuto = suggestion?.source ?? null;
  renderImagePreview();
  ensureThumbs();
}

/** Completa a foto dos itens que não têm (catálogo ou última foto usada). */
function fillMissingPhotos(items, c) {
  let changed = 0;
  for (const item of items) {
    if (item.imageId) continue;
    const suggestion = suggestedPhoto(item.produto, c);
    if (suggestion) {
      item.imageId = suggestion.id;
      changed += 1;
    }
  }
  return changed;
}

/** Normaliza cada parte de um campo conforme a categoria. */
function normalizePart(field, value) {
  const c = cat();
  let v = clean(value);
  if (!v) return '';
  if (field === 'tipo' && c.deviceModels) v = normalizeModel(v);
  if (field === 'variacao') v = capFirst(v);
  return store.canonicalFor(c, field, v, draft().items);
}

/** Lê o formulário e devolve as linhas que serão criadas (ou o erro). */
function readForm({ forEdit = false } = {}) {
  const produtoRaw = clean(el.fProduto.value);
  const qtd = parseQty(el.fQtd.value);
  const errors = [];
  if (!produtoRaw) errors.push({ field: el.fProduto, msg: `Informe o ${cat().fields.produto.label.toLowerCase()} (${cat().fields.produto.placeholder}).` });
  if (Number.isNaN(qtd)) errors.push({ field: el.fQtd, msg: 'A quantidade precisa ser um número inteiro de 1 a 9999.' });

  const produto = produtoRaw ? store.canonicalFor(cat(), 'produto', produtoRaw, draft().items) : '';
  const split = (v) => (forEdit ? [clean(v)] : splitList(v));
  const tipos = split(el.fTipo.value).map((t) => normalizePart('tipo', t));
  const vars = split(el.fVariacao.value).map((v) => normalizePart('variacao', v));
  const tiposList = tipos.filter(Boolean).length ? tipos.filter(Boolean) : [''];
  const varsList = vars.filter(Boolean).length ? vars.filter(Boolean) : [''];

  const rows = [];
  for (const tipo of tiposList) {
    for (const variacao of varsList) {
      rows.push({ produto, tipo, variacao, qtd, obs: clean(el.fObs.value), imageId: state.formImageId });
    }
  }
  return { rows, errors, produto, qtd };
}

/* ---------- Render: menus ---------- */

function renderTabs() {
  const home = state.view === 'inicio';
  el.tabs.innerHTML = `<button type="button" role="tab" class="tab tab-home" data-tab="inicio" aria-selected="${home}" style="--tab:#111827">
      ${icons.home}<span>Início</span>
    </button>` + CATEGORIES.map((c) => {
    const n = state.drafts[c.id].items.length;
    const active = !home && c.id === state.catId;
    return `<button type="button" role="tab" class="tab" data-tab="${c.id}" aria-selected="${active}" style="--tab:${c.color}">
      <span>${esc(c.label)}</span>
      <span class="badge" aria-label="${n} itens">${n}</span>
    </button>`;
  }).join('');
}

function applyAccent() {
  document.documentElement.style.setProperty('--accent', state.view === 'inicio' ? '#111827' : cat().color);
}

/* ---------- Render: menu inicial e dados do pedido ---------- */

/** O que falta preencher no menu inicial. */
function missingHomeFields() {
  const s = state.settings;
  return [
    !s.unidade && { input: el.mUnidade, label: 'o quiosque/unidade' },
    !s.responsavel && { input: el.mResponsavel, label: 'o responsável' },
    !s.numero && { input: el.mNumero, label: 'o nº do pedido' },
  ].filter(Boolean);
}

function showHomeErrors(missing = missingHomeFields(), { focus = true } = {}) {
  for (const input of [el.mUnidade, el.mResponsavel, el.mNumero]) input.removeAttribute('aria-invalid');
  if (!missing.length) {
    el.homeError.textContent = '';
    return;
  }
  for (const m of missing) m.input.setAttribute('aria-invalid', 'true');
  const labels = missing.map((m) => m.label);
  el.homeError.textContent = `Antes de abrir um menu, preencha ${labels.length > 1 ? `${labels.slice(0, -1).join(', ')} e ${labels.at(-1)}` : labels[0]}.`;
  if (focus) missing[0].input.focus();
}

function renderHome() {
  el.menuGrid.innerHTML = CATEGORIES.map((c) => {
    const t = totalsOf(state.drafts[c.id].items);
    return `<button type="button" class="menu-tile" data-go="${c.id}" style="--tile:${c.color}">
      <span class="menu-tile-name">${esc(c.label)}</span>
      <span class="menu-tile-count">${t.linhas ? `${plural(t.linhas, 'item', 'itens')} · ${t.unidades} un.` : 'vazio'}</span>
      <span class="menu-tile-go" aria-hidden="true">${icons.chevron}</span>
    </button>`;
  }).join('');
}

function renderMeta() {
  const d = draft();
  const s = state.settings;
  if (document.activeElement !== el.mUnidade) el.mUnidade.value = s.unidade;
  if (document.activeElement !== el.mResponsavel) el.mResponsavel.value = s.responsavel;
  if (document.activeElement !== el.mNumero) el.mNumero.value = s.numero;
  if (document.activeElement !== el.mObs) el.mObs.value = d.observacao || '';
  $('#obsCat').textContent = cat().label;
  refreshDateField();
  const parts = [s.unidade, s.responsavel, s.numero && `Nº ${s.numero}`].filter(Boolean);
  el.brandSub.textContent = parts.length ? parts.join(' · ') : 'Preencha os dados do pedido';
}

function refreshDateField() {
  const s = state.settings;
  if (document.activeElement === el.mDataHora) return;
  const auto = !s.dataHora;
  el.mDataHora.value = toLocalInput(auto ? new Date() : new Date(s.dataHora));
  el.mDataAuto.textContent = auto ? '(automática)' : '(fixada)';
  el.mDataNow.hidden = auto;
}

/* ---------- Render: formulário ---------- */

function renderExample() {
  const c = cat();
  const f = c.fields;
  const dash = '<span class="muted">-</span>';
  const rows = c.examples.map((ex) => `
    <tr>
      <td>${esc(ex.produto)}</td>
      <td>${ex.tipo ? esc(ex.tipo) : dash}</td>
      <td>${ex.variacao ? esc(ex.variacao) : dash}</td>
      <td class="num">${ex.qtd}${ex.note ? `<small>${esc(ex.note)}</small>` : ''}</td>
    </tr>`).join('');
  el.exampleBox.innerHTML = `
    <div class="example-head"><span class="tag">Exemplo</span><span>é assim que se preenche</span></div>
    <div class="example-scroll">
      <table class="example-table">
        <thead><tr><th>${esc(f.produto.label)}</th><th>${esc(f.tipo.label)}</th><th>${esc(f.variacao.label)}</th><th class="num">Qtd</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="example-note">${esc(c.exampleNote)}</p>`;
}

function renderFormLabels() {
  const c = cat();
  el.addCatPill.textContent = c.label;
  for (const key of FIELD_KEYS) {
    const def = c.fields[key];
    $(`#l${key[0].toUpperCase()}${key.slice(1)}`).textContent = def.label;
    fieldInput[key].placeholder = def.placeholder;
    $(`#h${key[0].toUpperCase()}${key.slice(1)}`).textContent = def.hint;
  }
}

function renderDatalists() {
  const c = cat();
  for (const key of FIELD_KEYS) {
    const list = store.suggestionsFor(c, key, draft().items).slice(0, 60);
    $(`#dl${key[0].toUpperCase()}${key.slice(1)}`).innerHTML = list.map((v) => `<option value="${esc(v)}"></option>`).join('');
  }
}

function renderChips() {
  const c = cat();
  for (const key of ['tipo', 'variacao']) {
    const box = $(`#chips${key[0].toUpperCase()}${key.slice(1)}`);
    if (!c.chips.includes(key)) {
      box.hidden = true;
      box.innerHTML = '';
      continue;
    }
    const current = new Set(splitList(fieldInput[key].value).map((v) => foldKey(key === 'tipo' && c.deviceModels ? normalizeModel(v) : v)));
    const options = store.suggestionsFor(c, key, draft().items).slice(0, key === 'tipo' ? 18 : 13);
    box.hidden = false;
    box.innerHTML = options.map((v) => `<button type="button" class="chip" data-chip="${key}" data-value="${esc(v)}" aria-pressed="${current.has(foldKey(v))}">${esc(v)}</button>`).join('');
  }
}

function renderImagePreview() {
  const id = state.formImageId;
  const url = id ? state.thumbs.get(id) : null;
  const sources = { catalogo: `Foto do catálogo de ${cat().label}`, lembrada: 'Última foto usada neste produto' };
  $('#imageSource').textContent = (id && sources[state.formImageAuto]) || '';
  el.imageZone.classList.toggle('has-image', Boolean(url));
  el.imagePreview.innerHTML = url
    ? `<img src="${url}" alt="Prévia da foto do item"><button type="button" class="icon-btn remove-img" data-img="remove" aria-label="Remover foto">${icons.x}</button>`
    : `<div class="image-empty">${icons.image}<span>Sem foto</span></div>`;
}

/** Capas com foto sua que não estão no catálogo embutido (mais recentes primeiro). */
function customEntries(c = cat()) {
  const builtIn = new Set(c.catalog.map((e) => foldKey(e.produto)));
  return store.photoEntries(c).filter((e) => !builtIn.has(foldKey(e.nome)));
}

function renderCatalogStrip() {
  const entries = catalogOf();
  const box = $('#catalogStrip');
  $('#catalogCaption').hidden = !entries.length;
  box.hidden = !entries.length;
  if (!entries.length) {
    box.innerHTML = '';
    return;
  }
  const current = foldKey(el.fProduto.value);
  const custom = customEntries();
  const missing = custom.filter((e) => !state.thumbs.has(e.id));
  const newCard = `
    <button type="button" class="cat-card cat-new" data-newcase>
      <span class="cat-new-icon">${icons.camera}</span>
      <span>Capa nova<small>${isTouch ? 'tirar foto' : 'enviar foto'}</small></span>
    </button>`;
  const customCards = custom.map((e) => `
    <div class="cat-wrap">
      <button type="button" class="cat-card" data-catalog="${esc(e.nome)}" aria-pressed="${foldKey(e.nome) === current}">
        ${state.thumbs.get(e.id) ? `<img src="${state.thumbs.get(e.id)}" alt="">` : `<span class="cat-ph">${icons.image}</span>`}
        <span>${esc(e.nome)}</span>
        <em class="cat-tag">sua foto</em>
      </button>
      <button type="button" class="cat-del" data-forget="${esc(e.nome)}" aria-label="Tirar ${esc(e.nome)} do catálogo">${icons.x}</button>
    </div>`).join('');
  const builtInCards = entries.map((e) => `
    <button type="button" class="cat-card" data-catalog="${esc(e.produto)}" aria-pressed="${foldKey(e.produto) === current}">
      <img src="${esc(e.foto)}" alt="" loading="lazy" decoding="async">
      <span>${esc(e.produto)}</span>
    </button>`).join('');
  box.innerHTML = newCard + customCards + builtInCards;
  if (missing.length) {
    Promise.all(missing.map(async (e) => state.thumbs.set(e.id, (await images.getImage(e.id))?.dataUrl ?? ''))).then(renderCatalogStrip);
  }
}

/** Cartão "Capa nova": abre a câmera (ou o seletor de arquivo no computador). */
function startNewCase() {
  const produto = el.fProduto.value;
  // se o campo tem uma capa que já está no catálogo, a foto nova é de outra capa: limpa o nome
  if (catalogEntryFor(produto) || customEntries().some((e) => foldKey(e.nome) === foldKey(produto))) {
    el.fProduto.value = '';
    updateCatalogPressed();
  }
  state.newCase = true;
  (isTouch ? el.inCamera : el.inFile).click();
}

function forgetCustom(nome) {
  const c = cat();
  const removed = store.forgetPhoto(c, nome);
  renderCatalogStrip();
  toast(`${nome} saiu do catálogo (os itens do pedido continuam com a foto).`, {
    action: 'Desfazer',
    onAction: () => {
      if (removed) store.rememberPhoto(c, removed.nome, removed.id);
      renderCatalogStrip();
    },
  });
}

function updateCatalogPressed() {
  const current = foldKey(el.fProduto.value);
  $$('#catalogStrip [data-catalog]').forEach((b) => b.setAttribute('aria-pressed', String(foldKey(b.dataset.catalog) === current)));
}

function updateAddPreview() {
  const editing = Boolean(state.editingId);
  const { rows, qtd } = readForm({ forEdit: editing });
  el.btnAdd.textContent = editing ? 'Salvar alterações' : rows.length > 1 ? `Adicionar ${rows.length} linhas` : 'Adicionar ao pedido';
  if (!editing && rows.length > 1 && !Number.isNaN(qtd)) {
    const names = rows.slice(0, 6).map((r) => [r.tipo, r.variacao].filter(Boolean).join(' · ')).join(', ');
    el.addPreview.textContent = `Vai criar ${rows.length} linhas com ${qtd} un. cada (${rows.length * qtd} un.): ${names}${rows.length > 6 ? '...' : ''}`;
  } else {
    el.addPreview.textContent = '';
  }
}

function setFormError(errors) {
  for (const input of [el.fProduto, el.fQtd]) input.removeAttribute('aria-invalid');
  el.formError.textContent = errors.map((e) => e.msg).join(' ');
  for (const e of errors) e.field.setAttribute('aria-invalid', 'true');
  if (errors[0]) errors[0].field.focus();
}

function saveFormState() {
  state.forms[state.catId] = {
    produto: el.fProduto.value,
    tipo: el.fTipo.value,
    variacao: el.fVariacao.value,
    qtd: el.fQtd.value,
    obs: el.fObs.value,
    imageId: state.formImageId,
    imageAuto: state.formImageAuto,
    photoOptOut: state.photoOptOut,
    editingId: state.editingId,
  };
}

function restoreFormState() {
  const f = state.forms[state.catId] ?? {};
  el.fProduto.value = f.produto ?? '';
  el.fTipo.value = f.tipo ?? '';
  el.fVariacao.value = f.variacao ?? '';
  el.fQtd.value = f.qtd ?? '1';
  el.fObs.value = f.obs ?? '';
  state.formImageId = f.imageId ?? null;
  state.formImageAuto = f.imageAuto ?? null;
  state.photoOptOut = f.photoOptOut ?? null;
  state.editingId = f.editingId && draft().items.some((i) => i.id === f.editingId) ? f.editingId : null;
  setFormError([]);
  setEditingUi();
}

function resetForm({ keepProduct }) {
  if (!keepProduct) {
    el.fProduto.value = '';
    state.formImageId = null;
    state.formImageAuto = null;
    state.photoOptOut = null;
  }
  el.fTipo.value = '';
  el.fVariacao.value = '';
  el.fQtd.value = '1';
  el.fObs.value = '';
  state.editingId = null;
  setFormError([]);
  setEditingUi();
  renderImagePreview();
  renderChips();
  updateCatalogPressed();
  updateAddPreview();
}

function setEditingUi() {
  const editing = Boolean(state.editingId);
  el.btnCancelEdit.hidden = !editing;
  $('#addTitle').textContent = editing ? 'Editar item' : 'Adicionar item';
  $('#addCard').classList.toggle('editing', editing);
  updateAddPreview();
}

/* ---------- Render: lista ---------- */

function renderList() {
  const d = draft();
  if (!d.items.length) {
    el.itemList.innerHTML = `
      <div class="empty">
        <p><strong>Nenhum item em ${esc(cat().label)} ainda.</strong></p>
        <p>Use o formulário para adicionar. O rascunho fica salvo neste aparelho automaticamente.</p>
      </div>`;
    return;
  }
  const groups = groupItems(d.items);
  el.itemList.innerHTML = groups.map((g) => {
    const t = totalsOf(g.items);
    const rows = g.items.map((it) => {
      const thumb = it.imageId && state.thumbs.get(it.imageId);
      const main = it.tipo || it.variacao || '';
      const second = it.tipo ? it.variacao : '';
      return `
        <li class="row" data-id="${it.id}">
          <div class="thumb">${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : icons.image}</div>
          <div class="row-main">
            <div class="row-title">${main ? esc(main) : '<span class="muted">sem especificação</span>'}${second ? ` <span class="row-var">· ${esc(second)}</span>` : ''}</div>
            ${it.obs ? `<div class="row-obs">${esc(it.obs)}</div>` : ''}
          </div>
          <div class="stepper sm">
            <button type="button" class="step" data-act="dec" aria-label="Diminuir">${icons.minus}</button>
            <input type="number" inputmode="numeric" min="1" max="9999" value="${it.qtd}" data-act="qty" aria-label="Quantidade de ${esc(main || g.produto)}">
            <button type="button" class="step" data-act="inc" aria-label="Aumentar">${icons.plus}</button>
          </div>
          <div class="row-actions">
            <button type="button" class="icon-btn" data-act="edit" title="Editar" aria-label="Editar">${icons.edit}</button>
            <button type="button" class="icon-btn" data-act="dup" title="Duplicar" aria-label="Duplicar">${icons.copy}</button>
            <button type="button" class="icon-btn danger" data-act="del" title="Remover" aria-label="Remover">${icons.trash}</button>
          </div>
        </li>`;
    }).join('');
    return `
      <section class="group">
        <header class="group-head">
          <h3>${esc(g.produto)}</h3>
          <span class="group-total">${plural(t.linhas, 'item', 'itens')} · ${t.unidades} un.</span>
          <button type="button" class="btn btn-sm btn-ghost" data-act="like" data-id="${g.items[0].id}" title="Adicionar outro modelo deste produto">${icons.plus}<span>outro</span></button>
        </header>
        <ul class="rows">${rows}</ul>
      </section>`;
  }).join('');
}

function renderTotals() {
  const t = totalsOf(draft().items);
  el.totals.innerHTML = `<strong>${t.linhas}</strong> ${t.linhas === 1 ? 'item' : 'itens'} · <strong>${t.unidades}</strong> un.<small>${esc(cat().label)}</small>`;
  el.btnPdf.disabled = !t.linhas || state.busy;
}

async function ensureThumbs() {
  const missing = [...referencedImageIds()].filter((id) => !state.thumbs.has(id));
  if (!missing.length) return;
  for (const id of missing) {
    const rec = await images.getImage(id);
    state.thumbs.set(id, rec?.dataUrl ?? '');
  }
  renderList();
  renderImagePreview();
}

function renderItems() {
  renderTabs();
  if (cat().catalog.length) renderCatalogStrip();
  renderList();
  renderTotals();
  renderDatalists();
  renderChips();
  ensureThumbs();
}

function renderAll() {
  applyAccent();
  renderTabs();
  renderMeta();
  renderHome();
  renderExample();
  renderFormLabels();
  renderCatalogStrip();
  renderDatalists();
  renderChips();
  renderImagePreview();
  renderList();
  renderTotals();
  updateAddPreview();
  ensureThumbs();
}

function flashRows(ids) {
  requestAnimationFrame(() => {
    for (const id of ids) {
      const row = el.itemList.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (!row) continue;
      row.classList.add('flash');
      if (ids.length === 1 && !isTouch) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}

/* ---------- Ações: itens ---------- */

async function submitForm() {
  const editing = Boolean(state.editingId);
  const { rows, errors } = readForm({ forEdit: editing });
  if (errors.length) {
    setFormError(errors);
    return;
  }
  setFormError([]);
  const d = draft();
  const c = cat();

  if (editing) {
    const item = d.items.find((i) => i.id === state.editingId);
    if (!item) {
      resetForm({ keepProduct: false });
      return;
    }
    const next = { ...item, ...rows[0] };
    const twin = d.items.find((i) => i.id !== item.id && itemKey(i) === itemKey(next));
    if (twin) {
      const ok = await confirmBox(
        'Esse item já existe',
        `<strong>${esc(next.produto)} · ${esc([next.tipo, next.variacao].filter(Boolean).join(' · ') || 'sem especificação')}</strong> já está no pedido com ${twin.qtd} un. Juntar as duas linhas (${twin.qtd} + ${next.qtd} = ${Math.min(twin.qtd + next.qtd, 9999)} un.)?`,
        { okLabel: 'Juntar linhas' }
      );
      if (!ok) return;
      twin.qtd = Math.min(twin.qtd + next.qtd, 9999);
      d.items = d.items.filter((i) => i.id !== item.id);
      persistDraft();
      resetForm({ keepProduct: el.fKeep.checked });
      renderItems();
      flashRows([twin.id]);
      toast('Linhas juntadas.');
      return;
    }
    Object.assign(item, next);
    if (next.imageId) store.rememberPhoto(c, next.produto, next.imageId);
    persistDraft();
    store.rememberValues(c, { produto: [next.produto], tipo: [next.tipo], variacao: [next.variacao] });
    resetForm({ keepProduct: el.fKeep.checked });
    renderItems();
    flashRows([item.id]);
    toast('Item atualizado.');
    return;
  }

  // novo(s) item(ns): procura duplicados
  const dups = [];
  const fresh = [];
  for (const row of rows) {
    const twin = d.items.find((i) => itemKey(i) === itemKey(row));
    if (twin) dups.push({ twin, row });
    else fresh.push(row);
  }
  if (dups.length) {
    const list = dups
      .map(({ twin, row }) => `<li><strong>${esc([row.tipo, row.variacao].filter(Boolean).join(' · ') || row.produto)}</strong>: tem ${twin.qtd} un. → fica ${Math.min(twin.qtd + row.qtd, 9999)} un.</li>`)
      .join('');
    const ok = await confirmBox(
      dups.length === 1 ? 'Item já está no pedido' : `${dups.length} itens já estão no pedido`,
      `Em <strong>${esc(rows[0].produto)}</strong>:<ul class="dup-list">${list}</ul>Somar as quantidades em vez de criar linha repetida?`,
      { okLabel: 'Somar quantidades' }
    );
    if (!ok) return;
    for (const { twin, row } of dups) twin.qtd = Math.min(twin.qtd + row.qtd, 9999);
  }

  const created = fresh.map((row) => ({ ...row, id: store.uid(), createdAt: Date.now() }));
  d.items.push(...created);
  if (rows[0].imageId) store.rememberPhoto(c, rows[0].produto, rows[0].imageId);
  persistDraft();
  store.rememberValues(c, {
    produto: [rows[0].produto],
    tipo: rows.map((r) => r.tipo),
    variacao: rows.map((r) => r.variacao),
  });

  const touched = [...created.map((i) => i.id), ...dups.map((x) => x.twin.id)];
  const keep = el.fKeep.checked;
  // a foto mantida agora é a "lembrada" deste produto: troca sozinha se o produto mudar
  if (keep && state.formImageId && !state.formImageAuto) state.formImageAuto = 'lembrada';
  resetForm({ keepProduct: keep });
  renderItems();
  flashRows(touched);
  const added = created.length;
  const summed = dups.length;
  toast([added && `${plural(added, 'linha adicionada', 'linhas adicionadas')}`, summed && `${plural(summed, 'quantidade somada', 'quantidades somadas')}`].filter(Boolean).join(' · '));
  (keep ? el.fTipo : el.fProduto).focus({ preventScroll: isTouch });
}

function startEdit(id) {
  const item = draft().items.find((i) => i.id === id);
  if (!item) return;
  state.editingId = id;
  el.fProduto.value = item.produto;
  el.fTipo.value = item.tipo;
  el.fVariacao.value = item.variacao;
  el.fQtd.value = item.qtd;
  el.fObs.value = item.obs;
  state.formImageId = item.imageId;
  state.formImageAuto = null;
  state.photoOptOut = null;
  setFormError([]);
  setEditingUi();
  renderImagePreview();
  renderChips();
  $('#addCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.fTipo.focus({ preventScroll: true });
}

function duplicateItem(id) {
  const d = draft();
  const idx = d.items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const copy = { ...d.items[idx], id: store.uid(), createdAt: Date.now() };
  d.items.splice(idx + 1, 0, copy);
  persistDraft();
  renderItems();
  startEdit(copy.id);
  toast('Cópia criada. Ajuste o modelo ou a cor e salve.');
}

function removeItem(id) {
  const d = draft();
  const idx = d.items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const [removed] = d.items.splice(idx, 1);
  if (state.editingId === id) resetForm({ keepProduct: false });
  persistDraft();
  renderItems();
  const catId = state.catId;
  toast(`Removido: ${[removed.produto, removed.tipo, removed.variacao].filter(Boolean).join(' · ')}`, {
    action: 'Desfazer',
    onAction: () => {
      const target = state.drafts[catId];
      target.items.splice(Math.min(idx, target.items.length), 0, removed);
      store.saveDraft(CATEGORY_BY_ID[catId], target);
      if (state.catId === catId) {
        renderItems();
        flashRows([removed.id]);
      } else {
        renderTabs();
      }
    },
  });
}

function setQty(id, value) {
  const item = draft().items.find((i) => i.id === id);
  if (!item) return;
  const q = parseQty(value);
  if (Number.isNaN(q)) {
    renderList();
    toast('Quantidade inválida: use um número de 1 a 9999.', { variant: 'error' });
    return;
  }
  item.qtd = q;
  persistDraft();
  renderTotals();
  const group = el.itemList.querySelector(`[data-id="${CSS.escape(id)}"]`)?.closest('.group');
  if (group) {
    const t = totalsOf(draft().items.filter((i) => foldKey(i.produto) === foldKey(item.produto)));
    $('.group-total', group).textContent = `${plural(t.linhas, 'item', 'itens')} · ${t.unidades} un.`;
  }
}

function addLike(id) {
  const item = draft().items.find((i) => i.id === id);
  if (!item) return;
  state.editingId = null;
  el.fProduto.value = item.produto;
  state.formImageId = item.imageId;
  state.formImageAuto = null;
  state.photoOptOut = null;
  updateCatalogPressed();
  el.fTipo.value = '';
  el.fVariacao.value = '';
  el.fQtd.value = '1';
  el.fObs.value = '';
  setEditingUi();
  renderImagePreview();
  renderChips();
  $('#addCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.fTipo.focus({ preventScroll: true });
}

async function clearOrder() {
  const d = draft();
  const c = cat();
  if (!d.items.length && !d.observacao) {
    toast('O pedido já está vazio.');
    return;
  }
  const ok = await confirmBox(
    `Limpar o pedido de ${esc(c.label)}?`,
    `${plural(d.items.length, 'linha será removida', 'linhas serão removidas')} só deste menu. O nº do pedido, os outros menus e as fotos continuam.`,
    { okLabel: 'Limpar pedido', danger: true }
  );
  if (!ok) return;
  const old = d;
  const catId = state.catId;
  state.drafts[catId] = { ...store.newDraft(), observacao: '' };
  store.saveDraft(c, state.drafts[catId]);
  resetForm({ keepProduct: false });
  renderAll();
  toast('Pedido limpo.', {
    action: 'Desfazer',
    ms: 7000,
    onAction: () => {
      state.drafts[catId] = old;
      store.saveDraft(CATEGORY_BY_ID[catId], old);
      if (state.catId === catId) renderAll();
      else renderTabs();
    },
  });
}

async function startNewOrder() {
  const total = CATEGORIES.reduce((sum, c) => sum + state.drafts[c.id].items.length, 0);
  const ok = await confirmBox(
    'Começar um novo pedido?',
    total
      ? `${total === 1 ? 'O item dos 4 menus será removido' : `Os ${total} itens dos 4 menus serão removidos`} e o pedido ganha um número novo. Unidade, responsável, catálogo e fotos continuam.`
      : 'O pedido ganha um número novo. Unidade, responsável, catálogo e fotos continuam.',
    { okLabel: 'Começar novo pedido', danger: total > 0 }
  );
  if (!ok) return;
  const previous = { drafts: state.drafts, numero: state.settings.numero, dataHora: state.settings.dataHora };
  state.drafts = Object.fromEntries(CATEGORIES.map((c) => [c.id, store.newDraft()]));
  for (const c of CATEGORIES) store.saveDraft(c, state.drafts[c.id]);
  state.settings.numero = store.nextOrderNumber();
  state.settings.dataHora = null;
  persistSettings();
  state.forms = {};
  resetForm({ keepProduct: false });
  renderAll();
  toast(`Novo pedido: Nº ${state.settings.numero}`, {
    action: 'Desfazer',
    ms: 8000,
    onAction: () => {
      state.drafts = previous.drafts;
      for (const c of CATEGORIES) store.saveDraft(c, state.drafts[c.id]);
      state.settings.numero = previous.numero;
      state.settings.dataHora = previous.dataHora;
      persistSettings();
      renderAll();
    },
  });
}

/* ---------- Ações: fotos ---------- */

async function attachImage(blob, name) {
  try {
    el.imageZone.classList.add('loading');
    const rec = await images.saveImageFromBlob(blob, { name });
    state.thumbs.set(rec.id, rec.dataUrl);
    state.formImageId = rec.id;
    state.formImageAuto = null;
    state.photoOptOut = null;
    renderImagePreview();
    images.pruneLibrary(keepIds());
    if (state.newCase) {
      state.newCase = false;
      el.fProduto.focus({ preventScroll: true });
      el.fProduto.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast(clean(el.fProduto.value)
        ? 'Foto pronta. Escolha o modelo e adicione: a capa entra no catálogo com essa foto.'
        : 'Foto pronta. Agora escreva o nome da capa nova.', { ms: 6000 });
    }
  } catch (err) {
    toast(err.message || 'Não consegui usar essa imagem.', { variant: 'error', ms: 8000 });
  } finally {
    el.imageZone.classList.remove('loading');
  }
}

async function pasteFromClipboard() {
  state.newCase = false;
  if (!navigator.clipboard?.read) {
    toast('Este navegador não deixa ler a área de transferência por botão. Use Ctrl+V (ou toque e segure > Colar).', { ms: 7000 });
    return;
  }
  try {
    const entries = await navigator.clipboard.read();
    for (const entry of entries) {
      const type = entry.types.find((t) => t.startsWith('image/'));
      if (type) {
        await attachImage(await entry.getType(type), 'colada');
        return;
      }
    }
    toast('Não há imagem copiada. Copie a foto e toque em Colar de novo.');
  } catch {
    toast('O navegador bloqueou o acesso à área de transferência. Use Ctrl+V.', { ms: 6000 });
  }
}

async function openLibrary() {
  state.newCase = false;
  const catalog = catalogOf();
  const list = await images.listImages(48);
  if (!list.length && !catalog.length) {
    toast('A biblioteca está vazia. As fotos que você usar ficam guardadas aqui.');
    return;
  }
  const body = `
    ${catalog.length ? `
      <h3 class="lib-title">Catálogo de ${esc(cat().label)}</h3>
      <div class="library-grid">
        ${catalog.map((e) => `<button type="button" class="library-item named" data-pick="${e.id}" data-prod="${esc(e.produto)}"><img src="${esc(e.foto)}" alt="" loading="lazy"><span>${esc(e.produto)}</span></button>`).join('')}
      </div>` : ''}
    ${list.length ? `
      <h3 class="lib-title">Fotos que você já usou neste aparelho</h3>
      <div class="library-grid">
        ${list.map((r) => `<button type="button" class="library-item" data-pick="${r.id}"><img src="${r.dataUrl}" alt="" loading="lazy"></button>`).join('')}
      </div>` : '<p class="muted small">As fotos que você tirar também ficam guardadas aqui.</p>'}`;
  const pending = ask({ title: 'Biblioteca de fotos', body, buttons: [], dismissLabel: 'Fechar', wide: true });
  $('#dlg').querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pick;
      const rec = list.find((r) => r.id === id);
      if (rec) state.thumbs.set(rec.id, rec.dataUrl);
      if (btn.dataset.prod && !clean(el.fProduto.value)) {
        el.fProduto.value = btn.dataset.prod;
        updateCatalogPressed();
        updateAddPreview();
      }
      state.formImageId = id;
      state.formImageAuto = null;
      renderImagePreview();
      ensureThumbs();
      $('#dlg [data-dismiss]').click();
    });
  });
  await pending;
}

/* ---------- Ações: PDF ---------- */

async function generatePdf() {
  const d = draft();
  if (!d.items.length || state.busy) return;
  if (state.editingId) {
    const ok = await confirmBox('Há uma edição aberta', 'O item que você está editando ainda não foi salvo. Gerar o PDF mesmo assim (sem essa alteração)?', { okLabel: 'Gerar assim mesmo' });
    if (!ok) return;
  }
  state.busy = true;
  el.btnPdf.classList.add('loading');
  renderTotals();
  let result;
  try {
    const order = { ...d, numero: state.settings.numero, dataHora: state.settings.dataHora };
    result = await buildRomaneio({ cat: cat(), draft: order, settings: state.settings });
  } catch (err) {
    console.error(err);
    toast(err.message || 'Erro ao gerar o PDF.', { variant: 'error', ms: 8000 });
    return;
  } finally {
    state.busy = false;
    el.btnPdf.classList.remove('loading');
    renderTotals();
  }

  const file = new File([result.blob], result.filename, { type: 'application/pdf' });
  const canShare = Boolean(navigator.canShare?.({ files: [file] }));
  const url = URL.createObjectURL(result.blob);
  await ask({
    title: 'Romaneio pronto',
    body: `
      <div class="pdf-ready">
        <span class="pdf-icon">${icons.file}</span>
        <div>
          <p class="pdf-name">${esc(result.filename)}</p>
          <p class="muted small">${plural(result.pages, 'página', 'páginas')} · ${result.sizeKb} KB · ${plural(result.totals.linhas, 'item', 'itens')} · ${result.totals.unidades} un.</p>
        </div>
      </div>`,
    dismissLabel: 'Fechar',
    buttons: [
      {
        label: 'Abrir',
        icon: 'open',
        onClick: () => {
          window.open(url, '_blank', 'noopener');
          return false;
        },
      },
      {
        label: 'Compartilhar',
        icon: 'share',
        hidden: !canShare,
        onClick: () => {
          navigator.share({ files: [file], title: result.filename }).catch(() => {});
          return false;
        },
      },
      {
        label: 'Baixar PDF',
        icon: 'download',
        variant: 'primary',
        onClick: () => {
          downloadBlob(result.blob, result.filename);
          return false;
        },
      },
    ],
  });
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/* ---------- Ações: JSON ---------- */

async function exportJson() {
  const c = cat();
  const { value, data } = await ask({
    title: 'Exportar JSON',
    body: `
      <p>Use para guardar um catálogo, repetir um pedido ou passar para outro aparelho.</p>
      <label class="check"><input type="checkbox" name="fotos" checked> <span>Incluir as fotos (arquivo maior)</span></label>`,
    buttons: [
      { label: 'Todos os menus', value: 'all', icon: 'download' },
      { label: `Só ${c.label}`, value: 'one', icon: 'download', variant: 'primary' },
    ],
  });
  if (!value) return;
  const catIds = value === 'all' ? CATEGORIES.map((x) => x.id) : [c.id];
  const drafts = Object.fromEntries(Object.entries(state.drafts).map(([id, d]) => [id, { ...d, numero: state.settings.numero }]));
  const payload = await buildExport({ catIds, drafts, settings: state.settings, includeImages: data.fotos });
  const today = new Date().toISOString().slice(0, 10);
  const name = value === 'all' ? `backup-romaneio-${today}.json` : `pedido-${c.id}-${today}.json`;
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), name);
  toast(`Exportado: ${name}`);
}

async function importJson(file) {
  let parsed;
  try {
    parsed = parseImport(await file.text(), state.catId);
  } catch (err) {
    toast(err.message, { variant: 'error', ms: 7000 });
    return;
  }
  const targets = Object.keys(parsed.pedidos);
  const hasExisting = targets.some((id) => state.drafts[id].items.length);
  const names = targets.map((id) => CATEGORY_BY_ID[id].label).join(', ');
  const count = targets.reduce((s, id) => s + parsed.pedidos[id].items.length, 0);

  let mode = 'replace';
  if (hasExisting) {
    const { value } = await ask({
      title: 'Importar pedido',
      body: `<p>O arquivo tem <strong>${plural(count, 'linha', 'linhas')}</strong> para <strong>${esc(names)}</strong>, e já existem itens nesse menu. O que fazer?</p>`,
      buttons: [
        { label: 'Substituir', value: 'replace', variant: 'danger' },
        { label: 'Somar aos itens atuais', value: 'append', variant: 'primary' },
      ],
    });
    if (!value) return;
    mode = value;
  }

  await restoreImages(parsed);
  for (const id of targets) fillMissingPhotos(parsed.pedidos[id].items, CATEGORY_BY_ID[id]);

  for (const id of targets) {
    const c = CATEGORY_BY_ID[id];
    const incoming = parsed.pedidos[id];
    if (mode === 'replace' || !state.drafts[id].items.length) {
      const fresh = store.newDraft();
      fresh.items = incoming.items;
      fresh.observacao = incoming.observacao || '';
      state.drafts[id] = fresh;
    } else {
      const d = state.drafts[id];
      for (const item of incoming.items) {
        const twin = d.items.find((i) => itemKey(i) === itemKey(item));
        if (twin) twin.qtd = Math.min(twin.qtd + item.qtd, 9999);
        else d.items.push(item);
      }
    }
    store.saveDraft(c, state.drafts[id]);
    store.rememberValues(c, {
      produto: incoming.items.map((i) => i.produto),
      tipo: incoming.items.map((i) => i.tipo),
      variacao: incoming.items.map((i) => i.variacao),
    });
  }

  if (parsed.configuracoes) {
    if (!state.settings.unidade && parsed.configuracoes.unidade) {
      state.settings.unidade = parsed.configuracoes.unidade;
      el.mUnidade.value = state.settings.unidade; // atualiza mesmo se o campo estiver com o cursor
    }
    if (!state.settings.responsavel && parsed.configuracoes.responsavel) {
      state.settings.responsavel = parsed.configuracoes.responsavel;
      el.mResponsavel.value = state.settings.responsavel;
    }
    persistSettings();
    showHomeErrors(missingHomeFields(), { focus: false });
  }

  if (!targets.includes(state.catId)) switchTab(targets[0]);
  else renderAll();
  toast(`Importado: ${plural(count, 'linha', 'linhas')} em ${names}${parsed.ignorados ? ` (${parsed.ignorados} ignorada(s) por estarem incompletas)` : ''}.`, { ms: 6000 });
}

/* ---------- Menus ---------- */

const VIEWS = ['inicio', ...CATEGORIES.map((c) => c.id)];
const viewFromHash = () => {
  const h = decodeURIComponent(location.hash.slice(1));
  return VIEWS.includes(h) ? h : 'inicio';
};

/** Mostra o menu inicial ou um dos 4 menus. */
function setView(view) {
  if (view !== 'inicio' && missingHomeFields().length) view = 'inicio';
  const home = view === 'inicio';
  if (!home && view !== state.catId) {
    saveFormState();
    state.catId = view;
    try {
      localStorage.setItem('romaneio.v1.tab', view);
    } catch {
      /* ignora */
    }
    restoreFormState();
  }
  state.view = view;
  el.home.hidden = !home;
  el.menuView.hidden = home;
  el.actionBar.hidden = home;
  document.body.classList.toggle('view-home', home);
  renderAll();
  window.scrollTo(0, 0);
}

/** Vai para uma tela e registra no histórico (o "voltar" do celular volta ao início). */
function navigate(view) {
  if (view !== 'inicio') {
    const missing = missingHomeFields();
    if (missing.length) {
      if (state.view !== 'inicio') navigate('inicio');
      showHomeErrors(missing);
      return;
    }
  }
  if (viewFromHash() === view && location.hash) setView(view);
  else location.hash = view;
}

// compatibilidade: código que troca de menu diretamente
const switchTab = (id) => navigate(id);

/* ---------- Eventos ---------- */

function bindEvents() {
  el.tabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) navigate(btn.dataset.tab);
  });
  el.tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = VIEWS.indexOf(state.view);
    const next = VIEWS[(i + (e.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length];
    navigate(next);
    requestAnimationFrame(() => el.tabs.querySelector(`[data-tab="${next}"]`)?.focus());
  });
  window.addEventListener('hashchange', () => setView(viewFromHash()));

  // menu inicial
  el.menuGrid.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-go]');
    if (tile) navigate(tile.dataset.go);
  });
  $('#homeForm').addEventListener('submit', (e) => e.preventDefault());
  $('#homeForm').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const order = [el.mUnidade, el.mResponsavel, el.mNumero];
    const i = order.indexOf(e.target);
    if (i >= 0 && i < order.length - 1) order[i + 1].focus();
    else e.target.blur();
  });
  $('#btnNewOrder').addEventListener('click', startNewOrder);

  // dados do pedido
  const homeField = (input, key) => {
    input.addEventListener('input', () => {
      state.settings[key] = input.value.trim();
      persistSettings();
      renderMeta();
      if (el.homeError.textContent) showHomeErrors(missingHomeFields().filter((m) => m.input !== input), { focus: false });
      else input.removeAttribute('aria-invalid');
    });
  };
  homeField(el.mUnidade, 'unidade');
  homeField(el.mResponsavel, 'responsavel');
  homeField(el.mNumero, 'numero');
  el.mDataHora.addEventListener('change', () => {
    const v = el.mDataHora.value;
    state.settings.dataHora = v ? new Date(v).toISOString() : null;
    persistSettings();
    renderMeta();
  });
  el.mDataNow.addEventListener('click', () => {
    state.settings.dataHora = null;
    persistSettings();
    renderMeta();
  });
  el.mObs.addEventListener('input', () => {
    draft().observacao = el.mObs.value;
    persistDraft();
  });
  setInterval(refreshDateField, 30_000);

  // formulário
  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm();
  });
  const order = [el.fProduto, el.fTipo, el.fVariacao, el.fQtd];
  el.form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      submitForm();
      return;
    }
    const i = order.indexOf(e.target);
    if (i >= 0 && i < order.length - 1) {
      e.preventDefault();
      order[i + 1].focus();
    }
  });
  for (const input of [el.fProduto, el.fTipo, el.fVariacao, el.fQtd]) {
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      updateAddPreview();
      if (input === el.fTipo || input === el.fVariacao) renderChips();
    });
  }
  el.fTipo.addEventListener('blur', () => {
    if (!cat().deviceModels) return;
    const parts = splitList(el.fTipo.value).map((p) => normalizePart('tipo', p));
    if (parts.length) el.fTipo.value = parts.join(', ');
    renderChips();
    updateAddPreview();
  });
  el.fVariacao.addEventListener('blur', () => {
    const parts = splitList(el.fVariacao.value).map((p) => normalizePart('variacao', p));
    if (parts.length) el.fVariacao.value = parts.join(', ');
    renderChips();
  });
  el.fProduto.addEventListener('input', () => {
    autoPhoto();
    updateCatalogPressed();
  });
  el.fProduto.addEventListener('blur', () => {
    const v = clean(el.fProduto.value);
    if (v) el.fProduto.value = store.canonicalFor(cat(), 'produto', v, draft().items);
    autoPhoto();
    updateCatalogPressed();
  });
  el.fQtd.addEventListener('focus', () => el.fQtd.select());

  el.form.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const q = parseQty(el.fQtd.value);
      el.fQtd.value = Math.min(9999, Math.max(1, (Number.isNaN(q) ? 1 : q) + Number(step.dataset.step)));
      el.fQtd.removeAttribute('aria-invalid');
      updateAddPreview();
      return;
    }
    if (e.target.closest('[data-newcase]')) {
      startNewCase();
      return;
    }
    const forget = e.target.closest('[data-forget]');
    if (forget) {
      forgetCustom(forget.dataset.forget);
      return;
    }
    const card = e.target.closest('[data-catalog]');
    if (card) {
      el.fProduto.value = card.dataset.catalog;
      el.fProduto.removeAttribute('aria-invalid');
      const suggestion = suggestedPhoto(card.dataset.catalog);
      state.formImageId = suggestion?.id ?? null;
      state.formImageAuto = suggestion?.source ?? null;
      state.photoOptOut = null;
      updateCatalogPressed();
      renderImagePreview();
      ensureThumbs();
      updateAddPreview();
      if (!isTouch) el.fTipo.focus();
      return;
    }
    const chip = e.target.closest('[data-chip]');
    if (chip) {
      const key = chip.dataset.chip;
      const input = fieldInput[key];
      const value = chip.dataset.value;
      const parts = splitList(input.value);
      const norm = (v) => foldKey(key === 'tipo' && cat().deviceModels ? normalizeModel(v) : v);
      const exists = parts.findIndex((p) => norm(p) === norm(value));
      if (exists >= 0) parts.splice(exists, 1);
      else parts.push(value);
      input.value = parts.join(', ');
      renderChips();
      updateAddPreview();
      return;
    }
    const img = e.target.closest('[data-img]');
    if (img) {
      const act = img.dataset.img;
      if (act === 'camera') el.inCamera.click();
      else if (act === 'file') el.inFile.click();
      else if (act === 'paste') pasteFromClipboard();
      else if (act === 'library') openLibrary();
      else if (act === 'remove') {
        state.formImageId = null;
        state.formImageAuto = null;
        state.photoOptOut = foldKey(el.fProduto.value) || null;
        renderImagePreview();
      }
    }
  });
  el.btnCancelEdit.addEventListener('click', () => resetForm({ keepProduct: false }));
  el.fKeep.addEventListener('change', () => {
    state.settings.manterProduto = el.fKeep.checked;
    persistSettings();
  });

  for (const input of [el.inCamera, el.inFile]) {
    input.addEventListener('cancel', () => { state.newCase = false; });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) attachImage(file, file.name);
      input.value = '';
    });
  }

  // colar imagem (Ctrl+V) em qualquer lugar da página
  document.addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    attachImage(file, 'colada');
    toast('Foto colada no item.');
  });

  // arrastar e soltar
  el.imageZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.imageZone.classList.add('drag');
  });
  el.imageZone.addEventListener('dragleave', () => el.imageZone.classList.remove('drag'));
  el.imageZone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.imageZone.classList.remove('drag');
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (file) attachImage(file, file.name);
  });

  // lista
  el.itemList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.dataset.act === 'qty') return;
    const id = btn.dataset.id || btn.closest('[data-id]')?.dataset.id;
    const act = btn.dataset.act;
    if (act === 'edit') startEdit(id);
    else if (act === 'dup') duplicateItem(id);
    else if (act === 'del') removeItem(id);
    else if (act === 'like') addLike(id);
    else if (act === 'inc' || act === 'dec') {
      const item = draft().items.find((i) => i.id === id);
      if (!item) return;
      const next = item.qtd + (act === 'inc' ? 1 : -1);
      if (next < 1) {
        removeItem(id);
        return;
      }
      setQty(id, next);
      const input = btn.parentElement.querySelector('[data-act="qty"]');
      if (input) input.value = Math.min(next, 9999);
    }
  });
  el.itemList.addEventListener('change', (e) => {
    if (e.target.dataset.act === 'qty') setQty(e.target.closest('[data-id]').dataset.id, e.target.value);
  });
  el.itemList.addEventListener('focusin', (e) => {
    if (e.target.dataset.act === 'qty') e.target.select();
  });

  // ferramentas
  $('.list-tools').addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]')?.dataset.tool;
    if (tool === 'export') exportJson();
    else if (tool === 'import') el.inJson.click();
    else if (tool === 'clear') clearOrder();
  });
  el.inJson.addEventListener('change', () => {
    const file = el.inJson.files?.[0];
    if (file) importJson(file);
    el.inJson.value = '';
  });

  el.btnPdf.addEventListener('click', generatePdf);
  el.totals.addEventListener('click', () => $('.list-card').scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

/* ---------- Início ---------- */

function decorateStaticButtons() {
  const label = (sel, icon, text) => {
    const b = $(sel);
    if (b) b.innerHTML = `${icons[icon]}<span>${text}</span>`;
  };
  label('[data-img="camera"]', 'camera', 'Câmera');
  label('[data-img="file"]', 'folder', isTouch ? 'Galeria' : 'Arquivo');
  label('[data-img="paste"]', 'paste', 'Colar');
  label('[data-img="library"]', 'grid', 'Biblioteca');
  label('[data-tool="export"]', 'download', 'Exportar');
  label('[data-tool="import"]', 'upload', 'Importar');
  label('[data-tool="clear"]', 'eraser', 'Limpar pedido');
  label('#btnPdf', 'file', 'Gerar PDF');
  label('#btnNewOrder', 'plus', 'Começar novo pedido');
  $$('.stepper .step[data-step="-1"]').forEach((b) => { b.innerHTML = icons.minus; });
  $$('.stepper .step[data-step="1"]').forEach((b) => { b.innerHTML = icons.plus; });
  document.body.classList.toggle('is-touch', isTouch);
  $('#appFoot').textContent = `Romaneio de Reposição v${APP_VERSION} · os dados ficam só neste navegador`;
}

async function init() {
  decorateStaticButtons();
  el.fKeep.checked = state.settings.manterProduto !== false;
  bindEvents();
  if (!store.onceDone('catalogo-v1')) {
    for (const c of CATEGORIES) {
      if (c.catalog.length && fillMissingPhotos(state.drafts[c.id].items, c)) store.saveDraft(c, state.drafts[c.id]);
    }
    store.markOnce('catalogo-v1');
  }
  setView(viewFromHash());

  if (!(await images.isPersistent())) {
    el.banner.hidden = false;
    el.banner.textContent = 'Este navegador não está guardando as fotos (aba anônima?). Os itens ficam salvos, mas as fotos somem ao fechar a página.';
  }
  if (!store.isStorageOk()) {
    el.banner.hidden = false;
    el.banner.textContent = 'Não foi possível salvar o rascunho neste navegador. Exporte o JSON antes de fechar a página.';
  }

  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  try {
    if ('serviceWorker' in navigator && secure) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch {
    /* páginas embutidas podem bloquear o service worker: o app funciona sem ele */
  }
}

init();
