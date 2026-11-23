// Dashboard (my names), connect an existing site, subname claim, contract ownership.
import { h, mount, debounce, fmtDate } from '../ui.js';
import { t } from '../i18n.js';
import { explainRevert } from '../wallet.js';
import { nodeOf, labelError, cleanLabel, fmtOKB, short, sameAddr, ZERO } from '../chain.js';
import { S, nav, icon, siteUrl, hostOf, txButton, statusPill, notDeployedBanner, yearsSelect, connectFlow } from '../core.js';
import { resolveSiteRef, fabxSite } from './name.js';

const connectCard = (msg) => h('div', { class: 'empty' }, icon('wallet', 32), h('h3', {}, t('nav.connect')), h('p', { class: 'muted' }, msg), h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); nav.route(); } }, t('nav.connect')));

// ---------------------------------------------------------------- dashboard

export async function viewMe() {
  if (!S.chain.deployed) return h('div', { class: 'wrap page' }, notDeployedBanner());
  if (!S.wallet.connected) return h('div', { class: 'wrap page' }, connectCard(t('me.connect')));
  const [names, primary, owed] = await Promise.all([S.chain.myNames(S.wallet.account), S.chain.primaryName(S.wallet.account), S.chain.owed(S.wallet.account)]);
  const held = names.filter((n) => n.held).sort((a, b) => a.expires - b.expires);
  const now = Date.now() / 1000;
  const slug = (n) => (n.isTop ? n.label : n.name.replace(/\.chip$/, ''));
  return h('div', { class: 'wrap page' },
    h('div', { class: 'page-head row-between' },
      h('div', {}, h('h1', {}, t('me.title')), h('p', { class: 'muted' }, t('me.sub', { n: held.length }))),
      h('a', { class: 'btn primary', href: '#/publish' }, icon('sparkle', 18), t('path.new.t'))),
    owed > 0n ? h('div', { class: 'panel highlight row-between' }, h('div', {}, h('b', {}, t('me.owed', { amount: fmtOKB(owed, 6) })), h('p', { class: 'muted small' }, t('me.owed.d'))), txButton(t('me.withdraw'), () => S.chain.tx.withdraw(), { onDone: nav.route })) : null,
    held.length
      ? h('div', { class: 'cards' }, held.map((n) => {
        const soon = n.isTop && n.expires - now < 30 * 86400;
        return h('div', { class: 'name-card' },
          h('div', { class: 'nc-top' }, h('div', { class: 'avatar sm', 'aria-hidden': 'true' }, (n.label[0] || '?').toUpperCase()),
            h('div', {}, h('a', { class: 'nc-name', href: `#/name/${slug(n)}` }, n.name), h('div', { class: 'muted small mono' }, hostOf(n.host)))),
          h('div', { class: 'nc-pills' }, statusPill(n), n.name === primary ? h('span', { class: 'pill good' }, t('me.primary')) : null, soon ? h('span', { class: 'pill warn' }, t('me.renew-soon')) : null),
          h('div', { class: 'muted small' }, icon('clock', 14), ' ', t('name.expires-on', { date: fmtDate(n.expires) })),
          h('div', { class: 'nc-actions' },
            h('a', { class: 'btn ghost sm', href: siteUrl(n.host), target: '_blank', rel: 'noopener' }, icon('external', 14), t('me.open')),
            h('a', { class: 'btn ghost sm', href: `#/name/${slug(n)}` }, t('me.manage'))));
      }))
      : h('div', { class: 'empty' }, icon('globe', 32), h('h3', {}, t('me.empty')), h('p', { class: 'muted' }, t('me.empty.d')), h('div', { class: 'result-actions center' }, h('a', { class: 'btn primary', href: '#/publish' }, t('path.new.t')), h('a', { class: 'btn ghost', href: '#/' }, t('cta.search')))));
}

// ---------------------------------------------------------------- existing site

export function viewExisting() {
  const input = h('input', { placeholder: '1.2.344', autocomplete: 'off', 'aria-label': t('ex.input') });
  const out = h('div', {});
  const check = async () => {
    mount(out, h('div', { class: 'skeleton' }));
    try {
      const c = await resolveSiteRef(input.value);
      const st = await S.pub.circuitState(c.processor, c.id, S.wallet.account);
      if (!st.holder) throw new Error(t('err.NotACircuit'));
      const fabx = await fabxSite(c.processor, c.id).catch(() => null);
      const facts = h('div', { class: 'facts' },
        st.paths ? h('div', { class: 'fact good' }, icon('check', 16), t('ex.tapekit', { n: st.paths }), st.live ? null : h('span', { class: 'muted' }, ' · ', t('ex.inactive'))) : null,
        fabx ? h('div', { class: 'fact good' }, icon('check', 16), t('ex.fabx')) : null,
        !st.paths && !fabx ? h('div', { class: 'fact' }, t('ex.nosite')) : null,
        h('div', { class: 'fact' }, t('ex.holder'), ' ', h('code', {}, short(st.holder))));
      if (!S.wallet.connected) return mount(out, facts, connectCard(t('ex.connect')));
      if (!st.mine) return mount(out, facts, h('p', { class: 'err' }, t('ex.notyours', { holder: short(st.holder) })));
      mount(out, facts, h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, t('ex.pick')), h('p', { class: 'muted small' }, t('ex.pick.d'))),
        namePicker(async (label, look, years) => {
          const txs = [];
          if (!sameAddr(look.owner, S.wallet.account)) txs.push(S.chain.tx.register(label, S.wallet.account, years, look.yearly * BigInt(years)));
          txs.push(S.chain.tx.setTarget(nodeOf(label), c.processor, c.id));
          return txs;
        })));
    } catch (e) {
      mount(out, h('p', { class: 'err' }, e.message || explainRevert(e)));
    }
  };
  return h('div', { class: 'wrap page narrow' },
    notDeployedBanner(),
    h('div', { class: 'page-head' }, h('h1', {}, t('ex.title')), h('p', { class: 'muted' }, t('ex.d'))),
    h('div', { class: 'panel' },
      h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); check(); } }, input, h('button', { class: 'btn primary' }, t('ex.check'))),
      h('p', { class: 'muted small' }, t('ex.examples'))),
    out);
}

function namePicker(build) {
  const input = h('input', { placeholder: t('home.placeholder'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': t('pub.s2') });
  const info = h('div', { class: 'name-check' });
  let years = 1, look = null;
  const check = debounce(async () => {
    const l = cleanLabel(input.value);
    look = null;
    const e = labelError(l, 3);
    if (e) return mount(info, h('span', { class: 'err' }, t(e, { min: 3 })));
    const r = await S.chain.lookup(l);
    if (cleanLabel(input.value) !== l) return;
    look = r;
    if (sameAddr(r.owner, S.wallet.account)) return mount(info, h('span', { class: 'ok' }, t('pub.name.owned')));
    if (r.available) return mount(info, h('span', { class: 'ok' }, t('search.available', { name: l + '.chip' }), ' · ', t('search.per-year', { price: fmtOKB(r.yearly) })));
    look = null;
    mount(info, h('span', { class: 'err' }, r.reserved ? t('search.reserved', { name: l + '.chip' }) : t('search.taken', { name: l + '.chip' })));
  }, 280);
  input.addEventListener('input', check);
  return h('div', {},
    h('div', { class: 'search compact' }, input, h('span', { class: 'suffix' }, '.chip')), info,
    h('label', { class: 'field' }, h('span', {}, t('name.years')), yearsSelect((y) => { years = y; })),
    txButton(t('manage.site.set'), () => { if (!look) throw new Error(t('label.chars')); return build(cleanLabel(input.value), look, years); }, {
      onDone: () => { location.hash = `#/name/${cleanLabel(input.value)}`; },
    }));
}

// ---------------------------------------------------------------- subname claim

const PIN_KEYS = ['pin.6', 'pin.7', 'pin.8', 'pin.9', 'pin.10'];

export async function viewClaim(param) {
  const parentLabel = cleanLabel(param);
  if (!S.chain.deployed) return h('div', { class: 'wrap page' }, notDeployedBanner());
  const parent = nodeOf(parentLabel);
  const r = await S.chain.record(parent);
  const name = parentLabel + '.chip';
  if (!r || !r.live) return h('div', { class: 'wrap page' }, h('h1', {}, name), h('p', {}, t('name.not-found')));
  if (!r.policy) return h('div', { class: 'wrap page narrow' }, h('h1', {}, t('claim.title', { name })), h('p', { class: 'muted' }, t('claim.closed', { name })));
  const input = h('input', { class: 'search-input', placeholder: 'you', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': t('claim.label') });
  const viz = h('div', {});
  const action = h('div', {});
  const update = debounce(async () => {
    const l = cleanLabel(input.value);
    const e = l && labelError(l, 1);
    if (!l) { mount(viz); mount(action); return; }
    if (e) { mount(viz, h('p', { class: 'err' }, t(e, { min: 1 }))); mount(action); return; }
    if (!S.wallet.connected) { mount(viz, h('p', { class: 'muted' }, t('claim.connect'))); mount(action, h('button', { class: 'btn primary', onclick: async () => { await connectFlow(); update(); } }, t('nav.connect'))); return; }
    const pv = await S.chain.policyView(parent, l, S.wallet.account);
    if (cleanLabel(input.value) !== l) return;
    const len = pv.bits & 63;
    mount(viz, h('div', { class: 'circuit-card' },
      h('div', { class: 'cc-col' }, h('div', { class: 'eyebrow' }, t('claim.pins')),
        h('div', { class: 'pin on' }, h('i'), h('span', {}, t('pin.len')), h('b', { class: 'mono' }, len)),
        PIN_KEYS.map((k, i) => { const on = (pv.bits >> (6 + i)) & 1; return h('div', { class: 'pin' + (on ? ' on' : '') }, h('i'), h('span', {}, t(k)), h('b', { class: 'mono' }, on ? t('common.yes') : t('common.no'))); })),
      h('div', { class: 'cc-chip' }, icon('chip', 28), h('code', {}, `#${r.policy.circuitId}`), h('small', { class: 'muted' }, short(r.policy.processor))),
      h('div', { class: 'cc-col out' }, h('div', { class: 'eyebrow' }, t('claim.decision')), h('div', { class: 'verdict ' + (pv.allowed ? 'ok' : 'err') }, pv.allowed ? t('claim.allow') : t('claim.deny')))));
    const full = `${l}.${name}`;
    mount(action, pv.allowed
      ? txButton(r.policy.price ? t('claim.btn', { name: full, price: fmtOKB(r.policy.price, 6) }) : t('claim.btn.free', { name: full }), () => S.chain.tx.registerSub(parent, l, S.wallet.account, r.policy.price), {
        cls: 'btn primary lg',
        onDone: () => mount(action, h('div', { class: 'panel done-card' }, h('div', { class: 'done-ico' }, icon('check', 28)), h('p', {}, t('claim.done', { name: full })), h('a', { class: 'big-link', href: siteUrl(`${l}-${parentLabel}`), target: '_blank', rel: 'noopener' }, hostOf(`${l}-${parentLabel}`)))),
      })
      : h('p', { class: 'muted small' }, t('claim.denied.d')));
  }, 280);
  input.addEventListener('input', update);
  return h('div', { class: 'wrap page narrow' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, t('claim.eyebrow')), h('h1', {}, t('claim.title', { name })), h('p', { class: 'muted' }, t('claim.d'))),
    h('div', { class: 'panel' },
      h('div', { class: 'search compact' }, input, h('span', { class: 'suffix' }, '.' + name)),
      r.policy.price ? h('p', { class: 'muted small' }, t('claim.price', { price: fmtOKB(r.policy.price, 6) })) : null,
      viz, action));
}

// ---------------------------------------------------------------- contract ownership

export async function viewAdmin() {
  if (!S.chain.deployed) return h('div', { class: 'wrap page' }, notDeployedBanner());
  const rows = [];
  for (const [name, addr] of [['DotChip', S.cfg.dotchip], ['Registrar', S.cfg.registrar]]) {
    const [owner, pending] = await Promise.all([S.rpc.call(addr, 'owner()', [], ['address']), S.rpc.call(addr, 'pendingOwner()', [], ['address'])]);
    const canAccept = pending !== ZERO && sameAddr(pending, S.wallet.account);
    rows.push(h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h3', {}, name), h('code', { class: 'muted small' }, addr)),
      h('dl', { class: 'dl' },
        h('dt', {}, t('admin.owner')), h('dd', {}, h('code', {}, owner)),
        h('dt', {}, t('admin.pending')), h('dd', {}, h('code', {}, pending === ZERO ? '—' : pending))),
      canAccept ? txButton(t('admin.accept', { name }), () => ({ to: addr, data: '0x79ba5097', value: 0n }), { onDone: nav.route }) : null));
  }
  return h('div', { class: 'wrap page narrow' }, h('div', { class: 'page-head' }, h('h1', {}, t('admin.title')), h('p', { class: 'muted' }, t('admin.d'))),
    !S.wallet.connected ? connectCard(t('admin.connect')) : null, rows);
}
