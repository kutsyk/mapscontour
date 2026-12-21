# MapsContour

Turn a favourite place into a 3D terrain model, a laser-cut map or a botanical print. If you already have a laser SVG, you can preview it as a layered wooden map and export product images.

MapsContour runs on your computer. Each tool has an offline starting point once you've [installed the app](#install-and-start).

| I want to… | Open | What I can save |
| --- | --- | --- |
| Make a 3D model of a landscape | [Terrain STL](#terrain-stl) | One STL file or a set of tiles |
| Prepare artwork for cutting or engraving | [Laser map SVG](#laser-map-svg) | Map SVG, available layer files and an optional print overlay |
| See how a wooden map will look | [Wooden Map 3D Studio](#wooden-map-3d-studio) | GLB or glTF model, PNG or WebP images and project settings |

**Labs** is a separate space for tools still in development. Open it from the top toolbar to try [Map Designer](#map-designer) or [Vegetation Studio](#vegetation-studio). Choose **Workshop** to return to your previous tool.

## Install and start

You'll need [Node.js](https://nodejs.org/) 22.12+ or 20.19+, [Python](https://www.python.org/downloads/) 3.9+ (3.11 or 3.12 recommended) and a browser with WebGL enabled.

Download and unzip the project or clone it. Open a terminal in the folder containing `package.json`.

**First-time setup on macOS or Linux**

```sh
npm install
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

<details>
<summary>First-time setup on Windows (PowerShell)</summary>

```powershell
npm install
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

In each new PowerShell session, run this from the project folder before starting the app.

```powershell
$env:MAPSCONTOUR_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
```

</details>

**Start the app** from the project folder each time you want to use it.

```sh
npm start
```

Open [MapsContour in your browser](http://127.0.0.1:5173). Leave the terminal open while you work. Press **Ctrl+C** in the terminal to stop.

## Try your first map offline

1. Open **Wooden Map 3D Studio** in the top toolbar.
2. Drag [the sample SVG](tests/fixtures/wood.svg) from the project's `tests/fixtures` folder into the workspace, or choose **Upload SVG**.
3. Keep the default colours. Choose **Check layers**, then **Generate 3D**.
4. Drag to rotate the model. Try **Explode** to see how the sheets fit together, then **Assemble** and **Front** to compose a PNG.

Use the sun or moon button to switch themes. MapsContour remembers your choice. Focus a tool and use the arrow keys to switch tools, or Home and End to jump to the first and last.

## Choose a place

**Terrain STL** and **Laser map SVG** share a map selection. Drag the centre to move it or the corners to resize it. You can also choose **Draw a new rectangle** and click two opposite corners.

- For a place name, turn on **Online map & place search**.
- For coordinates, enter **latitude, longitude**. This works offline.
- For exact bounds, enter **west, south, east, north** in decimal degrees.

The rectangle stays north-up. Keep it within ±80° latitude and on one side of the international date line.

To start with a standard print sheet, choose **A1**, **A2**, **A3** or **A4**, select portrait or landscape, then click **Set sheet area**. The app centres the sheet on the current map location. Terrain STL uses the sheet shape at the model width you choose. Laser map SVG fits its configured output width to the area. You can still drag the rectangle to adjust it.

## Terrain STL

1. In **Area**, keep the sample mountain for practice or choose **Mapterhorn** for online elevation. The sample is synthetic and covers only the demo area.
2. Choose **Continue to size**. Set the width, base thickness and relief. A relief of 2× doubles the height of landscape features without changing the footprint. Use **Fit my bed** to split a large model into tiles.
3. Choose **Review & make**, generate the STL and download the files with `settings-credits.json`.

**Using your own elevation data?** Choose **Import your own GeoTIFF** and enter its credits. Use a north-up, georeferenced `.tif` or `.tiff` up to 2 GiB with one elevation band in metres. Keep the selection inside the file's coverage and clear of missing data.

**Before making the model**, import STL coordinates as millimetres, even if you worked in inches. Check final thickness in the settings file. The preview is approximate. Tiling adds no connectors, overlap or machining allowance.

## Laser map SVG

1. Frame your area and choose **Continue to layers**. No elevation data is needed.
2. Set the width and margin. Choose features such as roads, buildings, water and parks, then assign colours, line widths and cutting, scoring or engraving operations.
3. Choose **Review & export**. Use **Try a synthetic demo (offline)** for practice or **Generate map SVG** for your selected source. Inspect the preview and download the full SVG files and credits.

For large areas or offline work, use **Layers → Map data source → Large maps: import a local OSM extract**. Supported files include `.osm.pbf`, `.osm`, Overpass JSON with geometry and OSM GeoJSON.

**For a matching botanical print**, enable **Generate vegetation print SVG**. Download `vegetation-print.svg` and the laser files from the same export. Keep their original size and position, then verify alignment on a test piece.

**Before cutting**, check scale, overlapping lines, unsupported islands, small details, cut width and machine settings in your laser editor. Roads export as centre lines. Raised wooden roads need closed outlines. Terrain and laser files use different projections and may not align exactly.

## Map Designer

Open **Labs → Map Designer** to build a laser map and see it in wood. If you've already generated a map in Laser map SVG, choose **Open in Map Designer · Labs** on its export screen.

1. Choose **Edit area** and frame your design. The selection, source, dimensions and laser layers are shared with Laser map SVG.
2. Select your layers and operations. **Apply plywood preset** sets water to cut, buildings and parks to engrave, and roads to score. It also adds the outer cut boundary.
3. Choose **Generate map & preview** for your selected source or **Preview offline sample** to practise. Switch between **Laser SVG**, **Check sheets** and **3D preview**.
4. Choose whether to remove closed cut shapes from the land or retain them on top. Adjust sheet thickness, colours and finishes. Use **Explode** to check how the sheets fit together.
5. Choose **Download laser files** for artwork and credits. The optional frame uses the clear margin and has a separate **Download frame.svg** button. Export a model or image from the 3D view.

Changes to existing layers can show a local draft. Generate again before downloading. Changing the area, dimensions or source, or adding a new layer, requires fresh map data.

The model shows your assembly choices. Separate retained pieces in your laser editor before cutting. Open cuts stay out of the model, scored roads remain lines and the botanical print downloads separately. For custom artwork, use [Wooden Map 3D Studio](#wooden-map-3d-studio).

## Vegetation Studio

Open **Labs → Vegetation Studio** in the top toolbar. Vegetation Studio is in development. You can try botanical patterns and export transparent SVG or PNG files.

Choose **Test shape** to experiment offline. For real parks, frame an area on the map first, then choose **Labs → Vegetation Studio → Load Parks / grass**. The design uses the width and border from Laser map SVG.

Select areas, enable template generation, choose a pattern and click **Generate**. PNG export supports 150, 300 and 600 DPI. The birch background and selection outlines stay in the preview.

## Wooden Map 3D Studio

Drop one SVG anywhere in the workspace. Convert text to paths and use solid colours for the most predictable results.

1. **Map colours** — Select a swatch to inspect its paths. Assign each colour to a component and operation. **Remove** cuts a hole, while **Retain** keeps the enclosed piece. Check ignored colours.
2. **Check layers** — Inspect the base, land, frame and roads. The default stack is three 3 mm sheets. The frame and roads share the top level. Open cuts stay excluded unless you approve a repair.
3. **Generate 3D** — Choose a natural or black frame, adjust finishes and position the camera. Model downloads include the visible parts at their current spacing. Image downloads use the current view.

**Save before replacing the SVG or refreshing.** Choose **Save JSON** and keep the original SVG. To resume, upload that SVG and choose **Load JSON**. Dropping another valid SVG starts a new design. Use **Save preset** to reuse colour assignments across designs.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| The app won't start | Check that you're in the project folder and ports 5173 and 4311 are free. |
| The map has no streets | Enable **Online map & place search**. Elevation and laser features have separate source controls. |
| Online data fails to load | Try a smaller area. Mapterhorn allows 200 km per side. Public Overpass requests are limited to 400 km² and 40 km per side. |
| A preview or download is out of date | Generate again after changing the selection, size or layers. |
| A wooden map is slow to render | Choose **Fast preview** while editing and **High quality** for the final image. |

## Files, privacy and credits

Terrain exports stay in `data/jobs/` and laser exports in `data/laser/`. Imports and caches also use local disk space. Files can remain after cancellation or restart. Browser downloads go to your usual download location.

Imported artwork and elevation files stay on your computer. Online features send map views to OpenStreetMap, place searches to Nominatim, elevation tile requests to Mapterhorn, or selected bounds and feature filters to Overpass.

Keep the credits with your exports. Before sharing or selling a design, review [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) and [Mapterhorn's source licences](https://mapterhorn.com/attribution/) as applicable.

---

[Development and testing guide](docs/DEVELOPMENT.md)
