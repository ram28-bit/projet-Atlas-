const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, options);
    let output = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 90000);
    child.stdout?.on('data', chunk => { output = (output + chunk).slice(-60000); });
    child.stderr?.on('data', chunk => { output = (output + chunk).slice(-60000); });
    child.on('error', reject);
    child.on('close', code => { clearTimeout(timer); resolve({code, output}); });
  });
}
async function inspect(files) {
  const child = spawn('python3', [path.join(__dirname, 'inspect.py')], {stdio: ['pipe', 'pipe', 'pipe']});
  const result = await new Promise((resolve, reject) => {
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(JSON.parse(output)) : reject(Error('Source inspection failed')));
    child.stdin.end(JSON.stringify(files));
  });
  result.algorithms.push(...require('./complexity.cjs').inspectJavaScript(files));
  return result;
}
async function tests(files) {
  const hasPython = files.some(file => /(^|\/)(test_.*|.*_test)\.py$/.test(file.path));
  const hasJavaScript = files.some(file => /(?:^|\/)[^/]+\.(?:test|spec)\.[cm]?js$/.test(file.path));
  if (!hasPython && !hasJavaScript) return {status: 'No tests found', output: ''};
  let docker;
  try { docker = await run('docker', ['info', '--format', '{{.ServerVersion}}']); }
  catch { return {status: 'Runner unavailable', output: 'Install Docker Desktop, open it, then choose Run tests again.'}; }
  if (docker.code !== 0) return {status: 'Runner unavailable', output: 'Docker Desktop is stopped. Open it, wait for the engine to start, then choose Run tests again.'};
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-tests-'));
  try {
    for (const file of files) {
      if (path.isAbsolute(file.path) || file.path.split('/').some(part => part === '..' || part === '.') || file.path.includes('\\')) throw Error('Invalid project path');
      const target = path.join(root, file.path);
      await fs.mkdir(path.dirname(target), {recursive: true});
      await fs.writeFile(target, file.text);
    }
    const image = hasPython ? 'project-atlas-pytest:latest' : 'node:22-alpine';
    const command = hasPython ? ['timeout', '60s', 'python', '-m', 'pytest', '-vv', '--tb=short', '-p', 'no:cacheprovider'] : ['timeout', '60s', 'node', '--test'];
    const result = await run('docker', ['run', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--memory', '512m', '--cpus', '1', '--pids-limit', '64', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m', '-e', 'PYTHONDONTWRITEBYTECODE=1', '-e', 'PYTHONPATH=/project/src:/project', '-v', `${root}:/project:ro`, '-w', '/project', image, ...command]);
    const output = result.output.trim();
    if (/Unable to find image|pull access denied/.test(output)) return {status: 'Runner setup needed', output: hasPython ? 'Build the Python test image with docker build -f Dockerfile.tests -t project-atlas-pytest:latest .' : 'The Node test image is unavailable.'};
    return {status: result.code === 0 ? 'Passed' : 'Failed', output, solutions: testSolutions(output, files)};
  } finally { await fs.rm(root, {recursive: true, force: true}); }
}
function testSolutions(output, files) {
  const solutions = [];
  const missing = [...output.matchAll(/ModuleNotFoundError: No module named ['"]([^'"]+)['"]/g)];
  for (const match of missing) {
    const name = match[1];
    const local = files.some(file => file.path === `src/${name.replaceAll('.', '/')}.py` || file.path === `src/${name.replaceAll('.', '/')}/__init__.py`);
    const testPath = output.slice(0, match.index).match(/ERROR collecting ([^\s]+\.py)|([^\s]+\.py):\d+: in <module>/g)?.at(-1)?.match(/(?:ERROR collecting )?([^\s]+\.py)/)?.[1] || 'tests/';
    solutions.push(local ? {
      file: testPath, issue: `Cannot import ${name}`, cause: 'The test runner cannot see the local package under src/.', target: `src/${name.split('.')[0]}/`, solve: 'Add the src folder to PYTHONPATH when running tests. Project Atlas now does this automatically; rerun the tests.'
    } : {
      file: testPath, issue: `Missing dependency: ${name}`, cause: `The isolated test image does not contain ${name}. Tests stopped before they could check project logic.`, target: 'Dockerfile.tests', solve: `Add ${name} to the test image, rebuild it, and rerun. Also declare the dependency in the project requirements or pyproject file.`
    });
  }
  for (const match of output.matchAll(/^FAILED ([^\s]+)(?: - (.+))?$/gm)) {
    const file = match[1].split('::')[0];
    solutions.push({file, issue: `Failed test: ${match[1].split('::').at(-1)}`, cause: match[2] || 'The test assertion failed.', target: file, solve: 'Read this test and its traceback. Inspect the source function it calls, then fix the behavior or update an incorrect expectation.'});
  }
  if (!solutions.length && /ERROR collecting/.test(output)) {
    const file = output.match(/ERROR collecting ([^\s]+\.py)/)?.[1] || 'tests/';
    const cause = output.match(/^E\s+(.+)$/gm)?.at(-1)?.replace(/^E\s+/, '') || 'Pytest could not import or parse this test file.';
    solutions.push({file, issue: 'Test collection stopped', cause, target: file, solve: 'Read the final traceback lines, then correct the import or syntax at the named source location. Rerun tests to reach the assertions.'});
  }
  return solutions;
}
module.exports = {inspect, tests};
