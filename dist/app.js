const $ = (selector) => document.querySelector(selector);
const state = { files: [], edges: [], selected: null, name: '' };
const SKIP_PARTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'vendor', '__pycache__']);
const CODE_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|py|json|css|html|vue|svelte|go|rs|java|rb|php|md|yaml|yml)$/i;
const MAX_FILES = 80;
const MAX_BYTES = 110_000;

const demo = {
  name: 'Student Notes',
  files: [
    { path: 'src/main.js', text: "import { createApp } from './app.js';\nimport './styles.css';\ncreateApp(document.querySelector('#app'));" },
    { path: 'src/app.js', text: "import { getNotes, addNote } from './api.js';\nimport { renderNotes } from './components/note-list.js';\nexport async function createApp(root) { const notes = await getNotes(); renderNotes(root, notes); }" },
    { path: 'src/api.js', text: "import { loadNotes, saveNotes } from './storage.js';\nexport async function getNotes() { return loadNotes(); }\nexport async function addNote(note) { const notes = loadNotes(); notes.push(note); saveNotes(notes); }" },
    { path: 'src/storage.js', text: "export function loadNotes() { return JSON.parse(localStorage.getItem('notes') || '[]'); }\nexport function saveNotes(notes) { localStorage.setItem('notes', JSON.stringify(notes)); }" },
    { path: 'src/components/note-list.js', text: "import { formatDate } from '../utils/date.js';\nexport function renderNotes(root, notes) { root.innerHTML = notes.map(note => `<article>${note.title} — ${formatDate(note.createdAt)}</article>`).join(''); }" },
    { path: 'src/utils/date.js', text: "export function formatDate(value) { return new Date(value).toLocaleDateString(); }" },
    { path: 'src/styles.css', text: "body { font-family: system-ui; } article { padding: 1rem; }" },
    { path: 'tests/storage.test.js', text: "import { loadNotes } from '../src/storage.js';\ntest('loads notes', () => { expect(loadNotes()).toEqual([]); });" },
    { path: 'package.json', text: '{"name":"student-notes","scripts":{"test":"vitest run"},"dependencies":{"vitest":"*"}}' },
    { path: 'README.md', text: '# Student Notes\nA small notes application for students.' }
  ]
};

function normalized(path) {
  const parts = [];
  for (const part of path.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return parts.join('/');
}
function basename(path) { return path.split('/').pop(); }
function dirname(path) { return path.split('/').slice(0, -1).join('/'); }
function isTest(path) { return /(^|\/)(__tests__|tests?|specs?)(\/|$)|[._](test|spec)\.[^/]+$/i.test(path); }
function isCode(path) { return CODE_EXT.test(path) && !path.split('/').some(part => SKIP_PARTS.has(part)); }
function role(file) {
  const path = file.path.toLowerCase();
  if (isTest(path)) return 'Checks whether part of the project behaves as expected.';
  if (/readme/.test(path)) return 'Introduces the project and may explain how to run it.';
  if (/package\.json|requirements\.txt|pyproject\.toml|cargo\.toml|go\.mod/.test(path)) return 'Defines project settings and dependencies.';
  if (/\.(css|scss)$/.test(path)) return 'Controls the appearance of the user interface.';
  if (/\.(html|vue|svelte|jsx|tsx)$/.test(path) || /components?|views?|pages?/.test(path)) return 'Builds or displays part of the user interface.';
  if (/api|routes?|controllers?/.test(path)) return 'Connects user actions to application behavior or data.';
  if (/storage|db|database|models?/.test(path)) return 'Stores, loads, or structures project data.';
  if (/main|index|app|server/.test(path)) return 'Likely entry point: starts or assembles the application.';
  if (/utils?|helpers?/.test(path)) return 'Holds reusable functions used by other files.';
  return 'Contains project code or configuration.';
}
function imports(text, path) {
  const found = [];
  const extension = path.split('.').pop().toLowerCase();
  if (['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'vue', 'svelte'].includes(extension)) {
    for (const match of text.matchAll(/(?:import\s+(?:[^'";]*?\s+from\s*)?|export\s+[^'";]*?\s+from\s*|require\s*\(|import\s*\()\s*['"]([^'"]+)['"]/g)) found.push(match[1]);
  } else if (extension === 'py') {
    for (const match of text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) found.push(match[1] || match[2]);
  } else if (extension === 'html') {
    for (const match of text.matchAll(/<(?:script|link)[^>]+(?:src|href)=["']([^"']+)["']/g)) found.push(match[1]);
  } else if (extension === 'css') {
    for (const match of text.matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]/g)) found.push(match[1]);
  }
  return found;
}
function resolveImport(source, specifier, paths) {
  const sourceExt = source.split('.').pop().toLowerCase();
  let base;
  if (sourceExt === 'py' && !specifier.startsWith('.')) base = specifier.replaceAll('.', '/');
  else if (sourceExt === 'py') base = normalized(`${dirname(source)}/${specifier.replaceAll('.', '/')}`);
  else if (specifier.startsWith('.')) base = normalized(`${dirname(source)}/${specifier}`);
  else if (specifier.startsWith('/')) base = normalized(specifier);
  else return null;
  const candidates = [base, ...['js','jsx','ts','tsx','mjs','cjs','py','vue','svelte','css','json','html'].map(ext => `${base}.${ext}`), ...['index.js','index.ts','index.tsx','__init__.py'].map(name => `${base}/${name}`)];
  return candidates.find(candidate => paths.has(candidate)) || null;
}
function analyze(name, files) {
  state.name = name;
  state.files = files.filter(file => isCode(file.path)).slice(0, MAX_FILES).map(file => ({ path: normalized(file.path), text: file.text.slice(0, MAX_BYTES) }));
  const paths = new Set(state.files.map(file => file.path));
  const pairs = new Set();
  for (const file of state.files) for (const target of imports(file.text, file.path)) {
    const resolved = resolveImport(file.path, target, paths);
    if (resolved && resolved !== file.path) pairs.add(`${file.path}\u0000${resolved}`);
  }
  state.edges = [...pairs].map(pair => { const [from, to] = pair.split('\u0000'); return { from, to }; });
  state.selected = state.files.find(file => /(^|\/)(main|index|app|server)\.[^/]+$/.test(file.path))?.path || state.files[0]?.path || null;
  render();
}
function textNode(tag, text, className) { const node = document.createElement(tag); node.textContent = text; if (className) node.className = className; return node; }
function setStatus(message, error = false) { $('#status').textContent = message; $('#status').classList.toggle('error', error); }
function selectFile(path) { state.selected = path; renderFileList(); renderGraph(); renderDetails(); }

function render() {
  $('#results').hidden = !state.files.length;
  if (!state.files.length) { setStatus('No supported code files were found.', true); return; }
  setStatus(`Analyzed ${state.files.length} files. Click a file to explore its connections.`);
  $('#project-title').textContent = state.name;
  $('#project-description').textContent = 'A starting map built from file imports and project structure.';
  $('#file-count').textContent = state.files.length;
  $('#connection-count').textContent = state.edges.length;
  $('#test-count').textContent = state.files.filter(file => isTest(file.path)).length;
  renderFileList(); renderGraph(); renderDetails(); renderFlow(); renderInsights();
  $('#feature-result').textContent = 'Your suggestion will appear here.';
  $('#workspace').scrollIntoView({ behavior: 'smooth' });
}
function renderFileList() {
  const list = $('#file-list'); list.replaceChildren();
  const query = $('#file-search').value.toLowerCase();
  const visible = state.files.filter(file => file.path.toLowerCase().includes(query));
  $('#shown-count').textContent = `${visible.length} shown`;
  for (const file of visible) {
    const button = textNode('button', '', `file-row${file.path === state.selected ? ' active' : ''}`);
    button.type = 'button'; button.append(textNode('span', '▧', 'file-icon'), textNode('span', file.path));
    button.addEventListener('click', () => selectFile(file.path)); list.append(button);
  }
}
function renderGraph() {
  const svg = $('#graph'); svg.replaceChildren();
  const files = state.files.slice(0, 40), visible = new Set(files.map(file => file.path));
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(files.length / 1.4))));
  const rows = Math.ceil(files.length / cols), width = Math.max(650, cols * 180 + 50), height = Math.max(430, rows * 90 + 55);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('width', width); svg.setAttribute('height', height);
  svg.setAttribute('aria-label', `Map of ${files.length} files and their import connections`);
  const positions = new Map(files.map((file, index) => [file.path, { x: 30 + (index % cols) * 180, y: 30 + Math.floor(index / cols) * 90 }]));
  const ns = 'http://www.w3.org/2000/svg';
  for (const edge of state.edges.filter(edge => visible.has(edge.from) && visible.has(edge.to))) {
    const a = positions.get(edge.from), b = positions.get(edge.to), line = document.createElementNS(ns, 'path');
    line.setAttribute('d', `M ${a.x + 70} ${a.y + 22} C ${a.x + 110} ${a.y + 22}, ${b.x - 40} ${b.y + 22}, ${b.x} ${b.y + 22}`);
    line.setAttribute('class', `graph-edge${edge.from === state.selected || edge.to === state.selected ? ' active' : ''}`); svg.append(line);
  }
  const connected = new Set(state.edges.filter(edge => edge.from === state.selected || edge.to === state.selected).flatMap(edge => [edge.from, edge.to]));
  for (const file of files) {
    const pos = positions.get(file.path), group = document.createElementNS(ns, 'g');
    group.setAttribute('class', `graph-node${file.path === state.selected ? ' active' : connected.has(file.path) ? ' connected' : ''}`);
    group.setAttribute('tabindex', '0'); group.setAttribute('role', 'button'); group.setAttribute('aria-label', file.path);
    const rect = document.createElementNS(ns, 'rect'); rect.setAttribute('x', pos.x); rect.setAttribute('y', pos.y); rect.setAttribute('width', 142); rect.setAttribute('height', 44); rect.setAttribute('rx', 9);
    const label = document.createElementNS(ns, 'text'); label.setAttribute('x', pos.x + 10); label.setAttribute('y', pos.y + 27); label.textContent = basename(file.path).slice(0, 18);
    const title = document.createElementNS(ns, 'title'); title.textContent = file.path; group.append(rect, label, title);
    group.addEventListener('click', () => selectFile(file.path)); group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectFile(file.path); } }); svg.append(group);
  }
  if (state.files.length > 40) { const message = document.createElementNS(ns, 'text'); message.setAttribute('x', 30); message.setAttribute('y', height - 12); message.textContent = `Showing first 40 of ${state.files.length} files. Use the file list to explore all files.`; svg.append(message); }
}
function renderDetails() {
  const file = state.files.find(file => file.path === state.selected); if (!file) return;
  $('#detail-name').textContent = file.path; $('#detail-role').textContent = role(file);
  const outgoing = state.edges.filter(edge => edge.from === file.path).map(edge => edge.to);
  const incoming = state.edges.filter(edge => edge.to === file.path).map(edge => edge.from);
  for (const [selector, paths] of [['#detail-outgoing', outgoing], ['#detail-incoming', incoming]]) {
    const box = $(selector); box.replaceChildren();
    if (!paths.length) box.append(textNode('span', 'No direct import found'));
    for (const path of paths) { const button = textNode('button', basename(path)); button.type = 'button'; button.title = path; button.addEventListener('click', () => selectFile(path)); box.append(button); }
  }
}
function renderFlow() {
  const list = $('#flow-steps'); list.replaceChildren();
  const candidates = [...state.files].sort((a,b) => scoreEntry(b.path) - scoreEntry(a.path));
  const start = candidates[0]; if (!start) return;
  const path = [start.path], seen = new Set(path);
  while (path.length < 4) {
    const next = state.edges.find(edge => edge.from === path.at(-1) && !seen.has(edge.to))?.to;
    if (!next) break; path.push(next); seen.add(next);
  }
  for (const file of candidates) { if (path.length >= 4) break; if (!seen.has(file.path)) { path.push(file.path); seen.add(file.path); } }
  path.forEach((name, index) => { const card = textNode('article', '', 'step'); card.append(textNode('span', String(index + 1), 'step-index'), textNode('h3', name), textNode('p', role(state.files.find(file => file.path === name)))); list.append(card); });
}
function scoreEntry(path) { return /(^|\/)(main|index)\.[^/]+$/.test(path) ? 10 : /(^|\/)(app|server)\.[^/]+$/.test(path) ? 9 : /readme/i.test(path) ? 7 : /package\.json/.test(path) ? 5 : 0; }
function renderInsights() {
  const tests = $('#tests-list'); tests.replaceChildren();
  const testFiles = state.files.filter(file => isTest(file.path));
  if (!testFiles.length) tests.append(textNode('p', 'No test files found among the loaded files.', 'empty-state'));
  for (const file of testFiles.slice(0, 8)) { const row = textNode('div', '', 'insight-item'); row.append(textNode('strong', file.path), textNode('span', 'Found in project · Not run')); tests.append(row); }
  const issues = $('#issues-list'); issues.replaceChildren();
  const findings = [];
  for (const file of state.files) {
    if (/\beval\s*\(/.test(file.text)) findings.push({ path: file.path, detail: 'Uses eval(), which can make code harder to reason about and unsafe with untrusted input.' });
    if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(file.text)) findings.push({ path: file.path, detail: 'Contains an empty catch block, which may hide an error.' });
    if (/\bTODO\b|\bFIXME\b/.test(file.text)) findings.push({ path: file.path, detail: 'Contains a TODO or FIXME comment worth reviewing.' });
  }
  if (!findings.length) issues.append(textNode('p', 'No issues matched the current simple checks.', 'empty-state'));
  for (const item of findings.slice(0, 8)) { const row = textNode('div', '', 'insight-item'); row.append(textNode('strong', item.path), textNode('span', item.detail)); issues.append(row); }
}
function planFeature(query) {
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter(term => term.length > 2);
  const ranked = state.files.map(file => ({ file, score: terms.reduce((sum, term) => sum + (file.path.toLowerCase().includes(term) ? 4 : 0) + (file.text.toLowerCase().includes(term) ? 1 : 0), 0) + (/app|main|index|routes?|api|components?|pages?/.test(file.path.toLowerCase()) ? 1 : 0) })).sort((a,b) => b.score - a.score).slice(0, 4);
  const box = $('#feature-result'); box.replaceChildren(); box.append(textNode('strong', `A starting path for “${query}”`));
  const paragraph = textNode('p', 'Inspect these files first, then trace their connections in the map. This is a starting suggestion based on file names and code text.'); box.append(paragraph);
  const list = document.createElement('ul'); for (const item of ranked) list.append(textNode('li', `${item.file.path} — ${role(item.file)}`)); box.append(list);
}

$('#load-demo').addEventListener('click', () => analyze(demo.name, demo.files));
$('#file-search').addEventListener('input', renderFileList);
$('#feature-form').addEventListener('submit', event => { event.preventDefault(); const query = $('#feature-input').value.trim(); if (query && state.files.length) planFeature(query); });
$('#folder-input').addEventListener('change', async event => {
  const input = [...event.target.files]; if (!input.length) return;
  setStatus('Reading project files…');
  const root = input[0].webkitRelativePath.split('/')[0] || 'Local project';
  const selected = input.filter(file => isCode(file.webkitRelativePath || file.name) && file.size <= MAX_BYTES).slice(0, MAX_FILES);
  const files = await Promise.all(selected.map(async file => ({ path: (file.webkitRelativePath || file.name).split('/').slice(1).join('/') || file.name, text: await file.text() })));
  analyze(root, files); event.target.value = '';
});
$('#github-form').addEventListener('submit', async event => {
  event.preventDefault();
  const raw = $('#github-url').value.trim(); let url;
  try { url = new URL(raw); } catch { setStatus('Enter a valid GitHub repository URL.', true); return; }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.hostname !== 'github.com' || parts.length < 2) { setStatus('Use a link such as https://github.com/owner/repository.', true); return; }
  const [owner, repo] = parts; setStatus('Reading the public repository from GitHub…');
  try {
    const headers = { Accept: 'application/vnd.github+json' };
    const infoResponse = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { headers });
    if (!infoResponse.ok) throw new Error(infoResponse.status === 404 ? 'Repository not found or not public.' : `GitHub returned ${infoResponse.status}. Try again later.`);
    const info = await infoResponse.json();
    const treeResponse = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(info.default_branch)}?recursive=1`, { headers });
    if (!treeResponse.ok) throw new Error(`Could not read the repository tree (${treeResponse.status}).`);
    const tree = await treeResponse.json();
    const entries = tree.tree.filter(item => item.type === 'blob' && isCode(item.path) && item.size <= MAX_BYTES).slice(0, MAX_FILES);
    if (!entries.length) throw new Error('No supported code files were found in this repository.');
    const files = [];
    for (let index = 0; index < entries.length; index += 8) {
      const batch = await Promise.all(entries.slice(index, index + 8).map(async item => {
        const contentUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(info.default_branch)}/${item.path.split('/').map(encodeURIComponent).join('/')}`;
        const response = await fetch(contentUrl); return response.ok ? { path: item.path, text: await response.text() } : null;
      })); files.push(...batch.filter(Boolean));
      setStatus(`Reading files from GitHub… ${Math.min(index + 8, entries.length)}/${entries.length}`);
    }
    analyze(info.name, files);
  } catch (error) { setStatus(error.message || 'Could not load this repository.', true); }
});
