'use strict';
const app = $('#app'),
  ed = $('#ed'),
  raw = $('#raw'),
  modal = $('#modal'),
  tip = $('#tip'),
  nav = $('#nav'),
  ctx = $('#context'),
  scrollBox = $('#scroll');
let project,
  ui,
  current = '',
  mode = 'read',
  index = [],
  g = parseGloss(''),
  selected = '',
  lookup = '',
  needle = '',
  results = [],
  busy = false,
  unsafe = false,
  timer,
  activeHeading;
let repos = stored('repos', []),
  token = ls.tok || '',
  urls = [],
  viewerCleanups = [],
  uploadRange;
const tasks = ':tasks',
  text = () => project?.text(current) ?? '',
  dirty = () => project?.drafts.has(current);
const hasDoc = () =>
  !!current &&
  current !== tasks &&
  (current === glossary || md(project?.file(current)) || project?.drafts.has(current));
const extension = (path) => leaf(path).split('.').pop().toLowerCase();
const codeTypes = new Set(
  (
    'anim asm asmdef asset c cc cginc compute controller cpp cs css csv go h hpp html java js json jsx kt lua m mat meta mm php pl prefab py rb rs sass sh shader shadergraph sql swift ts tsx txt unity uss uxml vb xml yaml yml'
  ).split(' '),
);
const imageTypes = new Set('avif bmp gif ico jpeg jpg png svg tif tiff webp'.split(' '));
const audioTypes = new Set('aac flac m4a mp3 ogg opus wav wma'.split(' '));
const videoTypes = new Set('avi m4v mkv mov mp4 mpeg mpg webm wmv'.split(' '));
const modelTypes = new Set('blend fbx glb'.split(' '));
const fileKind = (path) => {
  const ext = extension(path);
  if (imageTypes.has(ext)) return 'image';
  if (audioTypes.has(ext)) return 'audio';
  if (videoTypes.has(ext)) return 'video';
  if (ext === 'pdf') return 'pdf';
  if (modelTypes.has(ext)) return 'model';
  if (codeTypes.has(ext) || ext === 'gltf' || ext === 'obj' || ext === 'mtl') return 'text';
  return 'download';
};
const isGloss = () => current === glossary;
const item = (p, label = nameOf(p), k = 'FileText') => btn(k, label, 'class="item" data-go="' + esc(p) + '"');
const compact = (k, label, attr = '') => btn(k, label, attr, false);
const statuses = states.map((s) => opt(s)).join('');
const toggle = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
const names = (p) => (p === tasks ? 'Offene Punkte' : nameOf(p));
const small = () => innerWidth <= 760,
  narrow = () => innerWidth <= 1000;
const display = (sel, show) => ($(sel).hidden = !show);
function toast(message) {
  $('#toast').textContent = message;
  display('#toast', true);
  clearTimeout(toast.id);
  toast.id = setTimeout(() => display('#toast', false), 4800);
}
function feedback(s, k = 'CloudCheck') {
  $('#feedback').innerHTML = icon(k) + esc(s);
}
function dialog(title, html, wide = false) {
  $('#modalTitle').textContent = title;
  $('#body').innerHTML = html;
  modal.classList.toggle('wide', wide);
  if (!modal.open) modal.showModal();
}
function run(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      toast(e.message);
      if (modal.open)
        $('#body').insertAdjacentHTML('beforeend', '<p class="warn">' + esc(e.message) + '</p>');
    }
  };
}
async function lock(fn) {
  if (busy) return;
  busy = true;
  app.inert = true;
  $('#body').inert = true;
  try {
    await fn();
  } finally {
    busy = false;
    app.inert = false;
    $('#body').inert = false;
  }
}
function rebuild() {
  g = parseGloss(project.text(glossary) || '');
  index = project.paths.map((path) => {
    const text = project.text(path) ?? '';
    return { path, text, terms: path === glossary ? new Set(g.list) : termsIn(text, g) };
  });
  const cat = $('#category'),
    old = cat.value;
  cat.innerHTML =
    opt('', 'Alle Kategorien') +
    [...new Set(g.list.map((t) => t.cat).filter(Boolean))]
      .sort()
      .map((x) => opt(x))
      .join('');
  cat.value = old;
  if (!cat.value) cat.value = '';
}
function renderProjects() {
  $('#projects').innerHTML = repos.length
    ? repos.map((r) => opt(r, r.split('/')[1] || r)).join('')
    : opt('', 'Projekte');
  if (project) $('#projects').value = project.repo;
}
async function loadProject(repo, go, keep = false) {
  if (!repo) return;
  if (unsafe) throw Error('Lokaler Speicher voll. Sichere den Entwurf vor dem Wechsel.');
  await lock(async () => {
    feedback('Projekt wird geladen …', 'RefreshCw');
    const next = new Project(repo, token);
    try {
      await next.load();
    } catch (e) {
      renderProjects();
      feedback(e.message, 'CloudOff');
      throw e;
    }
    project = next;
    ui = next.ui;
    selected = '';
    lookup = '';
    needle = '';
    if (!keep) current = '';
    const exists = (p) => p === tasks || project.paths.includes(p) || !!project.file(p);
    for (const key of ['stars', 'recent']) ui[key] = ui[key].filter(exists);
    if (!keep) resetFilters();
    renderProjects();
    rebuild();
    const folders = project.files.filter((f) => f.type === 'tree' && f.path !== 'images').map((f) => f.path);
    const old = $('#folder').value;
    $('#folder').innerHTML = opt('', 'Alle Ordner') + folders.map((f) => opt(f)).join('');
    if (folders.includes(old)) $('#folder').value = old;
    const target = go !== undefined ? go : ui.active;
    ls.cur = repo;
    $('#connection').textContent =
      project.branch +
      '  ·  ' +
      (project.offline ? 'Offline' : project.files.filter((f) => f.type === 'blob').length + ' Dateien');
    $('#connection').title = repo;
    const available = project.paths.filter((p) => project.text(p) !== undefined);
    const fallback =
      available.find((p) => nameOf(p) === 'Übersicht') ||
      available.find((p) => p !== glossary) ||
      available[0] ||
      project.files.find((f) => f.type === 'blob')?.path ||
      '';
    const targetExists =
      target && (target === tasks || available.includes(target) || !!project.file(target));
    openNote(targetExists ? target : fallback, '', keep && current === target ? mode : 'read');
    if (project.offline) toast('Offline-Kopie geöffnet. ' + project.reason);
    else if (project.missing.length) toast(project.missing.length + ' Notizen konnten nicht geladen werden.');
    else if (project.full) toast('Speicher knapp. Offline-Kopie unvollständig.');
  });
}
function closePanels() {
  app.classList.remove('left-open', 'right-open');
}
function reveal(p) {
  selected = parent(p);
  let dir = selected;
  while (dir) {
    if (!ui.open.includes(dir)) ui.open.push(dir);
    dir = parent(dir);
  }
}
function openNote(p, query = '', view = 'read') {
  if (!project) return;
  if (unsafe && p !== current) return toast('Speicher voll. Den aktuellen Entwurf bitte zuerst sichern.');
  if (p && p !== tasks && !project.file(p) && project.text(p) === undefined) {
    toast('Datei ist nicht verfügbar. Bitte neu laden.');
    return;
  }
  if (current && ui) ui.positions = { ...ui.positions, [current]: scrollBox.scrollTop };
  current = p;
  mode = view;
  lookup = '';
  needle = query;
  ui.active = p;
  if (p && p !== tasks) {
    ui.recent = [p, ...ui.recent.filter((x) => x !== p)].slice(0, 8);
    reveal(p);
  }
  closePanels();
  project.persist();
  renderPage();
  scrollBox.scrollTop = query ? 0 : ui.positions?.[p] || 0;
  if (query) highlight(true);
}
function section(id, title, content, actions = '') {
  const folded = ui.fold.includes(id);
  return (
    '<div class="sectionTitle"><button class="grow" data-fold="' +
    id +
    '" aria-expanded="' +
    !folded +
    '">' +
    icon(folded ? 'ChevronRight' : 'ChevronDown') +
    esc(title) +
    '</button>' +
    actions +
    '</div>' +
    (folded ? '' : content)
  );
}
function row(p, level = 0, folder = false, info = '', kind = '') {
  const expanded = ui.open.includes(p),
    label = names(p),
    isFile = p !== tasks && !folder;
  return (
    '<div class="row ' +
    (folder ? 'folder ' : '') +
    (folder ? (selected === p ? 'selected' : '') : current === p && !kind ? 'active' : '') +
    '" style="padding-left:' +
    (8 + level * 13) +
    'px" data-row="' +
    esc(p) +
    '" draggable="' +
    (p !== tasks && p !== glossary && !!md(project.file(p))) +
    '"><button title="' +
    esc(p === tasks ? label : p) +
    '" ' +
    (folder ? 'data-folder="' + esc(p) + '" aria-expanded="' + expanded + '"' : 'data-go="' + esc(p) + '"') +
    '>' +
    (folder ? '<i class="arrow">' + icon(expanded ? 'ChevronDown' : 'ChevronRight') + '</i>' : '') +
    icon(kind || (folder ? (expanded ? 'FolderOpen' : 'Folder') : p === glossary ? 'BookOpen' : 'FileText')) +
    '<span>' +
    esc(label) +
    (info ? '<small>' + esc(info) + '</small>' : '') +
    '</span>' +
    (isFile && project.drafts.has(p) ? '<i class="changed">•</i>' : '') +
    '</button>' +
    (p === tasks
      ? ''
      : compact('MoreHorizontal', 'Aktionen für ' + label, 'class="more" data-more="' + esc(p) + '"')) +
    '</div>'
  );
}
function filters() {
  return {
    q: $('#query').value.trim(),
    folder: $('#folder').value,
    phase: $('#phase').value,
    category: $('#category').value,
  };
}
function resetFilters() {
  for (const id of ['query', 'folder', 'phase', 'category']) $('#' + id).value = '';
  display('#options', false);
}
function navigation() {
  if (!project) return;
  const f = filters(),
    active = Object.values(f).some(Boolean);
  $('#filters').classList.toggle('on', active || !$('#options').hidden);
  if (active) {
    results = searchNotes(index, f);
    if (f.q && !f.phase && !f.category) {
      results.push(
        ...project.files
          .filter(
            (file) =>
              file.type === 'blob' &&
              !md(file) &&
              (!f.folder || under(file.path, f.folder)) &&
              file.path.toLocaleLowerCase().includes(f.q.toLocaleLowerCase()),
          )
          .map((file) => ({ path: file.path, snippet: file.path, score: 2, query: '' })),
      );
    }
    nav.innerHTML =
      '<div class="sectionTitle"><span class="grow">' +
      results.length +
      ' Treffer</span>' +
      compact('X', 'Filter löschen', 'id="clear"') +
      '</div>' +
      results.map((r) => row(r.path, 0, false, r.snippet)).join('');
    $('#clear').onclick = () => {
      resetFilters();
      needle = '';
      navigation();
      highlight();
    };
    return;
  }
  results = [];
  const children = new Map();
  for (const x of project.files) {
    if (x.path === glossary) continue;
    const key = parent(x.path);
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(x);
  }
  const walk = (dir, depth) =>
    (children.get(dir) || [])
      .sort((a, b) =>
        a.type !== b.type
          ? a.type === 'tree'
            ? -1
            : 1
          : nameOf(a.path).localeCompare(nameOf(b.path), 'de', { numeric: true }),
      )
      .map((x) => {
        const folder = x.type === 'tree';
        return (
          row(x.path, depth, folder) + (folder && ui.open.includes(x.path) ? walk(x.path, depth + 1) : '')
        );
      })
      .join('');
  const actions =
    compact('FilePlus2', 'Neue Notiz', 'data-new="file"') +
    compact('FolderPlus', 'Neuer Ordner', 'data-new="folder"');
  const recent = ui.recent.filter(
    (p) => p !== current && p !== glossary && !ui.stars.includes(p) && !project.drafts.has(p),
  );
  nav.innerHTML =
    row(tasks, 0, false, '', 'ListTodo') +
    (project.paths.includes(glossary)
      ? row(glossary)
      : btn('BookOpen', 'Glossar anlegen', 'class="item" data-new="glossary"')) +
    (ui.stars.length
      ? section('stars', 'Favoriten', ui.stars.map((p) => row(p, 0, false, '', 'Star')).join(''))
      : '') +
    (project.drafts.size
      ? section(
          'drafts',
          'Entwürfe',
          [...project.drafts.keys()].map((p) => row(p, 0, false, '', 'FilePenLine')).join(''),
        )
      : '') +
    (recent.length
      ? section(
          'recent',
          'Zuletzt',
          recent
            .slice(0, 4)
            .map((p) => row(p, 0, false, '', 'Clock3'))
            .join(''),
        )
      : '') +
    section('tree', 'Verzeichnis', walk('', 0), actions);
}
function details() {
  const panel = $('#inspector');
  activeHeading = null;
  const block = (title, body) => '<section><h3>' + esc(title) + '</h3>' + body + '</section>';
  const hint = (s) => '<p class="muted">' + esc(s) + '</p>';
  const links = (arr) => arr.map((x) => item(x.path)).join('');
  const chips = (arr) =>
    '<div class="chips">' +
    arr.map((t) => btn('', t.name, 'data-term="' + esc(t.name) + '"')).join('') +
    '</div>';
  if (lookup && g.map.has(lookup.toLowerCase())) {
    const t = g.map.get(lookup.toLowerCase()),
      uses = index.filter((o) => o.path !== glossary && o.terms.has(t));
    panel.innerHTML =
      block(
        'Glossareintrag',
        btn('ArrowLeft', 'Zurück', 'id="back" class="item"') +
          '<p class="gold"><b>' +
          esc(t.name) +
          '</b></p>' +
          hint(t.cat) +
          '<p>' +
          esc(t.desc) +
          '</p>' +
          hint(t.aliases.join(' · ')),
      ) + block('In ' + uses.length + ' Notizen', links(uses));
    $('#back').onclick = () => {
      lookup = '';
      details();
    };
    return;
  }
  if (!hasDoc()) {
    panel.innerHTML =
      block(
        'Projekt',
        hint(project.repo) +
          hint(
            project.files.filter((file) => file.type === 'blob').length +
              ' Dateien · ' +
              project.paths.length +
              ' Notizen · ' +
              g.list.length +
              ' Begriffe',
          ),
      ) + block('Zuletzt geöffnet', ui.recent.map((p) => item(p)).join(''));
    return;
  }
  if (isGloss()) {
    panel.innerHTML =
      block('Begriffe', chips(g.list)) +
      block(
        'Format',
        hint(
          'Jeder Begriff kann mehrere Schreibweisen und eine Kategorie haben. Die Wortformen teilen sich eine Erklärung.',
        ),
      );
    return;
  }
  const headings = mode === 'raw' ? [] : $$('#ed h2,#ed h3,#ed h4');
  const terms = index.find((o) => o.path === current)?.terms || new Set();
  const related = index
    .filter((o) => o.path !== glossary && o.path !== current)
    .map((o) => ({ ...o, hits: [...terms].filter((t) => o.terms.has(t)).length }))
    .filter((o) => o.hits)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 5);
  panel.innerHTML =
    (headings.length
      ? block(
          'Inhalt',
          headings
            .map((h, i) =>
              btn(
                '',
                h.textContent,
                'class="item anchor ' + (h.tagName === 'H2' ? '' : 'sub') + '" data-anchor="' + i + '"',
              ),
            )
            .join(''),
        )
      : '') +
    block('Glossar', terms.size ? chips([...terms]) : hint('Keine Begriffe gefunden.')) +
    block('Verwandte Notizen', related.length ? links(related) : hint('Keine gemeinsamen Begriffe.'));
  trackHeading();
}
function trackHeading() {
  if (!$('#inspector .anchor')) return;
  const y = scrollBox.getBoundingClientRect().top + 65;
  let i = 0;
  $$('#ed h2,#ed h3,#ed h4').forEach((h, j) => {
    if (h.getBoundingClientRect().top <= y) i = j;
  });
  if (activeHeading === i) return;
  activeHeading = i;
  $$('.anchor').forEach((a, j) => a.classList.toggle('current', i === j));
}
function showTerm(s) {
  lookup = s;
  app.classList.remove('no-right', 'focused', 'left-open');
  if (narrow()) app.classList.add('right-open');
  tip.hidden = true;
  details();
}

function refreshControls() {
  const doc = hasDoc(),
    d = dirty();
  display('#actions', doc);
  display('#meta', doc && !isGloss());
  display('#tools', doc && mode !== 'read');
  if (doc) {
    $('#crumb').textContent = nameOf(current);
    $('#crumb').title = current;
    $('#edit').title = mode === 'read' ? 'Bearbeiten' : 'Lesen';
    $('#save').title = 'Speichern';
    $('#star').classList.toggle('on', ui.stars.includes(current));
    $('#edit').innerHTML = mode === 'read' ? icon('Pencil') + 'Bearbeiten' : icon('Eye') + 'Lesen';
    $('#reset').disabled = !d;
    $('#save').disabled = !d || project.offline;
    $('#history').disabled = !!project.offline || !project.file(current);
    $('#status').value = statusOf(text());
    $('.dot').style.background = colors[states.indexOf(statusOf(text())) + 1];
    const words = bodyOf(text()).match(/[\p{L}\d]+/gu)?.length || 0;
    $('#stats').textContent = words + ' Wörter · ' + Math.max(1, Math.ceil(words / 210)) + ' Min.';
    $('#tools').innerHTML =
      btn(
        'CodeXml',
        mode === 'raw' ? (isGloss() ? 'Formular' : 'Texteditor') : 'Markdown',
        'id="toggleMode" class="outline"',
      ) +
      (mode === 'edit' && !isGloss()
        ? '<i class="divider"></i>' +
          [
            ['bold', 'Bold', 'Fett'],
            ['italic', 'Italic', 'Kursiv'],
            ['h1', 'Heading1', 'Titel'],
            ['h2', 'Heading2', 'Überschrift'],
            ['h3', 'Heading3', 'Untertitel'],
            ['p', 'Text', 'Absatz'],
            ['insertUnorderedList', 'List', 'Liste'],
            ['insertOrderedList', 'ListOrdered', 'Nummerierung'],
            ['task', 'ListChecks', 'Aufgabe'],
            ['table', 'Table', 'Tabelle'],
            ['link', 'Link', 'Link'],
            ['image', 'Image', 'Bild einfügen'],
          ]
            .map(([cmd, k, label]) => compact(k, label, 'data-cmd="' + cmd + '"'))
            .join('')
        : '');
    $('#toggleMode').onclick = () => switchMode(mode === 'raw' ? 'edit' : 'raw');
  }
  const conflict = project.conflict(current);
  display('#notice', conflict);
  if (conflict)
    $('#notice').innerHTML = project.file(current)
      ? 'Neuere GitHub-Version vorhanden. ' + btn('History', 'Vergleichen', 'id="compare"')
      : 'Diese Notiz wurde verschoben oder gelöscht. ' + btn('Copy', 'Als Kopie sichern', 'id="copyDraft"');
  if ($('#compare')) $('#compare').onclick = () => compare([]);
  if ($('#copyDraft')) $('#copyDraft').onclick = run(() => create('file', text()));
  feedback(
    unsafe
      ? 'Speicher voll · Entwurf nur im aktuellen Fenster'
      : d
        ? 'Entwurf lokal gespeichert'
        : project.offline
          ? 'Offline · Lokal verfügbar'
          : doc
            ? 'Auf GitHub gespeichert'
            : 'Projekt geladen',
    unsafe ? 'AlertTriangle' : d ? 'HardDriveDownload' : project.offline ? 'CloudOff' : 'CloudCheck',
  );
  navigation();
}
function renderTasks() {
  const entries = index
    .filter((o) => o.path !== glossary)
    .map((o) => ({ ...o, items: questions(o.text) }))
    .filter((o) => o.items.length);
  return (
    '<h1>Offene Punkte</h1><p class="muted">' +
    entries.reduce((a, b) => a + b.items.length, 0) +
    ' Fragen und Aufgaben aus ' +
    entries.length +
    ' Notizen</p>' +
    entries
      .map(
        (o) =>
          '<section class="entry">' +
          item(o.path, nameOf(o.path), 'FileText') +
          o.items
            .map((q) =>
              btn(
                'ArrowRight',
                q,
                'class="item" data-question="' + esc(q) + '" data-go="' + esc(o.path) + '"',
              ),
            )
            .join('') +
          '</section>',
      )
      .join('')
  );
}
function renderGloss() {
  const controls = mode === 'edit';
  return (
    '<div class="flex"><h1 class="grow">Glossar</h1>' +
    (controls ? btn('Plus', 'Begriff', 'id="addTerm" class="outline"') : '') +
    '</div>' +
    (g.unknown.length || g.duplicates.length
      ? '<p class="warn">Bitte prüfe im Markdown-Modus unlesbare Zeilen oder doppelte Begriffe. ' +
        esc([...g.unknown, ...g.duplicates].join(' · ')) +
        '</p>'
      : '') +
    g.list
      .map(
        (t, i) =>
          '<section class="entry"><div class="flex"><strong>' +
          esc(t.name) +
          '</strong>' +
          (t.cat ? '<span class="badge">' + esc(t.cat) + '</span>' : '') +
          '<span class="grow"></span>' +
          compact('BookOpen', 'Vorkommen', 'data-term="' + esc(t.name) + '"') +
          (controls ? compact('Pencil', 'Begriff bearbeiten', 'data-term-edit="' + i + '"') : '') +
          '</div><p>' +
          esc(t.desc) +
          '</p><div class="fine">' +
          esc(t.aliases.join(' · ')) +
          '</div></section>',
      )
      .join('')
  );
}
function termEditor(i) {
  if (g.unknown.length || g.duplicates.length)
    return toast('Bitte zuerst die markierten Einträge im Markdown-Modus prüfen.');
  const t = g.list[i] || { name: '', cat: '', desc: '', aliases: [] };
  dialog(
    t.name || 'Neuer Begriff',
    '<form id="termForm"><label for="termName">Begriff</label><input id="termName" required value="' +
      esc(t.name) +
      '"><label for="aliases">Andere Schreibweisen, durch Kommas getrennt</label><input id="aliases" value="' +
      esc(t.aliases.join(', ')) +
      '"><label for="termCat">Kategorie</label><input id="termCat" list="categories" value="' +
      esc(t.cat) +
      '"><datalist id="categories">' +
      [...new Set(g.list.map((x) => x.cat))].map((x) => opt(x)).join('') +
      '</datalist><label for="definition">Erklärung</label><textarea rows="5" required id="definition">' +
      esc(t.desc) +
      '</textarea><p id="termError" class="warn"></p><div class="flex end">' +
      (t.name ? btn('Trash2', 'Entfernen', 'class="danger" id="removeTerm"') : '') +
      '<button class="primary">Übernehmen</button></div></form>',
  );
  const apply = (list) => {
    modal.close();
    change(withState(glossaryText(list), statusOf(text())));
    renderPage();
  };
  if (t.name)
    $('#removeTerm').onclick = () => {
      if (confirm('Begriff aus dem Entwurf entfernen?')) apply(g.list.filter((x) => x !== t));
    };
  $('#termForm').onsubmit = (e) => {
    e.preventDefault();
    const list = [...g.list],
      name = $('#termName').value.trim(),
      cat = $('#termCat').value.trim(),
      desc = $('#definition')
        .value.trim()
        .replace(/\s*\n\s*/g, ' '),
      aliases = $('#aliases')
        .value.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    list[i] = { name, cat, desc, aliases };
    const parsed = parseGloss(glossaryText(list));
    if (
      !name ||
      !desc ||
      /[*]/.test(name) ||
      /[\[\]]/.test(cat) ||
      aliases.some((a) => /[()]/.test(a)) ||
      parsed.unknown.length ||
      parsed.duplicates.length
    ) {
      $('#termError').textContent =
        'Begriff und Erklärung prüfen. Jede Schreibweise darf nur einmal vorkommen. ' +
        parsed.duplicates.join(', ');
      return;
    }
    apply(list);
  };
  $('#termName').focus();
}
function renderPage() {
  clearTimeout(timer);
  rebuild();
  tip.hidden = true;
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
  const doc = hasDoc(),
    rich = doc && !isGloss() && mode !== 'raw';
  display('#raw', doc && mode === 'raw');
  display('#ed', rich);
  ed.contentEditable = String(mode === 'edit' && rich);
  ed.replaceChildren();
  const sp = $('#special');
  sp.innerHTML = '';
  for (const cleanup of viewerCleanups) cleanup();
  viewerCleanups = [];
  if (!current)
    sp.innerHTML =
      '<h1>' +
      esc(project.repo.split('/')[1]) +
      '</h1><p>Öffne eine Datei im Verzeichnis' +
      (project.paths.length ? ' oder lege eine neue Notiz an.' : '.') +
      '</p>' +
      btn('FilePlus2', 'Neue Notiz', 'data-new="file" class="primary"');
  else if (current === tasks) sp.innerHTML = renderTasks();
  else if (!doc) renderFile(current, sp);
  else if (mode === 'raw') raw.value = bodyOf(text());
  else if (isGloss()) {
    sp.innerHTML = renderGloss();
    if ($('#addTerm')) $('#addTerm').onclick = () => termEditor(g.list.length);
  } else {
    ed.append(renderMarkdown(text()));
    for (const c of $$('#ed input')) c.disabled = mode !== 'edit';
    for (const img of $$('#ed img')) loadImage(img);
  }
  document.title = (current ? names(current) + ' · ' : '') + project.repo.split('/').pop() + ' · Orbit';
  refreshControls();
  details();
  highlight();
}
async function renderFile(path, target) {
  const file = project.file(path),
    kind = fileKind(path),
    limit = kind === 'text' ? 1024 * 1024 : 25 * 1024 * 1024;
  const githubFile = document.createElement('a');
  githubFile.className = 'downloadFile';
  githubFile.href =
    'https://github.com/' +
    project.repo +
    '/blob/' +
    encodeURIComponent(project.branch) +
    '/' +
    path.split('/').map(encodeURIComponent).join('/');
  githubFile.target = '_blank';
  githubFile.rel = 'noopener noreferrer';
  githubFile.textContent = 'Auf GitHub öffnen';
  target.innerHTML =
    '<h1>' +
    esc(leaf(path)) +
    '</h1><p class="muted filePath">' +
    esc(path) +
    '</p><p class="muted">' +
    esc(kind === 'model' ? '3D-Modell' : kind.toUpperCase()) +
    ' · ' +
    esc(file.size < 1024 ? file.size + ' B' : (file.size / 1024 / 1024).toFixed(2) + ' MB') +
    '</p><div id="filePreview" class="filePreview">Datei wird geladen …</div>';
  const preview = $('#filePreview');
  if (!file || file.size > limit) {
    preview.textContent = file
      ? 'Die Datei ist zu groß für die Vorschau. Öffne sie auf GitHub, um sie herunterzuladen.'
      : 'Datei nicht verfügbar.';
    if (file) preview.append(githubFile);
    return;
  }
  try {
    const blob = await project.blob(path);
    if (!preview.isConnected || current !== path) return;
    if (kind === 'text') {
      const pre = document.createElement('pre');
      pre.className = 'sourcePreview';
      pre.textContent = await blob.text();
      preview.replaceChildren(pre, githubFile);
    } else {
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const download = document.createElement('a');
      download.className = 'button outline downloadFile';
      download.href = url;
      download.download = leaf(path);
      download.textContent = 'Datei herunterladen';
      if (kind === 'image') {
        const image = document.createElement('img');
        image.className = 'assetImage';
        image.alt = leaf(path);
        image.src = url;
        preview.replaceChildren(image, download);
      } else if (kind === 'audio') {
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = url;
        preview.replaceChildren(audio, download);
      } else if (kind === 'video') {
        const video = document.createElement('video');
        video.controls = true;
        video.src = url;
        preview.replaceChildren(video, download);
      } else if (kind === 'pdf') {
        const frame = document.createElement('iframe');
        frame.title = leaf(path);
        frame.src = url;
        frame.className = 'pdfPreview';
        preview.replaceChildren(frame, download);
      } else if (kind === 'model' && extension(path) === 'glb') {
        try {
          await showModel(preview, url, download);
        } catch (error) {
          preview.textContent = error.message;
          preview.append(download);
        }
      } else if (kind === 'model' && extension(path) === 'fbx') {
        try {
          await showFbx(preview, path, blob, download);
        } catch (error) {
          preview.textContent = '3D-Vorschau konnte nicht geladen werden: ' + error.message;
          preview.append(download);
        }
      } else {
        preview.innerHTML =
          '<p>' +
          (extension(path) === 'blend'
            ? 'Blender-Dateien können im Browser nicht direkt dargestellt werden. Exportiere das Modell als FBX oder GLB für eine 3D-Vorschau.'
            : 'Für dieses Format ist keine direkte Vorschau verfügbar. Du kannst die Datei herunterladen und lokal öffnen.') +
          '</p>';
        preview.append(download);
      }
    }
  } catch (error) {
    if (preview.isConnected && current === path)
      preview.textContent = 'Vorschau konnte nicht geladen werden: ' + error.message;
  }
}
async function showFbx(preview, path, blob, download) {
  const [THREE, { FBXLoader }, { OrbitControls }] = await Promise.all([
    import('three'),
    import('three/addons/loaders/FBXLoader.js'),
    import('three/addons/controls/OrbitControls.js'),
  ]);
  if (!preview.isConnected || current !== path) return;
  const directory = parent(path),
    stem = leaf(path).replace(/\.[^.]+$/, '').toLowerCase(),
    maps = new Map([
      ['color', /\b(?:albedo|base.?color|diffuse|diff|color|material)\b/i],
      ['normal', /\b(?:normal|norm|nrm)\b/i],
      ['height', /\b(?:height|displacement|disp|bump)\b/i],
      ['roughness', /\brough(?:ness)?\b/i],
      ['metalness', /\b(?:metallic|metalness|metal)\b/i],
      ['ao', /\b(?:ambient.?occlusion|occlusion|ao)\b/i],
    ]),
    textures = project.files
      .filter(
        (file) =>
          parent(file.path) === directory &&
          imageTypes.has(extension(file.path)) &&
          file.size <= 25 * 1024 * 1024,
      )
      .map((file) => {
        const name = leaf(file.path).replace(/\.[^.]+$/, ''),
          separator = name.toLowerCase().startsWith(stem) ? name.slice(stem.length, stem.length + 1) : '',
          suffix = /[-_.\s]/.test(separator) ? name.slice(stem.length + 1) : '';
        if (!suffix) return null;
        const role = [...maps].find(([, pattern]) => pattern.test(suffix))?.[0];
        return role ? { path: file.path, role } : null;
      })
      .filter(Boolean);
  const shell = document.createElement('div');
  shell.className = 'fbxShell';
  const controls = document.createElement('div');
  controls.className = 'fbxControls';
  const label = document.createElement('label');
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.disabled = !textures.length;
  label.append(toggle, document.createTextNode(' Texturen aus gleichem Ordner verwenden'));
  const status = document.createElement('span');
  status.className = 'muted';
  status.textContent = textures.length ? textures.length + ' passende Textur(en) gefunden' : 'Keine passenden Texturen gefunden';
  controls.append(label, status);
  const surface = document.createElement('div');
  surface.className = 'fbxSurface';
  surface.setAttribute('role', 'img');
  surface.setAttribute('aria-label', 'Interaktive 3D-Vorschau von ' + leaf(path));
  shell.append(controls, surface, download);
  preview.replaceChildren(shell);
  const manager = new THREE.LoadingManager();
  manager.onError = () => {
    status.textContent = 'Einige im FBX referenzierte Texturen konnten nicht geladen werden.';
  };
  const model = new FBXLoader(manager).parse(await blob.arrayBuffer(), '');
  if (!preview.isConnected || current !== path) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  surface.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e171c);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x52616a, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2.5);
  light.position.set(4, 8, 6);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  scene.add(model);
  const bounds = new THREE.Box3().setFromObject(model),
    center = bounds.getCenter(new THREE.Vector3()),
    sphere = bounds.getBoundingSphere(new THREE.Sphere()),
    radius = Number.isFinite(sphere.radius) ? Math.max(sphere.radius, 0.1) : 1,
    aspect = surface.clientWidth / Math.max(surface.clientHeight, 1),
    halfFov = THREE.MathUtils.degToRad(camera.fov / 2),
    horizontalHalfFov = Math.atan(Math.tan(halfFov) * Math.max(aspect, 0.01)),
    distance = (radius / Math.sin(Math.min(halfFov, horizontalHalfFov))) * 1.2;
  let meshCount = 0;
  model.traverse((object) => {
    if (!object.isMesh) return;
    meshCount++;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      material.side = THREE.DoubleSide;
      material.needsUpdate = true;
    }
  });
  if (!meshCount) status.textContent = 'Die FBX-Datei enthält keine Mesh-Geometrie.';
  camera.aspect = aspect;
  camera.position
    .copy(center)
    .addScaledVector(new THREE.Vector3(1, 0.8, 1).normalize(), distance);
  camera.near = Math.max(radius / 1000, 0.001);
  camera.far = Math.max(distance + radius * 3, 100);
  camera.updateProjectionMatrix();
  orbit.target.copy(center);
  orbit.minDistance = radius * 0.05;
  orbit.maxDistance = radius * 20;
  orbit.update();
  const materialState = [];
  model.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materialState.push({
        material,
        map: material.map,
        normalMap: material.normalMap,
        bumpMap: material.bumpMap,
        roughnessMap: material.roughnessMap,
        metalnessMap: material.metalnessMap,
        aoMap: material.aoMap,
        bumpScale: material.bumpScale,
      });
    }
  });
  let disposed = false;
  const resize = () => {
    if (disposed) return;
    const { width, height } = surface.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(surface);
  resize();
  renderer.setAnimationLoop(() => {
    orbit.update();
    renderer.render(scene, camera);
  });
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    renderer.setAnimationLoop(null);
    orbit.dispose();
    model.traverse((object) => {
      object.geometry?.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        for (const value of Object.values(material))
          if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
    renderer.dispose();
  };
  viewerCleanups.push(cleanup);
  toggle.onchange = async () => {
    toggle.disabled = true;
    try {
      if (toggle.checked) {
        status.textContent = 'Texturen werden geladen …';
        const loaded = await Promise.all(
          textures.map(async ({ path: texturePath, role }) => {
            const textureBlob = await project.blob(texturePath);
            if (!preview.isConnected || current !== path) return null;
            const url = URL.createObjectURL(textureBlob);
            urls.push(url);
            const texture = await new THREE.TextureLoader().loadAsync(url);
            texture.flipY = false;
            texture.colorSpace = role === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
            return { role, texture };
          }),
        );
        if (!preview.isConnected || current !== path) return;
        const byRole = new Map(loaded.filter(Boolean).map(({ role, texture }) => [role, texture]));
        for (const { material } of materialState) {
          if (byRole.has('color') && 'map' in material) material.map = byRole.get('color');
          if (byRole.has('normal') && 'normalMap' in material) material.normalMap = byRole.get('normal');
          if (byRole.has('height') && 'bumpMap' in material) {
            material.bumpMap = byRole.get('height');
            material.bumpScale = radius * 0.025;
          }
          if (byRole.has('roughness') && 'roughnessMap' in material)
            material.roughnessMap = byRole.get('roughness');
          if (byRole.has('metalness') && 'metalnessMap' in material)
            material.metalnessMap = byRole.get('metalness');
          if (byRole.has('ao') && 'aoMap' in material) {
            material.aoMap = byRole.get('ao');
            model.traverse((object) => {
              if (object.isMesh && object.geometry.attributes.uv && !object.geometry.attributes.uv2)
                object.geometry.setAttribute('uv2', object.geometry.attributes.uv);
            });
          }
          material.needsUpdate = true;
        }
        status.textContent = 'Texturen angewendet · ' + meshCount + ' Meshes';
      } else {
        for (const state of materialState) {
          const { material, ...properties } = state;
          Object.assign(material, properties);
          material.needsUpdate = true;
        }
        status.textContent = textures.length + ' passende Textur(en) gefunden';
      }
    } catch (error) {
      toggle.checked = false;
      status.textContent = 'Texturen konnten nicht geladen werden: ' + error.message;
    } finally {
      toggle.disabled = !textures.length;
    }
  };
}
async function showModel(preview, url, download) {
  if (!customElements.get('model-viewer')) {
    if (!showModel.ready)
      showModel.ready = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.type = 'module';
        script.src = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js';
        script.onload = resolve;
        script.onerror = () => reject(Error('3D-Vorschau konnte nicht geladen werden.'));
        document.head.append(script);
      }).catch((error) => {
        showModel.ready = null;
        throw error;
      });
    await showModel.ready;
    await customElements.whenDefined('model-viewer');
  }
  if (!preview.isConnected) return;
  const viewer = document.createElement('model-viewer');
  viewer.setAttribute('camera-controls', '');
  viewer.setAttribute('auto-rotate', '');
  viewer.setAttribute('alt', '3D-Modell ' + leaf(current));
  viewer.src = url;
  viewer.className = 'modelPreview';
  preview.replaceChildren(viewer, download);
}
async function loadImage(img) {
  const src = img.dataset.p;
  try {
    const temp = stored(project.key + 'image:' + src, null);
    const url = temp || (await project.image(src, current));
    if (!img.isConnected) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      return;
    }
    if (url.startsWith('blob:')) urls.push(url);
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  } catch {
    img.title = 'Bild konnte nicht geladen werden';
  }
}
function switchMode(next) {
  const y = scrollBox.scrollTop;
  mode = next;
  renderPage();
  scrollBox.scrollTop = y;
  if (mode === 'raw') raw.focus({ preventScroll: true });
  else if (mode === 'edit' && !isGloss()) ed.focus({ preventScroll: true });
}
function change(value) {
  if (!hasDoc()) return;
  unsafe = !project.change(current, value);
  tip.hidden = true;
  if (unsafe) toast('Lokaler Speicher voll. Bitte vor dem Wechsel speichern.');
  refreshControls();
  clearTimeout(timer);
  timer = setTimeout(() => {
    rebuild();
    details();
    highlight();
    navigation();
  }, 240);
}
function richChange() {
  if (mode !== 'edit' || isGloss() || !hasDoc()) return;
  for (const c of $$('#ed input')) c.toggleAttribute('checked', c.checked);
  change(withState(td.turndown(ed.innerHTML) + '\n', statusOf(text())));
}
function pendingImages(p, s) {
  const prefix = project.key + 'image:/images/';
  return Object.keys(ls)
    .filter(
      (k) =>
        k.startsWith(prefix) && k.endsWith('.jpg') && s.includes(k.slice((project.key + 'image:').length)),
    )
    .map((k) => ({
      key: k,
      path: k.slice((project.key + 'image:/').length),
      data: stored(k, '').split(',')[1],
    }));
}
function reset() {
  if (
    !dirty() ||
    !confirm(
      'Alle lokalen Änderungen an „' +
        nameOf(current) +
        '“ verwerfen und den zuletzt geladenen Stand wiederherstellen?',
    )
  )
    return;
  const images = pendingImages(current, text());
  project.reset(current);
  unsafe = false;
  for (const im of images) ls.removeItem(im.key);
  if (project.text(current) === undefined) {
    const old = current;
    ui.recent = ui.recent.filter((x) => x !== old);
    ui.stars = ui.stars.filter((x) => x !== old);
    openNote(ui.recent.find((p) => project.text(p) !== undefined) || '');
  } else renderPage();
  toast('Änderungen zurückgesetzt');
}
async function save() {
  if (!dirty() || busy || project.offline) return;
  if (project.conflict(current)) {
    if (project.file(current)) return compare([]);
    return toast('Bitte als Kopie sichern.');
  }
  const p = current,
    value = text(),
    images = pendingImages(p, value);
  await lock(async () => {
    feedback('Wird gespeichert …', 'CloudUpload');
    try {
      const [file] = await project.commit([{ path: p, data: base64(value) }, ...images], 'Update ' + p);
      project.texts.set(p, value);
      project.file(p).sha = file.sha;
      project.reset(p);
      unsafe = false;
      for (const im of images) ls.removeItem(im.key);
      store(project.key + 'text:' + p, { sha: file.sha, text: value });
      project.cacheSnapshot();
      refreshControls();
      toast('Auf GitHub gespeichert');
    } catch (e) {
      refreshControls();
      if (e instanceof Conflict) {
        display('#notice', true);
        $('#notice').textContent = e.message;
      }
      throw e;
    }
  });
  await loadProject(project.repo, current, true);
}
function highlight(jump = false) {
  if (!window.Highlight || !CSS.highlights) return;
  for (const type of ['gl', 'result']) CSS.highlights.delete(type);
  if (ed.hidden) return;
  const gl = [],
    matches = [],
    w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  const rx = needle ? searchPattern(needle) : null;
  for (let n; (n = w.nextNode());) {
    for (const [re, ranges] of [
      [n.parentElement.closest('h1,h2,h3,h4,code,pre') ? null : g.rx, gl],
      [rx, matches],
    ])
      if (re)
        for (const m of n.data.matchAll(re)) {
          const r = new Range();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          ranges.push(r);
        }
  }
  CSS.highlights.set('gl', new Highlight(...gl));
  CSS.highlights.set('result', new Highlight(...matches));
  if (jump && matches.length) matches[0].startContainer.parentElement.scrollIntoView({ block: 'center' });
}
function hit(e) {
  if (!g.rx) return;
  const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY),
    n = pos?.offsetNode || document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startContainer;
  if (!n || n.nodeType !== 3 || !ed.contains(n) || n.parentElement.closest('h1,h2,h3,h4,code,pre')) return;
  for (const m of n.data.matchAll(g.rx)) {
    const r = new Range();
    r.setStart(n, m.index);
    r.setEnd(n, m.index + m[0].length);
    if (
      [...r.getClientRects()].some(
        (b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom,
      )
    )
      return g.map.get(m[0].toLowerCase());
  }
}
ed.onmousemove = (e) => {
  const t = hit(e);
  tip.hidden = !t;
  if (!t) return;
  tip.innerHTML = '<b>' + esc(t.name) + '</b>' + esc(t.desc);
  tip.style.left = Math.max(6, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 10)) + 'px';
  tip.style.top =
    Math.max(
      6,
      e.clientY + tip.offsetHeight + 28 > innerHeight ? e.clientY - tip.offsetHeight - 12 : e.clientY + 18,
    ) + 'px';
};
ed.onmouseleave = () => (tip.hidden = true);
function openDocumentLink(link) {
  const href = link.getAttribute('href')?.trim();
  if (!href) return;
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) {
    if (/^https?:$/.test(link.protocol)) window.open(link.href, '_blank', 'noopener,noreferrer');
    return;
  }

  const [reference, fragment] = href.split('#', 2);
  let path, anchor;
  try {
    path = decodeURIComponent(reference.split('?')[0]);
    anchor = decodeURIComponent(fragment || '').toLowerCase();
  } catch {
    return toast('Ungültiger Link.');
  }
  if (path) {
    const parts = path.startsWith('/') ? [] : current.split('/').slice(0, -1);
    for (const part of path.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') {
        if (!parts.length) return toast('Der Link führt außerhalb dieses Projekts.');
        parts.pop();
      } else parts.push(part);
    }
    const target = parts.join('/');
    if (project.file(target)?.type !== 'blob' && !project.drafts.has(target))
      return toast('Datei im Projekt nicht gefunden.');
    if (/\.md$/i.test(target) && project.text(target) === undefined)
      return toast('Notiz ist nicht verfügbar. Bitte neu laden.');
    if (target !== current) openNote(target);
    if (current !== target) return;
  }

  if (!anchor || !hasDoc()) return;
  const used = new Set();
  for (const heading of ed.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const title = heading.textContent.trim().toLowerCase();
    const slug = title.replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replace(/ /g, '-');
    let id = slug;
    for (let i = 1; used.has(id); i++) id = slug + '-' + i;
    if (anchor === id || anchor === title) return heading.scrollIntoView();
    used.add(id);
  }
  toast('Abschnitt in dieser Notiz nicht gefunden.');
}
ed.onclick = (e) => {
  const link = e.target.closest('a');
  if (link) {
    e.preventDefault();
    if (mode === 'read') openDocumentLink(link);
    return;
  }
  if (e.target.tagName === 'IMG' && e.target.src) {
    dialog(e.target.alt || 'Bild', '<img alt="" src="' + esc(e.target.src) + '">', true);
    return;
  }
  const t = hit(e);
  if (t && mode === 'read' && getSelection().isCollapsed) showTerm(t.name);
};
ed.oninput = richChange;
ed.onchange = richChange;
ed.onpaste = (e) => {
  if (mode !== 'edit') return;
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
};
ed.ondrop = (e) => e.preventDefault();
raw.oninput = () => change(withState(raw.value, statusOf(text())));
$('#status').onchange = (e) => change(withState(text(), e.target.value));
$('#edit').onclick = () => switchMode(mode === 'read' ? 'edit' : 'read');
$('#save').onclick = run(save);
$('#reset').onclick = reset;
$('#tools').onmousedown = (e) => e.preventDefault();
$('#tools').onclick = (e) => {
  const cmd = e.target.closest('[data-cmd]')?.dataset.cmd;
  if (!cmd) return;
  ed.focus();
  const exec = (k, x) => document.execCommand(k, false, x);
  if (cmd === 'image') {
    uploadRange = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null;
    $('#file').click();
    return;
  }
  if (cmd === 'task') exec('insertHTML', '<ul><li><input type="checkbox">&nbsp;</li></ul>');
  else if (cmd === 'table')
    exec(
      'insertHTML',
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>',
    );
  else if (cmd === 'link') {
    const url = prompt('Linkadresse', 'https://');
    if (/^https?:\/\//i.test(url)) exec('createLink', url);
    else return;
  } else if (['h1', 'h2', 'h3', 'p'].includes(cmd)) exec('formatBlock', cmd);
  else exec(cmd);
  richChange();
};
ed.onkeydown = (e) => {
  if (e.key !== 'Tab') return;
  const cell = getSelection().anchorNode?.parentElement?.closest('td,th');
  if (!cell) return;
  e.preventDefault();
  const table = cell.closest('table'),
    cells = [...table.querySelectorAll('td,th')];
  let next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
  if (!next && !e.shiftKey) {
    const row = (table.tBodies[0] || table.createTBody()).insertRow();
    for (let i = 0; i < cell.parentElement.cells.length; i++) row.insertCell().innerHTML = '<br>';
    next = row.cells[0];
    richChange();
  }
  if (next) getSelection().collapse(next, 0);
};
$('#file').onchange = run(async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const p = current,
    im = await createImageBitmap(f),
    ratio = Math.min(1, 1600 / Math.max(im.width, im.height)),
    cv = document.createElement('canvas');
  cv.width = im.width * ratio;
  cv.height = im.height * ratio;
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  im.close();
  if (current !== p || mode !== 'edit') return;
  const path = '/images/' + Date.now() + '.jpg',
    url = cv.toDataURL('image/jpeg', 0.84);
  if (!store(project.key + 'image:' + path, url)) throw Error('Zu wenig lokaler Speicher für das Bild.');
  ed.focus();
  if (uploadRange && ed.contains(uploadRange.startContainer)) {
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(uploadRange);
  }
  document.execCommand('insertHTML', false, '<img alt="" data-p="' + path + '" src="' + url + '">');
  richChange();
});

function compare(revisions) {
  const p = current,
    working = text(),
    old = project.texts.get(p);
  const options =
    opt('local', 'Aktueller Entwurf') +
    opt('base', 'Zuletzt geladener GitHub-Stand') +
    revisions
      .map((r) =>
        opt(
          r.sha,
          new Date(r.commit.author.date).toLocaleString('de-DE') + ' · ' + r.commit.message.split('\n')[0],
        ),
      )
      .join('');
  dialog(
    'Versionen · ' + nameOf(p),
    '<div class="flex"><select id="from" aria-label="Ältere Version">' +
      options +
      '</select>' +
      icon('ArrowRight') +
      '<select id="to" aria-label="Neuere Version">' +
      options +
      '</select></div><p class="fine">Rot zeigt entfernte Zeilen, Grün zeigt Ergänzungen. Die linke Version lässt sich als Entwurf übernehmen.</p><pre id="diff" class="diff"></pre><div class="flex end">' +
      (project.conflict(p)
        ? btn('Check', 'Entwurf nach Vergleich behalten', 'id="keep" class="outline"')
        : '') +
      btn('Undo2', 'Linke Version übernehmen', 'id="restore" class="primary"') +
      '</div>',
    true,
  );
  const a = $('#from'),
    b = $('#to'),
    d = $('#diff'),
    restore = $('#restore'),
    keep = $('#keep');
  a.value = dirty() ? 'base' : revisions[1]?.sha || revisions[0]?.sha || 'base';
  b.value = dirty() ? 'local' : 'base';
  const versions = new Map([
    ['local', working],
    ['base', old],
  ]);
  let number = 0;
  const draw = run(async () => {
    const id = ++number;
    restore.disabled = true;
    if (keep) keep.disabled = true;
    d.textContent = 'Version wird geladen …';
    const get = async (v) => {
      if (!versions.has(v)) versions.set(v, await project.read(p, v));
      return versions.get(v);
    };
    const [before, after] = await Promise.all([get(a.value), get(b.value)]);
    if (id !== number) return;
    const changes = Diff.diffLines(before.replaceAll('\r\n', '\n'), after.replaceAll('\r\n', '\n'));
    d.innerHTML = changes
      .map(
        (x) =>
          '<span class="' + (x.added ? 'add' : x.removed ? 'remove' : '') + '">' + esc(x.value) + '</span>',
      )
      .join('');
    if (!changes.some((x) => x.added || x.removed))
      d.insertAdjacentHTML('afterbegin', '<strong>Keine Unterschiede</strong>\n\n');
    restore.disabled = before === working;
    if (keep) keep.disabled = a.value !== 'base' || b.value !== 'local' || old === undefined;
    restore.onclick = () => {
      if (!confirm('Den aktuellen Entwurf durch die linke Version ersetzen?')) return;
      modal.close();
      change(before);
      renderPage();
    };
  });
  if (keep)
    keep.onclick = () => {
      if (
        !confirm(
          'Den lokalen Entwurf auf Grundlage der neu geladenen Version weiterbearbeiten? Beim späteren Speichern ersetzt er diese Fassung.',
        )
      )
        return;
      project.reset(p);
      modal.close();
      change(working);
      renderPage();
    };
  a.onchange = b.onchange = draw;
  draw();
}
$('#history').onclick = run(() => lock(async () => compare(await project.revisions(current))));
function star(p) {
  ui.stars = toggle(ui.stars, p);
  project.persist();
  refreshControls();
}
$('#star').onclick = () => star(current);
function context(p, x, y) {
  const f = project.file(p),
    dir = f?.type === 'tree',
    editable = dir
      ? project.files
          .filter((file) => file.type === 'blob' && under(file.path, p))
          .every((file) => md(file))
      : md(f);
  ctx.innerHTML =
    (!dir
      ? btn(
          'Star',
          ui.stars.includes(p) ? 'Favorit entfernen' : 'Als Favorit',
          'data-act="star" class="item"',
        )
      : '') +
    (dir
      ? btn('FilePlus2', 'Neue Notiz', 'data-act="file" class="item"') +
        btn('FolderPlus', 'Neuer Ordner', 'data-act="folder" class="item"')
      : '') +
    (editable && f && p !== glossary
      ? btn('Pencil', 'Umbenennen / bewegen', 'data-act="rename" class="item"') +
        btn('Trash2', 'Löschen', 'data-act="remove" class="item danger"')
      : '');
  ctx.hidden = false;
  ctx.style.left = Math.min(x, innerWidth - ctx.offsetWidth - 8) + 'px';
  ctx.style.top = Math.min(y, innerHeight - ctx.offsetHeight - 8) + 'px';
  ctx.onclick = run(async (e) => {
    const action = e.target.closest('button')?.dataset.act;
    ctx.hidden = true;
    if (action === 'star') return star(p);
    if (['file', 'folder'].includes(action)) {
      selected = p;
      return create(action);
    }
    if (action === 'rename') {
      const v = prompt('Neuer Pfad im Projekt', p);
      if (v) return mutate(p, cleanPath(v, !dir));
    }
    if (
      action === 'remove' &&
      confirm('„' + p + '“' + (dir ? ' mit allen Inhalten' : '') + ' auf GitHub löschen?')
    )
      await mutate(p, null);
  });
}
function cleanPath(path, isNote) {
  const s = path.trim().replace(/^\/+|\/+$/g, '');
  if (
    !s ||
    s.split('/').some((k) => !k.trim() || /^(?:\.|\.\.|\.git)$/i.test(k)) ||
    /[\\:*?"<>|\x00-\x1f]/.test(s)
  )
    throw Error('Ungültiger Pfad.');
  return isNote && !/\.md$/i.test(s) ? s + '.md' : s;
}
function freePath(p) {
  if (project.file(p) || project.drafts.has(p)) throw Error('Dieser Name ist bereits vergeben.');
  for (let d = parent(p); d; d = parent(d))
    if (project.file(d)?.type === 'blob') throw Error('Zielordner ist eine Datei.');
}
async function create(kind, copy) {
  if (unsafe) throw Error('Bitte den Entwurf zuerst sichern.');
  const folder = kind === 'folder',
    gl = kind === 'glossary',
    prefix = selected ? selected + '/' : '';
  const v = gl
    ? glossary
    : prompt(
        folder ? 'Pfad des neuen Ordners' : 'Pfad der neuen Notiz',
        prefix + (folder ? 'Neuer Ordner' : copy !== undefined ? nameOf(current) + ' Kopie' : 'Neue Notiz'),
      );
  if (!v) return;
  const path = cleanPath(v, !folder);
  freePath(path);
  const data = copy ?? (folder ? '' : '# ' + nameOf(path) + '\n');
  await lock(() =>
    project.commit([{ path: path + (folder ? '/.gitkeep' : ''), data: base64(data) }], 'Create ' + path, [
      path,
    ]),
  );
  if (folder) {
    ui.open = [...new Set([...ui.open, path])];
    project.persist();
  }
  resetFilters();
  await loadProject(project.repo, folder ? current : path, true);
  if (!folder && current === path) switchMode('edit');
}
async function mutate(from, to) {
  if (unsafe) throw Error('Bitte den Entwurf zuerst sichern.');
  if (from === to || from === glossary || !project.file(from)) return;
  if (to) {
    freePath(to);
    if (under(to, from)) throw Error('Ziel liegt im eigenen Ordner.');
  }
  if ([...project.drafts.keys()].some((p) => under(p, from)))
    throw Error('Bitte die betroffenen Entwürfe zuerst speichern oder zurücksetzen.');
  const files = project.files.filter((f) => f.type === 'blob' && under(f.path, from));
  if (!files.length) return;
  const next = (p) => (under(p, from) ? (to ? to + p.slice(from.length) : '') : p);
  const changes = files.flatMap((f) => [
    { path: f.path, sha: null, mode: f.mode },
    ...(to ? [{ path: next(f.path), sha: f.sha, mode: f.mode }] : []),
  ]);
  await lock(() =>
    project.commit(changes, (to ? 'Move ' : 'Delete ') + from + (to ? ' to ' + to : ''), [
      from,
      ...(to ? [to] : []),
    ]),
  );
  for (const k of ['stars', 'recent', 'open']) ui[k] = ui[k].map(next).filter(Boolean);
  ui.active = next(current);
  project.persist();
  await loadProject(project.repo, ui.active, true);
}
nav.oncontextmenu = (e) => {
  const row = e.target.closest('[data-row]');
  if (!row || row.dataset.row === tasks) return;
  e.preventDefault();
  context(row.dataset.row, e.clientX, e.clientY);
};
nav.ondragstart = (e) => {
  const r = e.target.closest('[data-row]');
  if (r?.draggable) e.dataTransfer.setData('application/x-ideas', r.dataset.row);
};
nav.ondragover = (e) => {
  e.preventDefault();
  $$('.drop').forEach((el) => el.classList.remove('drop'));
  e.target.closest('.folder')?.classList.add('drop');
};
nav.ondragend = () => $$('.drop').forEach((el) => el.classList.remove('drop'));
nav.ondrop = run(async (e) => {
  e.preventDefault();
  const p = e.dataTransfer.getData('application/x-ideas'),
    dir = e.target.closest('.folder')?.dataset.row;
  if (p && project.file(p)) await mutate(p, (dir ? dir + '/' : '') + leaf(p));
});
document.addEventListener(
  'click',
  run(async (e) => {
    if (!ctx.contains(e.target)) ctx.hidden = true;
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.go) {
      const q = nav.contains(b) ? results.find((x) => x.path === d.go)?.query || '' : '';
      openNote(d.go, q);
      if (d.question) {
        const target = $$('#ed li,#ed p,#ed h2').find((el) => el.textContent.trim().includes(d.question));
        if (target) {
          target.scrollIntoView({ block: 'center' });
          target.animate?.([{ background: '#745933' }, { background: 'transparent' }], 1600);
        }
      }
    } else if (d.term) showTerm(d.term);
    else if (d.termEdit !== undefined) termEditor(Number(d.termEdit));
    else if (d.fold) {
      ui.fold = toggle(ui.fold, d.fold);
      project.persist();
      navigation();
    } else if (d.folder) {
      selected = ui.open.includes(d.folder) ? parent(d.folder) : d.folder;
      ui.open = toggle(ui.open, d.folder);
      project.persist();
      navigation();
    } else if (d.more) {
      const r = b.getBoundingClientRect();
      context(d.more, r.left, r.bottom);
    } else if (d.new) await create(d.new);
    else if (d.anchor !== undefined) {
      $$('#ed h2,#ed h3,#ed h4')[Number(d.anchor)]?.scrollIntoView();
      closePanels();
    }
  }),
);
function settings() {
  dialog(
    'Projekte verbinden',
    '<form id="setup"><label for="repos">GitHub-Projekte, eines pro Zeile</label><textarea rows="4" id="repos" placeholder="Benutzer/Projekt" required>' +
      esc(repos.join('\n')) +
      '</textarea><label for="token">GitHub-Token</label><input id="token" autocomplete="off" type="password" placeholder="Für private Projekte und zum Speichern"><p class="fine">Für Änderungen benötigt der Token Lese- und Schreibzugriff auf die Inhalte der ausgewählten Projekte. Token, Offline-Kopien und Entwürfe bleiben im Browserprofil.</p><div class="flex end">' +
      btn('Undo2', 'Layout zurücksetzen', 'id="layoutReset"') +
      '<button class="primary">Verbinden</button></div></form>',
  );
  $('#token').value = token;
  $('#layoutReset').onclick = () => {
    ls.removeItem('ideas:layout');
    layout();
    modal.close();
  };
  $('#setup').onsubmit = run(async (e) => {
    e.preventDefault();
    const values = $('#repos')
      .value.split('\n')
      .map((s) =>
        s
          .trim()
          .replace(/^https:\/\/github\.com\//i, '')
          .replace(/\/$/, '')
          .replace(/\.git$/, ''),
      )
      .filter(Boolean);
    if (
      !values.length ||
      values.some((r) => !/^[-\w.]+\/[-\w.]+$/.test(r) || r.split('/').some((x) => x === '.' || x === '..'))
    )
      throw Error('Bitte Benutzer/Projekt eintragen.');
    const old = token;
    token = $('#token').value.trim();
    try {
      await loadProject(values.includes(ls.cur) ? ls.cur : values[0]);
    } catch (e) {
      token = old;
      throw e;
    }
    repos = [...new Set(values)];
    ls.tok = token;
    store('repos', repos);
    renderProjects();
    modal.close();
  });
}
$('#settings').onclick = settings;
$('#projects').onchange = run((e) => loadProject(e.target.value));
$('#reload').onclick = run(() =>
  project
    ? loadProject(project.repo, current, true)
    : repos.length
      ? loadProject(ls.cur || repos[0])
      : settings(),
);
$('#dismiss').onclick = () => modal.close();
$('#query').oninput = () => {
  needle = $('#query').value.trim();
  navigation();
  highlight();
};
$('#query').onkeydown = (e) => {
  if (e.key === 'Enter' && results.length) openNote(results[0].path, results[0].query);
};
$('#filters').onclick = () => {
  display('#options', $('#options').hidden);
  navigation();
};
$('#options').onchange = navigation;
$('#phase').innerHTML = opt('', 'Alle Status') + opt('-', 'Ohne Status') + statuses;
$('#status').innerHTML = opt('', 'Ohne Status') + statuses;
function layout() {
  const data = stored('ideas:layout', {});
  for (const side of ['left', 'right']) {
    app.style.setProperty('--' + side, (data[side] || (side === 'left' ? 285 : 264)) + 'px');
    app.classList.toggle('no-' + side, !!data['no-' + side]);
  }
  closePanels();
}
function saveLayout() {
  const data = {};
  for (const side of ['left', 'right']) {
    data[side] = parseInt(app.style.getPropertyValue('--' + side));
    data['no-' + side] = app.classList.contains('no-' + side);
  }
  store('ideas:layout', data);
}
function panel(side) {
  app.classList.remove('focused');
  const overlay = side === 'left' ? small() : narrow();
  app.classList.remove(side === 'left' ? 'right-open' : 'left-open');
  app.classList.toggle(overlay ? side + '-open' : 'no-' + side);
  saveLayout();
}
for (const el of $$('.resize')) {
  const side = el.dataset.side;
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (v) =>
      app.style.setProperty(
        '--' + side,
        Math.max(215, Math.min(460, side === 'left' ? v.clientX : innerWidth - v.clientX)) + 'px',
      );
    el.onlostpointercapture = () => {
      el.onpointermove = null;
      saveLayout();
    };
  };
}
$('#toggleLeft').onclick = () => panel('left');
$('#toggleRight').onclick = () => panel('right');
$('#closeRight').onclick = $('#shade').onclick = closePanels;
$('#focus').onclick = () => {
  closePanels();
  app.classList.toggle('focused');
  $('#focus').innerHTML = icon(app.classList.contains('focused') ? 'Minimize' : 'Maximize');
};
$('#full').onclick = run(() =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
);
document.onfullscreenchange = () =>
  ($('#full').innerHTML = document.fullscreenElement
    ? icon('Minimize') + 'Vollbild beenden'
    : icon('Maximize') + 'Vollbild');
scrollBox.onscroll = () => {
  tip.hidden = true;
  trackHeading();
};
addEventListener('resize', () => {
  closePanels();
  ctx.hidden = true;
});
addEventListener('keydown', (e) => {
  if (modal.open || busy) return;
  if (e.key === 'Escape') {
    if (!ctx.hidden) ctx.hidden = true;
    else if (document.activeElement === $('#query')) {
      resetFilters();
      needle = '';
      navigation();
      highlight();
      $('#query').blur();
    } else {
      closePanels();
      app.classList.remove('focused');
    }
  }
  if (!e.ctrlKey && !e.metaKey) return;
  if (e.key.toLowerCase() === 's') {
    e.preventDefault();
    run(save)();
  }
  if (e.key.toLowerCase() === 'k') {
    e.preventDefault();
    app.classList.remove('no-left', 'focused', 'right-open');
    if (small()) app.classList.add('left-open');
    $('#query').focus();
    $('#query').select();
  }
});
addEventListener('beforeunload', (e) => {
  if (unsafe || busy) e.preventDefault();
});
addEventListener('offline', () => {
  if (project) {
    project.offline = true;
    $('#connection').textContent = 'Offline';
    refreshControls();
  }
});
addEventListener('online', () => {
  if (project?.offline) toast('Verbindung verfügbar. Bitte das Projekt neu laden.');
});
$$('[data-icon]').forEach((el) => {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  if (el.title) el.setAttribute('aria-label', el.title);
});
layout();
renderProjects();
$('#special').innerHTML =
  '<h1>Orbit</h1><p>Verbinde dein GitHub-Projekt, um deine Notizen zu öffnen.</p>' +
  btn('GitBranch', 'Projekt verbinden', 'id="connect" class="primary"');
$('#connect').onclick = settings;
if (repos.length) run(() => loadProject(repos.includes(ls.cur) ? ls.cur : repos[0]))();
else settings();
if ('serviceWorker' in navigator && location.protocol !== 'file:')
  navigator.serviceWorker.register('./sw.js').catch(() => toast('Offline-Start nicht verfügbar.'));
