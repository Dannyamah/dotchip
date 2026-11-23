// The starter site: one self-contained index.html (no external fonts, scripts or images), so it's 100% on-chain.
export const ACCENTS = ['#1f7a5a', '#2f5fd0', '#b5432f', '#7a3fb5', '#b07d12', '#222222'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => {
  const s = String(u || '').trim();
  if (/^(https?:|mailto:)/i.test(s)) return s;
  if (/^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(s)) return 'https://' + s;
  return null;
};

/** { title, bio, links: [{ label, url }], accent, name } → HTML string */
export function renderTemplate({ title, bio, links = [], accent = ACCENTS[0], name = '' }) {
  const color = ACCENTS.includes(accent) ? accent : ACCENTS[0];
  const initial = esc((String(title || name || '?').trim()[0] || '?').toUpperCase());
  const items = links
    .map((l) => ({ label: String(l.label || '').trim(), url: safeUrl(l.url) }))
    .filter((l) => l.url)
    .map((l) => `<a class="link" href="${esc(l.url)}" rel="noopener">${esc(l.label || l.url.replace(/^https?:\/\//, ''))}</a>`)
    .join('\n      ');
  const paras = String(bio || '').trim().split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n      ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title || name || 'My site')}</title>
<meta name="description" content="${esc(String(bio || '').slice(0, 160))}">
<style>
  :root { --accent: ${color}; color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; font: 17px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; background: Canvas; color: CanvasText; }
  main { max-width: 560px; margin: 0 auto; padding: 72px 20px 48px; text-align: center; }
  .avatar { width: 88px; height: 88px; border-radius: 50%; margin: 0 auto 20px; display: grid; place-items: center; font-size: 40px; font-weight: 700; color: #fff; background: var(--accent); }
  h1 { font-size: 30px; line-height: 1.2; margin: 0 0 12px; overflow-wrap: anywhere; }
  p { margin: 0 0 12px; opacity: .85; overflow-wrap: anywhere; }
  .links { display: grid; gap: 12px; margin-top: 28px; }
  .link { display: block; padding: 14px 18px; border-radius: 12px; border: 2px solid var(--accent); color: inherit; text-decoration: none; font-weight: 600; overflow-wrap: anywhere; }
  .link:hover { background: var(--accent); color: #fff; }
  footer { margin-top: 56px; font-size: 13px; opacity: .6; }
  footer a { color: inherit; }
</style>
</head>
<body>
  <main>
    <div class="avatar" aria-hidden="true">${initial}</div>
    <h1>${esc(title || name || 'My site')}</h1>
      ${paras}
    <nav class="links">
      ${items}
    </nav>
    <footer>Stored on X Layer${name ? ` · ${esc(name)}` : ''}</footer>
  </main>
</body>
</html>
`;
}
