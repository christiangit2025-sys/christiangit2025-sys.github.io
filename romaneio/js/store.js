/**
 * Persistência no localStorage: configurações, rascunho de cada menu,
 * histórico de nomes digitados e contador de número de pedido.
 * As fotos ficam no IndexedDB (ver images.js), aqui só guardamos o id.
 */
import { CATEGORIES } from './config.js';
import { canonical, foldKey } from './normalize.js';

const NS = 'romaneio.v1';
const HISTORY_LIMIT = 80;

let storageOk = true;

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(`${NS}.${key}`);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(`${NS}.${key}`, JSON.stringify(value));
    storageOk = true;
    return true;
  } catch (err) {
    console.warn('localStorage indisponível ou cheio', err);
    storageOk = false;
    return false;
  }
}

export const isStorageOk = () => storageOk;

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/* ---------- Configurações gerais (valem para os 4 menus) ---------- */

export function loadSettings() {
  const settings = {
    unidade: '',
    responsavel: '',
    numero: '', // nº do pedido: um só para os 4 menus
    dataHora: null, // null = data/hora do momento em que o PDF é gerado
    manterProduto: true,
    ...read('settings', {}),
  };
  if (!settings.numero) {
    settings.numero = nextOrderNumber();
    write('settings', settings);
  }
  return settings;
}

export function saveSettings(settings) {
  return write('settings', settings);
}

/* ---------- Número do pedido ---------- */

const ymd = (d = new Date()) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Ex.: PED-20261219-01 (sequencial por dia). */
export function nextOrderNumber(prefix = 'PED') {
  const counters = read('counters', {});
  const key = `${prefix}-${ymd()}`;
  counters[key] = (counters[key] ?? 0) + 1;
  // guarda só os últimos 60 contadores
  const trimmed = Object.fromEntries(Object.entries(counters).slice(-60));
  write('counters', trimmed);
  return `${key}-${String(counters[key]).padStart(2, '0')}`;
}

/* ---------- Rascunho de cada menu ---------- */

export function newDraft() {
  return {
    observacao: '',
    items: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function sanitizeItem(raw) {
  const qtd = Math.round(Number(raw?.qtd));
  const produto = String(raw?.produto ?? '').trim();
  if (!produto || !Number.isFinite(qtd) || qtd < 1) return null;
  return {
    id: raw.id || uid(),
    produto,
    tipo: String(raw.tipo ?? '').trim(),
    variacao: String(raw.variacao ?? '').trim(),
    qtd: Math.min(qtd, 9999),
    obs: String(raw.obs ?? '').trim(),
    imageId: raw.imageId || null,
    createdAt: raw.createdAt || Date.now(),
  };
}

export function loadDraft(cat) {
  const saved = read(`draft.${cat.id}`, null);
  if (saved && Array.isArray(saved.items)) {
    return {
      ...saved,
      items: saved.items.map(sanitizeItem).filter(Boolean),
    };
  }
  const fresh = newDraft();
  saveDraft(cat, fresh);
  return fresh;
}

export function saveDraft(cat, draft) {
  draft.updatedAt = Date.now();
  return write(`draft.${cat.id}`, draft);
}

export function loadAllDrafts() {
  return Object.fromEntries(CATEGORIES.map((c) => [c.id, loadDraft(c)]));
}

export { sanitizeItem };

/* ---------- Histórico (alimenta as sugestões) ---------- */

export function loadHistory(cat) {
  return { produto: [], tipo: [], variacao: [], ...read(`history.${cat.id}`, {}) };
}

/** Coloca os valores no topo do histórico, sem repetir. */
export function rememberValues(cat, { produto = [], tipo = [], variacao = [] }) {
  const history = loadHistory(cat);
  const push = (list, values) => {
    let next = [...list];
    for (const v of values.filter(Boolean).reverse()) {
      next = [v, ...next.filter((x) => foldKey(x) !== foldKey(v))];
    }
    return next.slice(0, HISTORY_LIMIT);
  };
  history.produto = push(history.produto, produto);
  history.tipo = push(history.tipo, tipo);
  history.variacao = push(history.variacao, variacao);
  write(`history.${cat.id}`, history);
  return history;
}

/** Histórico + sugestões padrão, sem duplicados (histórico primeiro). */
export function suggestionsFor(cat, field, draftItems = []) {
  const history = loadHistory(cat)[field] ?? [];
  const fromDraft = draftItems.map((i) => i[field]).filter(Boolean);
  const all = [...fromDraft, ...history, ...(cat.suggestions[field] ?? [])];
  const seen = new Set();
  return all.filter((v) => {
    const k = foldKey(v);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Grafia já usada para um valor (ver normalize.canonical). */
export function canonicalFor(cat, field, value, draftItems = []) {
  return canonical(value, suggestionsFor(cat, field, draftItems));
}

/* ---------- Última foto usada em cada produto ---------- */
// Assim a foto só precisa ser tirada uma vez: na próxima, ela entra sozinha.
// Formato: { [chave do produto]: { id, nome } } (versões antigas guardavam só o id).

const PHOTO_LIMIT = 300;

const photoMap = (cat) => {
  const raw = read(`photos.${cat.id}`, {});
  return Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? { id: v, nome: '' } : v])
  );
};

export function photoFor(cat, produto) {
  const key = foldKey(produto);
  return key ? photoMap(cat)[key]?.id ?? null : null;
}

export function rememberPhoto(cat, produto, imageId) {
  const key = foldKey(produto);
  if (!key || !imageId) return;
  const map = photoMap(cat);
  delete map[key]; // reinsere no fim (mais recente)
  map[key] = { id: imageId, nome: String(produto).trim() };
  write(`photos.${cat.id}`, Object.fromEntries(Object.entries(map).slice(-PHOTO_LIMIT)));
}

export function forgetPhoto(cat, produto) {
  const map = photoMap(cat);
  const key = foldKey(produto);
  const removed = map[key] ?? null;
  delete map[key];
  write(`photos.${cat.id}`, map);
  return removed;
}

/** Produtos com foto sua (mais recentes primeiro): viram cartões no catálogo. */
export function photoEntries(cat) {
  return Object.values(photoMap(cat)).filter((e) => e.nome && e.id).reverse();
}

/** Todas as fotos lembradas (para a limpeza da biblioteca não apagar). */
export function rememberedPhotoIds() {
  const ids = new Set();
  for (const c of CATEGORIES) for (const e of Object.values(photoMap(c))) if (e.id) ids.add(e.id);
  return ids;
}

/** Marca de "já feito uma vez" (ex.: completar fotos do catálogo nos itens antigos). */
export const onceDone = (name) => Boolean(read(`once.${name}`, false));
export const markOnce = (name) => write(`once.${name}`, true);
