# Procedural vegetation

## Specification

Produce overhead botanical vector artwork for inkjet printing on birch plywood. The print layer shares the laser map selection, Web Mercator transform, top-left origin, margins, and exact SVG millimetre canvas. It is downloaded separately from the laser operations and appears together with them in the application preview.

Use OSM parks, forest, woodland, grass, grassland, meadow, gardens, orchards, wetlands, scrub, golf courses, village greens, heath, trees, and tree rows. Retain source records and work on derived projected geometry. Respect holes and map edges, resolve overlapping polygons deterministically, and use physical area to control sampling.

## Implementation plan

1. Extend the shared Overpass query and disk-backed OSM index. Keep cache identity independent of print settings.
2. Reuse the large-job geometry, projection, clipping and job lifecycle. Add a standalone print SVG and render it below the laser layers in the preview.
3. Implement a data-driven template registry, a reusable vector symbol catalog, and deterministic distribution and boundary handling in Python using the existing Shapely dependency.
4. Add print controls to the existing laser workflow and a synthetic source for offline inspection.
5. Verify classification, geometry, seed stability, alignment and export isolation with local fixtures, then validate the application workflow.

### Phased delivery

- Phase 1 builds the offline Template Studio inside the existing workshop. Its engine accepts multipolygons in millimetres, independent of React, browser rendering, and geographical input. Reuse the existing polygon-clipping dependency for planar intersection. The Studio sends settings to a cancellable browser worker and uses the same generated artwork for preview and downloads.
- Phase 2 connects the selected rectangle and existing laser layout to the engine, sharing data between laser and vegetation workflows. Match the browser and large-job laser pipelines with common registration fixtures. Add OSM classification, actual tree positions, overlap precedence and manufacturing exclusions before enabling geographical printing.
- Phase 3 adds production controls, all categories, feature overrides, presets, calibration sheets and machine-specific compatibility validation.
- Phase 4 profiles large geographical jobs, tunes botanical detail and validates output with representative OSM fixtures and physical prints.

The existing laser browser path and Python large-job path both use scaled Web Mercator. Terrain uses a different local metric transform. The Studio requests the laser map’s Parks / grass layer and water through the existing cached laser features endpoint. The fill candidates use the Parks / grass filter. Water is loaded for masking. It projects and clips the geometry to the selected laser footprint, preserves holes, masks mapped water, and previews the areas before generation. Users enable generation, choose areas and a template, and submit explicitly. Smaller chosen areas take precedence over larger overlapping areas. The Studio sends the resulting polygons to the same worker as the synthetic test shapes. Raw geometry remains available for setting changes. SVG/PNG output uses the exact laser sheet geometry. Studio mode currently covers public Overpass local selections. The Python laser job has its own renderer and supports imported extracts, mapped trees and tree rows. Renderer parity, road clearance and physical validation remain open.

## Production laser workflow

The botanical inkjet layer in **Laser map SVG → Layers** uses the full classification list in the shared OSM tag registry. The existing background job handles Overpass, local extracts, and the synthetic demo. Print settings are stored with the export. Changing style, density, or seed reuses the same geographic cache. Older local extracts are reindexed from their retained source on the first botanical export.

The worker uses physical area to select park variants and determine target density. Smaller overlapping polygons take precedence. Explicit tree nodes are stamped at their coordinates and tree rows are sampled along the mapped line. Mapped water and holes remain clear. Narrow areas may receive fewer symbols in complete-symbol and inward-margin modes. Large areas use bounded candidate grids. The preview has a separate path and vertex budget.

The print SVG contains filled vectors clipped in manufacturing coordinates and uses the same dimensions, viewBox, and origin as the laser files. Both export paths write coordinates to 0.0001 mm. Automated fixtures compare the canvas, registration bounds, water exclusion, and deterministic print output. Public Overpass bounding-box results can omit features with no nearby member nodes. Local extracts offer an alternative for complete geometry. xTool import behaviour, ink response on birch, and physical registration tolerance still require a test print.
