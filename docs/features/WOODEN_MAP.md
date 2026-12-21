# Wooden Map 3D Studio

## Coordinates and construction

The studio interprets the source as a drawing in millimetres. It never reprojects it from geographic data. Root width, height, viewBox offsets and preserveAspectRatio determine the page transform. SVG pixels use 96 dpi. The page origin is the upper left. The model uses centred XY coordinates, positive Y up and positive Z towards the front. One page-space location maps to the same UV on every sheet, including islands and bridges. Model geometry uses millimetres internally and a 0.001 root scale in glTF.

The MapsContour preset assigns these operations.

| Paint | Component | Interpretation |
| --- | --- | --- |
| #00A000 | Base | Stock outline shared by default |
| #0000FF | Land | Remove water |
| #000000, #7D87B9, #8CD78C | Land | Engrave centre lines |
| #FF00FF | Frame | Remove the window |
| #0000A0 | Frame | Engrave a filled title |
| #00E0E0 | Roads | Retain raised pieces and bridges |
| #FF8000 | Roads | Engrave centre lines |

Each part can have its own boundary. A missing base outline uses the page rectangle. Land starts as shared stock. Frame and roads stay empty without a boundary, frame opening or retained pieces. Retained areas restrict the starting stock, then removals subtract from it. Frame wins overlaps on the top plane. Water cuts only change land. Road centrelines from a laser score layer need closed outlines before they can represent raised parts.

## Processing and review

- `src/wood/svg.ts` reads detached XML, follows internal use references and resolves supported CSS. Only numeric geometry attributes go to Three.js SVGLoader. Curves are adaptively sampled in physical space. Tolerance controls chord sampling and is an approximation. Parsing yields between batches. XML parsing and a single long path can still block the browser.
- `geometry.ts` and `repair.ts` run polygon operations via `build.worker.ts`. Separate single stroke-only outlines of a colour use alternating inside/outside parity. Compound paths use their fill rule. Filled elements union. Exact duplicate single outlines are skipped. Inspect overlaps if the drawing uses different conventions.
- By default open cuts are excluded. Review dashed straight closures or opt into joins along the largest closed frame opening. The latter pairs endpoints within 0.01 mm of the opening along the shorter alternating set of perimeter arcs. Unmatched paths remain excluded. Inspect the orange connections and layer previews before accepting the model. Self-intersections can cause exclusions or polygon splitting on approved repairs.
- Triangulation checks planar area and matching perimeter edges before side walls and faces become GPU buffers. When several cutouts share a straight line, the triangulator can span multiple wall segments with one triangle edge. The worker splits such edges at existing collinear vertices and repeats the closure check without moving the cutouts. Geometry is merged by part. Check small features, unsupported islands, kerf and assembly strength independently. This is a visualization workflow.
- `art.ts` draws engraving into registered textures. The mesh clips visible marks. The outside-material warning uses a sampled mask and can miss subpixel details. Bump depth affects lighting only. One sheet finish applies per component, with the first explicit cutting assignment taking priority. Individual engravings can override burn colour.
- `model.ts` updates finishes independently of geometry. `Viewer.tsx` controls the camera, spacing, lighting and downloads. PNG and WebP use the current camera and viewport aspect. GLB and glTF include visible meshes, their spacing and colour textures. Lighting, background, shadows and bump appearance can differ in other viewers.

## Validation

Run `npm test` and `npm run build`. With the workshop already running locally, use `node tests/wood-browser.mjs` with Chrome and an optional Playwright Core installation. Set `PLAYWRIGHT_CORE` to an absolute path to its index.mjs when installed separately. Set `WOOD_NY_SVG` to the private New York source file for the additional real-design run. Keep customer artwork outside version control.

The public fixture in `tests/fixtures/wood.svg` is 100 × 80 mm. Its two 60 × 3 mm bridges span a 20 mm wide water cut with a 40 mm² island. Expected top areas are 8,000 mm² base, 6,440 mm² land, 2,150 mm² frame and 360 mm² roads. At 3 mm per sheet the assembly is 9 mm thick. Check the first bridge origin at (20, 20) mm and its centre line at y = 21.5 mm. Use a one-texel tolerance for sampled marks. These checks cover digital registration only.

For the private example, the page is 310.513 × 420 mm and stock is approximately 297 × 420 mm. The three blue open cuts require review. Choosing frame joins connects two and excludes one. Approval records an interpretation of the design, not proof of the intended coastline.

## Web delivery

Start with the 1024 px preview preset for a product page and inspect the exported GLB in the target viewer. A 4096² RGBA texture alone uses about 64 MiB before mipmaps. Browser exports are uncompressed geometry with embedded images. Planned web delivery work includes separate low-detail models, mesh compression and KTX2 textures after checking decoder support in the storefront. Keep the high-detail master for product imagery.
