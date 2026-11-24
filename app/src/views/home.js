// Landing page: search first, then explain (how it works, two paths, features, pricing, FAQ).
import { h, mount, debounce } from '../ui.js';
import { t } from '../i18n.js';
import { explainRevert } from '../wallet.js';
import { labelError, cleanLabel, fmtOKB } from '../chain.js';
import { S, icon, siteUrl, hostOf, notDeployedBanner, priceLine } from '../core.js';

export function pricingCircuit(len, tier) {
  const bits = Array.from({ length: 6 }, (_, i) => (len >> i) & 1);
  return h('div', { class: 'circuit-mini' },
    h('div', { class: 'cm-io' }, h('span', { class: 'muted' }, t('price.in')), h('b', {}, len)),
    h('span', { class: 'pins' }, bits.map((b) => h('i', { class: b ? 'on' : '' }))),
    h('span', { class: 'cm-wire' }),
    h('span', { class: 'cm-box' }, icon('chip', 16), '#' + S.cfg.circuits.pricing),
    h('span', { class: 'cm-wire' }),
    h('span', { class: 'pins' }, [tier & 1, (tier >> 1) & 1].map((b) => h('i', { class: b ? 'on' : '' }))),
    h('div', { class: 'cm-io' }, h('span', { class: 'muted' }, t('price.out')), h('b', {}, tier)));
}

async function searchResult(box, raw) {
  const label = cleanLabel(raw);
  if (!label) return mount(box);
  const err = labelError(label, 3);
  if (err) return mount(box, h('div', { class: 'result bad' }, h('p', { class: 'err' }, t(err, { min: 3 }))));
  if (!S.chain.deployed) return mount(box, notDeployedBanner());
  mount(box, h('div', { class: 'result' }, h('div', { class: 'skeleton' })));
  try {
    const [r, pe] = await Promise.all([S.chain.lookup(label), S.chain.pricingEval(label.length).catch(() => null)]);
    if (cleanLabel(document.getElementById('q')?.value) !== label) return;
    const name = label + '.chip';
    if (r.reserved) return mount(box, h('div', { class: 'result bad' }, h('div', { class: 'result-name' }, name, h('span', { class: 'pill warn' }, t('search.reserved-pill'))), h('p', { class: 'muted' }, t('search.reserved', { name }))));
    if (r.available) {
      return mount(box, h('div', { class: 'result good' },
        h('div', { class: 'result-top' },
          h('div', {}, h('div', { class: 'result-name' }, name, h('span', { class: 'pill good' }, h('i', { class: 'dot' }), t('search.available-pill'))),
            h('div', { class: 'muted small mono' }, hostOf(label))),
          priceLine(r.yearly)),
        h('div', { class: 'result-actions' },
          h('a', { class: 'btn primary lg', href: `#/publish?name=${label}` }, icon('sparkle', 18), t('search.publish')),
          h('a', { class: 'btn ghost lg', href: `#/name/${label}` }, t('search.register'))),
        h('p', { class: 'muted small' }, t('search.choice')),
        pe ? h('details', { class: 'why' }, h('summary', {}, icon('chip', 16), t('price.circuit')), h('p', { class: 'muted small' }, t('price.explain', { id: S.cfg.circuits.pricing })), pricingCircuit(pe.input, pe.output)) : null));
    }
    if (r.hostTaken) return mount(box, h('div', { class: 'result bad' }, h('div', { class: 'result-name' }, name), h('p', { class: 'muted' }, t('search.host-taken', { name }))));
    mount(box, h('div', { class: 'result' },
      h('div', { class: 'result-top' }, h('div', { class: 'result-name' }, name, h('span', { class: 'pill' }, t('search.taken-pill')))),
      h('div', { class: 'result-actions' },
        h('a', { class: 'btn ghost', href: siteUrl(label), target: '_blank', rel: 'noopener' }, icon('external', 16), t('search.visit')),
        h('a', { class: 'btn ghost', href: `#/name/${label}` }, t('search.view')))));
  } catch (e) {
    mount(box, h('div', { class: 'result bad' }, h('p', { class: 'err' }, explainRevert(e))));
  }
}

const FAQ = ['what', 'two', 'cost', 'site', 'own', 'wallet', 'circuit', 'safe'];
const PRICES = [['6+', '0.0065', '≈ $0.50'], ['5', '0.065', '≈ $5'], ['4', '0.26', '≈ $20'], ['3', '1', '≈ $77']];

const sectionHead = (eyebrow, title, sub) => h('div', { class: 'section-head' }, h('span', { class: 'eyebrow' }, eyebrow), h('h2', {}, title), sub ? h('p', { class: 'muted' }, sub) : null);

/** The hero illustration: a real-looking named site, its ownership card and its verification badge. Pure HTML/CSS. */
function heroArt() {
  return h('div', { class: 'hero-art', 'aria-hidden': 'true' },
    h('div', { class: 'art-browser' },
      h('div', { class: 'art-bar' }, h('i'), h('i'), h('i'), h('span', { class: 'art-url' }, icon('shield', 13), 'yourname.dotchip.xyz')),
      h('div', { class: 'art-site' },
        h('div', { class: 'art-avatar' }, icon('globe', 32)),
        h('div', { class: 'art-title' }, t('art.site')),
        h('div', { class: 'art-line' }), h('div', { class: 'art-line short' }),
        h('div', { class: 'art-link' }, t('art.l1')), h('div', { class: 'art-link' }, t('art.l2')), h('div', { class: 'art-link' }, t('art.l3')))),
    h('div', { class: 'art-card own' },
      h('div', { class: 'art-card-k' }, t('art.name')), h('div', { class: 'art-card-v' }, 'yourname.chip'),
      h('div', { class: 'art-card-row' }, h('span', { class: 'pill good' }, h('i', { class: 'dot' }), t('status.ok')), h('span', { class: 'small muted' }, t('art.owner')))),
    h('div', { class: 'art-card verify' }, icon('check', 16), h('div', {}, h('b', {}, t('art.verified')), h('div', { class: 'mono small muted' }, 'SHA-256 · X Layer'))));
}

export function viewHome() {
  const box = h('div', { class: 'search-result', 'aria-live': 'polite' });
  const run = debounce((v) => searchResult(box, v), 280);
  const input = h('input', { id: 'q', class: 'search-input', placeholder: t('home.placeholder'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': t('home.search'), oninput: (e) => run(e.target.value) });
  const tryName = (n) => { input.value = n; searchResult(box, n); input.focus(); };
  setTimeout(() => input.focus(), 0);

  return h('div', { class: 'home' },
    h('section', { class: 'hero' },
      h('div', { class: 'wrap hero-cols' },
        h('div', { class: 'hero-copy' },
          notDeployedBanner(),
          h('span', { class: 'eyebrow' }, h('i', { class: 'dot live' }), t('home.eyebrow')),
          h('h1', {}, t('home.title.a'), h('span', { class: 'hl' }, t('home.title.b'))),
          h('p', { class: 'lead' }, t('home.sub')),
          h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); searchResult(box, input.value); } },
            icon('search', 22), input, h('span', { class: 'suffix' }, '.chip'),
            h('button', { class: 'btn primary', type: 'submit' }, t('home.search'))),
          h('div', { class: 'try' }, h('span', { class: 'muted small' }, t('home.try')), ['studio', 'satoshi', 'mydao'].map((n) => h('button', { class: 'chip-btn', type: 'button', onclick: () => tryName(n) }, n + '.chip'))),
          box),
        heroArt())),

    h('section', { class: 'strip-band' },
      h('div', { class: 'wrap transform', 'aria-label': t('home.transform') },
        h('div', { class: 'url before' }, h('span', { class: 'url-k' }, t('home.before')), h('code', {}, '1-2-344.tapekit.org')),
        h('span', { class: 'transform-arrow' }, icon('arrow', 22)),
        h('div', { class: 'url after' }, h('span', { class: 'url-k' }, t('home.after')), h('code', {}, 'yourname.dotchip.xyz')))),

    h('section', { class: 'band', id: 'how' },
      h('div', { class: 'wrap' },
        sectionHead(t('how.eyebrow'), t('how.title'), t('how.sub')),
        h('ol', { class: 'steps3' }, [1, 2, 3].map((n) => h('li', {}, h('span', { class: 'step-n' }, '0' + n), h('h3', {}, t(`how.${n}.t`)), h('p', { class: 'muted' }, t(`how.${n}.d`))))),
        h('div', { class: 'paths' },
          h('a', { class: 'path primary', href: '#/publish' }, h('span', { class: 'path-ico' }, icon('sparkle', 24)), h('div', {}, h('h3', {}, t('path.new.t')), h('p', {}, t('path.new.d'))), icon('arrow')),
          h('a', { class: 'path', href: '#/existing' }, h('span', { class: 'path-ico' }, icon('link', 24)), h('div', {}, h('h3', {}, t('path.have.t')), h('p', {}, t('path.have.d'))), icon('arrow'))))),

    h('section', { class: 'band alt' },
      h('div', { class: 'wrap' },
        sectionHead(t('feat.eyebrow'), t('feat.title')),
        h('div', { class: 'bento' },
          h('div', { class: 'tile big ink' }, icon('shield', 28), h('h3', {}, t('feat.verify.t')), h('p', {}, t('feat.verify.d')),
            h('div', { class: 'verify-demo' }, h('code', {}, 'index.html'), h('span', { class: 'pill good' }, icon('check', 14), 'SHA-256'), h('code', { class: 'faint' }, '0x8f11…7497'))),
          h('div', { class: 'tile' }, icon('wallet', 26), h('h3', {}, t('feat.own.t')), h('p', { class: 'muted' }, t('feat.own.d'))),
          h('div', { class: 'tile' }, icon('users', 26), h('h3', {}, t('feat.sub.t')), h('p', { class: 'muted' }, t('feat.sub.d'))),
          h('div', { class: 'tile wide' }, icon('chip', 26), h('h3', {}, t('feat.circuit.t')), h('p', { class: 'muted' }, t('feat.circuit.d')), S.cfg?.circuits?.pricing ? pricingCircuit(5, 1) : null),
          h('div', { class: 'tile strip' }, icon('globe', 26), h('h3', {}, t('feat.open.t')), h('p', { class: 'muted' }, t('feat.open.d')))))),

    h('section', { class: 'band', id: 'pricing' },
      h('div', { class: 'wrap pricing-cols' },
        sectionHead(t('price.eyebrow'), t('price.title'), t('price.sub')),
        h('div', {},
          h('div', { class: 'price-table', role: 'table' },
            h('div', { class: 'pt-row head', role: 'row' }, h('span', { role: 'columnheader' }, t('price.col.len')), h('span', { role: 'columnheader' }, t('price.col.okb')), h('span', { role: 'columnheader' }, t('price.col.usd'))),
            PRICES.map(([len, okb, usd], i) => h('div', { class: 'pt-row' + (i === 0 ? ' hl' : ''), role: 'row' },
              h('span', { role: 'cell' }, h('b', {}, t('price.chars', { n: len })), i === 0 ? h('span', { class: 'pill accent' }, t('price.popular')) : null),
              h('span', { role: 'cell', class: 'mono' }, okb, ' OKB'), h('span', { role: 'cell', class: 'muted' }, usd)))),
          h('div', { class: 'note-card' }, icon('sparkle', 20), h('div', {}, h('b', {}, t('price.setup.t')), h('p', { class: 'muted small' }, t('price.setup.d'))))))),

    h('section', { class: 'band alt', id: 'faq' },
      h('div', { class: 'wrap faq-cols' },
        sectionHead('FAQ', t('faq.title'), t('faq.sub')),
        h('div', { class: 'faq' }, FAQ.map((k) => h('details', {}, h('summary', {}, t(`faq.${k}.q`)), h('p', {}, t(`faq.${k}.a`))))))),

    h('section', { class: 'cta' },
      h('div', { class: 'wrap' },
        h('h2', {}, t('cta.title')),
        h('p', { class: 'cta-sub' }, t('cta.sub')),
        h('div', { class: 'result-actions center' },
          h('a', { class: 'btn accent lg', href: '#/publish' }, icon('sparkle', 18), t('path.new.t')),
          h('button', { class: 'btn on-ink lg', onclick: () => { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => input.focus(), 300); } }, icon('search', 18), t('cta.search'))))));
}
