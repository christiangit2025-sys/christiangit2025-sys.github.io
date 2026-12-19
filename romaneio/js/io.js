/**
 * Exportar e importar pedidos/catálogos em JSON.
 *
 * Formato (versão 1):
 * {
 *   "app": "romaneio-reposicao",
 *   "formato": 1,
 *   "exportadoEm": "2026-12-19T13:15:00.000Z",
 *   "configuracoes": { "unidade": "...", "responsavel": "..." },   // só no backup completo
 *   "pedidos": {
 *     "peliculas": { "numero": "PEL-20261219-01", "observacao": "", "items": [
 *       { "produto": "Cerâmica HD", "tipo": "IP 17 PM", "variacao": "", "qtd": 3, "obs": "", "imageId": null }
 *     ] }
 *   },
 *   "imagens": { "img-...": "data:image/jpeg;base64,..." }   // opcional
 * }
 */
import { CATEGORY_BY_ID } from './config.js';
import { getImage, isCatalogId, saveImageFromDataUrl } from './images.js';
import { sanitizeItem, uid } from './store.js';

export const APP_ID = 'romaneio-reposicao';

export async function buildExport({ catIds, drafts, settings, includeImages }) {
  const pedidos = {};
  const imagens = {};
  for (const id of catIds) {
    const draft = drafts[id];
    pedidos[id] = {
      numero: draft.numero,
      observacao: draft.observacao || '',
      items: draft.items.map(({ produto, tipo, variacao, qtd, obs, imageId }) => ({
        produto,
        tipo,
        variacao,
        qtd,
        obs,
        imageId: includeImages ? imageId : null,
      })),
    };
    if (includeImages) {
      for (const item of draft.items) {
        // as fotos do catálogo já vêm com o app: só o id vai no arquivo
        if (item.imageId && !isCatalogId(item.imageId) && !imagens[item.imageId]) {
          const rec = await getImage(item.imageId);
          if (rec) imagens[item.imageId] = rec.dataUrl;
        }
      }
    }
  }
  const out = { app: APP_ID, formato: 1, exportadoEm: new Date().toISOString() };
  if (catIds.length > 1) {
    out.configuracoes = { unidade: settings.unidade || '', responsavel: settings.responsavel || '' };
  }
  out.pedidos = pedidos;
  if (includeImages && Object.keys(imagens).length) out.imagens = imagens;
  return out;
}

/**
 * Lê e valida o JSON. Aceita também uma lista simples de itens
 * ([{produto, tipo, variacao, qtd}]) para importar no menu aberto.
 * @returns {{ pedidos: Record<string, {numero?: string, observacao: string, items: object[]}>, imagens: object, configuracoes: object|null, ignorados: number }}
 */
export function parseImport(text, fallbackCatId) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Arquivo inválido: não é um JSON.');
  }

  let pedidosRaw;
  if (Array.isArray(data)) pedidosRaw = { [fallbackCatId]: { items: data } };
  else if (data && typeof data === 'object' && data.pedidos) pedidosRaw = data.pedidos;
  else if (data && Array.isArray(data.items)) pedidosRaw = { [data.categoria || fallbackCatId]: data };
  else throw new Error('Esse JSON não tem pedidos deste app.');

  const pedidos = {};
  let ignorados = 0;
  for (const [catId, pedido] of Object.entries(pedidosRaw)) {
    if (!CATEGORY_BY_ID[catId]) {
      ignorados += Array.isArray(pedido?.items) ? pedido.items.length : 0;
      continue;
    }
    const items = [];
    for (const raw of Array.isArray(pedido?.items) ? pedido.items : []) {
      const item = sanitizeItem({ ...raw, id: uid() });
      if (item) items.push(item);
      else ignorados += 1;
    }
    if (!items.length) continue; // menu vazio no arquivo: não apaga o rascunho atual
    pedidos[catId] = {
      numero: typeof pedido.numero === 'string' ? pedido.numero : undefined,
      observacao: typeof pedido.observacao === 'string' ? pedido.observacao : '',
      items,
    };
  }
  if (!Object.keys(pedidos).length) throw new Error('Nenhum item válido encontrado no arquivo.');

  return {
    pedidos,
    imagens: data && typeof data.imagens === 'object' && !Array.isArray(data.imagens) ? data.imagens : {},
    configuracoes: data?.configuracoes ?? null,
    ignorados,
  };
}

/** Salva as fotos do arquivo e remove referências a fotos que não existem. */
export async function restoreImages(parsed) {
  const saved = new Set();
  for (const [id, dataUrl] of Object.entries(parsed.imagens)) {
    try {
      if (await saveImageFromDataUrl(id, dataUrl)) saved.add(id);
    } catch {
      /* foto corrompida: ignora */
    }
  }
  for (const pedido of Object.values(parsed.pedidos)) {
    for (const item of pedido.items) {
      if (item.imageId && !saved.has(item.imageId) && !(await getImage(item.imageId))) item.imageId = null;
    }
  }
  return saved.size;
}
