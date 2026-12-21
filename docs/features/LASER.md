# Laser map SVG implementation

## Geometry and manufacturing

Available layers include major roads, minor roads, buildings, water areas, optional river/stream/canal centerlines, parks/grass, airport infrastructure and railways. SVGs have physical `mm` dimensions and viewBox coordinates in millimetres. Engrave fills closed areas; open features remain centerlines. Named groups, colors and `data-operation` metadata describe intent; configure power/speed and operation interpretation in your laser editor. There is no automatic G-code or machine control.

Geometry is clipped to the actual rectangle, not just hidden by an SVG clipPath. Fragmented/reversed relation members are joined before polygon assembly; inner holes are preserved. Incomplete areas/relations are skipped with counts. Relation-member duplicates and exact/reversed duplicate line paths for the same operation are suppressed. Partial overlapping lines and self-supporting cutout geometry still need manufacturing review.

**Limits:** roads are centerlines, not buffered connected road cutouts. There is no kerf compensation, island/bridge analysis, tab generation, minimum feature-size validation or laser sheet tiling yet. The laser exporter uses uniformly scaled Web Mercator to preserve drawing proportions; ground scale is approximate for these small areas. It is not guaranteed to align exactly to the terrain feature's local metric projection. Review the output in your laser editor before fabrication.

## Sources and job lifecycle

The plain synthetic demo uses `src/laser/worker.ts`. Real exports and vegetation-enabled demos run through `server/laser-jobs.mjs` and `worker/laser_large.py`. The [vegetation workflow](VEGETATION.md) also uses `server/laser.mjs` for Studio feature requests.

In **Layers → Map data source**, choose how to obtain the features.

- **Online Overpass** sends the selected rectangle and layer filters to the configured endpoint when you generate. The default public endpoint limits selections here to 400 km² and 40 km per side. Reduce the selection or use an extract if the service is busy.
- **Large maps: import a local OSM extract** accepts regional `.osm.pbf`, `.osm`, Overpass JSON with geometry and OSM GeoJSON. Import once, select the indexed source and keep the rectangle within its coverage. Allow disk space for the original file, SQLite index and exports. Generation reads the index locally.
- For a dedicated Overpass service, set `MAPSCONTOUR_OVERPASS_URL` before launch. This controls laser jobs. Vegetation Studio uses the separate public Overpass route.

Local extracts and spatial indexes live in `data/laser-sources/`. The server streams laser job responses to disk. Query results are cached for 24 hours under `data/cache/laser/`, keyed by exact query/bounds/layers, independently of output dimensions and colors. Exports are saved in `data/laser/<id>/`; downloads remain available from disk after restart. Settings are stored independently in browser localStorage. Changed area/style/size marks existing previews and downloads stale until regenerated. Cancellation aborts fetching or terminates SVG worker processing. A local save already in progress may finish even if the browser request is cancelled.

Credits include OSM attribution, ODbL link, requested bounds, physical dimensions, layer/operation settings, available OSM base timestamp, fetch time, counts and geometry warnings. Attribution is embedded in SVG metadata/description and saved as a sidecar; provide the appropriate visible credit on distributed products as required by [OSM attribution guidance](https://www.openstreetmap.org/copyright). The synthetic demo is clearly labeled and is not attributed to OSM.

## Basemap and search

The shared map controls in `src/main.tsx` request tiles and search results independently of Overpass and terrain providers.

- [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/): global community mapping with variable coverage, attribution required, best-effort public tiles, no bulk or offline prefetch. This app requests tiles only for interactive viewing and displays attribution.
- [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/): global OSM place search with variable completeness, maximum one request per second, no autocomplete, identify requests by browser Referer, no guaranteed availability. Search is explicit and throttled; coordinates always work offline.
- [OpenStreetMap copyright and ODbL](https://www.openstreetmap.org/copyright).

## Map Designer in Labs

Map Designer uses the workshop's laser controller and rectangle. The current laser job supplies its in-memory SVG for the plain synthetic sample. For disk-backed jobs, fetch the full `map.svg` attachment by job ID. Never use `preview.svg` for reconstruction. The [wooden map pipeline](WOODEN_MAP.md) applies its 64 MiB input budget and checks the physical dimensions against the job within 0.001 mm.

The SVG reader groups generated paths by laser layer ID. Multiple layers can share a paint colour. Scores use line textures, engraved areas use filled textures and open engravings use lines. Each closed cut layer either subtracts from land or contributes retained top pieces. These choices do not rewrite the laser job. The model uses the same stock rectangle even without a laser perimeter. The optional separate frame template uses that rectangle and a window inset by the clear margin. Both use the map's millimetre coordinate system.

The job snapshot permits a draft only within the same bounds, source, width, margin and original set of available layers. Drafts reclassify saved geometry locally and disable downloads. Regenerate to apply query filters and operation-dependent duplicate removal. Switching to SVG or leaving the designer aborts pending preview requests and terminates the geometry worker. The parsed drawing and model are cached for the current job. Finish and thickness edits update the Three.js assembly without requesting map data.
