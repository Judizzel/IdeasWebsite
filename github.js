'use strict';
const ls = localStorage;
function stored(k, fallback) {
  try {
    return JSON.parse(ls.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(k, value) {
  try {
    ls.setItem(k, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const base64 = (s) => btoa(unescape(encodeURIComponent(s)));
class Conflict extends Error {}
class Project {
  constructor(repo, token) {
    this.repo = repo;
    this.token = token;
    this.key = 'ideas:v2:' + repo + ':';
    this.branch = '';
    this.files = [];
    this.texts = new Map();
    this.drafts = new Map();
    this.ui = {
      stars: [],
      recent: [],
      open: [],
      fold: [],
      active: '',
      ...stored(this.key + 'ui', {}),
    };
    for (const k of Object.keys(ls))
      if (k.startsWith(this.key + 'draft:')) {
        const draft = stored(k, null);
        if (draft && typeof draft.text === 'string')
          this.drafts.set(k.slice((this.key + 'draft:').length), draft);
      }
  }
  get paths() {
    return [...new Set([...this.files.filter(md).map((f) => f.path), ...this.drafts.keys()])];
  }
  file(p) {
    return this.files.find((f) => f.path === p);
  }
  text(p) {
    return this.drafts.get(p)?.text ?? this.texts.get(p);
  }
  persist() {
    store(this.key + 'ui', this.ui);
  }
  change(p, text) {
    if (text === this.texts.get(p)) return this.reset(p);
    const d = { text, sha: this.drafts.get(p)?.sha ?? this.file(p)?.sha ?? '', time: Date.now() };
    this.drafts.set(p, d);
    return store(this.key + 'draft:' + p, d);
  }
  reset(p) {
    this.drafts.delete(p);
    ls.removeItem(this.key + 'draft:' + p);
    return true;
  }
  conflict(p) {
    return this.drafts.has(p) && this.drafts.get(p).sha !== (this.file(p)?.sha || '');
  }
  async api(url, method = 'GET', body, raw) {
    const r = await fetch('https://api.github.com/repos/' + enc(this.repo) + url, {
      method,
      headers: {
        ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}),
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) {
      if (method === 'PATCH' && [409, 422].includes(r.status))
        throw new Conflict('Der Branch hat sich geändert. Bitte neu laden und vergleichen.');
      throw Error(
        'GitHub ' +
          r.status +
          ' · ' +
          ({
            401: 'Token prüfen',
            403: 'Zugriffsrechte oder API-Limit prüfen',
            404: 'Projekt oder Datei nicht gefunden',
            409: 'Versionskonflikt',
            422: 'Änderung abgelehnt',
          }[r.status] || 'Anfrage fehlgeschlagen'),
      );
    }
    return raw === 'image' || raw === 'blob' ? r.blob() : raw ? r.text() : r.json();
  }
  async snapshot() {
    const head = (await this.api('/git/ref/heads/' + enc(this.branch))).object.sha;
    const { tree, truncated, sha } = await this.api('/git/trees/' + head + '?recursive=1');
    if (truncated) throw Error('Das Projekt ist für einen vollständigen Verzeichnisabruf zu groß.');
    let files = tree.filter((f) => f.type !== 'commit');
    if (!files.some((f) => f.type === 'blob') && files.some((f) => f.type === 'tree'))
      files = await this.contentsTree(head);
    return { head, treeSha: sha, files };
  }
  async contentsTree(ref) {
    const files = [],
      dirs = [];
    const add = (entries) => {
      if (!Array.isArray(entries)) throw Error('GitHub hat ein ungültiges Verzeichnis geliefert.');
      for (const entry of entries) {
        if (entry.type === 'dir') {
          files.push({ path: entry.path, type: 'tree', sha: entry.sha });
          dirs.push(entry.path);
        } else if (entry.type === 'file' || entry.type === 'symlink') {
          files.push({ path: entry.path, type: 'blob', sha: entry.sha, size: entry.size });
        }
      }
    };
    const query = '?ref=' + encodeURIComponent(ref);
    add(await this.api('/contents' + query));
    const worker = async () => {
      while (dirs.length) {
        const path = dirs.shift();
        add(await this.api('/contents/' + enc(path) + query));
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    return files;
  }
  async load() {
    const cache = stored(this.key + 'snapshot', null);
    try {
      this.branch = (await this.api('')).default_branch;
      Object.assign(this, await this.snapshot());
    } catch (e) {
      if (!cache) throw e;
      Object.assign(this, cache);
      this.offline = true;
      this.reason = e.message;
    }
    const queue = this.files.filter(md)[Symbol.iterator](),
      missing = [];
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (const f of queue) {
          const prev = stored(this.key + 'text:' + f.path, null);
          if (prev?.sha === f.sha) {
            this.texts.set(f.path, prev.text);
            continue;
          }
          try {
            if (this.offline) throw Error('Offline');
            const text = await this.read(f.path, this.head);
            this.texts.set(f.path, text);
            if (!store(this.key + 'text:' + f.path, { sha: f.sha, text })) this.full = true;
          } catch {
            missing.push(f.path);
          }
        }
      }),
    );
    if (!this.offline) this.cacheSnapshot();
    this.missing = missing;
  }
  cacheSnapshot() {
    const { branch, head, files, treeSha } = this;
    if (!store(this.key + 'snapshot', { branch, head, files, treeSha })) this.full = true;
  }
  read(p, ref) {
    return this.api('/contents/' + enc(p) + '?ref=' + encodeURIComponent(ref), 'GET', null, 'text');
  }
  blob(p) {
    return this.api('/contents/' + enc(p) + '?ref=' + encodeURIComponent(this.head), 'GET', null, 'blob');
  }
  async image(src, p) {
    if (/^https?:\/\//i.test(src)) return src;
    let key;
    try {
      key = decodeURIComponent(src);
    } catch {
      key = src;
    }
    const parts = (key.startsWith('/') ? '' : parent(p) + '/') + key,
      dirs = [];
    for (const s of parts.split('/'))
      if (s === '..') dirs.pop();
      else if (s && s !== '.') dirs.push(s);
    key = dirs.join('/');
    if (!this.file(key)) key = src.replace(/^\//, '');
    const f = this.file(key);
    if (!f) throw Error('Bild fehlt');
    const url = new URL('./__local_images__/' + encodeURIComponent(this.repo) + '/' + f.sha, location.href);
    let cache;
    try {
      cache = await caches.open('ideas-images-v1');
    } catch {}
    const hit = await cache?.match(url);
    const blob = hit
      ? await hit.blob()
      : await this.api('/contents/' + enc(key) + '?ref=' + this.head, 'GET', null, 'image');
    if (cache && !hit) cache.put(url, new Response(blob)).catch(() => {});
    return URL.createObjectURL(blob);
  }
  async commit(changes, message, guards = []) {
    if (this.offline) throw Error('Offline. Bitte zuerst die Verbindung aktualisieren.');
    const latest = await this.snapshot();
    for (const path of new Set([...guards, ...changes.map((c) => c.path)])) {
      if (this.file(path)?.sha !== latest.files.find((f) => f.path === path)?.sha)
        throw new Conflict(
          'Auf GitHub wurde „' + nameOf(path) + '“ geändert. Bitte neu laden und vergleichen.',
        );
    }
    const tree = [];
    for (const change of changes) {
      const sha =
        change.data !== undefined
          ? (await this.api('/git/blobs', 'POST', { encoding: 'base64', content: change.data })).sha
          : change.sha;
      tree.push({ path: change.path, type: 'blob', mode: change.mode || '100644', sha });
    }
    const nt = await this.api('/git/trees', 'POST', { base_tree: latest.treeSha, tree });
    const nc = await this.api('/git/commits', 'POST', { message, tree: nt.sha, parents: [latest.head] });
    await this.api('/git/refs/heads/' + enc(this.branch), 'PATCH', { sha: nc.sha, force: false });
    this.head = nc.sha;
    return tree;
  }
  revisions(p) {
    return this.api(
      '/commits?sha=' + encodeURIComponent(this.branch) + '&per_page=50&path=' + encodeURIComponent(p),
    );
  }
}
