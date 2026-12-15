'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + shapes[k] + '</svg>';
const btn = (k, label, attr = '', show = true) =>
  '<button type="button" title="' +
  esc(label) +
  '" aria-label="' +
  esc(label) +
  '" ' +
  attr +
  '>' +
  (k ? icon(k) : '') +
  (show ? esc(label) : '') +
  '</button>';
const opt = (v, label = v) => '<option value="' + esc(v) + '">' + esc(label) + '</option>';
const leaf = (p) => p.split('/').pop(),
  nameOf = (p) => (p === 'glossar.md' ? 'Glossar' : leaf(p).replace(/\.md$/i, '')),
  parent = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const under = (p, root) => p === root || p.startsWith(root + '/'),
  md = (f) => f?.type === 'blob' && /\.md$/i.test(f.path);
const glossary = 'glossar.md',
  states = ['Idee', 'Entwurf', 'Festgelegt', 'Implementiert', 'Zurückgestellt'];
const colors = ['#8aa1ab', '#ba9eec', '#e5bb77', '#87cdb8', '#7cbcf2', '#9ea4a9'];
const statusRx =
  /^<!--\s*Status:\s*(Idee|Entwurf|Festgelegt|Implementiert|Zurückgestellt)\s*-->\r?\n(?:\r?\n)?/i;
const bodyOf = (t) => t.replace(statusRx, ''),
  statusOf = (t) => states.find((s) => s.toLowerCase() === t.match(statusRx)?.[1]?.toLowerCase()) || '';
const withState = (t, s) => (s ? '<!-- Status: ' + s + ' -->\n\n' : '') + bodyOf(t);
const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/([aou])e/g, '$1')
    .replace(/ß/g, 'ss');
function searchPattern(s) {
  const alternatives = new Map([
    ['ss', '(?:ss|ß)'],
    ['a', '(?:ae|[aä])'],
    ['o', '(?:oe|[oö])'],
    ['u', '(?:ue|[uü])'],
  ]);
  const expression = norm(s)
    .split(/(ss|[aou])/)
    .map((x) => alternatives.get(x) || quote(x))
    .join('');
  return expression ? new RegExp(expression, 'giu') : null;
}
const plain = (s) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~#\x60]/g, '')
    .trim();
const quote = (s) => s.replace(/[.*+?^${()|[\]\\]/g, '\\$&');
function parseGloss(t) {
  const list = [],
    unknown = [];
  for (const raw of bodyOf(t).split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || /^#\s+Glossar$/i.test(l)) continue;
    const m = l.match(
      /^(?:[-*]\s+)?(?:\*\*([^*]+)\*\*|([^:*]+?))(?:\s+\(([^)]*)\))?(?:\s+\[([^\]]*)\])?\s*:\s*(.+)$/,
    );
    if (!m) {
      unknown.push(l);
      continue;
    }
    list.push({
      name: (m[1] || m[2]).trim(),
      aliases: (m[3] || '')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      cat: m[4] || '',
      desc: m[5].trim(),
    });
  }
  const map = new Map(),
    duplicates = [];
  for (const term of list)
    for (const word of [term.name, ...term.aliases]) {
      const k = word.toLowerCase();
      if (!k) continue;
      if (map.has(k)) duplicates.push(word);
      map.set(k, term);
    }
  const pattern = [...map.keys()]
    .sort((a, b) => b.length - a.length)
    .map(quote)
    .join('|');
  const rx = pattern ? new RegExp('(?<![\\p{L}\\p{N}])(' + pattern + ')(?![\\p{L}\\p{N}])', 'giu') : null;
  return { list, map, rx, unknown, duplicates };
}
function glossaryText(list) {
  return (
    '# Glossar\n\n' +
    list
      .map(
        (t) =>
          '- **' +
          t.name +
          '**' +
          (t.aliases.length ? ' (' + t.aliases.join(', ') + ')' : '') +
          (t.cat ? ' [' + t.cat + ']' : '') +
          ': ' +
          t.desc,
      )
      .join('\n') +
    '\n'
  );
}
function termsIn(s, g) {
  const found = new Set();
  if (g.rx) for (const m of plain(bodyOf(s)).matchAll(g.rx)) found.add(g.map.get(m[0].toLowerCase()));
  return found;
}
function questions(t) {
  const out = [];
  let code = false;
  for (const line of bodyOf(t).split(/\r?\n/)) {
    if (/^\s*(?:\x60{3}|~~~)/.test(line)) {
      code = !code;
      continue;
    }
    if (code) continue;
    const s = line.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, '');
    if (/^\[[xX]\]/.test(s)) continue;
    if (/^\[ \]/.test(s) || s.includes('?')) out.push(plain(s.replace(/^\[ \]\s*/, '')));
  }
  return out;
}
function near(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}
function searchNotes(index, filters) {
  const { folder, phase, category } = filters,
    q = norm(filters.q);
  const results = [];
  for (const obj of index) {
    const { path, text, terms } = obj;
    if (
      (folder && !under(path, folder)) ||
      (phase && phase !== (statusOf(text) || '-')) ||
      (category && ![...terms].some((t) => t.cat === category))
    )
      continue;
    const title = norm(nameOf(path)),
      s = norm(bodyOf(text)),
      h = norm((text.match(/^#+ .+$/gm) || []).join(' '));
    let query = q,
      score = title.includes(q) ? 5 : h.includes(q) ? 4 : s.includes(q) ? 3 : norm(path).includes(q) ? 2 : 0;
    if (!score) {
      query = (title + ' ' + s).split(/[^\p{L}\d-]+/u).find((w) => near(q, w));
      if (!query) continue;
      score = 1;
    }
    const i = s.indexOf(query),
      snippet =
        i < 0 ? parent(path) : plain(bodyOf(text).slice(Math.max(0, i - 26), i + 65)).replace(/\s+/g, ' ');
    results.push({ path, score, query, snippet });
  }
  return results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path, 'de'));
}
marked.setOptions({ gfm: true, breaks: true });
const td = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
});
td.use(turndownPluginGfm.gfm);
td.addRule('image', {
  filter: 'img',
  replacement: (_, n) => '![' + (n.alt || '') + '](' + (n.dataset.p || n.getAttribute('src') || '') + ')',
});
function renderMarkdown(s) {
  const template = document.createElement('template');
  template.innerHTML = DOMPurify.sanitize(marked.parse(bodyOf(s)), {
    ALLOWED_TAGS:
      'p a blockquote ul ol li pre code br hr strong em b i s del table th td tr thead tbody h1 h2 h3 h4 h5 h6 input img sub sup'.split(
        ' ',
      ),
    ALLOWED_ATTR: 'href src alt title type checked disabled start align'.split(' '),
    ALLOW_DATA_ATTR: false,
  });
  for (const input of template.content.querySelectorAll('input'))
    if (input.type !== 'checkbox') input.remove();
  for (const img of template.content.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    img.removeAttribute('src');
    img.dataset.p = src;
  }
  return template.content;
}
