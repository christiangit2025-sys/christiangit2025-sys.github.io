/**
 * Fotos dos itens: compressão no navegador + armazenamento no IndexedDB.
 * O localStorage tem ~5 MB; com fotos ele lotaria rápido, por isso o IndexedDB.
 * Se o IndexedDB não estiver disponível (aba anônima antiga, por exemplo),
 * as fotos ficam só na memória até fechar a página.
 */
import { uid } from './store.js';

const DB_NAME = 'romaneio-reposicao';
const STORE = 'images';
const LIBRARY_LIMIT = 80; // fotos guardadas na biblioteca (as mais antigas sem uso são apagadas)

const memory = new Map(); // fallback e cache: id -> registro
let dbPromise = null;
let dbFailed = false;

function openDb() {
  if (dbFailed || !('indexedDB' in globalThis)) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, 1);
      } catch {
        dbFailed = true;
        resolve(null);
        return;
      }
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbFailed = true;
        resolve(null);
      };
    });
  }
  return dbPromise;
}

async function run(mode, action) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const isPersistent = async () => Boolean(await openDb());

export async function putImage(record) {
  memory.set(record.id, record);
  try {
    await run('readwrite', (s) => s.put(record));
  } catch (err) {
    console.warn('Não foi possível salvar a foto no IndexedDB', err);
  }
  return record;
}

/* ---------- Catálogo (fotos que vêm junto com o app) ---------- */

const catalogUrls = new Map(); // id -> caminho do arquivo
const catalogLoading = new Map(); // id -> Promise, para não baixar a mesma foto duas vezes

export const isCatalogId = (id) => typeof id === 'string' && id.startsWith('cat-');

/** entries: [{ id, url }] */
export function registerCatalog(entries) {
  for (const { id, url } of entries) catalogUrls.set(id, url);
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function loadCatalogImage(id) {
  const url = catalogUrls.get(id);
  if (!url) return null;
  if (!catalogLoading.has(id)) {
    catalogLoading.set(id, (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const dataUrl = await blobToDataUrl(await res.blob());
        const img = await loadDataUrl(dataUrl);
        // guarda no IndexedDB: depois disso a foto abre mesmo sem internet
        return putImage({ id, dataUrl, w: img.naturalWidth, h: img.naturalHeight, name: 'catálogo', createdAt: 0 });
      } catch {
        return null;
      } finally {
        catalogLoading.delete(id);
      }
    })());
  }
  return catalogLoading.get(id);
}

export async function getImage(id) {
  if (!id) return null;
  if (memory.has(id)) return memory.get(id);
  try {
    const rec = await run('readonly', (s) => s.get(id));
    if (rec) {
      memory.set(id, rec);
      return rec;
    }
  } catch {
    /* segue para o catálogo */
  }
  return isCatalogId(id) ? loadCatalogImage(id) : null;
}

export async function listImages(limit = 48) {
  let all = [];
  try {
    all = (await run('readonly', (s) => s.getAll())) ?? [];
  } catch {
    all = [];
  }
  const byId = new Map(all.map((r) => [r.id, r]));
  for (const r of memory.values()) byId.set(r.id, r);
  return [...byId.values()]
    .filter((r) => !isCatalogId(r.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

async function deleteImage(id) {
  memory.delete(id);
  try {
    await run('readwrite', (s) => s.delete(id));
  } catch {
    /* ignora */
  }
}

/** Apaga as fotos mais antigas que não estão em nenhum rascunho. */
export async function pruneLibrary(referencedIds) {
  const all = await listImages(10_000);
  if (all.length <= LIBRARY_LIMIT) return;
  const removable = all
    .filter((r) => !referencedIds.has(r.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  const excess = all.length - LIBRARY_LIMIT;
  for (const r of removable.slice(0, excess)) await deleteImage(r.id);
}

/* ---------- Leitura e compressão ---------- */

const isHeic = (file) =>
  /hei[cf]/i.test(file?.type ?? '') || /\.hei[cf]$/i.test(file?.name ?? '');

function loadWithImgTag(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

function loadDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = dataUrl;
  });
}

async function decode(blob) {
  if ('createImageBitmap' in globalThis) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      /* tenta pelo <img> */
    }
  }
  return loadWithImgTag(blob);
}

/**
 * Redimensiona em etapas (metade por vez) para a miniatura sair nítida,
 * com fundo branco (JPEG não tem transparência).
 */
function drawScaled(source, srcW, srcH, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  let current = source;
  let w = srcW;
  let h = srcH;
  while (w / 2 > targetW && h / 2 > targetH) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    const step = document.createElement('canvas');
    step.width = w;
    step.height = h;
    const sctx = step.getContext('2d');
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(current, 0, 0, w, h);
    current = step;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, targetW, targetH);
  return canvas;
}

/** Arquivo/Blob de imagem -> registro salvo { id, dataUrl, w, h, createdAt }. */
export async function saveImageFromBlob(blob, { name = '' } = {}) {
  if (!blob || !(blob.type?.startsWith('image/') || isHeic(blob) || blob.type === '')) {
    throw new Error('Esse arquivo não é uma imagem.');
  }
  let bitmap;
  try {
    bitmap = await decode(blob);
  } catch {
    if (isHeic(blob)) {
      throw new Error(
        'Foto em HEIC não abre neste navegador. No iPhone: Ajustes > Câmera > Formatos > "Mais compatível", ou mande um print da foto.'
      );
    }
    throw new Error('Não consegui abrir essa imagem. Tente JPG ou PNG.');
  }
  const w = bitmap.width;
  const h = bitmap.height;
  const canvas = drawScaled(bitmap, w, h, 900);
  bitmap.close?.();
  const record = {
    id: `img-${uid()}`,
    dataUrl: canvas.toDataURL('image/jpeg', 0.82),
    w: canvas.width,
    h: canvas.height,
    name: name || blob.name || '',
    createdAt: Date.now(),
  };
  return putImage(record);
}

/** Salva uma imagem que veio de um JSON importado (data URL). */
export async function saveImageFromDataUrl(id, dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
  const img = await loadDataUrl(dataUrl);
  return putImage({
    id,
    dataUrl,
    w: img.naturalWidth,
    h: img.naturalHeight,
    name: '',
    createdAt: Date.now(),
  });
}

const pdfCache = new Map();

/**
 * Versão menor (400 px, JPEG) para o PDF: miniatura nítida sem deixar o
 * arquivo pesado. Uma foto usada em várias linhas entra no PDF uma vez só.
 */
export async function imageForPdf(id) {
  if (pdfCache.has(id)) return pdfCache.get(id);
  const rec = await getImage(id);
  if (!rec) return null;
  const img = await loadDataUrl(rec.dataUrl);
  const canvas = drawScaled(img, img.naturalWidth, img.naturalHeight, 400);
  const out = { data: canvas.toDataURL('image/jpeg', 0.86), w: canvas.width, h: canvas.height };
  pdfCache.set(id, out);
  return out;
}
