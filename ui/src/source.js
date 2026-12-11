const SKIP_PARTS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'vendor', '__pycache__']);
const CODE_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|py|json|css|html|vue|svelte|go|rs|java|rb|php|md|yaml|yml|toml)$/i;
const MAX_FILES = 80;
const MAX_BYTES = 110_000;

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
  if (/\.[cm]?js$|\.ts$/.test(path)) return 'backend';
  return 'support';
}

export {isCode,isTest,category,imports,resolveImport,basename,role,MAX_FILES,MAX_BYTES};
