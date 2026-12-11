<div align="center">

# Project Atlas

### Understand a project, one connection at a time.

Explore a repository as an interactive map, follow the source behind each file, investigate test failures, and find where a new feature could begin.

**React · TypeScript · Node.js · Tree-sitter · Language Server Protocol · Python**

[Quick start](#quick-start) · [Dashboard walkthrough](#dashboard-walkthrough) · [Architecture](#architecture) · [Screenshots](#screenshots) · [Current-scope-and-limits](#current-scope-and-limits)

</div>

![Project Atlas home screen in light mode](docs/screenshots/home-light.jpg)

## Why Project Atlas exists

Opening an unfamiliar codebase can leave you wondering which file starts the application, how the frontend reaches the backend, and where a change belongs.

Project Atlas brings those questions into a single page. It is designed for students learning to read real projects and developers exploring unfamiliar code. Upload a folder, ZIP archive, or individual files, or enter a public GitHub repository URL. Atlas reads supported source files and builds a navigable view of their relationships.

The current application runs locally. Its main workflow uses deterministic analysis and source patterns, with optional local model narration for verified graph facts.

## Hosted explorer

The hosted build supports file imports, dependency maps, source navigation, and feature starting point suggestions. Build it with VITE_ATLAS_HOSTED=true npm run build to show hosting limits and skip local API calls. Verified call graphs, Python source checks, and Docker test execution require the local server described below.

## Quick start

### Requirements

- Node.js 22.12 or newer and npm.
- Python 3 available as `python3` for source inspection.
- Docker with a running engine for executing uploaded tests.
- Internet access for installing dependencies and reading public GitHub repositories.

### Install and open

```sh
git clone https://github.com/ram28-bit/projet-Atlas-.git
cd projet-Atlas-
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:4177/** while the server is running.

`npm run build` generates the React app in `dist/atlas/`. The Node server serves that build and handles the analysis API on the same origin. Rebuild after changing frontend source.

### Try it in a minute

1. Open a sample project to learn the controls, or choose a source folder or ZIP.
2. Start with **Overview** to see frontend, backend or core logic, and supporting files.
3. Choose a group to open its folders. Choose **Files** for the file dependency map.
4. Select a file and read **Connects to** and **Used by**.
5. Expand **Read this file's source with highlights**, select a connection line, and open the linked file.
6. Continue down the page to project flow, tests, algorithms, and feature planning.

Sample projects include a To-do app, a Python weather pipeline, and a TypeScript pathfinding example. Their example findings and test results are labeled in the interface.

## Dashboard walkthrough

The dashboard follows the same order as the questions you ask when learning a project.

| Section | What you see | How to use it |
| --- | --- | --- |
| **Project map** | Groups, folders, files, and dependency arrows | Move from the overview to a file and inspect its role |
| **Selected file and its connections** | Outgoing dependencies, incoming users, and readable source | Follow imports and resolved calls from one file to another |
| **How this project fits together** | File groups, a possible entry point, and a path through dependencies | Build an initial understanding of where the work starts and goes |
| **Tests, issues, and algorithms** | Detected tests, source findings, test output, and selected complexity estimates | Read the cause, affected file, suggested fix, and optimization notes |
| **Where would a new feature go?** | Suggested starting and related files with an illustrative edit | Identify code to inspect before implementing your change |

### What map connections mean

An arrow from **A → B** means A imports or uses code from B when the analyzer can resolve that relationship.

For example, in Atlas itself, `main.tsx` loads `story.tsx`, and `story.tsx` loads `graph.tsx` to draw the project map. Selecting `story.tsx` reveals those dependencies and the files that use it.

**Connects to** answers “which files does this file depend on?” **Used by** answers “which files depend on this file?”

The initial map uses supported import patterns. **Verify code connections** runs the JavaScript and TypeScript engine to resolve additional calls using Tree-sitter and the TypeScript language server. Ambiguous or unresolved references are recorded instead of being assigned an invented target.

Frontend-to-backend HTTP relationships require additional context beyond an import. The bundled To-do sample includes an explicit `POST /todos` connection to demonstrate that flow. Automatic endpoint matching across arbitrary uploaded frontend and backend projects is a current limitation.

### Reading source with highlights

The source view includes line numbers, highlighted structure, and a short explanation beside the code.

- **Connection** identifies a resolved file reference and offers a button to open the target.
- **Logic** marks recognized functions, conditions, loops, imports, and result lines.
- **Issue** marks a source finding at its reported line and explains a suggested fix.

Logic explanations use source patterns. They help you navigate and should be read alongside the surrounding function.

## Screenshots

These screenshots were captured from the running app with its current blue and lavender palette.

### After uploading a project

Atlas is shown analyzing a ZIP of its own source. The overview groups the loaded files into frontend, backend, and supporting files. These groups are inferred from file names and source patterns.

![Overview after uploading Project Atlas source](docs/screenshots/uploaded-project-overview.jpg)

### How files relate

The expanded map shows individual files and import relationships. Select a file to continue into its connections below the map.

| Light mode | Dark mode |
| --- | --- |
| ![File dependency map in light mode](docs/screenshots/file-map.jpg) | ![File dependency map in dark mode](docs/screenshots/file-map-dark.jpg) |

### Follow a source connection

In this example, `story.tsx` imports `project.ts`. The highlighted line names the target and provides **Open project.ts** to continue reading.

![Highlighted import and explanation for a connected file](docs/screenshots/source-highlights.jpg)

## Architecture

Atlas has a browser frontend, a local Node backend, and separate analysis tools. Uploaded projects are inputs to these tools.

```mermaid
flowchart TD
    Input["Folder / ZIP / individual files / public GitHub URL"]
    UI["React frontend — ui/src"]
    Model["Project model and initial import map — project.ts + source.js"]
    Map["Interactive map and source guide"]
    API["Local Node server — server.cjs"]
    Graph["Tree-sitter + TypeScript LSP — engine.cjs"]
    Scan["Python inspection + JS/TS complexity checks"]
    Tests["Docker test runner — quality.cjs"]
    Result["Graph facts, findings, estimates, and test output"]

    Input --> UI
    UI --> Model
    Model --> Map
    UI -->|"POST /api/graph, /api/inspect, /api/tests"| API
    API --> Graph
    API --> Scan
    API --> Tests
    Graph --> Result
    Scan --> Result
    Tests --> Result
    Result --> UI
```

### Frontend

The frontend is a React and TypeScript application built with Vite. It reads local inputs in the browser, requests public repository content through GitHub's API, and assembles the dashboard. React Flow renders the map and ELK calculates its layout.

| File | Responsibility |
| --- | --- |
| `ui/src/main.tsx` | Starts React, manages project loading, scan progress, and theme preference |
| `ui/src/landing.tsx` | Repository input, folder and file pickers, and sample project list |
| `ui/src/project.ts` | Loads supported files, constructs the project model, and calls the local API |
| `ui/src/source.js` | Shared source filtering, file roles, grouping, and import resolution |
| `ui/src/story.tsx` | Assembles the scrolling dashboard and selected file state |
| `ui/src/graph.tsx` | Overview, folder navigation, file map, and graph interaction |
| `ui/src/source-guide.tsx` | Highlighted source lines, explanations, and linked file navigation |
| `ui/src/widgets.tsx` | Findings, test rows, diffs, and feature starting point suggestions |
| `ui/src/tokens.css` | Shared light and dark color tokens |
| `ui/src/native-layout.css` | Responsive layout, touch targets, and grouped controls |

### Backend

The backend uses Node's built-in HTTP server and listens on `127.0.0.1`. It serves the frontend and accepts JSON requests from the local application.

| Endpoint | Tool | Result |
| --- | --- | --- |
| `POST /api/graph` | `engine.cjs` | Resolved import and call edges, registration candidates, signatures, diagnostics, and unresolved references |
| `POST /api/inspect` | `quality.cjs`, `inspect.py`, `complexity.cjs` | Recognized source issues, test definitions, and algorithm estimates |
| `POST /api/tests` | `quality.cjs` | Docker test status, runner output, and suggested next steps for recognized failures |

Each endpoint accepts `{"files":[{"path":"src/main.ts","text":"..."}]}`. The server validates input limits and processes one analysis request at a time.

### What happens after an upload

1. The browser reads supported files and keeps their relative paths.
2. Import patterns produce the first dependency edges and file groups.
3. The local inspection endpoint checks recognized source patterns.
4. The dashboard renders the map and file explanations.
5. Additional verification or test execution runs when requested.
6. Returned findings link back to the affected source files.

Graph verification creates a temporary analysis workspace and removes it afterward. The test runner writes a temporary project directory, mounts it read-only into a container, and removes it after the run. The current app keeps loaded project state in the browser session and saves the theme preference in local storage.

## Running tests

### Test Atlas itself

```sh
npm test
```

The existing checks cover alias and nested call resolution, unresolved references, Python test and issue detection, and a TypeScript breadth-first search complexity pattern.

### Execute tests from an uploaded project

Start Docker, then prepare the runner images.

```sh
docker build -f Dockerfile.tests -t project-atlas-pytest:latest .
docker pull node:22-alpine
```

Upload a project with recognized tests and choose **Run tests** in the dashboard.

| Test input | Execution |
| --- | --- |
| Python files named `test_*.py` or `*_test.py` | `python -m pytest -vv --tb=short -p no:cacheprovider` |
| JavaScript files named `*.test.js`, `*.spec.js`, or corresponding CommonJS / ES module variants | `node --test` |

The Python image includes pytest, NumPy, SciPy, scikit-learn, pandas, and Matplotlib. Extend `Dockerfile.tests` and rebuild it when a project requires additional packages.

Containers run with network access disabled, a read-only filesystem and project mount, dropped capabilities, and CPU, memory, process, and time limits. Tests requiring external services, writable project directories, other frameworks, or dependencies absent from the image need runner customization. The Node runner does not install uploaded project dependencies automatically. For a mixed Python and JavaScript project, the current runner selects Python.

## Algorithms and optimization notes

Atlas surfaces up to five algorithm findings from non-test source files, prioritizing connected files and keeping one finding per file.

The inspection tools recognize patterns such as loops, nested loops, sorting, and selected queue operations. Time and space labels are source-based estimates. Calls into libraries, input sizes, and runtime behavior can change the total cost. The accompanying suggestion explains a possible improvement in plain language.

## Optional local narration

The main dashboard requires no OpenAI API key. The current server includes optional Ollama narration for verified graph edges.

With Ollama already running and a model installed, start Atlas with your model name.

```sh
ATLAS_OLLAMA_MODEL=your-installed-model npm start
```

The model selects between fixed beginner-friendly phrases for supplied edge facts. It does not create graph targets. Default wording remains available if narration fails.

## Current scope and limits

| Area | Current behavior |
| --- | --- |
| Source input | Up to 80 supported files, up to 110 KB per file |
| Archives | ZIP input up to 64 MB, with an archive path count limit |
| Local API | Maximum request body of 12 MB |
| Supported source | Common code, markup, stylesheet, documentation, and configuration extensions. Analysis depth varies by language |
| Verified graph | JavaScript and TypeScript through Tree-sitter and TypeScript LSP |
| Other language maps | Import relationships where the browser's resolver recognizes the source pattern |
| Bug inspection | Python syntax and selected issue patterns, plus selected JS/TS complexity checks |
| File grouping and roles | Inferred from file paths, extensions, and source patterns |
| Entry point and project flow | Initial suggestions from filenames and dependency traversal |
| Feature planning | Suggested files and illustrative edits for the user to review and implement |
| GitHub import | Public repositories, subject to GitHub API rate limits |
| Hosting | Local server required for analysis and test APIs. Static hosting can serve the interface but cannot run those backend tools |

Dynamic imports, aliases that need unprovided configuration, external dependencies, and runtime connections may remain unresolved. Source checks cover specific patterns and cannot establish full functional correctness.

## Repository layout

```text
.
├── ui/
│   ├── index.html
│   ├── tsconfig.json
│   └── src/                  # Dashboard, map, input loading, themes
├── server.cjs                # HTTP server and local API
├── engine.cjs                # Tree-sitter and LSP graph verification
├── quality.cjs               # Source inspection and Docker test orchestration
├── inspect.py                # Python AST checks
├── complexity.cjs            # JavaScript / TypeScript complexity patterns
├── test.cjs                  # Analyzer regression checks
├── Dockerfile.tests          # Python test environment
├── vite.config.mjs           # Frontend build configuration
├── package.json
├── package-lock.json
├── docs/screenshots/         # Actual dashboard captures used above
└── dist/                     # Original classic viewer assets
                              # React output is generated in dist/atlas/
```

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| The local page will not open | Run `npm start` and keep the terminal open. Use `http://127.0.0.1:4177/` |
| Frontend asset unavailable | Run `npm run build`, then reload the page |
| Source inspection failed | Confirm `python3 --version` works from the terminal running Atlas |
| Runner unavailable | Install or start Docker and wait for its engine to become ready |
| Missing Python package during collection | Add it to the test image, rebuild, and rerun |
| GitHub returned a rate limit error | Upload the repository folder or ZIP |
| A dependency is absent from the map | Check that both files were loaded and the import is supported. Run JS/TS verification where available |
| Another analysis is in progress | Wait for the active request to finish and retry |

## Contributing

Run the app locally, make a focused change, and verify it with `npm run build` and `npm test`. For visual changes, check light and dark modes and a narrow screen. Include a short explanation and screenshots in your pull request when the interface changes.
