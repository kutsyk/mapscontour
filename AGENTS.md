# Repository Guidelines

## Project Structure and Module Organization

MapsContour has four workspaces for terrain STL, laser SVG, vegetation artwork and wooden map visualization. See the [development guide](docs/DEVELOPMENT.md) for the code map, runtime configuration, test commands and feature references.

- `src/` contains the React and TypeScript UI, MapLibre selection tools, Three.js preview, and styles. Laser export, botanical artwork and wooden map visualization live in `src/laser/`, `src/vegetation/` and `src/wood/`.
- `server/` contains the Express API, local launcher, and laser export jobs. `shared/` holds JavaScript modules used across the app.
- `worker/` contains Python elevation providers, metric grid logic, STL generation and validation, and large laser export processing.
- `tests/` contains unit tests, an API smoke test, and a laser benchmark. `docs/` contains design notes. Local imports, caches, and generated exports live under the Git-ignored `data/` directory.

## Build, Test, and Development Commands

- Install dependencies with `npm install`, `python3 -m venv .venv`, and `.venv/bin/python -m pip install -r requirements.txt`. See the README for supported runtimes.
- Run `npm start` or `npm run dev` to launch Vite at `http://127.0.0.1:5173` and Express on loopback port `4311`.
- Run `npm run build` to type-check TypeScript and build the frontend into `dist/`.
- Run `npm test` for the Node and Python unit suites. Run `npm run test:api` for the loopback smoke test on port `4312`. Add `-- --online` to exercise live Mapterhorn export.

## Coding Style and Naming Conventions

Use two-space indentation in TypeScript and JavaScript and four spaces in Python. Follow nearby formatting, use PascalCase for React components, camelCase for JavaScript and TypeScript functions, and snake_case for Python functions and modules. Keep Node server modules in ESM (`.mjs`). Type checking runs through the build script.

Apply SOLID, DRY, and separation of concerns where they simplify maintenance. Prefer focused, reusable components and services. Keep each business rule in one place where practical, and avoid abstractions without a concrete need. Use explicit types at module boundaries and for units and coordinate shapes where the stack supports them. Give domain limits descriptive names and use existing configuration mechanisms for settings.

Validate inputs at boundaries, handle failures with actionable errors, and preserve cancellation and cleanup behavior. Remove obsolete code once its callers have migrated. Document any necessary temporary workaround with its reason and removal criteria.

## Architecture

Trace the affected workflow before editing and reuse existing components, services, and utilities. Keep UI interaction and rendering separate from business rules, geometry processing, geographic data access and projection, and production export. Keep Express responsible for API and job lifecycle concerns and use the existing browser and Python workers for their respective processing paths.

Extend existing paths before creating new ones. Where browser and large-job laser implementations both need a rule, use shared definitions where possible and check output parity with equivalent fixtures. Design for foreseeable extension and limit refactoring to the functionality involved in the task.

## Development Authority

Proceed independently with routine implementation decisions. Inspect repository files, edit code, tests, and technical documentation in the repository, run local development servers and available checks, and investigate and fix defects. Refactor affected code when required to complete the task.

Get approval before major architectural changes outside the requested scope, breaking existing APIs or project formats, adding significant dependencies, destructive filesystem or Git operations, pushing or merging changes, deploying externally, or accessing unrelated files or credentials outside the repository.

## Testing Guidelines

Name Node tests `*.test.mjs` and register new files in the explicit `npm test` script. Name Python tests `test_*.py` for `unittest` discovery. Keep unit tests deterministic with local fixtures. For geometry or export fixes, cover the affected boundary condition and run the API smoke test when the request or download flow changes.

Run relevant automated tests for every implementation. Add regression tests for bug fixes and cover new business logic. Run available lint, type-check, and production build commands. This repository runs type checking through `npm run build` and currently has no lint script. Exercise affected user workflows end to end where applicable. For frontend changes, inspect browser console errors and failed requests while exercising the workflow. Report checks as passed only after successful execution, and disclose checks that could not run. Compilation alone does not establish workflow correctness.

## Manufacturing Accuracy

- Use millimetres for manufacturing dimensions and convert display units at input and output boundaries. Verify requested dimensions against exported geometry and metadata. STL is unitless on disk and uses millimetre coordinates. Laser SVGs declare physical dimensions in millimetres.
- Use one coordinate reference system, origin, scale, and axis convention for layers intended to register physically. Terrain STL currently uses a local transverse-Mercator grid, and laser SVG uses scaled Web Mercator. Cross-format alignment requires an explicit common manufacturing transform. For workflows combining inkjet printing, laser cutting, and engraving, verify registration with common control points and a documented tolerance.
- Preserve vector paths where the format permits. Keep preview artwork and preview simplification separate from production geometry. Preserve export precision when optimising rendering.
- Make procedural outputs deterministic for equivalent inputs and settings where applicable. Check physical constraints relevant to each change, such as margins, stock fit, and minimum feature size. Document any constraints the exporter leaves to the operator.

## Documentation

Write `README.md` for workshop users. Keep setup, workflows, troubleshooting and practical limitations there. Put contributor commands and the code map in `docs/DEVELOPMENT.md`, feature internals in `docs/features/` and agent instructions in the relevant `AGENTS.md`. Use `docs/` for durable architecture notes, implementation decisions, product requirements, and development progress. Update the relevant documentation alongside code changes and label planned work as such.

## Definition of Done

A task is complete when the requested behavior works through its normal entry points, relevant tests pass, and existing affected workflows remain operational. Follow repository conventions, keep dependencies and changes within scope, update relevant documentation, and record known limitations.

At handoff, report what was implemented, which files changed, which checks ran and their results, and any remaining limitations or validation gaps.

## Commit and Pull Request Guidelines

Recent commits use short, informal subjects. Use a concise, action-oriented subject that describes the change. In pull requests, summarize the change, list checks you ran, link any relevant issue, and include screenshots for visible UI changes.
