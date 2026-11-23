// Publish wizard: 1 Design → 2 Name → 3 Review & publish. Circuits are an "Advanced" option, not a step.
import { h, mount, debounce, fmtBytes } from '../ui.js';
import { t } from '../i18n.js';
import { explainRevert } from '../wallet.js';
import { nodeOf, labelError, cleanLabel, fmtOKB, short, sameAddr } from '../chain.js';
import { planSite } from '../publish.js';
import { renderTemplate, ACCENTS } from '../template.js';
import { utf8 } from '../abi.js';
import { S, icon, siteUrl, hostOf, txLink, msgBox, setMsg, notDeployedBanner, yearsSelect, connectFlow, toast } from '../core.js';
import { resolveSiteRef } from './name.js';

const PUB_KEY = 'dotchip.publish';
const loadJob = () => { try { return JSON.parse(localStorage.getItem(PUB_KEY) || 'null'); } catch { return null; } };
const saveJob = (j) => { try { localStorage.setItem(PUB_KEY, JSON.stringify(j)); } catch {} };
const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint ? h('small', { class: 'muted' }, hint) : null);

export function viewPublish(query) {
  const st = {
    step: 0, mode: 'template',
    tpl: { title: '', bio: '', links: [{ label: '', url: '' }], accent: ACCENTS[0] },
    plan: null, spa: false,
    label: cleanLabel(query.get('name') || ''), look: null, years: 1,
    circuitMode: 'new', circuitRef: '',
  };
  const root = h('div', { class: 'wrap page' });
  const steps = [t('pub.s1'), t('pub.s2'), t('pub.s3')];
  const stepper = () => h('ol', { class: 'stepper' }, steps.map((s, i) => h('li', { class: i === st.step ? 'on' : i < st.step ? 'done' : '' }, h('span', { class: 'n' }, i < st.step ? icon('check', 14) : i + 1), h('span', {}, s))));
  const draw = () => mount(root,
    h('div', { class: 'page-head' }, h('h1', {}, t('pub.title')), h('p', { class: 'muted' }, t('pub.sub'))),
    notDeployedBanner(), stepper(), [stepDesign, stepName, stepReview][st.step]());
  const go = (d) => { st.step += d; draw(); window.scrollTo(0, 0); };
  const footer = (...kids) => h('div', { class: 'wizard-foot' }, ...kids);

  async function buildPlan() {
    if (st.mode === 'template') return planSite([{ path: 'index.html', bytes: utf8(renderTemplate({ ...st.tpl, name: st.label ? st.label + '.chip' : '' })), contentType: 'text/html' }]);
    return st.plan;
  }

  function stepDesign() {
    const preview = h('iframe', { class: 'preview', sandbox: '', title: t('pub.preview') });
    const refresh = () => { preview.srcdoc = renderTemplate({ ...st.tpl, name: st.label ? st.label + '.chip' : '' }); };
    const links = h('div', { class: 'links-edit' });
    const drawLinks = () => mount(links, st.tpl.links.map((l, i) => h('div', { class: 'row' },
      h('input', { placeholder: t('pub.t.link-label'), value: l.label, oninput: (e) => { l.label = e.target.value; refresh(); } }),
      h('input', { placeholder: t('pub.t.link-url'), value: l.url, oninput: (e) => { l.url = e.target.value; refresh(); } }),
      h('button', { class: 'icon-btn', 'aria-label': t('common.remove'), onclick: () => { st.tpl.links.splice(i, 1); drawLinks(); refresh(); } }, icon('close', 18)))),
      st.tpl.links.length < 6 ? h('button', { class: 'btn ghost sm', onclick: () => { st.tpl.links.push({ label: '', url: '' }); drawLinks(); } }, '+ ', t('pub.t.add-link')) : null);
    drawLinks();
    const tplForm = h('div', { class: 'split' },
      h('div', { class: 'panel' },
        field(t('pub.t.title'), h('input', { value: st.tpl.title, maxlength: 80, placeholder: t('pub.t.title.ph'), oninput: (e) => { st.tpl.title = e.target.value; refresh(); } })),
        field(t('pub.t.bio'), h('textarea', { rows: 4, maxlength: 2000, placeholder: t('pub.t.bio.ph'), oninput: (e) => { st.tpl.bio = e.target.value; refresh(); } }, st.tpl.bio)),
        h('div', { class: 'field' }, h('span', {}, t('pub.t.links')), links),
        h('div', { class: 'field' }, h('span', {}, t('pub.t.accent')), h('div', { class: 'swatches' }, ACCENTS.map((c) => h('button', { class: 'swatch' + (st.tpl.accent === c ? ' on' : ''), style: `background:${c}`, 'aria-label': c, onclick: (e) => { st.tpl.accent = c; root.querySelectorAll('.swatch').forEach((s) => s.classList.remove('on')); e.currentTarget.classList.add('on'); refresh(); } }))))),
      h('div', { class: 'preview-wrap' }, h('div', { class: 'browser' }, h('div', { class: 'browser-bar' }, h('i'), h('i'), h('i'), h('code', {}, st.label ? hostOf(st.label) : 'yourname.' + S.cfg.gatewayDomain)), preview)));
    refresh();

    const summary = h('div', {});
    const showPlan = () => {
      if (!st.plan) return mount(summary);
      mount(summary,
        h('p', {}, h('b', {}, t('pub.files', { n: st.plan.files.length, size: fmtBytes(st.plan.bytes), txs: st.plan.txs }))),
        h('ul', { class: 'files' }, st.plan.files.slice(0, 50).map((f) => h('li', {}, h('code', {}, f.path), h('span', { class: 'muted small' }, fmtBytes(f.size))))),
        st.plan.warnings.map((w) => h('p', { class: 'warn small' }, t(w.key, { path: w.path }))));
    };
    const onFiles = async (fileList) => {
      const files = await Promise.all([...fileList].map(async (f) => ({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      st.plan = await planSite(files);
      draw();
    };
    const upload = h('div', { class: 'panel' },
      h('div', { class: 'drop', ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); }, ondragleave: (e) => e.currentTarget.classList.remove('over'), ondrop: (e) => { e.preventDefault(); onFiles(e.dataTransfer.files); } },
        icon('upload', 32), h('p', {}, h('b', {}, t('pub.drop'))), h('p', { class: 'muted small' }, t('pub.drop.d')),
        h('div', { class: 'row center' },
          h('label', { class: 'btn primary' }, t('pub.pick'), h('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: (e) => onFiles(e.target.files) })),
          h('label', { class: 'btn ghost' }, t('pub.pick-files'), h('input', { type: 'file', multiple: true, hidden: true, onchange: (e) => onFiles(e.target.files) })))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.spa, onchange: (e) => { st.spa = e.target.checked; } }), t('pub.spa')),
      summary);
    showPlan();
    const canNext = st.mode === 'template' ? true : !!st.plan?.files.length;
    return h('div', {},
      h('div', { class: 'seg', role: 'tablist' }, [['template', 'sparkle'], ['upload', 'upload']].map(([m, ic]) => h('button', { role: 'tab', class: st.mode === m ? 'on' : '', onclick: () => { st.mode = m; draw(); } }, icon(ic, 16), t('pub.' + m)))),
      st.mode === 'template' ? tplForm : upload,
      footer(h('span'), h('button', { class: 'btn primary lg', disabled: !canNext, onclick: () => go(1) }, t('pub.next'), icon('arrow', 18))));
  }

  function stepName() {
    const input = h('input', { class: 'search-input', placeholder: t('home.placeholder'), value: st.label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': t('pub.s2') });
    const info = h('div', { class: 'name-check' });
    const next = h('button', { class: 'btn primary lg', disabled: true, onclick: () => go(1) }, t('pub.next'), icon('arrow', 18));
    const check = debounce(async () => {
      const l = cleanLabel(input.value);
      st.label = l; st.look = null; next.disabled = true;
      const e = labelError(l, 3);
      if (e) return mount(info, l ? h('span', { class: 'err' }, t(e, { min: 3 })) : null);
      if (!S.chain.deployed) return mount(info, notDeployedBanner());
      mount(info, h('span', { class: 'muted' }, t('common.checking')));
      const r = await S.chain.lookup(l);
      if (cleanLabel(input.value) !== l) return;
      if (sameAddr(r.owner, S.wallet.account) && r.live) { st.look = r; next.disabled = false; return mount(info, h('span', { class: 'ok' }, icon('check', 16), ' ', t('pub.name.owned'))); }
      if (r.available) { st.look = r; next.disabled = false; return mount(info, h('span', { class: 'ok' }, icon('check', 16), ' ', t('search.available', { name: l + '.chip' }), ' · ', t('search.per-year', { price: fmtOKB(r.yearly) }))); }
      mount(info, h('span', { class: 'err' }, r.reserved ? t('search.reserved', { name: l + '.chip' }) : r.hostTaken ? t('search.host-taken', { name: l + '.chip' }) : t('search.taken', { name: l + '.chip' })));
    }, 280);
    input.addEventListener('input', check);
    if (st.label) check();
    setTimeout(() => input.focus(), 0);
    return h('div', { class: 'narrow' },
      h('div', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, t('pub.name.t')), h('p', { class: 'muted small' }, t('pub.name.d'))),
        h('div', { class: 'search compact' }, input, h('span', { class: 'suffix' }, '.chip')),
        info,
        field(t('name.years'), yearsSelect((y) => { st.years = y; }, st.years), t('pub.years.hint'))),
      footer(h('button', { class: 'btn ghost', onclick: () => go(-1) }, t('pub.back')), next));
  }

  function stepReview() {
    const box = h('div', {}, h('div', { class: 'skeleton tall' }));
    (async () => {
      const plan = await buildPlan();
      const job = loadJob();
      let circuit = null;
      if (st.circuitMode === 'mine' && st.circuitRef) circuit = await resolveSiteRef(st.circuitRef);
      else if (job?.circuit && job.account === S.wallet.account) {
        const s = await S.pub.circuitState(job.circuit.processor, BigInt(job.circuit.id), S.wallet.account).catch(() => null);
        if (s?.mine) circuit = { processor: job.circuit.processor, id: BigInt(job.circuit.id) };
      }
      const costs = await S.pub.circuitCosts();
      const state = circuit ? await S.pub.circuitState(circuit.processor, circuit.id, S.wallet.account) : null;
      if (circuit && state && !state.mine) throw new Error(t('ex.notyours', { holder: short(state.holder) }));
      const kind = S.wallet.connected && !circuit ? await S.pub.accountKind(S.wallet.account) : 'eoa';
      const ownName = sameAddr(st.look?.owner, S.wallet.account);
      const rows = [];
      if (!circuit) rows.push([t('pub.cost.home'), costs.nand + costs.tapeFee, t('pub.cost.home.d')]);
      if (!state?.opened) rows.push([t('pub.cost.open'), costs.openFee, t('pub.cost.open.d')]);
      if (!ownName) rows.push([t('pub.cost.name', { years: st.years }), st.look.yearly * BigInt(st.years), t('pub.cost.name.d')]);
      const gasPrice = await S.rpc.gasPrice().catch(() => 20_000_000n);
      rows.push([t('pub.cost.gas'), gasPrice * (300_000n * 6n + BigInt(plan.bytes) * 250n), t('pub.cost.gas.d')]);
      const total = rows.reduce((n, [, v]) => n + v, 0n);
      const bal = S.wallet.connected ? await S.rpc.balance(S.wallet.account) : null;
      const ntx = (circuit ? 0 : 2) + (state?.opened ? 0 : 1) + (state?.live ? 0 : 1) + plan.txs + (ownName ? 0 : 1) + 1 + (st.spa ? 1 : 0);
      const adv = h('details', { class: 'advanced', open: st.circuitMode === 'mine' },
        h('summary', {}, t('pub.adv')),
        h('p', { class: 'muted small' }, t('pub.adv.d')),
        h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'cm', checked: st.circuitMode === 'new', onchange: () => { st.circuitMode = 'new'; draw(); } }), h('div', {}, h('b', {}, t('pub.circuit.new')), h('span', { class: 'muted small' }, t('pub.circuit.new.d')))),
        h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'cm', checked: st.circuitMode === 'mine', onchange: () => { st.circuitMode = 'mine'; draw(); } }), h('div', {}, h('b', {}, t('pub.circuit.mine')), h('span', { class: 'muted small' }, t('pub.circuit.mine.d')))),
        st.circuitMode === 'mine' ? h('div', { class: 'row' }, h('input', { placeholder: '1.2.344', value: st.circuitRef, oninput: (e) => { st.circuitRef = e.target.value; } }), h('button', { class: 'btn ghost', onclick: () => draw() }, t('ex.check'))) : null);
      const low = bal !== null && bal < total;
      mount(box, h('div', { class: 'split review' },
        h('div', {},
          h('div', { class: 'panel' },
            h('div', { class: 'panel-head' }, h('h3', {}, t('pub.summary')), h('p', { class: 'muted small' }, t('pub.files', { n: plan.files.length, size: fmtBytes(plan.bytes), txs: plan.txs }))),
            h('div', { class: 'summary-name' }, h('span', { class: 'muted small' }, t('pub.your-link')), h('code', { class: 'big' }, hostOf(st.label)))),
          kind === 'cant-receive' ? h('div', { class: 'banner err' }, t('wallet.delegated')) : null,
          adv),
        h('div', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h3', {}, t('pub.cost'))),
          h('div', { class: 'costs' }, rows.map(([k, v, d]) => h('div', { class: 'cost' }, h('div', {}, h('div', {}, k), h('small', { class: 'muted' }, d)), h('span', { class: 'mono' }, fmtOKB(v, 5), ' OKB'))),
            h('div', { class: 'cost total' }, h('span', {}, t('pub.cost.total')), h('span', { class: 'mono' }, fmtOKB(total, 4), ' OKB'))),
          h('p', { class: 'muted small' }, icon('wallet', 14), ' ', t('pub.txs', { n: ntx })),
          bal !== null ? h('p', { class: low ? 'err small' : 'muted small' }, low ? t('pub.low', { amount: fmtOKB(total, 4) }) : t('pub.balance', { amount: fmtOKB(bal, 4) })) : null,
          S.wallet.connected
            ? h('button', { class: 'btn primary lg block', disabled: !S.chain.deployed || low, onclick: () => runPublish(root, { plan, circuit, label: st.label, years: st.years, spa: st.spa }) }, icon('sparkle', 18), t('pub.go'))
            : h('button', { class: 'btn primary lg block', onclick: async () => { await connectFlow(); draw(); } }, t('nav.connect')))),
        footer(h('button', { class: 'btn ghost', onclick: () => go(-1) }, t('pub.back')), h('span')));
    })().catch((e) => mount(box, h('p', { class: 'err' }, e.message || explainRevert(e)), footer(h('button', { class: 'btn ghost', onclick: () => go(-1) }, t('pub.back')), h('span'))));
    return box;
  }

  draw();
  return root;
}

async function runPublish(root, { plan, circuit, label, years, spa }) {
  const name = label + '.chip';
  // The name is registered first: it's the cheap step, and holding it means the costly site steps can't end up nameless.
  const keys = ['register', ...(circuit ? [] : ['tapeout']), 'open', 'bind', 'files', ...(spa ? ['fallback'] : []), 'target'];
  const rows = Object.fromEntries(keys.map((k) => [k, h('li', {}, h('span', { class: 'icon-slot' }, h('i', { class: 'ring' })), h('div', {}, h('div', { class: 'text' }, t('step.' + k, { name, done: 0, total: plan.txs })), h('small', { class: 'muted' }, t('step.' + k + '.d'))))]));
  const box = msgBox();
  const end = h('div', {});
  mount(root, h('div', { class: 'page-head' }, h('h1', {}, t('pub.publishing')), h('p', { class: 'muted' }, t('pub.publishing.d'))), h('div', { class: 'narrow' }, h('ol', { class: 'progress' }, Object.values(rows)), box, end));
  const mark = (k, s, text) => {
    const li = rows[k];
    if (!li) return;
    li.className = s;
    mount(li.querySelector('.icon-slot'), s === 'done' ? icon('check', 16) : s === 'fail' ? icon('close', 16) : h('i', { class: 'ring' + (s === 'run' ? ' spin' : '') }));
    if (text) li.querySelector('.text').textContent = text;
  };
  const send = (x) => S.wallet.send(x);
  let cur = null;
  try {
    const me = S.wallet.account;
    const node = nodeOf(label);
    cur = 'register'; mark(cur, 'run');
    const lk = await S.chain.lookup(label);
    if (!(sameAddr(lk.owner, me) && lk.live)) {
      if (!lk.available) throw new Error(t(lk.reserved ? 'search.reserved' : 'search.taken', { name }));
      await send(S.chain.tx.register(label, me, years, lk.yearly * BigInt(years)));
    }
    mark(cur, 'done');
    if (!circuit) {
      cur = 'tapeout'; mark(cur, 'run');
      const c = await S.pub.newCircuit(send, me, { onStep: (s) => mark('tapeout', 'run', s === 'mint' ? t('step.mint') : t('step.tapeout')) });
      circuit = c;
      saveJob({ account: me, circuit: { processor: c.processor, id: String(c.id) }, label });
      mark(cur, 'done', t('step.tapeout'));
    }
    const s = await S.pub.circuitState(circuit.processor, circuit.id, me);
    if (!s.mine) throw new Error(t('ex.notyours', { holder: short(s.holder) }));
    cur = 'open'; mark(cur, 'run');
    if (!s.opened) { const costs = await S.pub.circuitCosts(circuit.processor); await send(S.pub.openTx(circuit.processor, circuit.id, costs.openFee)); }
    mark(cur, 'done');
    cur = 'bind'; mark(cur, 'run');
    if (!s.live) {
      const fee = await S.rpc.call(S.cfg.tapekit.binding, 'monthlyFee()', [], ['uint256']).catch(() => 0n);
      const cpu = await S.pub.cpuNumber(circuit.processor);
      await send(S.pub.bindTx(`${circuit.id}.2.${cpu}.tape`, s.container, fee === 0n ? 120 : 12, fee));
    }
    mark(cur, 'done');
    cur = 'files'; mark(cur, 'run');
    await S.pub.writeFiles(send, s.container, plan, { onProgress: (p) => mark('files', 'run', t('step.files', { done: p.done, total: p.total })) });
    mark(cur, 'done');
    if (spa) {
      cur = 'fallback'; mark(cur, 'run');
      const fb = await S.rpc.call(S.cfg.tapekit.registry, 'fallbackPath(address)', [s.container], ['string']).catch(() => '');
      if (fb !== 'index.html') await send(S.pub.fallbackTx(s.container, 'index.html'));
      mark(cur, 'done');
    }
    cur = 'target'; mark(cur, 'run');
    const rec = await S.chain.record(node);
    if (!(rec.target && sameAddr(rec.target.processor, circuit.processor) && rec.target.tokenId === BigInt(circuit.id))) await send(S.chain.tx.setTarget(node, circuit.processor, circuit.id));
    mark(cur, 'done');
    try { localStorage.removeItem(PUB_KEY); } catch {}
    const url = siteUrl(label);
    const copy = h('button', { class: 'btn ghost', onclick: async () => { try { await navigator.clipboard.writeText(url); copy.textContent = t('pub.copied'); } catch {} } }, t('pub.copy'));
    mount(end, h('div', { class: 'panel done-card' },
      h('div', { class: 'done-ico' }, icon('check', 28)),
      h('p', { class: 'muted' }, t('pub.done')),
      h('a', { class: 'big-link', href: url, target: '_blank', rel: 'noopener' }, hostOf(label)),
      h('p', { class: 'muted small' }, t('pub.done.d')),
      h('div', { class: 'result-actions center' }, h('a', { class: 'btn primary', href: url, target: '_blank', rel: 'noopener' }, icon('external', 16), t('pub.open')), copy, h('a', { class: 'btn ghost', href: `#/name/${label}` }, t('pub.manage')))));
    toast(t('pub.live-toast', { name }));
  } catch (e) {
    mark(cur, 'fail');
    setMsg(box, 'err', e.message || explainRevert(e), e.hash && txLink(e.hash));
    mount(end, h('div', { class: 'result-actions' }, h('button', { class: 'btn primary', onclick: () => runPublish(root, { plan, circuit, label, years, spa }) }, t('pub.retry')), h('p', { class: 'muted small' }, t('pub.retry.d'))));
  }
}
