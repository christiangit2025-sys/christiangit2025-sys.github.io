/**
 * Padronização do que é digitado, para o pedido sair sem variações de escrita
 * ("Ip 18pm", "IP18PM" e "ip 18 pro max" viram todos "IP 18 PM").
 */

/** Remove espaços duplicados e das pontas. */
export const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** "IP 15, IP 16 ;IP 17" -> ["IP 15", "IP 16", "IP 17"] */
export const splitList = (value) =>
  clean(value)
    .split(/\s*[,;]\s*/)
    .map(clean)
    .filter(Boolean);

/** Primeira letra maiúscula, resto como foi digitado. */
export function capFirst(value) {
  const s = clean(value);
  return s ? s[0].toLocaleUpperCase('pt-BR') + s.slice(1) : s;
}

/** Chave de comparação: sem acento, sem espaço, minúscula. */
export function foldKey(value) {
  return clean(value)
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s·.\-_/]+/g, '');
}

const IPHONE_SUFFIX = {
  pm: 'PM', promax: 'PM', max: 'PM', pro: 'PRO', plus: 'PLUS', mini: 'MINI', air: 'AIR', e: 'E',
};

/**
 * Padroniza códigos de aparelho. Retorna o texto limpo quando não reconhece o padrão.
 *   "Ip 18pm" -> "IP 18 PM"   "iphone 16 pro max" -> "IP 16 PM"   "ip16e" -> "IP 16E"
 *   "S26fe" -> "S26 FE"       "s26 ultra" -> "S26 ULTRA"          "A 07" -> "A07"
 */
export function normalizeModel(raw) {
  const s = clean(raw);
  if (!s) return '';

  let m = s.match(/^(?:iphone|ip|i)\s*(\d{1,2})\s*(pro\s*max|promax|pm|pro|plus|max|mini|air|e)?$/i);
  if (m) {
    const suffix = m[2] ? IPHONE_SUFFIX[m[2].toLowerCase().replace(/\s+/g, '')] : '';
    if (suffix === 'E') return `IP ${m[1]}E`;
    return ['IP', m[1], suffix].filter(Boolean).join(' ');
  }

  m = s.match(/^(?:galaxy\s*)?([sam])\s*(\d{1,3})\s*(ultra|plus|\+|fe|edge)?$/i);
  if (m) {
    const suffix = m[3] ? (m[3] === '+' ? 'PLUS' : m[3].toUpperCase()) : '';
    return [`${m[1].toUpperCase()}${m[2]}`, suffix].filter(Boolean).join(' ');
  }

  return s;
}

/**
 * Se o valor já existe (mesma chave) na lista de candidatos, devolve a grafia
 * já usada. Evita "Cerâmica HD" e "ceramica hd" virarem dois grupos.
 */
export function canonical(value, candidates) {
  const key = foldKey(value);
  if (!key) return clean(value);
  const hit = candidates.find((c) => foldKey(c) === key);
  return hit ?? clean(value);
}

/** Chave que identifica uma linha do pedido (para achar duplicadas). */
export const itemKey = (item) =>
  [item.produto, item.tipo, item.variacao].map(foldKey).join('|');

/** Quantidade inteira entre 1 e 9999, ou NaN. */
export function parseQty(value) {
  const n = Number(String(value).replace(',', '.'));
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : NaN;
}

/** Escapa texto para colocar com segurança em innerHTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}
