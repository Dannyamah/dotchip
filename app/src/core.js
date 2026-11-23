// Shared app state and UI building blocks used by every view.
import { h, mount } from './ui.js';
import { t } from './i18n.js';
import { listWallets, explainRevert } from './wallet.js';
import { fmtOKB } from './chain.js';

/** Filled in by main.js at boot: { cfg, rpc, chain, pub, wallet } */
export const S = {};
/** Navigation hooks, set by main.js */
export const nav = { route: () => {}, header: () => {} };

export const hostOf = (label) => `${label}.${S.cfg.gatewayDomain}`;
export const siteUrl = (label) => `https://${hostOf(label)}/`;
export const txLink = (hash) => (S.cfg.local ? null : `${S.cfg.explorer}/tx/${hash}`);
export const addrLink = (a) => `${S.cfg.explorer}/address/${a}`;
export const okbToWei = (s) => {
  const m = String(s || '0').trim().match(/^(\d*)(?:\.(\d{0,18}))?$/);
  if (!m) throw new Error('Bad amount');
  return BigInt(m[1] || '0') * 10n ** 18n + BigInt((m[2] || '').padEnd(18, '0') || '0');
};
export const ext = (href, ...kids) => h('a', { href, target: '_blank', rel: 'noopener' }, ...kids);

// ---------------------------------------------------------------- icons (inline SVG, stroke = currentColor)
const P = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.35-4.35',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3zm-3 9 2 2 4-4',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm13 9v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74',
  chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  upload: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  check: 'M5 12l5 5 9-10',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zm14 7h.01',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
};
export function icon(name, size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', P[name] || '');
  svg.append(p);
  return svg;
}

// ---------------------------------------------------------------- feedback

export const msgBox = () => h('div', { class: 'msg', role: 'status' });
export function setMsg(box, kind, text, link) {
  mount(box, text ? h('span', { class: kind }, text) : null, link ? ext(link, ' ', t('common.tx'), ' ↗') : null);
}

/** Confirmation that survives the page re-rendering after a transaction. */
export function toast(text, link) {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(el); }
  const item = h('div', { class: 'toast' }, icon('check', 18), h('span', {}, text), link ? ext(link, t('common.tx'), ' ↗') : null);
  el.append(item);
  setTimeout(() => item.remove(), 5000);
}

/** Button that sends one or more transactions in order. build() returns a tx, an array of txs, or null to skip. */
export function txButton(label, build, { onDone, cls = 'btn primary', disabled } = {}) {
  const box = msgBox();
  const btn = h('button', { class: cls, disabled, onclick: async () => {
    if (!S.wallet.connected) { await connectFlow(); if (!S.wallet.connected) return; }
    btn.disabled = true;
    btn.classList.add('busy');
    setMsg(box, 'muted', t('common.working'));
    try {
      let list = await build();
      if (!list) { setMsg(box); return; }
      if (!Array.isArray(list)) list = [list];
      let last;
      for (let i = 0; i < list.length; i++) {
        if (list.length > 1) setMsg(box, 'muted', t('common.step-of', { i: i + 1, n: list.length }));
        last = await S.wallet.send(list[i]);
      }
      setMsg(box, 'ok', '✓', last && txLink(last.hash));
      toast(t('common.confirmed'), last && txLink(last.hash));
      await onDone?.(last);
    } catch (e) {
      setMsg(box, 'err', e.message || explainRevert(e), e.hash && txLink(e.hash));
    } finally {
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  } }, label);
  return h('div', { class: 'txrow' }, btn, box);
}

export function statusPill(r) {
  if (r && !r.live) return h('span', { class: 'pill warn' }, t('status.expired'));
  const s = r?.status || 'none';
  return h('span', { class: 'pill ' + (s === 'ok' || s === 'listed' ? 'good' : s === 'none' ? '' : 'warn') }, h('i', { class: 'dot' }), t('status.' + s));
}

export const notDeployedBanner = () => (S.chain.deployed ? null : h('div', { class: 'banner' }, t('notdeployed')));

export function yearsSelect(onChange, value = 1) {
  return h('select', { 'aria-label': t('name.years'), onchange: (e) => onChange(Number(e.target.value)) },
    Array.from({ length: 10 }, (_, i) => h('option', { value: i + 1, selected: value === i + 1 }, t(i ? 'common.years' : 'common.year', { n: i + 1 }))));
}

export const priceLine = (wei) => h('span', { class: 'price-tag' }, h('strong', {}, fmtOKB(wei)), ' OKB', h('span', { class: 'muted' }, ' / ', t('common.yr')));

// ---------------------------------------------------------------- wallet picker

export function modal(title, body, { onClose } = {}) {
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose?.(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(); } },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h3', {}, title), h('button', { class: 'icon-btn', 'aria-label': t('common.close'), onclick: close }, icon('close'))),
      body));
  document.addEventListener('keydown', esc);
  document.body.append(back);
  return close;
}

/** Connect: one wallet → connect straight away; several → let the person choose. */
export function connectFlow() {
  const ws = listWallets();
  if (!ws.length) {
    modal(t('wallet.title'), h('div', {}, h('p', {}, t('err.no-wallet')), ext('https://web3.okx.com/download', h('span', { class: 'btn primary' }, t('wallet.get-okx')))));
    return Promise.resolve();
  }
  const go = async (w, close) => {
    try { await S.wallet.connect(w); close?.(); } catch (e) { toast(explainRevert(e)); }
  };
  if (ws.length === 1) return go(ws[0]);
  return new Promise((resolve) => {
    const close = modal(t('wallet.title'), h('div', { class: 'wallet-list' },
      h('p', { class: 'muted small' }, t('wallet.choose')),
      ws.map((w) => h('button', { class: 'wallet-opt', onclick: async () => { await go(w, close); resolve(); } },
        w.icon && /^data:image\//.test(w.icon) ? h('img', { src: w.icon, alt: '', width: 28, height: 28 }) : h('span', { class: 'wallet-ico' }, icon('wallet')),
        h('span', {}, w.name), w.id === 'com.okex.wallet' ? h('span', { class: 'pill good' }, t('wallet.recommended')) : null))), { onClose: resolve });
  });
}
