// DotChip app shell: header, footer, router, boot.
import { h, mount } from './ui.js';
import { t, getLang, setLang } from './i18n.js';
import { createRpc } from './rpc.js';
import { createWallet, explainRevert } from './wallet.js';
import { createChain, short } from './chain.js';
import { createPublisher } from './publish.js';
import { installForkWallet } from './forkwallet.js';
import { S, nav, icon, addrLink, connectFlow, ext } from './core.js';
import { viewHome } from './views/home.js';
import { viewName, setHeaderHook } from './views/name.js';
import { viewPublish } from './views/publish.js';
import { viewMe, viewExisting, viewClaim, viewAdmin } from './views/more.js';
import { viewDocs } from './views/docs.js';

const app = () => document.getElementById('app');

function navLinks() {
  return [
    h('a', { href: '#/publish', dataset: { r: 'publish' } }, t('nav.publish')),
    h('a', { href: '#/existing', dataset: { r: 'existing' } }, t('nav.existing')),
    h('a', { href: '#/', onclick: (e) => jump(e, 'pricing') }, t('nav.pricing')),
    h('a', { href: '#/docs', dataset: { r: 'docs' } }, t('nav.docs')),
    S.wallet.connected ? h('a', { href: '#/me', dataset: { r: 'me' } }, t('nav.me')) : null,
  ];
}
function jump(e, id) {
  e.preventDefault();
  document.getElementById('menu')?.removeAttribute('open');
  const go = () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  if (document.getElementById(id)) return go();
  location.hash = '#/';
  setTimeout(go, 200);
}

async function renderHeader() {
  const el = document.getElementById('top');
  const acct = S.wallet.account;
  const who = h('span', { id: 'who', class: 'mono' }, acct ? short(acct) : '');
  mount(el, h('div', { class: 'top-inner' },
    h('a', { class: 'logo', href: '#/', 'aria-label': 'DotChip' }, h('span', { class: 'logo-mark' }, icon('chip', 18)), 'DotChip'),
    S.cfg.local ? h('span', { class: 'pill warn' }, t('common.local')) : null,
    h('nav', { class: 'nav-desktop' }, navLinks()),
    h('div', { class: 'top-right' },
      S.cfg.local && acct && window.forkWallet ? h('button', { class: 'btn ghost sm hide-sm', title: 'Fork test wallet', onclick: () => window.forkWallet.newAccount() }, t('fork.new')) : null,
      h('button', { class: 'btn ghost sm lang', onclick: () => { setLang(getLang() === 'zh' ? 'en' : 'zh'); renderHeader(); renderFooter(); route(); } }, t('nav.lang')),
      acct
        ? h('details', { class: 'acct-menu', id: 'acct-menu' },
          h('summary', { class: 'btn ghost sm acct', title: acct }, h('i', { class: 'dot' }), who),
          h('div', { class: 'menu-panel', onclick: (e) => { if (e.target.closest('a, button')) document.getElementById('acct-menu')?.removeAttribute('open'); } },
            h('a', { href: '#/me' }, t('nav.me')),
            h('button', { class: 'link-btn', onclick: () => S.wallet.disconnect() }, t('nav.disconnect'))))
        : h('button', { class: 'btn primary sm', onclick: connectFlow }, t('nav.connect')),
      h('details', { class: 'menu', id: 'menu' }, h('summary', { 'aria-label': t('nav.menu') }, icon('menu', 22)),
        h('nav', { class: 'menu-panel', onclick: (e) => { if (e.target.closest('a')) document.getElementById('menu')?.removeAttribute('open'); } }, navLinks(),
          acct ? h('button', { class: 'link-btn', onclick: () => S.wallet.disconnect() }, t('nav.disconnect')) : null)))));
  markActive();
  if (acct && S.chain.deployed) {
    const p = await S.chain.primaryName(acct);
    if (p && S.wallet.account === acct) who.textContent = p;
  }
}
function markActive() {
  const v = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  document.querySelectorAll('#top nav a[data-r]').forEach((a) => a.classList.toggle('on', a.dataset.r === v));
}

function renderFooter() {
  const c = S.cfg;
  mount(document.getElementById('foot'), h('div', { class: 'foot-inner' },
    h('div', { class: 'foot-brand' }, h('a', { class: 'logo', href: '#/' }, h('span', { class: 'logo-mark' }, icon('chip', 18)), 'DotChip'), h('p', { class: 'muted small' }, t('foot.text'))),
    h('div', { class: 'foot-cols' },
      h('div', {}, h('b', {}, t('foot.product')), h('a', { href: '#/publish' }, t('nav.publish')), h('a', { href: '#/existing' }, t('nav.existing')), h('a', { href: '#/me' }, t('nav.me'))),
      h('div', {}, h('b', {}, t('foot.chain')),
        S.chain.deployed && !c.local ? ext(addrLink(c.dotchip), t('foot.contract')) : null,
        S.chain.deployed && !c.local ? ext(addrLink(c.registrar), t('foot.registrar')) : null,
        ext('https://github.com/Dannyamah/tapeout-dotchip', 'GitHub')),
      h('div', {}, h('b', {}, t('foot.help')), h('a', { href: '#/docs' }, t('nav.docs')), h('a', { href: '#/', onclick: (e) => jump(e, 'faq') }, 'FAQ'), h('a', { href: `mailto:abuse@${c.gatewayDomain}` }, t('foot.abuse')), h('a', { href: '#/admin' }, t('foot.admin'))))));
}

let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const [path, qs] = (location.hash.replace(/^#\/?/, '') || '').split('?');
  const [view, param] = path.split('/');
  const query = new URLSearchParams(qs || '');
  markActive();
  let el;
  try {
    if (view === 'name' && param) el = await viewName(decodeURIComponent(param), query);
    else if (view === 'claim' && param) el = await viewClaim(decodeURIComponent(param));
    else if (view === 'me') el = await viewMe();
    else if (view === 'admin') el = await viewAdmin();
    else if (view === 'publish') el = viewPublish(query);
    else if (view === 'existing') el = viewExisting();
    else if (view === 'docs') el = viewDocs(param ? decodeURIComponent(param) : '');
    else el = viewHome();
  } catch (e) {
    el = h('div', { class: 'wrap page' }, h('p', { class: 'err' }, e.message || explainRevert(e)));
  }
  if (seq !== routeSeq) return;
  mount(app(), el);
  window.scrollTo(0, 0);
}

async function boot() {
  setLang(getLang());
  S.cfg = await (await fetch('./config.json', { cache: 'no-store' })).json();
  installForkWallet(S.cfg);
  S.rpc = createRpc(S.cfg.rpcs);
  S.chain = createChain(S.cfg, S.rpc);
  S.pub = createPublisher(S.cfg, S.rpc);
  S.wallet = createWallet({ rpc: S.rpc, chain: S.cfg });
  nav.route = route;
  nav.header = renderHeader;
  setHeaderHook(renderHeader);
  S.wallet.onChange(() => { renderHeader(); route(); });
  document.addEventListener('click', (e) => { const m = document.getElementById('acct-menu'); if (m?.open && !m.contains(e.target)) m.removeAttribute('open'); });
  renderHeader();
  renderFooter();
  window.addEventListener('hashchange', route);
  await route();
  S.wallet.reconnect().catch(() => {});
  window.__dotchip = S;
}

boot().catch((e) => mount(app(), h('div', { class: 'wrap page' }, h('p', { class: 'err' }, String(e?.message || e)))));
