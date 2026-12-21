# Browser workflows

Follow the [root guidelines](../AGENTS.md). Trace the affected workspace from `main.tsx` before changing shared selection or navigation.

- Keep map bounds in west, south, east, north order. Place search accepts latitude, longitude. Exercise drag, keyboard and exact entry when changing rectangle behaviour.
- Keep terrain preview work in `preview.worker.ts` and `previewGeometry.ts`. Check that camera movement reuses geometry and replacing the preview releases resources.
- In `laser/useLaserExport.ts`, the plain synthetic demo uses `laser/worker.ts`. Real exports and vegetation-enabled demos use server jobs. Check both paths when changing settings or geometry.
- Keep Studio fixtures and map selections separate. Check that changing template settings reuses loaded areas and that exported artwork excludes the preview surface and selection outline.

## Offline verification

Run `npm start` and exercise the affected path. Inspect the console and failed requests.

1. For terrain, resize the sample, change relief and generate an STL. Compare the footprint and thickness with the settings download.
2. For laser, run the synthetic demo with and without vegetation. Change width after generation and check that stale downloads are unavailable. Regenerate and compare SVG dimensions and viewBox values.
3. For Studio, use Test shape with a fixed seed. Repeat generation and inspect transparent SVG and PNG exports.

Report which paths you exercised and any browser checks you could not run.
