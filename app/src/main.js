// DotChip app: search and register .chip names, publish on-chain sites, manage records and subname policies.
import { h, mount, debounce, fmtBytes, fmtDate } from './ui.js';
import { t, getLang, setLang } from './i18n.js';
import { createRpc } from './rpc.js';
import { createWallet, listWallets, explainRevert } from './wallet.js';
import { createChain, nodeOf, subnodeOf, labelError, cleanLabel, fmtOKB, short, sameAddr, ZERO, YEAR } from './chain.js';
import { createPublisher, planSite, parseSiteRef } from './publish.js';
import { renderTemplate, ACCENTS } from './template.js';
import { utf8 } from './abi.js';
import { installForkWallet } from './forkwallet.js';

let cfg, rpc, chain, pub, wallet;
const app = () => document.getElementById('app');
const hostOf = (label) => `${label}.${cfg.gatewayDomain}`;
const siteUrl = (label) => `https://${hostOf(label)}/`;
const txLink = (hash) => (cfg.local ? null : `${cfg.explorer}/tx/${hash}`);
const addrLink = (a) => `${cfg.explorer}/address/${a}`;
const okbToWei = (s) => {
  const m = String(s || '0').trim().match(/^(\d*)(?:\.(\d{0,18}))?$/);
  if (!m) throw new Error('Bad amount');
  return BigInt(m[1] || '0') * 10n ** 18n + BigInt((m[2] || '').padEnd(18, '0') || '0');
};

// ---------------------------------------------------------------- shared pieces

function msgBox() { return h('div', { class: 'msg', role: 'status' }); }
function setMsg(box, kind, text, link) {
  mount(box, text ? h('span', { class: kind }, text) : null, link ? h('a', { href: link, target: '_blank', rel: 'noopener' }, ' ', t('common.tx'), ' ↗') : null);
}

/** Confirmation that survives the page re-rendering after a transaction. */
function toast(text, link) {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(el); }
  const item = h('div', { class: 'toast' }, text, link ? h('a', { href: link, target: '_blank', rel: 'noopener' }, ' ', t('common.tx'), ' ↗') : null);
  el.append(item);
  setTimeout(() => item.remove(), 5000);
}

/** Button that sends one or more transactions in order. build() returns a tx or an array of txs (or null to skip). */
function txButton(label, build, { onDone, cls = 'btn primary', disabled } = {}) {
  const box = msgBox();
  const btn = h('button', { class: cls, disabled, onclick: async () => {
    if (!wallet.connected) { await connectFlow(); if (!wallet.connected) return; }
    btn.disabled = true;
    setMsg(box, 'muted', t('common.working'));
    try {
      let list = await build();
      if (!list) { btn.disabled = false; setMsg(box); return; }
      if (!Array.isArray(list)) list = [list];
      let last;
      for (const x of list) last = await wallet.send(x);
      setMsg(box, 'ok', '✓', last && txLink(last.hash));
      toast('✓ ' + t('common.confirmed'), last && txLink(last.hash));
      await onDone?.(last);
    } catch (e) {
      setMsg(box, 'err', e.message || explainRevert(e), e.hash && txLink(e.hash));
    } finally {
      btn.disabled = false;
    }
  } }, label);
  return h('div', { class: 'txrow' }, btn, box);
}

function statusChip(r) {
  if (r && !r.live) return h('span', { class: 'chip warn' }, t('status.expired'));
  const s = r?.status || 'none';
  return h('span', { class: 'chip ' + (s === 'ok' || s === 'listed' ? 'good' : s === 'none' ? '' : 'warn') }, t('status.' + s));
}

function notDeployedBanner() {
  return chain.deployed ? null : h('div', { class: 'banner' }, t('notdeployed'));
}

async function connectFlow() {
  const ws = listWallets();
  if (!ws.length) { alert(t('err.no-wallet')); return; }
  try { await wallet.connect(ws[0]); } catch (e) { alert(explainRevert(e)); }
}

// ---------------------------------------------------------------- header / footer

async function renderHeader() {
  const el = document.getElementById('top');
  const acct = wallet.account;
  let who = acct ? short(acct) : null;
  mount(el,
    h('a', { class: 'logo', href: '#/' }, h('span', { class: 'dot' }), 'DotChip'),
    cfg.local ? h('span', { class: 'chip warn' }, t('common.local')) : null,
    cfg.local && acct && window.forkWallet ? h('button', { class: 'link-btn small', title: 'Fork test wallet: switch to a fresh funded account', onclick: () => window.forkWallet.newAccount() }, 'New test account') : null,
    h('nav', {},
      h('a', { href: '#/publish' }, t('nav.publish')),
      h('a', { href: '#/existing' }, t('nav.existing')),
      acct ? h('a', { href: '#/me' }, t('nav.me')) : null,
      h('button', { class: 'link-btn', onclick: () => { setLang(getLang() === 'zh' ? 'en' : 'zh'); renderHeader(); renderFooter(); route(); } }, t('nav.lang')),
      acct
        ? h('button', { class: 'btn small', title: t('nav.disconnect'), onclick: () => wallet.disconnect() }, h('span', { id: 'who' }, who))
        : h('button', { class: 'btn small primary', onclick: connectFlow }, t('nav.connect')),
    ),
  );
  if (acct && chain.deployed) {
    const p = await chain.primaryName(acct);
    const w = document.getElementById('who');
    if (p && w && wallet.account === acct) w.textContent = p;
  }
}
function renderFooter() {
  mount(document.getElementById('foot'),
    h('p', {}, t('foot.text'), ' ', chain.deployed && !cfg.local ? h('a', { href: addrLink(cfg.dotchip), target: '_blank', rel: 'noopener' }, t('foot.contract')) : null));
}

// ---------------------------------------------------------------- home + search

function pricingPanel(len, tier) {
  const bits = Array.from({ length: 6 }, (_, i) => (len >> i) & 1);
  return h('div', { class: 'circuit-mini', title: t('price.explain', { id: cfg.circuits.pricing }) },
    h('div', { class: 'cm-label' }, t('price.circuit')),
    h('div', { class: 'cm-row' },
      h('span', { class: 'cm-io' }, t('price.in'), ' ', len),
      h('span', { class: 'pins' }, bits.map((b) => h('i', { class: b ? 'on' : '' }))),
      h('span', { class: 'cm-box' }, '#' + cfg.circuits.pricing),
      h('span', { class: 'pins' }, [tier & 1, (tier >> 1) & 1].map((b) => h('i', { class: b ? 'on' : '' }))),
      h('span', { class: 'cm-io' }, t('price.out'), ' ', tier)),
    h('p', { class: 'small muted' }, t('price.explain', { id: cfg.circuits.pricing })));
}

async function searchResult(box, raw) {
  const label = cleanLabel(raw);
  if (!label) return mount(box);
  const err = labelError(label, 3);
  if (err) return mount(box, h('p', { class: 'err' }, t(err, { min: 3 })));
  if (!chain.deployed) return mount(box, notDeployedBanner());
  mount(box, h('p', { class: 'muted' }, t('common.loading')));
  try {
    const [r, pe] = await Promise.all([chain.lookup(label), chain.pricingEval(label.length).catch(() => null)]);
    if (cleanLabel(document.getElementById('q')?.value) !== label) return; // stale
    const name = label + '.chip';
    if (r.reserved) return mount(box, h('div', { class: 'card' }, h('h3', {}, t('search.reserved', { name }))));
    if (r.available) {
      return mount(box, h('div', { class: 'card result' },
        h('h3', { class: 'ok' }, t('search.available', { name })),
        h('p', { class: 'price' }, t('search.per-year', { price: fmtOKB(r.yearly) })),
        pe ? pricingPanel(pe.input, pe.output) : null,
        h('div', { class: 'actions' },
          h('a', { class: 'btn primary', href: `#/publish?name=${label}` }, t('search.publish')),
          h('a', { class: 'btn', href: `#/name/${label}` }, t('search.register')))));
    }
    if (r.hostTaken) return mount(box, h('div', { class: 'card' }, h('h3', {}, t('search.host-taken', { name }))));
    mount(box, h('div', { class: 'card result' },
      h('h3', {}, t('search.taken', { name })),
      h('div', { class: 'actions' },
        h('a', { class: 'btn', href: `#/name/${label}` }, t('search.view')),
        h('a', { class: 'btn', href: siteUrl(label), target: '_blank', rel: 'noopener' }, hostOf(label), ' ↗'))));
  } catch (e) {
    mount(box, h('p', { class: 'err' }, explainRevert(e)));
  }
}

function viewHome() {
  const box = h('div', { class: 'search-result' });
  const run = debounce((v) => searchResult(box, v), 300);
  const input = h('input', { id: 'q', class: 'search', placeholder: t('home.placeholder'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': t('home.search'), oninput: (e) => run(e.target.value) });
  const view = h('section', { class: 'home' },
    notDeployedBanner(),
    h('h1', {}, t('home.title')),
    h('p', { class: 'lead' }, t('home.sub')),
    h('form', { class: 'searchbar', onsubmit: (e) => { e.preventDefault(); searchResult(box, input.value); } }, input, h('span', { class: 'suffix' }, '.chip')),
    box,
    h('div', { class: 'features' },
      h('a', { class: 'feature', href: '#/publish' }, h('h3', {}, t('home.f1.t')), h('p', {}, t('home.f1.d'))),
      h('a', { class: 'feature', href: '#/existing' }, h('h3', {}, t('home.f2.t')), h('p', {}, t('home.f2.d'))),
      h('div', { class: 'feature' }, h('h3', {}, t('home.f3.t')), h('p', {}, t('home.f3.d')))));
  setTimeout(() => input.focus(), 0);
  return view;
}

// ---------------------------------------------------------------- name page

function registerPanel(label, yearly, onDone) {
  let years = 1;
  const total = h('strong', {}, fmtOKB(yearly));
  const sel = h('select', { onchange: (e) => { years = Number(e.target.value); total.textContent = fmtOKB(yearly * BigInt(years)); } },
    Array.from({ length: 10 }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  return h('div', { class: 'card' },
    h('h3', { class: 'ok' }, t('search.available', { name: label + '.chip' })),
    h('div', { class: 'row' }, h('label', {}, t('name.years'), ' ', sel), h('span', {}, t('name.total'), ': ', total, ' OKB')),
    txButton(t('name.register', { name: label + '.chip' }), () => chain.tx.register(label, wallet.account, years, yearly * BigInt(years)), { onDone }));
}

async function resolveSiteRef(raw) {
  const ref = parseSiteRef(raw);
  if (!ref) throw new Error(t('manage.site.ref'));
  if (ref.kind === 'circuit') return { processor: ref.processor, id: ref.id };
  const processor = await rpc.call(cfg.factory, 'cpuAt(uint256)', [ref.cpu], ['address']);
  return { processor, id: ref.id };
}

function managePanel(r, refresh) {
  const node = r.node;
  const parts = [];
  // site target
  const ref = h('input', { placeholder: t('manage.site.ref'), value: r.target ? `${r.target.processor}#${r.target.tokenId}` : '' });
  parts.push(h('div', { class: 'card' },
    h('h3', {}, t('manage.site')), h('p', { class: 'muted small' }, t('manage.site.d')),
    h('div', { class: 'row' }, ref, txButton(t('manage.site.set'), async () => { const c = await resolveSiteRef(ref.value); return chain.tx.setTarget(node, c.processor, c.id); }, { onDone: refresh })),
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: `#/publish?name=${r.isTop ? r.label : r.host}` }, t('manage.site.new')),
      r.target ? txButton(t('manage.site.clear'), () => chain.tx.clearTarget(node), { cls: 'btn', onDone: refresh }) : null)));
  // wallet
  const addr = h('input', { placeholder: '0x…', value: r.addr || '' });
  parts.push(h('div', { class: 'card' },
    h('h3', {}, t('manage.wallet')), h('p', { class: 'muted small' }, t('manage.wallet.d', { name: r.name })),
    h('div', { class: 'row' }, addr, h('button', { class: 'btn', onclick: () => { addr.value = wallet.account; } }, t('manage.wallet.me')),
      txButton(t('manage.save'), () => chain.tx.setAddr(node, addr.value.trim()), { onDone: refresh }))));
  // profile text records
  const fields = { description: 'textarea', url: 'input', 'com.twitter': 'input', 'com.github': 'input' };
  const inputs = Object.fromEntries(Object.entries(fields).map(([k, tag]) => [k, h(tag, { placeholder: k, value: r.text[k] || '' })]));
  parts.push(h('div', { class: 'card' },
    h('h3', {}, t('manage.profile')), h('p', { class: 'muted small' }, t('manage.profile.d')),
    Object.entries(inputs).map(([k, el]) => h('label', { class: 'field' }, h('span', {}, k), el)),
    txButton(t('manage.save'), () => {
      const changed = Object.entries(inputs).filter(([k, el]) => (r.text[k] || '') !== el.value.trim());
      return changed.length ? changed.map(([k, el]) => chain.tx.setText(node, k, el.value.trim())) : null;
    }, { onDone: refresh })));
  // primary
  parts.push(h('div', { class: 'card' },
    h('h3', {}, t('manage.primary')), h('p', { class: 'muted small' }, t('manage.primary.d', { name: r.name })),
    h('div', { id: 'primary-slot' })));
  chain.primaryName(wallet.account).then((p) => {
    const slot = document.getElementById('primary-slot');
    if (!slot) return;
    mount(slot, p === r.name ? h('p', { class: 'ok' }, t('manage.primary.is')) : txButton(t('manage.primary.set'), () => chain.tx.setPrimary(node), { onDone: () => { renderHeader(); refresh(); } }));
  });
  if (r.isTop) parts.push(subnamePanel(r, refresh));
  return parts;
}

function subnamePanel(r, refresh) {
  const node = r.node;
  const cur = r.policy;
  const c = cfg.circuits;
  let mode = !cur ? 'closed' : sameAddr(cur.processor, cfg.processor) && cur.circuitId === BigInt(c.holders) ? 'holders' : sameAddr(cur.processor, cfg.processor) && cur.circuitId === BigInt(c.allowlist) ? 'allowlist' : 'custom';
  const price = h('input', { placeholder: '0', inputmode: 'decimal', value: cur ? fmtOKB(cur.price, 18) : '' });
  const gate = h('input', { placeholder: '0x…', value: cur?.gateToken || '' });
  const list = h('textarea', { placeholder: '0x…\n0x…', rows: 4 });
  const proc = h('input', { placeholder: '0x…', value: mode === 'custom' ? cur.processor : '' });
  const cid = h('input', { placeholder: '#', inputmode: 'numeric', value: mode === 'custom' ? String(cur.circuitId) : '' });
  const extra = h('div', {});
  const show = () => mount(extra,
    mode !== 'closed' ? h('label', { class: 'field' }, h('span', {}, t('sub.price')), price) : null,
    mode === 'holders' ? h('label', { class: 'field' }, h('span', {}, t('sub.gate')), gate) : null,
    mode === 'allowlist' ? h('label', { class: 'field' }, h('span', {}, t('sub.addresses')), list) : null,
    mode === 'custom' ? [h('label', { class: 'field' }, h('span', {}, t('sub.processor')), proc), h('label', { class: 'field' }, h('span', {}, t('sub.circuit')), cid), h('label', { class: 'field' }, h('span', {}, t('sub.gate')), gate)] : null);
  const radios = ['closed', 'holders', 'allowlist', 'custom'].map((m) => h('label', { class: 'radio' }, h('input', { type: 'radio', name: 'pol', value: m, checked: mode === m, onchange: () => { mode = m; show(); } }), t('sub.' + m)));
  show();
  const subLabel = h('input', { placeholder: 'blog' });
  const subTo = h('input', { placeholder: '0x…', value: wallet.account || '' });
  return h('div', { class: 'card' },
    h('h3', {}, t('sub.title')), h('p', { class: 'muted small' }, t('sub.d', { name: r.name })),
    h('div', { class: 'radios' }, radios), extra,
    txButton(t('sub.save'), () => {
      const p = okbToWei(price.value);
      if (mode === 'closed') return chain.tx.setPolicy(node, ZERO, 0n, 0n, ZERO);
      if (mode === 'holders') return chain.tx.setPolicy(node, cfg.processor, BigInt(c.holders), p, gate.value.trim() || ZERO);
      if (mode === 'allowlist') {
        const addrs = list.value.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
        const bad = addrs.find((a) => !/^0x[0-9a-fA-F]{40}$/.test(a));
        if (bad) throw new Error('Bad address: ' + bad);
        const txs = [chain.tx.setPolicy(node, cfg.processor, BigInt(c.allowlist), p, ZERO)];
        if (addrs.length) txs.push(chain.tx.setAllowlist(node, addrs, true));
        return txs;
      }
      return chain.tx.setPolicy(node, proc.value.trim(), BigInt(cid.value.trim() || '0'), p, gate.value.trim() || ZERO);
    }, { onDone: refresh }),
    cur ? h('p', {}, h('a', { href: `#/claim/${r.label}` }, t('sub.share'), ' →')) : null,
    h('h4', {}, t('sub.create')),
    h('div', { class: 'row' }, subLabel, h('span', { class: 'muted' }, '.' + r.name), subTo,
      txButton(t('sub.create.btn'), () => {
        const l = cleanLabel(subLabel.value);
        const e = labelError(l, 1);
        if (e) throw new Error(t(e, { min: 1 }));
        return chain.tx.registerSub(node, l, subTo.value.trim(), 0n);
      }, { onDone: refresh })));
}

function renewPanel(r, refresh) {
  if (!r.isTop) return null;
  let years = 1;
  const total = h('strong', {}, '…');
  let yearly = 0n;
  rpc.call(cfg.registrar, 'price(string,uint256)', [r.label, 1], ['uint256', 'uint8']).then(([p]) => { yearly = p; total.textContent = fmtOKB(p * BigInt(years)); });
  const sel = h('select', { onchange: (e) => { years = Number(e.target.value); total.textContent = fmtOKB(yearly * BigInt(years)); } }, Array.from({ length: 10 }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  return h('div', { class: 'card' }, h('h3', {}, t('manage.renew')), h('p', { class: 'muted small' }, t('manage.renew.d')),
    h('div', { class: 'row' }, h('label', {}, t('name.years'), ' ', sel), h('span', {}, t('name.total'), ': ', total, ' OKB')),
    txButton(t('manage.renew'), () => chain.tx.renew(r.label, years, yearly * BigInt(years)), { onDone: refresh }));
}

async function viewName(param) {
  const label = cleanLabel(param);
  const isSub = label.includes('.');
  if (!chain.deployed) return h('section', {}, notDeployedBanner());
  let node;
  if (isSub) {
    const [sub, parent] = label.split('.');
    node = subnodeOf(nodeOf(parent), sub);
  } else {
    const e = labelError(label, 3);
    if (e) return h('section', {}, h('p', { class: 'err' }, t(e, { min: 3 })));
    node = nodeOf(label);
  }
  const root = h('section', { class: 'name-page' }, h('p', { class: 'muted' }, t('common.loading')));
  const refresh = async () => {
    const [r, look] = await Promise.all([chain.record(node), isSub ? null : chain.lookup(label)]);
    if (!r || !r.held) {
      if (isSub) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('name.not-found')));
      if (look.reserved) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('search.reserved', { name: label + '.chip' })));
      if (!look.available) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('search.host-taken', { name: label + '.chip' })));
      return mount(root, h('h1', {}, label + '.chip'), registerPanel(label, look.yearly, refresh));
    }
    const mine = sameAddr(r.owner, wallet.account);
    mount(root,
      h('h1', {}, r.name),
      h('div', { class: 'card' },
        h('dl', {},
          h('dt', {}, t('name.status')), h('dd', {}, statusChip(r)),
          h('dt', {}, t('name.owner')), h('dd', {}, cfg.local ? short(r.owner) : h('a', { href: addrLink(r.owner), target: '_blank', rel: 'noopener' }, short(r.owner))),
          h('dt', {}, t('name.expires')), h('dd', {}, fmtDate(r.expires)),
          r.target ? [h('dt', {}, t('name.site')), h('dd', {}, h('code', {}, `${short(r.target.processor)}#${r.target.tokenId}`))] : null,
          r.addr ? [h('dt', {}, t('name.wallet')), h('dd', {}, h('code', {}, r.addr))] : null),
        r.text.description ? h('p', {}, r.text.description) : null,
        h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: siteUrl(r.host), target: '_blank', rel: 'noopener' }, t('name.open', { host: hostOf(r.host) }), ' ↗'),
          r.isTop && r.policy && !mine ? h('a', { class: 'btn', href: `#/claim/${r.label}` }, t('claim.title', { name: r.name })) : null)),
      mine && r.live ? [h('h2', {}, t('manage.title')), managePanel(r, refresh)] : null,
      renewPanel(r, refresh));
  };
  refresh().catch((e) => mount(root, h('p', { class: 'err' }, explainRevert(e))));
  return root;
}

// ---------------------------------------------------------------- subname claim

const PIN_NAMES = ['pin.len', 'pin.len', 'pin.len', 'pin.len', 'pin.len', 'pin.len', 'pin.6', 'pin.7', 'pin.8', 'pin.9', 'pin.10'];

async function viewClaim(param) {
  const parentLabel = cleanLabel(param);
  if (!chain.deployed) return h('section', {}, notDeployedBanner());
  const parent = nodeOf(parentLabel);
  const r = await chain.record(parent);
  const name = parentLabel + '.chip';
  if (!r || !r.live) return h('section', {}, h('h1', {}, name), h('p', {}, t('name.not-found')));
  if (!r.policy) return h('section', {}, h('h1', {}, t('claim.title', { name })), h('p', {}, t('claim.closed', { name })));
  const input = h('input', { placeholder: 'you', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const viz = h('div', { class: 'circuit' });
  const action = h('div', {});
  const update = debounce(async () => {
    const l = cleanLabel(input.value);
    const e = l && labelError(l, 1);
    if (!l) { mount(viz); mount(action); return; }
    if (e) { mount(viz, h('p', { class: 'err' }, t(e, { min: 1 }))); mount(action); return; }
    if (!wallet.connected) { mount(viz, h('p', { class: 'muted' }, t('claim.connect'))); mount(action, h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); update(); } }, t('nav.connect'))); return; }
    const pv = await chain.policyView(parent, l, wallet.account);
    if (cleanLabel(input.value) !== l) return;
    const pins = Array.from({ length: 11 }, (_, i) => (pv.bits >> i) & 1);
    mount(viz,
      h('div', { class: 'cm-label' }, t('claim.pins')),
      h('div', { class: 'pin-grid' }, pins.map((b, i) => h('div', { class: 'pin ' + (b ? 'on' : '') }, h('i', {}), h('span', {}, i < 6 ? `${t('pin.len')} b${i}` : t(PIN_NAMES[i]))))),
      h('div', { class: 'cm-row center' }, h('span', { class: 'cm-box' }, `${short(r.policy.processor)} #${r.policy.circuitId}`), '→', h('span', { class: 'verdict ' + (pv.allowed ? 'ok' : 'err') }, pv.allowed ? t('claim.allow') : t('claim.deny'))));
    const full = `${l}.${name}`;
    mount(action, pv.allowed
      ? txButton(r.policy.price ? t('claim.btn', { name: full, price: fmtOKB(r.policy.price, 6) }) : t('claim.btn.free', { name: full }), () => chain.tx.registerSub(parent, l, wallet.account, r.policy.price), {
        onDone: () => mount(action, h('p', { class: 'ok' }, t('claim.done', { name: full }), ' ', h('a', { href: siteUrl(`${l}-${parentLabel}`), target: '_blank', rel: 'noopener' }, hostOf(`${l}-${parentLabel}`), ' ↗'))),
      })
      : null);
  }, 300);
  input.addEventListener('input', update);
  return h('section', { class: 'claim' },
    h('h1', {}, t('claim.title', { name })),
    h('p', { class: 'muted' }, t('sub.d', { name })),
    h('label', { class: 'field' }, h('span', {}, t('claim.label')), h('div', { class: 'row' }, input, h('span', { class: 'muted' }, '.' + name))),
    viz, action);
}

// ---------------------------------------------------------------- my names

async function viewMe() {
  if (!wallet.connected) return h('section', {}, h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); route(); } }, t('nav.connect')));
  if (!chain.deployed) return h('section', {}, notDeployedBanner());
  const [names, primary, owed] = await Promise.all([chain.myNames(wallet.account), chain.primaryName(wallet.account), chain.owed(wallet.account)]);
  const held = names.filter((n) => n.held);
  return h('section', {},
    h('h1', {}, t('me.title')),
    held.length ? h('div', { class: 'list' }, held.map((n) => h('a', { class: 'list-item', href: `#/name/${n.isTop ? n.label : n.name.replace(/\.chip$/, '')}` },
      h('strong', {}, n.name), n.name === primary ? h('span', { class: 'chip good' }, t('me.primary')) : null, statusChip(n), h('span', { class: 'muted small' }, fmtDate(n.expires)))))
      : h('p', { class: 'muted' }, t('me.empty')),
    owed > 0n ? h('div', { class: 'card' }, h('p', {}, t('me.owed', { amount: fmtOKB(owed, 6) })), txButton(t('me.withdraw'), () => chain.tx.withdraw(), { onDone: route })) : null);
}

// ---------------------------------------------------------------- existing site

function viewExisting() {
  const input = h('input', { placeholder: '1.2.344', autocomplete: 'off' });
  const out = h('div', {});
  const check = async () => {
    mount(out, h('p', { class: 'muted' }, t('common.loading')));
    try {
      const c = await resolveSiteRef(input.value);
      const st = await pub.circuitState(c.processor, c.id, wallet.account);
      const fabx = await fabxSite(c.processor, c.id).catch(() => null);
      const facts = [
        st.paths ? h('li', {}, t('ex.tapekit', { n: st.paths }), st.live ? '' : ` · ${t('ex.inactive')}`) : null,
        fabx ? h('li', {}, t('ex.fabx')) : null,
        !st.paths && !fabx ? h('li', {}, t('ex.nosite')) : null,
      ];
      if (!st.holder) throw new Error(t('err.NotACircuit'));
      if (!wallet.connected) return mount(out, h('ul', {}, facts), h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); check(); } }, t('nav.connect')));
      if (!st.mine) return mount(out, h('ul', {}, facts), h('p', { class: 'err' }, t('ex.notyours', { holder: short(st.holder) })));
      mount(out, h('ul', {}, facts), h('h3', {}, t('ex.pick')), namePicker(async (label, look, years) => {
        const txs = [];
        if (!sameAddr(look.owner, wallet.account)) txs.push(chain.tx.register(label, wallet.account, years, look.yearly * BigInt(years)));
        txs.push(chain.tx.setTarget(nodeOf(label), c.processor, c.id));
        return txs;
      }));
    } catch (e) {
      mount(out, h('p', { class: 'err' }, e.message || explainRevert(e)));
    }
  };
  return h('section', {},
    notDeployedBanner(),
    h('h1', {}, t('ex.title')), h('p', { class: 'muted' }, t('ex.d')),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); check(); } }, input, h('button', { class: 'btn primary' }, t('ex.check'))),
    out);
}

async function fabxSite(processor, id) {
  const container = await rpc.call(cfg.fabx.opener, 'accountOf(address,uint256)', [processor, id], ['address']);
  const hex = await rpc.call(cfg.fabx.sites, 'site(address)', [container]);
  return hex && hex.length > 130 ? container : null;
}

/** Label input with availability; calls build(label, lookup, years) when the user confirms. */
function namePicker(build, { initial = '' } = {}) {
  const input = h('input', { placeholder: t('home.placeholder'), value: initial, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const info = h('div', { class: 'small' });
  let years = 1, look = null;
  const sel = h('select', { onchange: (e) => { years = Number(e.target.value); } }, Array.from({ length: 10 }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  const check = debounce(async () => {
    const l = cleanLabel(input.value);
    look = null;
    const e = labelError(l, 3);
    if (e) return mount(info, h('span', { class: 'err' }, t(e, { min: 3 })));
    const r = await chain.lookup(l);
    if (cleanLabel(input.value) !== l) return;
    look = r;
    if (sameAddr(r.owner, wallet.account)) return mount(info, h('span', { class: 'ok' }, t('pub.name.owned')));
    if (r.available) return mount(info, h('span', { class: 'ok' }, t('search.available', { name: l + '.chip' }), ' · ', t('search.per-year', { price: fmtOKB(r.yearly) })));
    look = null;
    mount(info, h('span', { class: 'err' }, r.reserved ? t('search.reserved', { name: l + '.chip' }) : t('search.taken', { name: l + '.chip' })));
  }, 300);
  input.addEventListener('input', check);
  if (initial) check();
  return h('div', {},
    h('div', { class: 'row' }, input, h('span', { class: 'muted' }, '.chip'), h('label', {}, t('name.years'), ' ', sel)), info,
    txButton(t('manage.site.set'), () => { if (!look) throw new Error(t('label.chars')); return build(cleanLabel(input.value), look, years); }, {
      onDone: () => { location.hash = `#/name/${cleanLabel(input.value)}`; },
    }));
}

// ---------------------------------------------------------------- publish wizard

const PUB_KEY = 'dotchip.publish';
const loadJob = () => { try { return JSON.parse(localStorage.getItem(PUB_KEY) || 'null'); } catch { return null; } };
const saveJob = (j) => { try { localStorage.setItem(PUB_KEY, JSON.stringify(j)); } catch {} };

function viewPublish(query) {
  const st = {
    step: 0, mode: 'template',
    tpl: { title: '', bio: '', links: [{ label: '', url: '' }], accent: ACCENTS[0] },
    files: null, plan: null, spa: false,
    label: cleanLabel(query.get('name') || ''), look: null, years: 1,
    circuitMode: 'new', circuitRef: '',
  };
  const root = h('section', { class: 'publish' });
  const steps = [t('pub.s1'), t('pub.s2'), t('pub.s3'), t('pub.s4')];
  const nav = () => h('ol', { class: 'stepper' }, steps.map((s, i) => h('li', { class: i === st.step ? 'on' : i < st.step ? 'done' : '' }, s)));
  const draw = () => mount(root, h('h1', {}, t('pub.title')), notDeployedBanner(), nav(), [stepContent, stepName, stepCircuit, stepReview][st.step]());
  const go = (d) => { st.step += d; draw(); window.scrollTo(0, 0); };

  async function buildPlan() {
    if (st.mode === 'template') {
      const html = renderTemplate({ ...st.tpl, name: st.label ? st.label + '.chip' : '' });
      return planSite([{ path: 'index.html', bytes: utf8(html), contentType: 'text/html' }]);
    }
    return st.plan;
  }

  function stepContent() {
    const preview = h('iframe', { class: 'preview', sandbox: '', title: t('pub.preview') });
    const refresh = () => { preview.srcdoc = renderTemplate({ ...st.tpl, name: st.label ? st.label + '.chip' : '' }); };
    const links = h('div', {});
    const drawLinks = () => mount(links, st.tpl.links.map((l, i) => h('div', { class: 'row' },
      h('input', { placeholder: t('pub.t.link-label'), value: l.label, oninput: (e) => { l.label = e.target.value; refresh(); } }),
      h('input', { placeholder: t('pub.t.link-url'), value: l.url, oninput: (e) => { l.url = e.target.value; refresh(); } }),
      h('button', { class: 'btn small', 'aria-label': '×', onclick: () => { st.tpl.links.splice(i, 1); drawLinks(); refresh(); } }, '×'))),
      st.tpl.links.length < 6 ? h('button', { class: 'btn small', onclick: () => { st.tpl.links.push({ label: '', url: '' }); drawLinks(); } }, '+ ', t('pub.t.add-link')) : null);
    drawLinks();
    const tplForm = h('div', { class: 'split' },
      h('div', {},
        h('label', { class: 'field' }, h('span', {}, t('pub.t.title')), h('input', { value: st.tpl.title, maxlength: 80, oninput: (e) => { st.tpl.title = e.target.value; refresh(); } })),
        h('label', { class: 'field' }, h('span', {}, t('pub.t.bio')), h('textarea', { rows: 4, maxlength: 2000, oninput: (e) => { st.tpl.bio = e.target.value; refresh(); } }, st.tpl.bio)),
        h('div', { class: 'field' }, h('span', {}, t('pub.t.links')), links),
        h('div', { class: 'field' }, h('span', {}, t('pub.t.accent')), h('div', { class: 'swatches' }, ACCENTS.map((c) => h('button', { class: 'swatch' + (st.tpl.accent === c ? ' on' : ''), style: `background:${c}`, 'aria-label': c, onclick: (e) => { st.tpl.accent = c; root.querySelectorAll('.swatch').forEach((s) => s.classList.remove('on')); e.currentTarget.classList.add('on'); refresh(); } }))))),
      h('div', {}, h('div', { class: 'field' }, h('span', {}, t('pub.preview')), preview)));
    refresh();

    const summary = h('div', {});
    const showPlan = () => {
      if (!st.plan) return mount(summary);
      mount(summary,
        h('p', {}, t('pub.files', { n: st.plan.files.length, size: fmtBytes(st.plan.bytes), txs: st.plan.txs })),
        h('ul', { class: 'files' }, st.plan.files.slice(0, 50).map((f) => h('li', {}, h('code', {}, f.path), ' ', h('span', { class: 'muted small' }, fmtBytes(f.size))))),
        st.plan.warnings.map((w) => h('p', { class: 'warn small' }, t(w.key, { path: w.path }))));
    };
    const onFiles = async (fileList) => {
      const files = await Promise.all([...fileList].map(async (f) => ({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      st.plan = await planSite(files);
      showPlan();
      draw();
    };
    const upload = h('div', {},
      h('div', { class: 'drop', ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); onFiles(e.dataTransfer.files); } },
        h('label', { class: 'btn' }, t('pub.pick'), h('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: (e) => onFiles(e.target.files) })),
        ' ', h('label', { class: 'link-btn' }, t('pub.pick-files'), h('input', { type: 'file', multiple: true, hidden: true, onchange: (e) => onFiles(e.target.files) }))),
      h('label', { class: 'radio' }, h('input', { type: 'checkbox', checked: st.spa, onchange: (e) => { st.spa = e.target.checked; } }), t('pub.spa')),
      summary);
    showPlan();
    const canNext = st.mode === 'template' ? true : !!st.plan?.files.length;
    return h('div', {},
      h('div', { class: 'tabs' }, ['template', 'upload'].map((m) => h('button', { class: 'tab' + (st.mode === m ? ' on' : ''), onclick: () => { st.mode = m; draw(); } }, t('pub.' + m)))),
      st.mode === 'template' ? tplForm : upload,
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', disabled: !canNext, onclick: () => go(1) }, t('pub.next'))));
  }

  function stepName() {
    const input = h('input', { placeholder: t('home.placeholder'), value: st.label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const info = h('div', { class: 'small' });
    const next = h('button', { class: 'btn primary', disabled: true, onclick: () => go(1) }, t('pub.next'));
    const sel = h('select', { onchange: (e) => { st.years = Number(e.target.value); } }, Array.from({ length: 10 }, (_, i) => h('option', { value: i + 1, selected: st.years === i + 1 }, i + 1)));
    const check = debounce(async () => {
      const l = cleanLabel(input.value);
      st.label = l; st.look = null; next.disabled = true;
      const e = labelError(l, 3);
      if (e) return mount(info, l ? h('span', { class: 'err' }, t(e, { min: 3 })) : null);
      if (!chain.deployed) return mount(info, notDeployedBanner());
      const r = await chain.lookup(l);
      if (cleanLabel(input.value) !== l) return;
      if (sameAddr(r.owner, wallet.account) && r.live) { st.look = r; next.disabled = false; return mount(info, h('span', { class: 'ok' }, t('pub.name.owned'))); }
      if (r.available) { st.look = r; next.disabled = false; return mount(info, h('span', { class: 'ok' }, t('search.available', { name: l + '.chip' }), ' · ', t('search.per-year', { price: fmtOKB(r.yearly) }))); }
      mount(info, h('span', { class: 'err' }, r.reserved ? t('search.reserved', { name: l + '.chip' }) : r.hostTaken ? t('search.host-taken', { name: l + '.chip' }) : t('search.taken', { name: l + '.chip' })));
    }, 300);
    input.addEventListener('input', check);
    if (st.label) check();
    return h('div', {},
      h('p', { class: 'muted' }, t('pub.name.d')),
      h('div', { class: 'row' }, input, h('span', { class: 'muted' }, '.chip'), h('label', {}, t('name.years'), ' ', sel)),
      info,
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => go(-1) }, t('pub.back')), next));
  }

  function stepCircuit() {
    const ref = h('input', { placeholder: '1.2.344', value: st.circuitRef, oninput: (e) => { st.circuitRef = e.target.value; } });
    const warn = h('div', {});
    if (wallet.connected) pub.accountKind(wallet.account).then((k) => { if (k !== 'eoa' && st.circuitMode === 'new') mount(warn, h('p', { class: 'err' }, t('wallet.delegated'))); });
    return h('div', {},
      h('label', { class: 'option' }, h('input', { type: 'radio', name: 'cm', checked: st.circuitMode === 'new', onchange: () => { st.circuitMode = 'new'; draw(); } }),
        h('div', {}, h('strong', {}, t('pub.circuit.new')), h('p', { class: 'muted small' }, t('pub.circuit.new.d')))),
      h('label', { class: 'option' }, h('input', { type: 'radio', name: 'cm', checked: st.circuitMode === 'mine', onchange: () => { st.circuitMode = 'mine'; draw(); } }),
        h('div', {}, h('strong', {}, t('pub.circuit.mine')), st.circuitMode === 'mine' ? ref : null)),
      warn,
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => go(-1) }, t('pub.back')), h('button', { class: 'btn primary', onclick: () => go(1) }, t('pub.next'))));
  }

  function stepReview() {
    const box = h('div', {}, h('p', { class: 'muted' }, t('common.loading')));
    (async () => {
      const plan = await buildPlan();
      const job = loadJob();
      let circuit = null;
      if (st.circuitMode === 'mine') circuit = await resolveSiteRef(st.circuitRef);
      else if (job?.circuit && job.account === wallet.account) {
        const s = await pub.circuitState(job.circuit.processor, BigInt(job.circuit.id), wallet.account).catch(() => null);
        if (s?.mine) circuit = { processor: job.circuit.processor, id: BigInt(job.circuit.id) }; // resume with the circuit made last time
      }
      const costs = await pub.circuitCosts();
      const state = circuit ? await pub.circuitState(circuit.processor, circuit.id, wallet.account) : null;
      if (circuit && state && !state.mine) throw new Error(t('ex.notyours', { holder: short(state.holder) }));
      const rows = [];
      if (!circuit) rows.push([t('pub.cost.nand'), costs.nand], [t('pub.cost.tape'), costs.tapeFee]);
      if (!state?.opened) rows.push([t('pub.cost.open'), costs.openFee]);
      if (!state?.live) rows.push([t('pub.cost.bind'), costs.bindFee]);
      const ownName = sameAddr(st.look?.owner, wallet.account);
      if (!ownName) rows.push([t('pub.cost.name', { years: st.years }), st.look.yearly * BigInt(st.years)]);
      const gasPrice = await rpc.gasPrice().catch(() => 20_000_000n);
      const gasUnits = 300_000n * 6n + BigInt(plan.bytes) * 250n;
      rows.push([t('pub.cost.gas'), gasPrice * gasUnits]);
      const total = rows.reduce((n, [, v]) => n + v, 0n);
      const bal = wallet.connected ? await rpc.balance(wallet.account) : null;
      const ntx = (circuit ? 0 : 2) + (state?.opened ? 0 : 1) + (state?.live ? 0 : 1) + plan.txs + (ownName ? 0 : 1) + 1 + (st.spa ? 1 : 0);
      mount(box,
        h('table', { class: 'costs' }, rows.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, fmtOKB(v, 6), ' OKB'))),
          h('tr', { class: 'total' }, h('td', {}, t('pub.cost.total')), h('td', {}, fmtOKB(total, 6), ' OKB'))),
        h('p', { class: 'muted small' }, t('pub.files', { n: plan.files.length, size: fmtBytes(plan.bytes), txs: plan.txs }), ' · ', t('pub.txs', { n: ntx })),
        bal !== null ? h('p', { class: bal < total ? 'err' : 'muted small' }, bal < total ? t('pub.low', { amount: fmtOKB(total, 4) }) : t('pub.balance', { amount: fmtOKB(bal, 4) })) : null,
        h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => go(-1) }, t('pub.back')),
          wallet.connected
            ? h('button', { class: 'btn primary', disabled: !chain.deployed || bal < total, onclick: () => runPublish(root, { plan, circuit, label: st.label, years: st.years, look: st.look, spa: st.spa }) }, t('pub.go'))
            : h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); draw(); } }, t('nav.connect'))));
    })().catch((e) => mount(box, h('p', { class: 'err' }, e.message || explainRevert(e)), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => go(-1) }, t('pub.back')))));
    return box;
  }

  draw();
  return root;
}

async function runPublish(root, { plan, circuit, label, years, look, spa }) {
  const name = label + '.chip';
  const keys = [...(circuit ? [] : ['tapeout']), 'open', 'bind', 'files', ...(spa ? ['fallback'] : []), 'register', 'target'];
  const rows = Object.fromEntries(keys.map((k) => [k, h('li', {}, h('span', { class: 'icon' }, '○'), h('span', { class: 'text' }, t('step.' + k, { name, done: 0, total: plan.txs })))]));
  const box = msgBox();
  const end = h('div', {});
  mount(root, h('h1', {}, t('pub.title')), h('ol', { class: 'progress' }, Object.values(rows)), box, end);
  const mark = (k, s, text) => {
    const li = rows[k];
    if (!li) return;
    li.className = s;
    li.querySelector('.icon').textContent = s === 'done' ? '✓' : s === 'run' ? '…' : s === 'fail' ? '✕' : '○';
    if (text) li.querySelector('.text').textContent = text;
  };
  const send = (x) => wallet.send(x);
  let cur = null;
  try {
    const me = wallet.account;
    if (!circuit) {
      cur = 'tapeout'; mark(cur, 'run');
      const c = await pub.newCircuit(send, me, { onStep: (s) => mark('tapeout', 'run', s === 'mint' ? t('step.mint') : t('step.tapeout')) });
      circuit = c;
      saveJob({ account: me, circuit: { processor: c.processor, id: String(c.id) }, label });
      mark(cur, 'done', t('step.tapeout') + ` · #${c.id}`);
    }
    let s = await pub.circuitState(circuit.processor, circuit.id, me);
    if (!s.mine) throw new Error(t('ex.notyours', { holder: short(s.holder) }));
    cur = 'open'; mark(cur, 'run');
    if (!s.opened) { const costs = await pub.circuitCosts(circuit.processor); await send(pub.openTx(circuit.processor, circuit.id, costs.openFee)); }
    mark(cur, 'done');
    cur = 'bind'; mark(cur, 'run');
    if (!s.live) {
      const fee = await rpc.call(cfg.tapekit.binding, 'monthlyFee()', [], ['uint256']).catch(() => 0n);
      const cpu = await pub.cpuNumber(circuit.processor);
      await send(pub.bindTx(`${circuit.id}.2.${cpu}.tape`, s.container, fee === 0n ? 120 : 12, fee));
    }
    mark(cur, 'done');
    cur = 'files'; mark(cur, 'run');
    await pub.writeFiles(send, s.container, plan, { onProgress: (p) => mark('files', 'run', t('step.files', { done: p.done, total: p.total })) });
    mark(cur, 'done');
    if (spa) {
      cur = 'fallback'; mark(cur, 'run');
      const fb = await rpc.call(cfg.tapekit.registry, 'fallbackPath(address)', [s.container], ['string']).catch(() => '');
      if (fb !== 'index.html') await send(pub.fallbackTx(s.container, 'index.html'));
      mark(cur, 'done');
    }
    const node = nodeOf(label);
    cur = 'register'; mark(cur, 'run');
    const lk = await chain.lookup(label);
    if (!(sameAddr(lk.owner, me) && lk.live)) await send(chain.tx.register(label, me, years, lk.yearly * BigInt(years)));
    mark(cur, 'done');
    cur = 'target'; mark(cur, 'run');
    const rec = await chain.record(node);
    if (!(rec.target && sameAddr(rec.target.processor, circuit.processor) && rec.target.tokenId === BigInt(circuit.id))) await send(chain.tx.setTarget(node, circuit.processor, circuit.id));
    mark(cur, 'done');
    try { localStorage.removeItem(PUB_KEY); } catch {}
    const url = siteUrl(label);
    const copy = h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(url); copy.textContent = t('pub.copied'); } catch {} } }, t('pub.copy'));
    mount(end, h('div', { class: 'card done' }, h('p', {}, t('pub.done')), h('a', { class: 'big-link', href: url, target: '_blank', rel: 'noopener' }, hostOf(label)), h('div', { class: 'actions' }, copy, h('a', { class: 'btn', href: `#/name/${label}` }, t('manage.title')), h('a', { class: 'btn', href: '#/publish' }, t('pub.again')))));
  } catch (e) {
    mark(cur, 'fail');
    setMsg(box, 'err', e.message || explainRevert(e), e.hash && txLink(e.hash));
    mount(end, h('button', { class: 'btn primary', onclick: () => runPublish(root, { plan, circuit, label, years, look, spa }) }, t('pub.retry')));
  }
}

// ---------------------------------------------------------------- admin (owner handover)

async function viewAdmin() {
  if (!chain.deployed) return h('section', {}, notDeployedBanner());
  const rows = [];
  for (const [name, addr] of [['DotChip', cfg.dotchip], ['Registrar', cfg.registrar]]) {
    const [owner, pending] = await Promise.all([rpc.call(addr, 'owner()', [], ['address']), rpc.call(addr, 'pendingOwner()', [], ['address'])]);
    const canAccept = pending !== ZERO && sameAddr(pending, wallet.account);
    rows.push(h('div', { class: 'card' },
      h('h3', {}, name), h('dl', {},
        h('dt', {}, t('admin.owner')), h('dd', {}, h('code', {}, owner)),
        h('dt', {}, t('admin.pending')), h('dd', {}, h('code', {}, pending === ZERO ? '—' : pending))),
      canAccept ? txButton(t('admin.accept', { name }), () => ({ to: addr, data: '0x79ba5097', value: 0n }), { onDone: route }) : null));
  }
  return h('section', {}, h('h1', {}, t('admin.title')), h('p', { class: 'muted' }, t('admin.d')),
    !wallet.connected ? h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); route(); } }, t('nav.connect')) : null, rows);
}

// ---------------------------------------------------------------- router

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const [path, qs] = (location.hash.replace(/^#\/?/, '') || '').split('?');
  const [view, param] = path.split('/');
  const query = new URLSearchParams(qs || '');
  let el;
  try {
    if (view === 'name' && param) el = await viewName(decodeURIComponent(param));
    else if (view === 'claim' && param) el = await viewClaim(decodeURIComponent(param));
    else if (view === 'me') el = await viewMe();
    else if (view === 'admin') el = await viewAdmin();
    else if (view === 'publish') el = viewPublish(query);
    else if (view === 'existing') el = viewExisting();
    else el = viewHome();
  } catch (e) {
    el = h('section', {}, h('p', { class: 'err' }, e.message || explainRevert(e)));
  }
  if (seq === routeSeq) mount(app(), el);
}

async function boot() {
  setLang(getLang());
  cfg = await (await fetch('./config.json', { cache: 'no-store' })).json();
  installForkWallet(cfg);
  rpc = createRpc(cfg.rpcs);
  chain = createChain(cfg, rpc);
  pub = createPublisher(cfg, rpc);
  wallet = createWallet({ rpc, chain: cfg });
  wallet.onChange(() => { renderHeader(); route(); });
  renderHeader();
  renderFooter();
  window.addEventListener('hashchange', route);
  await route();
  wallet.reconnect().catch(() => {});
  window.__dotchip = { cfg, rpc, chain, pub, wallet }; // for debugging and tests
}

boot().catch((e) => mount(app(), h('p', { class: 'err' }, String(e?.message || e))));
