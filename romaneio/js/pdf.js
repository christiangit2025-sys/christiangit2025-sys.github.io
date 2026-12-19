/**
 * Gera o romaneio em PDF (A4 retrato) no próprio navegador com jsPDF.
 *
 * Layout (baseado no modelo "Pedido Shopping Ibirapuera"):
 *   título centralizado > categoria > caixas com Nº / data / responsável / totais
 *   > tabela agrupada por produto (foto e nome mesclados no grupo)
 *   > total do pedido e linhas de assinatura.
 * Um grupo que cabe numa página nunca é partido; se o grupo for maior que uma
 * página, ele continua na próxima com o nome repetido e "(continuação)".
 */
import { imageForPdf } from './images.js';
import { foldKey } from './normalize.js';

const PAGE_W = 210;
const PAGE_H = 297;
const M = 12; // margem lateral
const CONTENT_W = PAGE_W - 2 * M; // 186 mm
const LIMIT_Y = PAGE_H - 14; // fim da área útil (acima do rodapé)
const TH = 7.5; // altura do cabeçalho da tabela
const PAD = 2.2; // respiro interno das células
const ROW_MIN = 9.5; // linha só com texto (dá para marcar a conferência a caneta)
const ROW_IMG = 22; // linha com foto própria
const SHARED_IMG_MIN = 23; // altura mínima de um grupo com foto mesclada
const SUMMARY_H = 27; // total + assinaturas
const SUMMARY_GAP = 4;

const COLOR = {
  ink: [17, 24, 39],
  text: [55, 65, 81],
  muted: [107, 114, 128],
  line: [209, 213, 219],
  soft: [229, 231, 235],
  strong: [120, 127, 138],
  headFill: [238, 240, 243],
  totalFill: [243, 244, 246],
  noteFill: [255, 251, 235],
  noteLine: [252, 211, 77],
};

const PT_TO_MM = 0.3528;
const lineH = (pt) => pt * PT_TO_MM * 1.22;

/* ---------- jsPDF sob demanda (não pesa no carregamento do app) ---------- */

let jsPdfPromise = null;
function loadJsPDF() {
  if (globalThis.jspdf?.jsPDF) return Promise.resolve(globalThis.jspdf.jsPDF);
  if (!jsPdfPromise) {
    jsPdfPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('../vendor/jspdf.umd.min.js', import.meta.url).href;
      script.onload = () => resolve(globalThis.jspdf.jsPDF);
      script.onerror = () => {
        jsPdfPromise = null;
        reject(new Error('Não foi possível carregar o gerador de PDF. Verifique a conexão e tente de novo.'));
      };
      document.head.append(script);
    });
  }
  return jsPdfPromise;
}

/* ---------- Utilidades ---------- */

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};

const pad2 = (n) => String(n).padStart(2, '0');
export const formatDateTime = (d) =>
  `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const pdfFileName = (cat, date) => `romaneio-${cat.id}-${isoDate(date)}.pdf`;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Agrupa itens pelo produto, na ordem em que apareceram. */
export function groupItems(items) {
  const groups = new Map();
  for (const item of items) {
    const key = foldKey(item.produto);
    if (!groups.has(key)) groups.set(key, { produto: item.produto, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

function setFont(doc, style, size, color = COLOR.ink) {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

function wrap(doc, text, style, size, width) {
  setFont(doc, style, size);
  return doc.splitTextToSize(String(text), width);
}

/** Corta o texto com reticências para caber numa largura. */
function fit(doc, text, width) {
  let s = String(text);
  if (doc.getTextWidth(s) <= width) return s;
  while (s.length > 1 && doc.getTextWidth(`${s}...`) > width) s = s.slice(0, -1);
  return `${s.trimEnd()}...`;
}

/* ---------- Colunas ---------- */

function columns(withImages) {
  const defs = withImages
    ? [
        ['n', 'Nº', 8, 'center'],
        ['img', 'FOTO', 24, 'center'],
        ['produto', 'PRODUTO', 44, 'left'],
        ['spec', 'TIPO / ESPECIFICAÇÃO', 54, 'left'],
        ['qtd', 'QTD', 16, 'center'],
        ['conf', 'CONF.', 14, 'center'],
        ['obs', 'OBS.', 26, 'left'],
      ]
    : [
        ['n', 'Nº', 8, 'center'],
        ['produto', 'PRODUTO', 58, 'left'],
        ['spec', 'TIPO / ESPECIFICAÇÃO', 65, 'left'],
        ['qtd', 'QTD', 16, 'center'],
        ['conf', 'CONF.', 14, 'center'],
        ['obs', 'OBS.', 25, 'left'],
      ];
  let x = M;
  const cols = {};
  const list = defs.map(([key, label, w, align]) => {
    const col = { key, label, w, align, x };
    cols[key] = col;
    x += w;
    return col;
  });
  return { list, ...cols };
}

/* ---------- Medidas ---------- */

function specBlock(doc, item, width) {
  const w = width - 2 * PAD;
  const main = item.tipo || item.variacao;
  const second = item.tipo ? item.variacao : '';
  const mainLines = main ? wrap(doc, main, 'bold', 10, w) : ['-'];
  const secondLines = second ? wrap(doc, second, 'normal', 8.5, w) : [];
  const h = mainLines.length * lineH(10) + secondLines.length * lineH(8.5);
  return { mainLines, secondLines, h, empty: !main };
}

function produtoBlock(doc, produto, width, { subtotal, cont }) {
  const w = width - 2 * PAD;
  const nameLines = wrap(doc, produto, 'bold', 9.5, w);
  const extra = [];
  if (subtotal) extra.push(subtotal);
  if (cont) extra.push('(continuação)');
  const h = nameLines.length * lineH(9.5) + extra.length * lineH(7.5) + (extra.length ? 0.6 : 0);
  return { nameLines, extra, h };
}

function rowHeight(doc, item, cols, ownImage) {
  const spec = specBlock(doc, item, cols.spec.w);
  const obsLines = item.obs ? wrap(doc, item.obs, 'normal', 8, cols.obs.w - 2 * PAD) : [];
  const textH = Math.max(spec.h, obsLines.length * lineH(8)) + 2 * PAD;
  return Math.max(ownImage ? ROW_IMG : ROW_MIN, textH);
}

/* ---------- Desenho ---------- */

function drawFirstHeader(doc, ctx, draw = true) {
  let y = 13;
  if (draw) {
    setFont(doc, 'bold', 17);
    doc.text(ctx.title, PAGE_W / 2, y, { align: 'center', baseline: 'top' });
  }
  y += 8.6;
  if (draw) {
    setFont(doc, 'bold', 12, COLOR.ink);
    doc.text(ctx.cat.pdfTitle, PAGE_W / 2, y, { align: 'center', baseline: 'top', charSpace: 0.4 });
  }
  y += 6.2;
  if (draw) {
    doc.setFillColor(...ctx.accent);
    doc.rect(PAGE_W / 2 - 12, y, 24, 0.9, 'F');
  }
  y += 4.4;

  const boxes = [
    ['Nº DO PEDIDO', ctx.numero],
    ['DATA / HORA', ctx.dateStr],
    ['RESPONSÁVEL', ctx.responsavel || '-'],
    ['ITENS / UNIDADES', `${plural(ctx.totals.linhas, 'item', 'itens')} · ${ctx.totals.unidades} un.`],
  ];
  const gap = 3;
  const bw = (CONTENT_W - gap * (boxes.length - 1)) / boxes.length;
  const bh = 13;
  if (draw) {
    boxes.forEach(([label, value], i) => {
      const x = M + i * (bw + gap);
      doc.setDrawColor(...COLOR.line);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, y, bw, bh, 1.2, 1.2, 'S');
      setFont(doc, 'bold', 6.5, COLOR.muted);
      doc.text(label, x + 2.6, y + 2.3, { baseline: 'top', charSpace: 0.2 });
      setFont(doc, 'bold', 10, COLOR.ink);
      doc.text(fit(doc, value, bw - 5.2), x + 2.6, y + 6.6, { baseline: 'top' });
    });
  }
  y += bh + 4;

  if (ctx.observacao) {
    const lines = wrap(doc, `Observações: ${ctx.observacao}`, 'normal', 8.5, CONTENT_W - 6);
    const h = lines.length * lineH(8.5) + 4.4;
    if (draw) {
      doc.setFillColor(...COLOR.noteFill);
      doc.setDrawColor(...COLOR.noteLine);
      doc.setLineWidth(0.3);
      doc.roundedRect(M, y, CONTENT_W, h, 1.2, 1.2, 'FD');
      setFont(doc, 'normal', 8.5, COLOR.ink);
      doc.text(lines, M + 3, y + 2.2, { baseline: 'top', lineHeightFactor: 1.22 });
    }
    y += h + 4;
  }
  return y;
}

function drawContHeader(doc, ctx, draw = true) {
  const y = 11;
  if (draw) {
    doc.setFillColor(...ctx.accent);
    doc.rect(M, y, 1.1, 4.4, 'F');
    setFont(doc, 'bold', 9.5, COLOR.ink);
    doc.text(fit(doc, `${ctx.title} · ${ctx.cat.pdfTitle}`, 120), M + 3, y + 0.4, { baseline: 'top' });
    setFont(doc, 'normal', 8.5, COLOR.muted);
    doc.text(`Nº ${ctx.numero} · continuação`, PAGE_W - M, y + 0.6, { align: 'right', baseline: 'top' });
    doc.setDrawColor(...COLOR.line);
    doc.setLineWidth(0.25);
    doc.line(M, y + 6.6, PAGE_W - M, y + 6.6);
  }
  return y + 10;
}

function drawTableHead(doc, cols, y) {
  doc.setFillColor(...COLOR.headFill);
  doc.rect(M, y, CONTENT_W, TH, 'F');
  setFont(doc, 'bold', 7, COLOR.text);
  for (const c of cols.list) {
    const tx = c.align === 'center' ? c.x + c.w / 2 : c.x + PAD;
    doc.text(c.label, tx, y + TH / 2, { align: c.align, baseline: 'middle', charSpace: 0.15 });
  }
  doc.setDrawColor(...COLOR.strong);
  doc.setLineWidth(0.35);
  doc.line(M, y, PAGE_W - M, y);
  doc.line(M, y + TH, PAGE_W - M, y + TH);
}

function drawImageFit(doc, img, alias, x, y, w, h) {
  const ratio = Math.min(w / img.w, h / img.h);
  const iw = img.w * ratio;
  const ih = img.h * ratio;
  doc.addImage(img.data, 'JPEG', x + (w - iw) / 2, y + (h - ih) / 2, iw, ih, alias, 'NONE');
}

function drawCheckbox(doc, cx, cy) {
  doc.setDrawColor(...COLOR.text);
  doc.setLineWidth(0.3);
  doc.roundedRect(cx - 2.4, cy - 2.4, 4.8, 4.8, 0.6, 0.6, 'S');
}

function drawSegment(doc, cols, imgs, block) {
  const { plan, rows, y, h, cont } = block;
  const right = PAGE_W - M;

  // células por linha
  let ry = y;
  rows.forEach((r, k) => {
    const it = r.it;
    const mid = ry + r.h / 2;

    setFont(doc, 'normal', 8, COLOR.muted);
    doc.text(String(r.n), cols.n.x + cols.n.w / 2, mid, { align: 'center', baseline: 'middle' });

    const spec = specBlock(doc, it, cols.spec.w);
    let ty = mid - spec.h / 2;
    setFont(doc, 'bold', 10, spec.empty ? COLOR.muted : COLOR.ink);
    doc.text(spec.mainLines, cols.spec.x + PAD, ty, { baseline: 'top', lineHeightFactor: 1.22 });
    ty += spec.mainLines.length * lineH(10);
    if (spec.secondLines.length) {
      setFont(doc, 'normal', 8.5, COLOR.text);
      doc.text(spec.secondLines, cols.spec.x + PAD, ty, { baseline: 'top', lineHeightFactor: 1.22 });
    }

    setFont(doc, 'bold', 13, COLOR.ink);
    doc.text(String(it.qtd), cols.qtd.x + cols.qtd.w / 2, mid, { align: 'center', baseline: 'middle' });

    drawCheckbox(doc, cols.conf.x + cols.conf.w / 2, mid);

    if (it.obs) {
      const lines = wrap(doc, it.obs, 'normal', 8, cols.obs.w - 2 * PAD);
      setFont(doc, 'normal', 8, COLOR.text);
      doc.text(lines, cols.obs.x + PAD, mid - (lines.length * lineH(8)) / 2, {
        baseline: 'top',
        lineHeightFactor: 1.22,
      });
    }

    if (plan.mode === 'row' && cols.img && it.imageId && imgs.has(it.imageId)) {
      drawImageFit(doc, imgs.get(it.imageId), it.imageId, cols.img.x + 1.5, ry + 1.5, cols.img.w - 3, r.h - 3);
    }

    if (k < rows.length - 1) {
      doc.setDrawColor(...COLOR.line);
      doc.setLineWidth(0.2);
      doc.line(cols.n.x, ry + r.h, cols.n.x + cols.n.w, ry + r.h);
      if (plan.mode === 'row' && cols.img) doc.line(cols.img.x, ry + r.h, cols.img.x + cols.img.w, ry + r.h);
      doc.line(cols.spec.x, ry + r.h, right, ry + r.h);
    }
    ry += r.h;
  });

  // células mescladas do grupo: produto (+ foto compartilhada)
  const pb = produtoBlock(doc, plan.produto, cols.produto.w, { subtotal: plan.subtotal, cont });
  let py = y + PAD + 0.4;
  setFont(doc, 'bold', 9.5, COLOR.ink);
  doc.text(pb.nameLines, cols.produto.x + PAD, py, { baseline: 'top', lineHeightFactor: 1.22 });
  py += pb.nameLines.length * lineH(9.5) + 0.6;
  if (pb.extra.length) {
    setFont(doc, 'normal', 7.5, COLOR.muted);
    doc.text(pb.extra, cols.produto.x + PAD, py, { baseline: 'top', lineHeightFactor: 1.22 });
  }

  if (plan.mode === 'shared' && cols.img) {
    const boxH = Math.min(h - 3, 26);
    drawImageFit(doc, imgs.get(plan.shared), plan.shared, cols.img.x + 1.5, y + (h - boxH) / 2, cols.img.w - 3, boxH);
  }

  // grades verticais e borda
  doc.setDrawColor(...COLOR.soft);
  doc.setLineWidth(0.2);
  for (const c of cols.list.slice(1)) doc.line(c.x, y, c.x, y + h);
  doc.setDrawColor(...COLOR.strong);
  doc.setLineWidth(0.3);
  doc.line(M, y, M, y + h);
  doc.line(right, y, right, y + h);
  doc.setLineWidth(0.35);
  doc.line(M, y + h, right, y + h);
}

function drawSummary(doc, ctx, y) {
  const right = PAGE_W - M;
  doc.setFillColor(...COLOR.totalFill);
  doc.setDrawColor(...COLOR.strong);
  doc.setLineWidth(0.3);
  doc.roundedRect(M, y, CONTENT_W, 9, 1.2, 1.2, 'FD');
  setFont(doc, 'bold', 8, COLOR.text);
  doc.text('TOTAL DO PEDIDO', M + 3, y + 4.5, { baseline: 'middle', charSpace: 0.3 });
  setFont(doc, 'bold', 11.5, COLOR.ink);
  doc.text(
    `${plural(ctx.totals.linhas, 'item', 'itens')} · ${plural(ctx.totals.unidades, 'unidade', 'unidades')}`,
    right - 3,
    y + 4.5,
    { align: 'right', baseline: 'middle' }
  );

  const sy = y + 21;
  const gap = 8;
  const sw = (CONTENT_W - 2 * gap) / 3;
  const labels = ['Solicitado por', 'Separado por', 'Conferido por / data'];
  labels.forEach((label, i) => {
    const x = M + i * (sw + gap);
    if (i === 0 && ctx.responsavel) {
      setFont(doc, 'normal', 9, COLOR.ink);
      doc.text(fit(doc, ctx.responsavel, sw), x, sy - 1.4);
    }
    doc.setDrawColor(...COLOR.strong);
    doc.setLineWidth(0.3);
    doc.line(x, sy, x + sw, sy);
    setFont(doc, 'normal', 7.5, COLOR.muted);
    doc.text(label, x, sy + 1.6, { baseline: 'top' });
  });
}

function drawFooter(doc, ctx, page, total) {
  doc.setDrawColor(...COLOR.soft);
  doc.setLineWidth(0.2);
  doc.line(M, PAGE_H - 10.5, PAGE_W - M, PAGE_H - 10.5);
  setFont(doc, 'normal', 7, COLOR.muted);
  doc.text(`Romaneio ${ctx.numero} · ${ctx.cat.label} · gerado em ${ctx.dateStr}`, M, PAGE_H - 7);
  doc.text(`Página ${page} de ${total}`, PAGE_W - M, PAGE_H - 7, { align: 'right' });
}

/* ---------- Montagem ---------- */

/**
 * @returns {Promise<{blob: Blob, filename: string, pages: number, totals: object, sizeKb: number}>}
 */
export async function buildRomaneio({ cat, draft, settings, now = new Date() }) {
  const items = draft.items;
  if (!items.length) throw new Error('O pedido está vazio.');

  const JsPDF = await loadJsPDF();
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

  // fotos (versão reduzida para o PDF)
  const imgs = new Map();
  for (const id of new Set(items.map((i) => i.imageId).filter(Boolean))) {
    try {
      const img = await imageForPdf(id);
      if (img) imgs.set(id, img);
    } catch (err) {
      console.warn('Foto ignorada no PDF', id, err);
    }
  }

  const date = draft.dataHora ? new Date(draft.dataHora) : now;
  const unidade = (settings.unidade || '').trim();
  const ctx = {
    cat,
    accent: hexToRgb(cat.color),
    title: unidade ? `Pedido ${unidade}` : 'Pedido de reposição',
    numero: draft.numero || '-',
    dateStr: formatDateTime(date),
    responsavel: (settings.responsavel || '').trim(),
    observacao: (draft.observacao || '').trim(),
    totals: { linhas: items.length, unidades: items.reduce((s, i) => s + i.qtd, 0) },
  };

  const cols = columns(imgs.size > 0);

  // plano de cada grupo
  const plans = groupItems(items).map((g) => {
    const ids = new Set(g.items.map((i) => i.imageId).filter((id) => id && imgs.has(id)));
    const mode = !cols.img || ids.size === 0 ? 'none' : ids.size === 1 ? 'shared' : 'row';
    const unidades = g.items.reduce((s, i) => s + i.qtd, 0);
    return {
      produto: g.produto,
      mode,
      shared: mode === 'shared' ? [...ids][0] : null,
      subtotal: g.items.length > 1 ? `${plural(g.items.length, 'item', 'itens')} · ${unidades} un.` : '',
      rows: g.items.map((it) => ({
        it,
        h: rowHeight(doc, it, cols, mode === 'row' && Boolean(it.imageId) && imgs.has(it.imageId)),
      })),
    };
  });

  const segMin = (plan, cont) => {
    const pb = produtoBlock(doc, plan.produto, cols.produto.w, { subtotal: plan.subtotal, cont });
    return Math.max(pb.h + 2 * PAD + 0.8, plan.mode === 'shared' ? SHARED_IMG_MIN : 0);
  };

  // paginação
  const firstTop = drawFirstHeader(doc, ctx, false);
  const contTop = drawContHeader(doc, ctx, false);
  const freshCapacity = LIMIT_Y - contTop - TH;

  /** Distribui os grupos nas páginas. breakBefore: índice do grupo que deve abrir página nova. */
  const paginate = (breakBefore = -1) => {
    const pages = [];
    let page;
    let y;
    const newPage = (withTable = true) => {
      page = { kind: pages.length ? 'cont' : 'first', blocks: [], hasRows: false };
      pages.push(page);
      y = page.kind === 'first' ? firstTop : contTop;
      if (withTable) {
        page.blocks.push({ type: 'thead', y });
        y += TH;
      }
    };
    newPage();

    let n = 0;
    plans.forEach((plan, gi) => {
      const need = Math.max(plan.rows.reduce((s, r) => s + r.h, 0), segMin(plan, false));
      if (page.hasRows && (gi === breakBefore || (need > LIMIT_Y - y && need <= freshCapacity))) newPage();

      let i = 0;
      let cont = false;
      while (i < plan.rows.length) {
        const min = segMin(plan, cont);
        if (page.hasRows && LIMIT_Y - y < Math.max(min, plan.rows[i].h)) newPage();
        const segRows = [];
        let segH = 0;
        while (i < plan.rows.length && (y + segH + plan.rows[i].h <= LIMIT_Y || !segRows.length)) {
          segRows.push({ ...plan.rows[i], n: ++n });
          segH += plan.rows[i].h;
          i += 1;
        }
        const h = Math.max(segH, min);
        segRows[segRows.length - 1].h += h - segH;
        page.blocks.push({ type: 'seg', plan, rows: segRows, y, h, cont, gi });
        page.hasRows = true;
        y += h;
        cont = true;
        if (i < plan.rows.length) newPage();
      }
    });

    const fits = LIMIT_Y - y >= SUMMARY_H + SUMMARY_GAP;
    if (!fits) newPage(false);
    page.blocks.push({ type: 'summary', y: y + SUMMARY_GAP });
    return { pages, summaryAlone: !fits };
  };

  let { pages, summaryAlone } = paginate();
  // Evita página só com o total: leva o último grupo junto, se couber.
  if (summaryAlone && pages.length > 1) {
    const prev = pages[pages.length - 2].blocks.filter((b) => b.type === 'seg');
    const last = prev[prev.length - 1];
    const lastPlan = plans[last.gi];
    const need = Math.max(lastPlan.rows.reduce((s, r) => s + r.h, 0), segMin(lastPlan, false));
    if (prev.length > 1 && !last.cont && need + SUMMARY_H + SUMMARY_GAP <= freshCapacity) {
      ({ pages } = paginate(last.gi));
    }
  }

  // desenho
  pages.forEach((p, idx) => {
    if (idx > 0) doc.addPage();
    if (p.kind === 'first') drawFirstHeader(doc, ctx, true);
    else drawContHeader(doc, ctx, true);
    for (const b of p.blocks) {
      if (b.type === 'thead') drawTableHead(doc, cols, b.y);
      else if (b.type === 'seg') drawSegment(doc, cols, imgs, b);
      else if (b.type === 'summary') drawSummary(doc, ctx, b.y);
    }
    drawFooter(doc, ctx, idx + 1, pages.length);
  });

  doc.setProperties({
    title: `Romaneio ${cat.label} ${draft.numero || ''}`.trim(),
    subject: 'Pedido de reposição',
    creator: 'Romaneio de Reposição',
  });

  const blob = doc.output('blob');
  return {
    blob,
    filename: pdfFileName(cat, date),
    pages: pages.length,
    totals: ctx.totals,
    sizeKb: Math.round(blob.size / 1024),
  };
}
