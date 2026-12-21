# Python geometry and export

Follow the [root guidelines](../AGENTS.md). Run tests from the repository root with the project virtual environment.

## Terrain

- Trace source sampling through `providers.py`, `mapterhorn.py` and `grid.py` into `main.py`. Preserve metre units until model scaling. Reject missing elevation support.
- For mesh changes, verify shared tile edges, overall dimensions, extrema, winding, watertightness and positive volume. Compare final geometry with the job settings.
- Use deterministic raster and tile fixtures in `tests/test_worker.py` and `tests/test_mapterhorn.py`.

## Laser and vegetation

- Keep `laser_large.py` processing disk-backed. Test clipped paths, holes and layer counts independently of sampled preview paths.
- Check `vegetation.py`, `vegetation_templates.py` and `botanical_symbols.py` against the browser implementation in `src/vegetation/`. Reuse `shared/vegetation-tags.json` for tag changes.
- For registration changes, compare corresponding control points on print and laser layers with the same bounds, width, margin and seed. Record measured offsets and the tolerance used. Matching canvas dimensions alone cannot establish alignment.

Run `.venv/bin/python -m unittest discover -s tests -v` for worker coverage. For indexing or streaming changes, also run `.venv/bin/python tests/laser-large-benchmark.py` and report path counts and resource measurements.
