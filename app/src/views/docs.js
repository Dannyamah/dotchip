// Docs: sidebar contents + sections that can be linked to (#/docs/<id>). Addresses come from config; prices and fees are read live.
import { h, mount } from '../ui.js';
import { t, getLang } from '../i18n.js';
import { fmtOKB } from '../chain.js';
import { S, icon, ext, addrLink } from '../core.js';
import { DOCS } from '../docs-content.js';

const MARKET = '0x0BC37F95aE57bb20e995D425d46D6df9f22Bd7a1';

/** `code` and **bold** inside text; everything else stays plain text (no HTML parsing). */
function inline(text) {
  const out = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? h('code', {}, m[1]) : m[2] !== undefined ? h('strong', {}, m[2]) : h('em', {}, m[3]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function block(b) {
  if (b.p) return h('p', {}, inline(b.p));
  if (b.ul) return h('ul', {}, b.ul.map((x) => h('li', {}, inline(x))));
  if (b.ol) return h('ol', {}, b.ol.map((x) => h('li', {}, inline(x))));
  if (b.note) return h('div', { class: 'doc-note' }, icon('sparkle', 18), h('p', {}, inline(b.note)));
  if (b.code) return h('pre', { class: 'doc-code' }, h('code', {}, b.code));
  if (b.table) return h('div', { class: 'doc-table' }, h('table', {}, h('thead', {}, h('tr', {}, b.table.head.map((x) => h('th', {}, x)))), h('tbody', {}, b.table.rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, inline(c))))))));
  if (b.live) return liveBlock(b.live);
  return null;
}

// A deep link (#/docs/<id>) stays on its section while live tables above it finish loading and change height,
// until the reader scrolls on their own.
let anchorId = null;
const realign = () => { if (anchorId) document.getElementById(anchorId)?.scrollIntoView(); };
const release = () => { anchorId = null; };

const L = (en, zh) => (getLang() === 'zh' ? zh : en);
const loading = () => h('div', { class: 'skeleton' });

function liveBlock(kind) {
  const el = h('div', { class: 'doc-live' }, loading());
  const fail = () => mount(el, h('p', { class: 'muted small' }, L('Couldn\'t read X Layer just now. Reload to try again.', '暂时读不到 X Layer，请刷新重试。')));
  if (kind === 'prices') {
    if (!S.chain.deployed) { mount(el); return el; }
    Promise.all([0, 1, 2, 3].map((i) => S.rpc.call(S.cfg.registrar, 'yearlyPrice(uint8)', [i], ['uint256']))).then((p) => {
      const rows = [[L('6–32 characters', '6–32 个字符'), 0], [L('5 characters', '5 个字符'), 1], [L('4 characters', '4 个字符'), 2], [L('3 characters', '3 个字符'), 3]];
      mount(el, liveBadge(), h('div', { class: 'doc-table' }, h('table', {},
        h('thead', {}, h('tr', {}, [L('Name length', '名字长度'), L('Tier', '档位'), L('Per year', '每年')].map((x) => h('th', {}, x)))),
        h('tbody', {}, rows.map(([k, tier]) => h('tr', {}, h('td', {}, k), h('td', {}, String(tier)), h('td', { class: 'mono' }, fmtOKB(p[tier], 6), ' OKB')))))));
      realign();
    }).catch(fail);
  }
  if (kind === 'costs') {
    const c = S.cfg;
    (async () => {
      const tr = await S.rpc.call(c.processor, 'transistors()', [], ['address']);
      const [mint, fee, tape, open, bind] = await Promise.all([
        S.rpc.call(tr, 'mintPrice()', [], ['uint256']), S.rpc.call(tr, 'protocolFee()', [], ['uint256']),
        S.rpc.call(c.processor, 'TAPEOUT_FEE()', [], ['uint256']), S.rpc.call(c.tapekit.opener, 'FEE()', [], ['uint256']),
        S.rpc.call(c.tapekit.binding, 'monthlyFee()', [], ['uint256']).catch(() => 0n),
      ]);
      const cheapest = S.chain.deployed ? await S.rpc.call(c.registrar, 'yearlyPrice(uint8)', [0], ['uint256']) : null;
      const rows = [
        [L('NAND gate on processor #344 (TapeOut)', '344 号处理器上的 NAND 门（TapeOut）'), mint + fee],
        [L('Tape-out fee, processor #344 (TapeOut)', '流片费，344 号处理器（TapeOut）'), tape],
        [L('Open a container, once per circuit (TapeKit)', '开通容器，每个电路一次（TapeKit）'), open],
        [L('Switch a site on, per month (TapeKit DomainBinding)', '启用网站，每月（TapeKit DomainBinding）'), bind],
        cheapest !== null ? [L('Cheapest name, per year (6+ characters)', '最便宜的名字，每年（6 个字符以上）'), cheapest] : null,
      ].filter(Boolean);
      const total = mint + fee + tape + open + (cheapest || 0n);
      mount(el, liveBadge(), h('div', { class: 'doc-table' }, h('table', {},
        h('thead', {}, h('tr', {}, [L('Item', '项目'), L('Cost', '费用')].map((x) => h('th', {}, x)))),
        h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { class: 'mono' }, fmtOKB(v, 6), ' OKB'))),
          h('tr', { class: 'sum' }, h('td', {}, L('New one-page site with a 6+ character name, before network fees', '新的单页网站 + 6 个字符以上的名字（不含网络费）')), h('td', { class: 'mono' }, fmtOKB(total, 5), ' OKB'))))));
      realign();
    })().catch(fail);
  }
  if (kind === 'contracts') {
    const c = S.cfg;
    const row = (k, a, extra) => (a ? h('tr', {}, h('td', {}, k), h('td', {}, c.local ? h('code', {}, a) : ext(addrLink(a), h('code', {}, a))), h('td', { class: 'muted small' }, extra || '')) : null);
    const src = (a) => (c.local ? '' : ext(`https://repo.sourcify.dev/196/${a}`, L('Source (Sourcify)', '源代码（Sourcify）')));
    mount(el, h('div', { class: 'doc-table' }, h('table', {},
      h('thead', {}, h('tr', {}, [L('Contract', '合约'), L('Address', '地址'), ''].map((x) => h('th', {}, x)))),
      h('tbody', {},
        S.chain.deployed ? row('DotChip', c.dotchip, src(c.dotchip)) : null,
        S.chain.deployed ? row('Registrar', c.registrar, src(c.registrar)) : null,
        row(L('Processor #344 (circuits)', '344 号处理器（电路）'), c.processor, L(`Pricing #${c.circuits.pricing} · holders rule #${c.circuits.holders} · allowlist rule #${c.circuits.allowlist}`, `定价 #${c.circuits.pricing} · 持有人规则 #${c.circuits.holders} · 名单规则 #${c.circuits.allowlist}`)),
        row(L('TapeOut processor factory', 'TapeOut 处理器工厂'), c.factory),
        row(L('TapeOut circuit market', 'TapeOut 电路市场'), MARKET),
        row(L('TapeKit container opener', 'TapeKit 容器开通器'), c.tapekit.opener),
        row(L('TapeKit SiteRegistry (files)', 'TapeKit SiteRegistry（文件）'), c.tapekit.registry),
        row(L('TapeKit DomainBinding (activation)', 'TapeKit DomainBinding（启用）'), c.tapekit.binding),
        row(L('FabX container opener', 'FabX 容器开通器'), c.fabx.opener),
        row(L('FabX site registry', 'FabX 网站注册表'), c.fabx.sites)))));
  }
  return el;
}
const liveBadge = () => h('div', { class: 'live-badge' }, h('i', { class: 'dot live' }), L('Live from X Layer', '来自 X Layer 的实时数据'));

export function viewDocs(param) {
  const docs = DOCS[getLang()] || DOCS.en;
  const sections = docs.filter((d) => d.id);
  const toc = h('nav', { class: 'doc-toc', 'aria-label': L('Contents', '目录') },
    docs.map((d) => (d.group ? h('div', { class: 'toc-group' }, d.group) : h('a', { href: `#/docs/${d.id}`, dataset: { id: d.id } }, d.title))));
  const pick = h('select', { class: 'doc-pick', 'aria-label': L('Jump to', '跳转到'), onchange: (e) => { location.hash = `#/docs/${e.target.value}`; } },
    sections.map((d) => h('option', { value: d.id, selected: d.id === param }, d.title)));
  const body = h('article', { class: 'doc-body' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, L('Documentation', '文档')), h('h1', {}, L('DotChip docs', 'DotChip 文档')),
      h('p', { class: 'muted' }, L('Everything about names, sites, subnames and the contracts behind them. Prices, fees and addresses on this page are read live from X Layer.', '关于名字、网站、子名及其背后合约的一切。本页的价格、费用和地址都实时读取自 X Layer。'))),
    pick,
    sections.map((d) => h('section', { class: 'doc-section', id: `doc-${d.id}` },
      h('h2', {}, h('a', { class: 'anchor', href: `#/docs/${d.id}`, 'aria-label': L('Link to this section', '本节链接') }, '#'), d.title),
      d.blocks.map(block))),
    h('div', { class: 'doc-foot muted small' }, L('Found something wrong or unclear? ', '发现错误或不清楚的地方？'), ext('https://github.com/Dannyamah/tapeout-dotchip/issues', L('Open an issue on GitHub', '在 GitHub 上提 issue')), '.'));
  const root = h('div', { class: 'wrap page docs' }, h('aside', { class: 'doc-side' }, toc), body);

  // Scroll to the requested section and keep the contents highlight in sync while reading.
  anchorId = param ? `doc-${param}` : null;
  for (const ev of ['wheel', 'touchmove', 'keydown']) window.addEventListener(ev, release, { once: true, passive: true });
  setTimeout(() => {
    realign();
    const links = new Map([...toc.querySelectorAll('a')].map((a) => [a.dataset.id, a]));
    const obs = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) {
        links.forEach((a) => a.classList.remove('on'));
        links.get(en.target.id.slice(4))?.classList.add('on');
      }
    }, { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('.doc-section').forEach((s) => obs.observe(s));
  }, 0);
  return root;
}
