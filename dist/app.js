const $ = (selector) => document.querySelector(selector);
const state = { files: [], edges: [], selected: null, name: '' };
const SKIP_PARTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'vendor', '__pycache__']);
const CODE_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|py|json|css|html|vue|svelte|go|rs|java|rb|php|md|yaml|yml|toml)$/i;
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
function isCode(path) { return (CODE_EXT.test(path) || /(^|\/)requirements(?:-[^/]*)?\.txt$/i.test(path)) && !path.split('/').some(part => SKIP_PARTS.has(part)); }
function role(file) {
  const path = file.path.toLowerCase();
  const name = basename(path).replace(/\.[^.]+$/, '');
  if (isTest(path)) return `Tests ${name.replace(/^test[_-]?|[._-]test$/g, '') || 'project behavior'} with cases defined in this file.`;
  if (/readme/.test(path)) return 'Introduces the project and may explain how to run it.';
  if (/package\.json|requirements\.txt|pyproject\.toml|cargo\.toml|go\.mod/.test(path)) return 'Defines project settings and dependencies.';
  if (/\.(css|scss)$/.test(path)) return 'Controls the appearance of the user interface.';
  if (/\.(html|vue|svelte|jsx|tsx)$/.test(path) || /components?|views?|pages?/.test(path)) return 'Builds or displays part of the user interface.';
  if (/api|routes?|controllers?/.test(path)) return 'Connects user actions to application behavior or data.';
  if (/physics/.test(path)) return 'Implements the physics calculations used by the project.';
  if (/evaluation|metrics/.test(path)) return 'Measures results so the project can compare performance.';
  if (/features/.test(path)) return 'Turns raw data into the values used by the model.';
  if (/train/.test(path)) return 'Trains the model using the prepared data.';
  if (/data/.test(path)) return 'Loads and prepares data for the rest of the project.';
  if (/config/.test(path)) return 'Defines settings shared by other parts of the project.';
  if (/service/.test(path)) return 'Coordinates project operations and calls supporting modules.';
  if (/storage|db|database|models?/.test(path)) return 'Stores, loads, or structures project data.';
  if (/main|index|app|server/.test(path)) return 'Likely entry point: starts or assembles the application.';
  if (/utils?|helpers?/.test(path)) return 'Holds reusable functions used by other files.';
  const functions = [...file.text.matchAll(/^\s*(?:export\s+)?(?:async\s+)?(?:def|function)\s+([A-Za-z_]\w*)\s*\(/gm)].map(match => match[1]).slice(0, 3);
  if (functions.length) return `Defines ${functions.join(', ')}${functions.length === 3 ? ' and other functions' : ''}. Open it to see how they are used.`;
  return `Read ${basename(file.path)} to see its settings or declarations.`;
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
  else if (sourceExt === 'py') base = normalized(`${dirname(source)}/${specifier.replace(/^\.+/, '').replaceAll('.', '/')}`);
  else if (specifier.startsWith('.')) base = normalized(`${dirname(source)}/${specifier}`);
  else if (specifier.startsWith('/')) base = normalized(specifier);
  else return null;
  const bases = [base, `src/${base}`];
  const candidates = bases.flatMap(item => [item, ...['js','jsx','ts','tsx','mjs','cjs','py','vue','svelte','css','json','html'].map(ext => `${item}.${ext}`), ...['index.js','index.ts','index.tsx','__init__.py'].map(name => `${item}/${name}`)]);
  return candidates.find(candidate => paths.has(candidate)) || null;
}
function analyze(name, files) {
  output.replaceChildren();
  state.walkthroughSelected = null;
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
  renderArchitecture();
  renderFileList(); renderGraph(); renderDetails(); renderFlow(); renderInsights();
  $('#feature-result').textContent = 'Your suggestion will appear here.';
  $('#workspace').scrollIntoView({ behavior: 'smooth' });
}
function category(file) {
  const path = file.path.toLowerCase();
  if (/\.[cm]?[jt]sx?$/.test(path) && /\b(localStorage|document\.|window\.)/.test(file.text)) return 'frontend';
  if (isTest(path) || /(^|\/)(readme|docs?|reports?|config|scripts?)(\/|\.)|package\.json|\.(json|md|ya?ml)$/.test(path)) return 'support';
  if (/\.(css|html|vue|svelte|jsx|tsx)$|(^|\/)(components?|pages?|views?|frontend|client|ui)(\/|\.)|dashboard|streamlit|gradio/.test(path)) return 'frontend';
  if (/(^|\/)(api|server|backend|routes?|controllers?|service|storage|db|database|models?|data|train|physics|evaluation)(\/|\.)/.test(path)) {
    if (/\.[cm]?[jt]sx?$/.test(path) && /(^|\/)api\./.test(path) && !/\b(express|fastify|createServer|router\.|app\.(get|post|put|delete))/.test(file.text)) return 'frontend';
    return 'backend';
  }
  if (/\.py$/.test(path)) return 'backend';
  if (/\.[cm]?js$|\.ts$/.test(path)) return 'frontend';
  return 'support';
}
function renderArchitecture() {
  const groups = $('#architecture-groups');
  const links = $('#architecture-links');
  const detail = $('#architecture-detail');
  groups.replaceChildren(); links.replaceChildren(); detail.replaceChildren(); detail.hidden = true;
  const kinds = [
    ['frontend', 'Frontend', 'Screens and interactions people use'],
    ['backend', 'Backend', 'Services, data, and application logic'],
    ['support', 'Supporting files', 'Tests, documentation, and settings']
  ];
  for (const [kind, title, description] of kinds) {
    const files = state.files.filter(file => category(file) === kind);
    const button = textNode('button', '', 'architecture-card');
    button.type = 'button'; button.dataset.kind = kind;
    button.append(textNode('strong', title), textNode('span', `${files.length} ${files.length === 1 ? 'file' : 'files'}`), textNode('p', description));
    button.addEventListener('click', () => showArchitectureGroup(kind, title));
    groups.append(button);
  }
  const crossings = new Map();
  for (const edge of state.edges) {
    const from = state.files.find(file => file.path === edge.from);
    const to = state.files.find(file => file.path === edge.to);
    if (!from || !to) continue;
    const a = category(from), b = category(to);
    if (a !== b) {
      const key = `${a}\u0000${b}`;
      if (!crossings.has(key)) crossings.set(key, []);
      crossings.get(key).push(edge);
    }
  }
  if (!crossings.size) links.append(textNode('p', 'No imports between these groups were found in the loaded files.'));
  for (const [key, edges] of crossings) {
    const [a, b] = key.split('\u0000');
    const label = `${a} → ${b}: ${edges.length} import${edges.length === 1 ? '' : 's'}`;
    const button = textNode('button', label, 'architecture-link');
    button.type = 'button';
    button.title = edges.slice(0, 5).map(edge => `${edge.from} imports ${edge.to}`).join('\n');
    button.addEventListener('click', () => showArchitectureLink(label, edges));
    links.append(button);
  }
  renderArchitectureDiagram(crossings);
}
function renderArchitectureDiagram(crossings) {
  const diagram = $('#architecture-diagram'); diagram.replaceChildren();
  const frontFiles = state.files.filter(file => category(file) === 'frontend');
  const backFiles = state.files.filter(file => category(file) === 'backend');
  const forward = crossings.get('frontend\u0000backend') || [];
  const reverse = crossings.get('backend\u0000frontend') || [];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 760 215');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Frontend ${frontFiles.length} files, backend ${backFiles.length} files, ${forward.length + reverse.length} direct imports between them`);
  svg.innerHTML = '<defs><marker id="architecture-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#4d75ae"/></marker></defs>';
  const node = (x, kind, title, count) => {
    const group = document.createElementNS(svg.namespaceURI, 'g');
    group.setAttribute('class', 'architecture-node'); group.setAttribute('tabindex', '0'); group.setAttribute('role', 'button');
    group.setAttribute('aria-label', `${title}, ${count} files. Open file tree.`);
    const rect = document.createElementNS(svg.namespaceURI, 'rect');
    rect.setAttribute('x', x); rect.setAttribute('y', '44'); rect.setAttribute('width', '225'); rect.setAttribute('height', '125'); rect.setAttribute('rx', '18');
    const label = document.createElementNS(svg.namespaceURI, 'text'); label.setAttribute('x', x + 24); label.setAttribute('y', '94'); label.textContent = title;
    const amount = document.createElementNS(svg.namespaceURI, 'text'); amount.setAttribute('x', x + 24); amount.setAttribute('y', '131'); amount.setAttribute('class', 'architecture-node-count'); amount.textContent = `${count} ${count === 1 ? 'file' : 'files'}`;
    group.append(rect, label, amount);
    group.addEventListener('click', () => showArchitectureGroup(kind, title));
    group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showArchitectureGroup(kind, title); } });
    svg.append(group);
  };
  const connection = document.createElementNS(svg.namespaceURI, 'path');
  connection.setAttribute('d', 'M 253 106 L 496 106');
  connection.setAttribute('class', `architecture-connector${forward.length + reverse.length ? '' : ' unverified'}`);
  if (forward.length) connection.setAttribute('marker-end', 'url(#architecture-arrow)');
  else if (reverse.length) connection.setAttribute('marker-start', 'url(#architecture-arrow)');
  svg.append(connection);
  const count = document.createElementNS(svg.namespaceURI, 'text');
  count.setAttribute('x', '375'); count.setAttribute('y', '83'); count.setAttribute('text-anchor', 'middle'); count.setAttribute('class', 'architecture-connector-label');
  count.textContent = forward.length + reverse.length ? `${forward.length + reverse.length} direct import${forward.length + reverse.length === 1 ? '' : 's'}` : 'No direct import found';
  svg.append(count);
  node(28, 'frontend', 'Frontend', frontFiles.length);
  node(507, 'backend', 'Backend', backFiles.length);
  diagram.append(svg);
  if (forward.length + reverse.length) {
    const example = (forward[0] || reverse[0]);
    const evidence = textNode('button', `${example.from} imports ${example.to}`, 'architecture-evidence');
    evidence.type = 'button';
    evidence.addEventListener('click', () => showArchitectureLink('Frontend and backend connection', [...forward, ...reverse]));
    diagram.append(evidence);
  } else diagram.append(textNode('p', 'Files may also communicate through HTTP calls, which this import map does not verify.', 'architecture-note'));
}
function showArchitectureLink(label, edges) {
  const detail = $('#architecture-detail'); detail.replaceChildren(); detail.hidden = false;
  detail.append(textNode('h3', label), textNode('p', 'These connections come from import statements in the loaded source files.'));
  for (const edge of edges) detail.append(textNode('p', `${edge.from} imports ${edge.to}`, 'architecture-edge'));
}
function showArchitectureGroup(kind, title) {
  for (const card of $('#architecture-groups').children) card.classList.toggle('active', card.dataset.kind === kind);
  const detail = $('#architecture-detail'); detail.replaceChildren(); detail.hidden = false;
  const files = state.files.filter(file => category(file) === kind);
  detail.append(textNode('h3', `${title} file tree`));
  if (!files.length) { detail.append(textNode('p', `No ${title.toLowerCase()} files were identified in the loaded project.`)); return; }
  const tree = document.createElement('ul'); tree.className = 'architecture-tree';
  const folders = new Map([['', tree]]);
  for (const file of files.sort((a, b) => a.path.localeCompare(b.path))) {
    const parts = file.path.split('/'); let parent = '';
    for (const folder of parts.slice(0, -1)) {
      const key = parent ? `${parent}/${folder}` : folder;
      if (!folders.has(key)) {
        const item = document.createElement('li');
        item.append(textNode('span', `▾ ${folder}`, 'architecture-folder'));
        const children = document.createElement('ul'); item.append(children); folders.get(parent).append(item); folders.set(key, children);
      }
      parent = key;
    }
    const item = document.createElement('li');
    const button = textNode('button', parts.at(-1), 'architecture-file');
    button.type = 'button'; button.title = file.path;
    button.addEventListener('click', () => { selectFile(file.path); $('#details').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    item.append(button, textNode('small', role(file))); folders.get(parent).append(item);
  }
  detail.append(tree);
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
  $('#flow-detail').hidden = true;
  const candidates = [...state.files].sort((a,b) => scoreEntry(b.path) - scoreEntry(a.path));
  const start = candidates[0]; if (!start) return;
  const path = [start.path], seen = new Set(path);
  while (path.length < 4) {
    const next = state.edges.find(edge => edge.from === path.at(-1) && !seen.has(edge.to))?.to;
    if (!next) break; path.push(next); seen.add(next);
  }
  if (path.length === 1) {
    for (const edge of state.edges.filter(edge => edge.from === start.path || edge.to === start.path).slice(0, 3)) {
      const next = edge.from === start.path ? edge.to : edge.from;
      if (!seen.has(next)) { path.push(next); seen.add(next); }
    }
  }
  for (const file of candidates) {
    if (path.length >= 4) break;
    if (!seen.has(file.path)) { path.push(file.path); seen.add(file.path); }
  }
  path.forEach((name, index) => {
    const file = state.files.find(item => item.path === name);
    const card = textNode('button', '', 'step step-button');
    card.type = 'button';
    card.append(textNode('span', String(index + 1), 'step-index'), textNode('h3', name), textNode('p', role(file)));
    const next = path[index + 1];
    if (next) {
      const edge = state.edges.find(item => item.from === name && item.to === next);
      const reverse = state.edges.find(item => item.from === next && item.to === name);
      const connection = edge ? `This file imports ${basename(next)}. Follow that import next.` : reverse ? `${basename(next)} imports this file. Read it next to see how this code is used.` : `Next, inspect ${basename(next)}.`;
      card.append(textNode('p', connection, 'step-connection'));
    }
    card.addEventListener('click', () => showFlowDetail(file, card));
    list.append(card);
  });
}
function readmeSections(text) {
  const sections = [];
  let current = { heading: 'Introduction', lines: [] };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const heading = line.match(/^#{1,4}\s+(.+)/);
    if (heading) {
      if (current.lines.length) sections.push(current);
      current = { heading: heading[1].replace(/[*_`]/g, ''), lines: [] };
    } else if (line && !/^```|^<!--|^\|[- :|]+\|$/.test(line)) current.lines.push(line);
  }
  if (current.lines.length) sections.push(current);
  return sections;
}
function plainExcerpt(lines) {
  return lines.join(' ').replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[`*_>#]/g, '').slice(0, 360).trim();
}
function showFlowDetail(file, card) {
  const panel = $('#flow-detail');
  panel.replaceChildren(); panel.hidden = false;
  for (const item of $('#flow-steps').children) item.classList.toggle('active', item === card);
  panel.append(textNode('h3', file.path));
  const explanation = (heading, body) => {
    const section = textNode('div', '', 'flow-detail-section');
    section.append(textNode('h4', heading), textNode('p', body)); panel.append(section);
  };
  if (/^readme(?:\.[^/]+)?$/i.test(basename(file.path))) {
    const sections = readmeSections(file.text);
    const problem = sections.find(item => /problem|motivation|challenge|why/i.test(item.heading));
    const introduction = sections.find(item => /overview|about|introduction/i.test(item.heading)) || sections[0];
    explanation('What problem does this project address?', problem ? plainExcerpt(problem.lines) : introduction ? `The introduction says: ${plainExcerpt(introduction.lines)}` : 'This README does not state the project problem clearly.');
    explanation('Why is README.md used?', 'It is the project guide. A new reader can use it to learn the purpose, setup, usage, and important parts of the repository.');
    const headings = sections.filter(item => item.heading !== introduction?.heading).slice(0, 8);
    explanation('What the document covers', headings.length ? headings.map(item => `${item.heading}: ${plainExcerpt(item.lines).slice(0, 120)}`).join('  ·  ') : 'The document has no separate sections to review.');
    const related = state.files.filter(item => item.path !== file.path && file.text.toLowerCase().includes(basename(item.path).toLowerCase())).slice(0, 6);
    explanation('Files named in the document', related.length ? related.map(item => item.path).join(', ') : 'No loaded source files are named directly in this README.');
    explanation('Source evidence', introduction ? `README section “${introduction.heading}”: ${plainExcerpt(introduction.lines)}` : 'README.md has no readable introduction.');
  } else {
    explanation('What this file does', role(file));
    const outgoing = state.edges.filter(edge => edge.from === file.path).map(edge => edge.to);
    const incoming = state.edges.filter(edge => edge.to === file.path).map(edge => edge.from);
    explanation('Why it is used', incoming.length ? `It is imported by ${incoming.slice(0, 5).join(', ')}.` : 'No other loaded file imports it directly. It may be an entry point or used outside the loaded files.');
    explanation('How it connects', outgoing.length ? `It imports ${outgoing.slice(0, 6).join(', ')}.` : 'No local imports were found in this file.');
    const declarations = [...file.text.matchAll(/^\s*(?:export\s+)?(?:async\s+)?(?:def|function|class)\s+([A-Za-z_]\w*)/gm)].slice(0, 6);
    explanation('Source evidence', declarations.length ? declarations.map(match => `${match[1]} (line ${file.text.slice(0, match.index).split('\n').length})`).join(', ') : `The file contains ${file.text.split('\n').length} lines. No named function or class declarations were found.`);
  }
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function scoreEntry(path) { return /readme/i.test(path) ? 11 : /(^|\/)(main|index)\.[^/]+$/.test(path) ? 10 : /(^|\/)(app|server|dashboard)\.[^/]+$/.test(path) ? 9 : /(^|\/)service\.[^/]+$/.test(path) ? 8 : /package\.json/.test(path) ? 5 : 0; }
function findingRow(item) {
  const row = textNode('article', '', 'finding-item');
  row.append(textNode('strong', `${item.file}${item.line ? `:${item.line}` : ''} · ${item.issue}`));
  row.append(textNode('p', item.cause || item.reason));
  row.append(textNode('p', `Solve in ${item.target || item.file}: ${item.solve || item.fix}`, 'finding-solve'));
  return row;
}
function importantAlgorithms(items) {
  const priority = path => /(^|\/)train\.py$/.test(path) ? 9 : /(^|\/)models\.py$/.test(path) ? 8 : /(^|\/)data\.py$/.test(path) ? 7 : /(^|\/)physics\.py$/.test(path) ? 6 : /(^|\/)features\.py$/.test(path) ? 5 : 0;
  const functionScore = name => /^(fit|train|evaluate|generate|build|predict)/.test(name) ? 4 : /^plot|^test_/.test(name) ? -6 : 0;
  const degrees = new Map();
  for (const edge of state.edges) { degrees.set(edge.to, (degrees.get(edge.to) || 0) + 1); degrees.set(edge.from, (degrees.get(edge.from) || 0) + 1); }
  const ranked = items.filter(item => !/(^|\/)tests?\//.test(item.file)).map(item => ({item, score: priority(item.file) + functionScore(item.name) + Math.min(4, degrees.get(item.file) || 0) + (/Nested|Repeated/.test(item.algorithm) ? 2 : 0)})).sort((a, b) => b.score - a.score);
  const seen = new Set();
  return ranked.filter(({item}) => { if (seen.has(item.file)) return false; seen.add(item.file); return true; }).slice(0, 5).map(({item}) => item);
}
function renderComplexityGraph(items) {
  const box = $('#complexity-graph'); box.replaceChildren();
  if (!items.length) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 520 230'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Illustrative growth of linear, sorting, and quadratic work as input size increases');
  const element = (name, attributes, label) => { const node = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value); if (label) node.textContent = label; svg.append(node); return node; };
  element('path', {d:'M48 22 V190 H485', stroke:'#9aa9be', fill:'none', 'stroke-width':'1.5'});
  for (const [x, label] of [[48,'1'],[90,'10'],[480,'100']]) element('text', {x, y:209, fill:'#61718c','font-size':'12'}, label);
  element('text', {x:385,y:225,fill:'#61718c','font-size':'12'}, 'input size n →');
  element('text', {x:10,y:22,fill:'#61718c','font-size':'12'}, 'work ↑');
  const curves = [
    {label:'O(n)',color:'#2d6ae3',value:n=>n},
    {label:'O(n log n)',color:'#bd6a20',value:n=>n*Math.log2(Math.max(2,n))},
    {label:'O(n²)',color:'#aa3f73',value:n=>n*n}
  ];
  for (const curve of curves) {
    const points = Array.from({length:100}, (_,i) => {const n=i+1; return `${i ? 'L' : 'M'}${48+i*4.3} ${190-Math.log10(Math.max(1,curve.value(n)))*38}`;}).join(' ');
    element('path',{d:points,stroke:curve.color,fill:'none','stroke-width':'3','stroke-linecap':'round'});
  }
  box.append(svg);
  const legend = textNode('div', '', 'complexity-legend');
  for (const curve of curves) { const label = textNode('span', curve.label); label.style.color = curve.color; legend.append(label); }
  box.append(legend, textNode('p', 'These curves compare growth patterns. Actual speed depends on data and the work inside each function.', 'muted'));
}
function renderInsights() {
  const tests = $('#tests-list'); tests.replaceChildren();
  const testFiles = state.files.filter(file => isTest(file.path));
  if (!testFiles.length) tests.append(textNode('p', 'No test files found among the loaded files.', 'empty-state'));
  for (const file of testFiles) { const row = textNode('div', '', 'insight-item'); row.append(textNode('strong', file.path), textNode('span', 'Found in project · Waiting to run')); tests.append(row); }
  const issues = $('#issues-list'); issues.replaceChildren();
  issues.append(textNode('p', 'Scanning source…', 'empty-state'));
  $('#algorithms-list').replaceChildren(textNode('p', 'Estimating complexity…', 'empty-state'));
  $('#complexity-graph').replaceChildren();
  $('#test-solutions').replaceChildren();
  $('#test-results').textContent = '';
  const files = state.files;
  fetch('/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({files}) })
    .then(response => { if (!response.ok) throw Error('Source scan unavailable. Start the local server.'); return response.json(); })
    .then(report => {
      if (files !== state.files) return;
      for (const test of report.tests) {
        const row = textNode('div', '', 'insight-item'); row.append(textNode('strong', `${test.file}:${test.line} · ${test.name}`)); tests.append(row);
      }
      issues.replaceChildren();
      if (!report.issues.length) issues.append(textNode('p', 'No issues matched the current checks. Passing this scan does not prove the logic is correct.', 'empty-state'));
      for (const item of report.issues) issues.append(findingRow(item));
      const algorithms = $('#algorithms-list'); algorithms.replaceChildren();
      const important = importantAlgorithms(report.algorithms);
      renderComplexityGraph(important);
      if (!important.length) algorithms.append(textNode('p', 'No central Python functions with visible loops or sorting were found.', 'empty-state'));
      for (const item of important) {
        const row = textNode('article', '', 'algorithm-item');
        row.append(textNode('h4', `${item.file}:${item.line} · ${item.name}`), textNode('p', `${item.algorithm} · Time ${item.time} · Space ${item.space}`), textNode('p', item.explanation), textNode('p', `To improve: ${item.suggestion}`));
        algorithms.append(row);
      }
    }).catch(error => { if (files === state.files) { issues.textContent = error.message; $('#algorithms-list').textContent = 'Complexity scan unavailable.'; } });
}
$('#run-tests').addEventListener('click', async () => {
  const button = $('#run-tests'); const result = $('#test-results'); const files = state.files;
  button.disabled = true; result.textContent = 'Running loaded tests in the isolated container…'; $('#test-solutions').replaceChildren();
  try {
    const response = await fetch('/api/tests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({files}) });
    const report = await response.json();
    if (!response.ok) throw Error(report.error);
    if (files === state.files) {
      result.textContent = `${report.status}\n${report.output}`;
      const solutions = $('#test-solutions');
      if (report.solutions?.length) { solutions.append(textNode('h4', 'Solve these test problems')); for (const item of report.solutions) solutions.append(findingRow(item)); }
      else if (report.status === 'Passed') solutions.append(textNode('p', 'All discovered tests passed.', 'test-pass'));
    }
  } catch (error) { if (files === state.files) result.textContent = error.message; }
  finally { button.disabled = false; }
});
function planFeature(query) {
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter(term => term.length > 2);
  const ranked = state.files.map(file => ({ file, score: terms.reduce((sum, term) => sum + (file.path.toLowerCase().includes(term) ? 4 : 0) + (file.text.toLowerCase().includes(term) ? 1 : 0), 0) + (/app|main|index|routes?|api|components?|pages?/.test(file.path.toLowerCase()) ? 1 : 0) })).sort((a,b) => b.score - a.score).slice(0, 4);
  const box = $('#feature-result'); box.replaceChildren(); box.append(textNode('strong', `A starting path for “${query}”`));
  const paragraph = textNode('p', 'Inspect these files first, then trace their connections in the map. This is a starting suggestion based on file names and code text.'); box.append(paragraph);
  const list = document.createElement('ul'); for (const item of ranked) list.append(textNode('li', `${item.file.path} — ${role(item.file)}`)); box.append(list);
}

$('#load-demo').addEventListener('click', () => analyze(demo.name, demo.files));
window.addEventListener('message', event => {
  if (window.parent === window || event.source !== window.parent || event.origin !== location.origin) return;
  if (event.data?.kind === 'atlas-project' && Array.isArray(event.data.files)) analyze(event.data.name, event.data.files);
});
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
