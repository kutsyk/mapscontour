# Terrain STL implementation

## Sampling and physical scale

All providers sample a local WGS84 transverse-Mercator grid centred on the selection, with model nodes at pixel centres and uniform horizontal spacing in metres. Width/length come from this projected grid; the UI uses preliminary approximate dimensions until preview is ready. The projected rectangle encloses the geographic selection, so its edges can extend slightly beyond the map rectangle. Online selections are limited to 200 km on each side to keep scale distortion and downloads bounded; use smaller workshop areas for best results. This is not a surveying tool. GeoTIFF source sampling is estimated from raster extent/dimensions. Mapterhorn native resolution is unknown, independently of tile zoom or delivered pixel spacing. Source vertical datum, accuracy, void fills, vegetation/buildings and licence limitations remain your responsibility.

Relief is vertical exaggeration relative to horizontal map scale. The formula is `height_mm = (elevation_m - selected_min_m) × model_width_mm / ground_width_m × relief`. A 2× setting doubles relief but leaves the footprint unchanged. A solid base is added below the selected minimum. Stock fit excludes machining allowance. Preview elevation extrema and stock fit are approximate because the preview uses a 90 × 90 grid; the settings file records the actual final extrema and total thickness. Finer output does not create additional source detail.

### 3D preview and export

The preview uses light matte wood for the relief and darker wood for walls/base, with neutral diffuse lighting and no dynamic shadows. Drag to orbit, scroll/pinch to zoom, and use Reset view or Top view to fit the model. Camera motion never rebuilds geometry. Rendering is on demand and stops after orbit damping settles; pixel density is capped at 1.5× for tablet/GPU responsiveness.

Preview buffers are built in a browser worker, independently of STL geometry. Large input grids are reduced to at most 200,000 terrain-surface triangles using area averages with prominent peak/valley retention. Downsampling remains approximate and can omit features smaller than an output footprint. The current API also supplies a separate 90 × 90 preview grid; finer detail in the final export is not represented by that preview. Width, length, relief and base changes reuse normalised geometry via transforms, debounced by 160 ms. The brief loading indicator appears only for geometry preparation, not camera movement. Replaced buffers and all scene resources are disposed on replacement/unmount.

Python fetches/samples its full requested output grid based on model size, grid spacing and tiling. Preview simplification is browser-only and is never used as export input.

Output is capped at 1.5 million grid nodes and 12 × 12 tiles. STL size estimates use 50 bytes per triangle.

## Storage and cancellation

- `data/imports/`: local copies of imported DEMs. `data/sources.json`: import catalogue and credits.
- `data/cache/mapterhorn/`: cached TileJSON, source catalogue and WebP elevation tiles. Metadata expires after 24 hours; tiles after 30 days. Atomic writes prevent partial downloads being treated as valid cache entries. Cached bytes are validated before reuse. No automatic cache-size eviction; with the app stopped, delete this directory to clear it.
- `data/jobs/<job-id>/`: binary STL tile files and `settings-credits.json`, including manufacturing settings, actual extrema, attribution, and validation result.
- Browser localStorage stores width, relief, base, stock, and the custom machine profile. These stay on this computer/browser.
- Data is excluded from Git. Nothing uploads imported elevation. STL downloads are offered only after every tile passes watertightness, consistent winding and positive-volume checks. STL has no embedded unit declaration: interpret coordinates as **millimetres**, including when the UI uses inches.
- Cancel terminates the Python generation process. Partial files remain in its job directory for inspection but are never offered as finished downloads. There is no automatic deletion. Completed files remain available on disk after restart; the current session's download links are not restored.

## Mapterhorn online elevation

Choose **Area → Elevation source → Mapterhorn · online elevation**. Your current selection and model settings stay in place; there is no GeoTIFF upload requirement. Online mode sends selected-area tile coordinates and your network address to Mapterhorn. It also requests TileJSON, the attribution catalogue and, when needed, the archive index. The Express API and all imported/generated files remain on this computer. No API key, account or additional Python package is needed; the Rasterio/GDAL installation must support the **WEBP** driver (the tested Rasterio wheel does).

### Provider endpoints

- [TileJSON](https://tiles.mapterhorn.com/tilejson.json)
- [Documented Terrarium WebP access](https://mapterhorn.com/data-access/): `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`
- [Attribution and individual source licences](https://mapterhorn.com/attribution/)
- [Published source catalogue JSON](https://download.mapterhorn.com/attribution.json)
- [Coverage viewer](https://mapterhorn.com/coverage/)

The worker reads the tile template, coverage, scheme, attribution and any available zoom range from TileJSON. When TileJSON omits zoom limits, the worker resolves them from the published [archive index](https://download.mapterhorn.com/download_urls.json), using the global archive and any regional archive containing the selection. It downloads only that index metadata, never the PMTiles archives. Both metadata snapshots are retained with credits. If tile size is absent, it inspects a tile intersecting the selection at the advertised minimum zoom, rather than assuming a pixel size. Pixels are decoded **before** interpolation as `(R × 256 + G + B / 256) − 32768` metres. Alpha/masked pixels and the minimum Terrarium code (−32768 m) are treated as missing, not flattened or filled. Needed tiles are mosaicked in EPSG:3857 and bilinearly reprojected to the shared local metric grid. A one-source-pixel interpolation halo can require neighbouring tiles at selection boundaries.

Zoom is chosen from requested physical ground spacing and advertised limits. At most **64 tiles**, **4 concurrent requests per worker**, **15-second socket timeouts**, **3 attempts** for transient network/408/429/5xx errors with bounded backoff, and an approximately **180-second fetch budget** keep requests bounded. The worker lowers zoom if necessary to meet the tile-count budget and reports this in the UI/sidecar. It does not silently substitute another provider or missing lower-zoom tiles. Missing tiles, invalid elevation support, metadata failures or server refusal produce a visible error and offer GeoTIFF import. Preview streams progress; Cancel or changing the area/source terminates that fetch worker. Generation uses the existing job progress/cancellation controls. Successfully cached tiles survive cancellation and are reused for generation.

**Resolution and licensing:** Mapterhorn combines global and regional datasets with differing resolution and licences; see its published metadata rather than assuming one universal licence. Tile zoom/pixel spacing is **not** native DEM resolution, vertical accuracy, or commercial-use permission. The published attribution catalogue lists sources but does not establish which source contributed to a particular pixel/selection. This version therefore labels exact underlying source, native resolution, area-specific licence and vertical datum **unknown / needs review**. The UI displays published attribution and the catalogue as possible source references. No country-based or zoom-based source guess is made. Catalogue-fetch failures do not invent credits; the sidecar records the failure and review link.

Every online STL job saves a `sourceMetadata` object in **settings-credits.json**: the TileJSON and catalogue snapshots (when retrievable), published attribution, metadata URLs, coverage, selected zoom, delivery sampling, fetch time, metric projection/extent, grid spacing, and unresolved provenance/licence fields. Review source-specific requirements before distributing or selling derived work. The provider's code licence does not grant blanket rights to its underlying terrain data. Online tiles are published for interactive terrain visualisation; no availability guarantee or blanket manufacturing/commercial-use permission is assumed.

### Request path

Rectangle → local Express API → Python Mapterhorn provider/cache → Terrarium decode → local metric elevation grid → **the same relief/base/tiling/mesh validation/STL path** used by GeoTIFF. `worker/mapterhorn.py` handles online fetching, `worker/providers.py` retains synthetic/GeoTIFF access, and `worker/grid.py` defines the common grid. No OpenTopography or other elevation provider is added. Do not treat basemap tiles as elevation.
