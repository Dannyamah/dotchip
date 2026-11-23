// One name: header card (status, open site) + tabs. Owners get Website / Profile / Subnames / Settings.
import { h, mount, fmtDate } from '../ui.js';
import { t } from '../i18n.js';
import { explainRevert } from '../wallet.js';
import { nodeOf, subnodeOf, labelError, cleanLabel, fmtOKB, short, sameAddr, ZERO } from '../chain.js';
import { parseSiteRef } from '../publish.js';
import { S, icon, siteUrl, hostOf, addrLink, okbToWei, txButton, statusPill, notDeployedBanner, yearsSelect, ext, connectFlow } from '../core.js';

export async function resolveSiteRef(raw) {
  const ref = parseSiteRef(raw);
  if (!ref) throw new Error(t('site.ref-help'));
  if (ref.kind === 'circuit') return { processor: ref.processor, id: ref.id };
  const processor = await S.rpc.call(S.cfg.factory, 'cpuAt(uint256)', [ref.cpu], ['address']);
  return { processor, id: ref.id };
}

/** The circuit's FabX container, if FabX's registry holds a published CID for it (an unpublished container returns ""). */
export async function fabxSite(processor, id) {
  const container = await S.rpc.call(S.cfg.fabx.opener, 'accountOf(address,uint256)', [processor, id], ['address']);
  const [cid] = await S.rpc.call(S.cfg.fabx.sites, 'site(address)', [container], ['string', 'uint256', 'address', 'uint256']);
  return cid ? container : null;
}

const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint ? h('small', { class: 'muted' }, hint) : null);
const section = (title, desc, ...kids) => h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), desc ? h('p', { class: 'muted small' }, desc) : null), ...kids);

function registerCard(label, yearly, onDone) {
  let years = 1;
  const total = h('strong', {}, fmtOKB(yearly));
  return h('div', { class: 'panel register' },
    h('div', { class: 'panel-head' }, h('span', { class: 'pill good' }, h('i', { class: 'dot' }), t('search.available-pill')), h('h3', {}, t('reg.title', { name: label + '.chip' })), h('p', { class: 'muted small' }, t('reg.d'))),
    h('div', { class: 'reg-row' }, field(t('name.years'), yearsSelect((y) => { years = y; total.textContent = fmtOKB(yearly * BigInt(y)); })),
      h('div', { class: 'reg-total' }, h('span', { class: 'muted small' }, t('name.total')), h('div', {}, total, ' OKB'))),
    txButton(t('name.register', { name: label + '.chip' }), () => S.chain.tx.register(label, S.wallet.account, years, yearly * BigInt(years)), { onDone, cls: 'btn primary lg' }),
    h('div', { class: 'or' }, h('span', {}, t('common.or'))),
    h('a', { class: 'btn ghost', href: `#/publish?name=${label}` }, icon('sparkle', 18), t('reg.with-site')));
}

function websiteTab(r, refresh) {
  const ref = h('input', { placeholder: t('site.ref-ph'), value: r.target ? `${r.target.processor}#${r.target.tokenId}` : '' });
  return h('div', {},
    section(t('site.title'), t('site.d'),
      r.target
        ? h('div', { class: 'kv' }, h('span', { class: 'muted' }, t('site.current')), h('code', {}, `${short(r.target.processor)} #${r.target.tokenId}`), statusPill(r))
        : h('p', { class: 'muted' }, t('status.none')),
      h('div', { class: 'grid2' },
        h('a', { class: 'choice', href: `#/publish?name=${r.isTop ? r.label : r.host}` }, icon('sparkle', 22), h('b', {}, t('site.new.t')), h('span', { class: 'muted small' }, t('site.new.d'))),
        h('div', { class: 'choice' }, icon('link', 22), h('b', {}, t('site.link.t')), h('span', { class: 'muted small' }, t('site.link.d')),
          ref, txButton(t('manage.site.set'), async () => { const c = await resolveSiteRef(ref.value); return S.chain.tx.setTarget(r.node, c.processor, c.id); }, { onDone: refresh }))),
      r.target ? txButton(t('manage.site.clear'), () => S.chain.tx.clearTarget(r.node), { cls: 'btn ghost danger', onDone: refresh }) : null));
}

function profileTab(r, refresh) {
  const fields = [['description', 'textarea', 'profile.description'], ['url', 'input', 'profile.url'], ['com.twitter', 'input', 'profile.twitter'], ['com.github', 'input', 'profile.github']];
  const inputs = Object.fromEntries(fields.map(([k, tag, lbl]) => [k, h(tag, { placeholder: t(lbl + '.ph'), value: r.text[k] || '', rows: 3, 'data-key': k })]));
  const addr = h('input', { placeholder: '0x…', value: r.addr || '' });
  return h('div', {},
    section(t('manage.profile'), t('manage.profile.d'),
      fields.map(([k, , lbl]) => field(t(lbl), inputs[k])),
      txButton(t('manage.save'), () => {
        const changed = Object.entries(inputs).filter(([k, el]) => (r.text[k] || '') !== el.value.trim());
        return changed.length ? changed.map(([k, el]) => S.chain.tx.setText(r.node, k, el.value.trim())) : null;
      }, { onDone: refresh })),
    section(t('manage.wallet'), t('manage.wallet.d', { name: r.name }),
      h('div', { class: 'row' }, addr, h('button', { class: 'btn ghost', onclick: () => { addr.value = S.wallet.account; } }, t('manage.wallet.me'))),
      txButton(t('manage.save'), () => S.chain.tx.setAddr(r.node, addr.value.trim()), { onDone: refresh })));
}

function subnamesTab(r, refresh) {
  const node = r.node, cur = r.policy, c = S.cfg.circuits, P = S.cfg.processor;
  let mode = !cur ? 'closed' : sameAddr(cur.processor, P) && cur.circuitId === BigInt(c.holders) ? 'holders' : sameAddr(cur.processor, P) && cur.circuitId === BigInt(c.allowlist) ? 'allowlist' : 'custom';
  const price = h('input', { placeholder: '0', inputmode: 'decimal', value: cur ? fmtOKB(cur.price, 18) : '', 'aria-label': t('sub.price') });
  const gate = h('input', { placeholder: '0x…', value: cur?.gateToken || '' });
  const list = h('textarea', { placeholder: '0x…\n0x…', rows: 4 });
  const proc = h('input', { placeholder: '0x…', value: mode === 'custom' ? cur.processor : '' });
  const cid = h('input', { placeholder: '#', inputmode: 'numeric', value: mode === 'custom' ? String(cur.circuitId) : '' });
  const extra = h('div', {});
  const show = () => mount(extra,
    mode !== 'closed' ? field(t('sub.price'), price, t('sub.price.hint')) : null,
    mode === 'holders' ? field(t('sub.gate'), gate, t('sub.gate.hint')) : null,
    mode === 'allowlist' ? field(t('sub.addresses'), list) : null,
    mode === 'custom' ? [field(t('sub.processor'), proc), field(t('sub.circuit'), cid), field(t('sub.gate'), gate)] : null);
  const opts = ['closed', 'allowlist', 'holders', 'custom'].map((m) => h('label', { class: 'opt' },
    h('input', { type: 'radio', name: 'pol', value: m, checked: mode === m, onchange: () => { mode = m; show(); } }),
    h('div', {}, h('b', {}, t('sub.' + m)), h('span', { class: 'muted small' }, t('sub.' + m + '.d')))));
  show();
  const subLabel = h('input', { placeholder: 'blog', 'aria-label': t('sub.label') });
  const subTo = h('input', { placeholder: '0x…', value: S.wallet.account || '', 'aria-label': t('sub.to') });
  return h('div', {},
    section(t('sub.title'), t('sub.d', { name: r.name }),
      h('div', { class: 'opts' }, opts), extra,
      txButton(t('sub.save'), () => {
        const p = okbToWei(price.value);
        if (mode === 'closed') return S.chain.tx.setPolicy(node, ZERO, 0n, 0n, ZERO);
        if (mode === 'holders') {
          if (!/^0x[0-9a-fA-F]{40}$/.test(gate.value.trim())) throw new Error(t('sub.gate.required'));
          return S.chain.tx.setPolicy(node, P, BigInt(c.holders), p, gate.value.trim());
        }
        if (mode === 'allowlist') {
          const addrs = list.value.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
          const bad = addrs.find((a) => !/^0x[0-9a-fA-F]{40}$/.test(a));
          if (bad) throw new Error(t('err.bad-address', { a: bad }));
          const txs = [S.chain.tx.setPolicy(node, P, BigInt(c.allowlist), p, ZERO)];
          if (addrs.length) txs.push(S.chain.tx.setAllowlist(node, addrs, true));
          return txs;
        }
        return S.chain.tx.setPolicy(node, proc.value.trim(), BigInt(cid.value.trim() || '0'), p, gate.value.trim() || ZERO);
      }, { onDone: refresh }),
      cur ? h('div', { class: 'share' }, icon('link', 18), h('span', {}, t('sub.share')), h('a', { href: `#/claim/${r.label}` }, `${location.origin}/#/claim/${r.label}`)) : null),
    section(t('sub.create'), t('sub.create.d'),
      h('div', { class: 'row' }, subLabel, h('span', { class: 'muted mono' }, '.' + r.name)),
      field(t('sub.to'), subTo),
      txButton(t('sub.create.btn'), () => {
        const l = cleanLabel(subLabel.value);
        const e = labelError(l, 1);
        if (e) throw new Error(t(e, { min: 1 }));
        return S.chain.tx.registerSub(node, l, subTo.value.trim(), 0n);
      }, { onDone: refresh })));
}

function settingsTab(r, refresh) {
  const primarySlot = h('div', {}, h('p', { class: 'muted small' }, t('common.loading')));
  S.chain.primaryName(S.wallet.account).then((p) => mount(primarySlot, p === r.name
    ? h('p', { class: 'ok' }, icon('check', 16), ' ', t('manage.primary.is'))
    : txButton(t('manage.primary.set'), () => S.chain.tx.setPrimary(r.node), { onDone: () => { nav.header(); refresh(); } })));
  return h('div', {},
    r.isTop ? renewPanel(r, refresh) : null,
    section(t('manage.primary'), t('manage.primary.d', { name: r.name }), primarySlot));
}

function renewPanel(r, refresh) {
  let years = 1, yearly = 0n;
  const total = h('strong', {}, '…');
  S.rpc.call(S.cfg.registrar, 'price(string,uint256)', [r.label, 1], ['uint256', 'uint8']).then(([p]) => { yearly = p; total.textContent = fmtOKB(p * BigInt(years)); });
  return section(t('manage.renew'), t('manage.renew.d', { date: fmtDate(r.expires) }),
    h('div', { class: 'reg-row' }, field(t('name.years'), yearsSelect((y) => { years = y; total.textContent = fmtOKB(yearly * BigInt(y)); })),
      h('div', { class: 'reg-total' }, h('span', { class: 'muted small' }, t('name.total')), h('div', {}, total, ' OKB'))),
    txButton(t('manage.renew'), () => S.chain.tx.renew(r.label, years, yearly * BigInt(years)), { onDone: refresh }));
}

const nav = { header: () => {} };
export const setHeaderHook = (f) => { nav.header = f; };

function nameHeader(r, mine) {
  const daysLeft = Math.floor((r.expires * 1000 - Date.now()) / 86400000);
  return h('div', { class: 'name-head' },
    h('div', { class: 'avatar', 'aria-hidden': 'true' }, (r.label[0] || '?').toUpperCase()),
    h('div', { class: 'name-meta' },
      h('h1', {}, r.name),
      h('div', { class: 'meta-row' }, statusPill(r),
        h('span', { class: 'muted small' }, icon('clock', 14), ' ', t('name.expires-on', { date: fmtDate(r.expires) })),
        mine ? h('span', { class: 'pill good' }, t('name.yours')) : h('span', { class: 'muted small' }, t('name.owner'), ' ', S.cfg.local ? short(r.owner) : ext(addrLink(r.owner), short(r.owner)))),
      r.text.description ? h('p', { class: 'muted' }, r.text.description) : null,
      mine && r.live && daysLeft < 30 ? h('div', { class: 'banner' }, t('name.expiring', { n: Math.max(0, daysLeft) })) : null),
    h('div', { class: 'name-cta' },
      h('a', { class: 'btn primary', href: siteUrl(r.host), target: '_blank', rel: 'noopener' }, icon('external', 16), t('name.open', { host: hostOf(r.host) }))));
}

export async function viewName(param, query) {
  const label = cleanLabel(param);
  const isSub = label.includes('.');
  if (!S.chain.deployed) return h('div', { class: 'wrap page' }, notDeployedBanner());
  let node;
  if (isSub) {
    const [sub, parent] = label.split('.');
    node = subnodeOf(nodeOf(parent), sub);
  } else {
    const e = labelError(label, 3);
    if (e) return h('div', { class: 'wrap page' }, h('p', { class: 'err' }, t(e, { min: 3 })));
    node = nodeOf(label);
  }
  const root = h('div', { class: 'wrap page' }, h('div', { class: 'skeleton tall' }));
  let tab = query.get('tab') || 'overview';
  const refresh = async () => {
    const [r, look] = await Promise.all([S.chain.record(node), isSub ? null : S.chain.lookup(label)]);
    if (!r || !r.held) {
      if (isSub) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('name.not-found')));
      if (look.reserved) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('search.reserved', { name: label + '.chip' })));
      if (!look.available) return mount(root, h('h1', {}, label + '.chip'), h('p', {}, t('search.host-taken', { name: label + '.chip' })));
      return mount(root, h('div', { class: 'narrow' }, registerCard(label, look.yearly, refresh)));
    }
    const mine = sameAddr(r.owner, S.wallet.account);
    const tabs = mine && r.live ? ['overview', 'website', 'profile', ...(r.isTop ? ['subnames'] : []), 'settings'] : ['overview'];
    if (!tabs.includes(tab)) tab = 'overview';
    const body = h('div', { class: 'tab-body' });
    const draw = () => {
      tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      mount(body,
        tab === 'overview' ? overview(r, mine) :
        tab === 'website' ? websiteTab(r, refresh) :
        tab === 'profile' ? profileTab(r, refresh) :
        tab === 'subnames' ? subnamesTab(r, refresh) :
        settingsTab(r, refresh));
    };
    const tabBar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map((k) => h('button', { role: 'tab', dataset: { tab: k }, onclick: () => { tab = k; draw(); } }, t('tab.' + k))));
    mount(root, nameHeader(r, mine), tabs.length > 1 ? tabBar : null, body, !mine && r.isTop ? renewPanel(r, refresh) : null);
    draw();
  };
  refresh().catch((e) => mount(root, h('p', { class: 'err' }, explainRevert(e))));
  return root;
}

function overview(r, mine) {
  const rows = [
    [t('name.site'), r.target ? h('span', {}, h('code', {}, `${short(r.target.processor)} #${r.target.tokenId}`), ' ', statusPill(r)) : h('span', { class: 'muted' }, t('status.none'))],
    [t('name.address'), h('code', {}, hostOf(r.host))],
    r.addr ? [t('name.wallet'), h('code', {}, r.addr)] : null,
    r.text.url ? [t('profile.url'), ext(r.text.url, r.text.url)] : null,
    r.text['com.twitter'] ? ['X', h('span', {}, r.text['com.twitter'])] : null,
    r.text['com.github'] ? ['GitHub', h('span', {}, r.text['com.github'])] : null,
    [t('name.owner'), h('code', {}, r.owner)],
  ].filter(Boolean);
  return h('div', {},
    h('div', { class: 'panel' }, h('dl', { class: 'dl' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
    mine && r.live && !r.target ? h('div', { class: 'panel highlight' }, h('div', { class: 'panel-head' }, h('h3', {}, t('name.next.t')), h('p', { class: 'muted small' }, t('name.next.d'))),
      h('div', { class: 'result-actions' }, h('a', { class: 'btn primary', href: `#/publish?name=${r.isTop ? r.label : r.host}` }, icon('sparkle', 18), t('site.new.t')), h('a', { class: 'btn ghost', href: `#/name/${r.isTop ? r.label : r.name.replace(/\.chip$/, '')}?tab=website` }, t('site.link.t')))) : null,
    r.isTop && r.policy && !mine ? h('div', { class: 'panel highlight' }, h('div', { class: 'panel-head' }, h('h3', {}, t('claim.cta.t', { name: r.name })), h('p', { class: 'muted small' }, t('claim.cta.d'))), h('a', { class: 'btn primary', href: `#/claim/${r.label}` }, t('claim.cta.btn'))) : null,
    !S.wallet.connected ? h('p', { class: 'muted small' }, t('name.connect-hint'), ' ', h('button', { class: 'link-btn', onclick: connectFlow }, t('nav.connect'))) : null);
}
