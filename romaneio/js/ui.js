/**
 * Utilitários de interface: seletores, toast, diálogo e ícones SVG.
 */
import { esc } from './normalize.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- Ícones (SVG inline, sem dependência externa) ---------- */

const svg = (path) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

export const icons = {
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  copy: svg('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>'),
  camera: svg('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="3"/>'),
  folder: svg('<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'),
  paste: svg('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'),
  grid: svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>'),
  x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  home: svg('<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z"/>'),
  chevron: svg('<path d="m9 6 6 6-6 6"/>'),
  file: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M9 15h6M9 11h2"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>'),
  upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>'),
  share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
  open: svg('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  eraser: svg('<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L13 19"/><path d="M22 21H7M5 11l9 9"/>'),
};

/* ---------- Toast ---------- */

let toastTimer = null;

/**
 * toast('Salvo') ou toast('Removido', { action: 'Desfazer', onAction: fn })
 */
export function toast(message, { action, onAction, variant = 'info', ms = 4200 } = {}) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.className = `toast toast-${variant} show`;
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button" class="toast-action">${esc(action)}</button>` : ''}`;
  if (action) {
    $('.toast-action', el).addEventListener('click', () => {
      el.classList.remove('show');
      onAction?.();
    }, { once: true });
  }
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- Diálogo genérico ---------- */

/**
 * Abre o <dialog id="dlg"> e resolve com { value, data }.
 * buttons: [{ label, value, variant: 'primary'|'danger'|'ghost', icon, onClick }]
 *   onClick roda dentro do clique (gesto do usuário: necessário para compartilhar
 *   ou baixar no celular). Se onClick retornar false, o diálogo continua aberto.
 */
export function ask({ title, body = '', buttons = [], dismissLabel = 'Cancelar', wide = false }) {
  const dlg = $('#dlg');
  return new Promise((resolve) => {
    dlg.classList.toggle('wide', wide);
    dlg.innerHTML = `
      <form method="dialog" class="dlg-inner">
        <header class="dlg-head">
          <h2>${esc(title)}</h2>
          <button type="button" class="icon-btn" data-dismiss aria-label="Fechar">${icons.x}</button>
        </header>
        <div class="dlg-body">${body}</div>
        <footer class="dlg-foot">
          ${dismissLabel ? `<button type="button" class="btn btn-ghost" data-dismiss>${esc(dismissLabel)}</button>` : ''}
          ${buttons
            .filter((b) => !b.hidden)
            .map((b, i) => `<button type="button" class="btn btn-${b.variant || 'ghost'}" data-btn="${i}">${b.icon ? icons[b.icon] : ''}<span>${esc(b.label)}</span></button>`)
            .join('')}
        </footer>
      </form>`;

    const visible = buttons.filter((b) => !b.hidden);
    const collect = () => {
      const data = {};
      for (const el of dlg.querySelectorAll('input, select, textarea')) {
        if (!el.name) continue;
        data[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      }
      return data;
    };
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      const data = collect();
      dlg.close();
      resolve({ value, data });
    };

    dlg.querySelectorAll('[data-dismiss]').forEach((b) => b.addEventListener('click', () => finish(null)));
    dlg.querySelectorAll('[data-btn]').forEach((b) => {
      b.addEventListener('click', () => {
        const def = visible[Number(b.dataset.btn)];
        if (def.onClick) {
          const keepOpen = def.onClick(collect()) === false;
          if (keepOpen) return;
        }
        finish(def.value);
      });
    });
    dlg.oncancel = (e) => {
      e.preventDefault();
      finish(null);
    };
    dlg.onclick = (e) => {
      if (e.target === dlg) finish(null); // clique fora da caixa
    };

    dlg.showModal();
    const primary = dlg.querySelector('.btn-primary, .btn-danger');
    (primary || dlg.querySelector('[data-dismiss]'))?.focus();
  });
}

/** Confirmação simples. Resolve true/false. */
export async function confirmBox(title, message, { okLabel = 'Confirmar', danger = false } = {}) {
  const { value } = await ask({
    title,
    body: `<p>${message}</p>`,
    buttons: [{ label: okLabel, value: 'ok', variant: danger ? 'danger' : 'primary' }],
  });
  return value === 'ok';
}

/** Baixa um Blob com o nome indicado. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
