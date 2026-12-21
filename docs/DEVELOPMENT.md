# Developing MapsContour

Follow the [installation instructions](../README.md#install-and-start) from the repository root. Read the [repository guidelines](../AGENTS.md) and the applicable guides for [browser code](../src/AGENTS.md), [API jobs](../server/AGENTS.md) and [Python workers](../worker/AGENTS.md).

## Local runtime

Both `npm start` and `npm run dev` run `server/launch.mjs`. Vite serves the frontend on loopback port 5173 and proxies `/api` to Express on port 4311. The launcher uses `MAPSCONTOUR_PYTHON` when set, then `.venv/bin/python` if present, otherwise `python3`.

Example with an existing Python environment on macOS or Linux

```sh
MAPSCONTOUR_PYTHON=/absolute/path/to/python npm start
```

## Project structure

| Path | Responsibility |
| --- | --- |
| `src/WorkshopToolbar.tsx`, `src/workshop.css` | Tool navigation, theme preference and shared colour variables |
| `src/main.tsx`, `src/RectangleEditor.ts`, `src/selection.ts` | React workspace, MapLibre interactions and selection bounds |
| `src/Terrain.tsx`, `src/preview.worker.ts`, `src/previewGeometry.ts` | Three.js display and browser preview geometry |
| `src/designer/` | Shared laser job to wood assembly workflow, draft eligibility, layer mapping and separate frame |
| `src/laser/` | Layer controls, job requests, preview, downloads and browser demo geometry |
| `src/wood/` | SVG import, colour mapping, polygon worker, layer previews, Three.js rendering and model export |
| `src/vegetation/` | Studio, map areas, fixtures, templates, symbol placement and SVG/PNG export |
| `server/launch.mjs`, `server/index.mjs` | Local startup, Express API, terrain imports and job lifecycle |
| `server/laser.mjs`, `server/laser-jobs.mjs` | Feature requests, SVG persistence, extract imports and background jobs |
| `shared/` | OSM query construction, bounds checks and vegetation tag definitions |
| `worker/` | Python elevation providers, metric grids, STL validation, indexed map processing and botanical artwork |
| `tests/` | Node and Python suites, API smoke test and large-map benchmark |
| `docs/` | [Vegetation specification](features/VEGETATION.md) and [map exporter review and roadmap](map-exporter-review.md) |

## Workshop and Labs

The tool catalog in `src/WorkshopToolbar.tsx` assigns each tool to `workshop` or `labs` through its `space` field. The selected tool determines which tabs appear and which tools the arrow keys can reach. The space switch remembers the previous tool during the session. `src/main.tsx` handles activation and preserves the existing map and loaded designs. Map Designer and Vegetation Studio belong to Labs. The vegetation print option stays in the laser workflow.

When adding a tool, wire its activation in `src/main.tsx`, give it a catalog entry and test both space transitions in `tests/toolbar-browser.mjs`.

## Development and checks

Run commands from the repository root after setup. The unit test script invokes `.venv/bin/python` directly. The launcher’s Python override does not change that script.

| Command | What it checks |
| --- | --- |
| `npm run build` | TypeScript project check and Vite frontend build into `dist/` |
| `npm test` | Explicit Node test list followed by Python unittest discovery |
| `npm run test:api` | Local API on port 4312, including tiled STL, cancellation, indexed map imports, SVG downloads and print registration metadata |
| `npm run test:api -- --online` | Optional live Mapterhorn preview and export |
| `.venv/bin/python tests/laser-large-benchmark.py` | Optional 70,000-building fixture for disk indexing, full export and bounded preview |

The build produces frontend assets. Run the local launcher for the API and Python workers. There is no separate lint script.

## Browser regression checks

Use a running workshop on port 5173, Chrome and an optional installation of Playwright Core. If installed outside the project, set `PLAYWRIGHT_CORE` to the absolute path of its `index.mjs`. These scripts run separately from `npm test`.

| Command | Coverage |
| --- | --- |
| `node tests/toolbar-browser.mjs` | Both themes, persistence, keyboard navigation, responsive widths and retained selections. Set `TOOLBAR_SCREENSHOTS` to an output directory for captures. |
| `node tests/designer-browser.mjs` | Direct handoff from Laser map SVG, draft restrictions, separate frame, sheet and model review, and full server SVG download with synthetic data |
| `node tests/wood-browser.mjs` | SVG file picker and drops, invalid replacements, model dimensions, project reload and image export. Set `WOOD_NY_SVG` for the optional New York case. |

Keep customer files and generated screenshots out of version control. The shared sample is [wood.svg](../tests/fixtures/wood.svg).

## Feature references

- [Terrain projection, elevation providers and meshes](features/TERRAIN.md)
- [Laser geometry, data sources and job storage](features/LASER.md)
- [Vegetation generation](features/VEGETATION.md)
- [Wooden map construction and validation](features/WOODEN_MAP.md)
