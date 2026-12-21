import json
import pathlib
import re
import sys
import tempfile
import unittest
from xml.etree import ElementTree

from shapely.affinity import translate
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import transform

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'worker'))
from botanical_symbols import SYMBOLS
from laser_large import export, feature_geometry, ingest, layout
from vegetation import BOUNDARIES, DISTRIBUTIONS, STYLES, TAGS, Options, artwork, category
from vegetation_templates import template_for


SVG = '{http://www.w3.org/2000/svg}'


def options(**kwargs):
    return Options.from_settings({'vegetation': kwargs})


def svg_area(path):
    result = Polygon()
    for ring in re.findall(r'M([^Z]+)Z', path):
        coords = [tuple(map(float, point.split(','))) for point in ring.split('L')]
        if len(set(coords)) >= 3:
            polygon = Polygon(coords)
            result = result.symmetric_difference(polygon if polygon.is_valid else polygon.buffer(0))
    return result


class VegetationTests(unittest.TestCase):
    def setUp(self):
        shell = [(0, 0), (32, 0), (32, 8), (16, 8), (16, 30), (0, 30)]
        self.area = Polygon(shell, [[(4, 9), (10, 9), (10, 17), (4, 17)]])
        self.frame = box(-10, -10, 80, 80)

    def marks(self, **settings):
        return list(artwork(self.area, 'meadow', {}, 'way-10', options(**settings), self.frame))

    def test_all_classes_templates_and_symbol_variants(self):
        expected = {'deciduous': 12, 'conifer': 6, 'shrub': 6, 'grass': 8, 'reed': 4}
        for family, count in expected.items():
            catalog = SYMBOLS[family]
            self.assertEqual(len({symbol.silhouette.wkb for symbol in catalog}), count)
            self.assertTrue(all(symbol.silhouette.is_valid for symbol in catalog))
        for key, mapping in TAGS.items():
            for value, kind in mapping.items():
                with self.subTest(key=key, value=value):
                    self.assertEqual(category({key: value}), kind)
                    if kind not in ('tree', 'treeRow'):
                        self.assertTrue(list(artwork(box(0, 0, 40, 30), kind, {}, value, options(), self.frame)))
        self.assertNotEqual(template_for('park', 100), template_for('park', 1000))

    def test_deterministic_styles_and_distributions(self):
        def fingerprint(marks):
            return [(geom.wkb, color) for geom, color in marks]
        fingerprints = set()
        for distribution in DISTRIBUTIONS[1:]:
            marks = fingerprint(self.marks(seed=12, distribution=distribution))
            self.assertTrue(marks, distribution)
            self.assertEqual(marks, fingerprint(self.marks(seed=12, distribution=distribution)))
            self.assertNotEqual(marks, fingerprint(self.marks(seed=13, distribution=distribution)))
            fingerprints.add(tuple(marks))
        self.assertEqual(len(fingerprints), len(DISTRIBUTIONS)-1)
        self.assertEqual(len({tuple(fingerprint(self.marks(style=style))) for style in STYLES}), 5)

    def test_boundaries_holes_concavity_and_disjoint_patches(self):
        geometry = MultiPolygon([self.area, translate(box(0, 0, 1.4, 16), 36)])
        for boundary in BOUNDARIES[1:]:
            with self.subTest(boundary=boundary):
                valid = geometry.buffer(-.4) if boundary == 'margin' else geometry
                marks = list(artwork(geometry, 'meadow', {}, 'patch', options(boundary=boundary, margin=.4), self.frame))
                self.assertTrue(marks)
                for patch, _ in marks:
                    self.assertTrue(valid.buffer(1e-8).covers(patch))

    def test_point_and_row_keep_geographical_locations(self):
        tree = Point(11, 21)
        row = LineString([(20, 20), (40, 20)])
        marks = list(artwork(tree, 'tree', {}, 'tree', options(style='silhouette'), self.frame))
        self.assertEqual(len(marks), 1)
        self.assertTrue(marks[0][0].covers(tree))
        marks = list(artwork(row, 'treeRow', {}, 'row', options(style='silhouette', spacing=5), self.frame))
        self.assertEqual(len(marks), 4)
        self.assertTrue(all(mark.intersects(row) for mark, _ in marks))

    def test_relation_retains_nested_island(self):
        def member(ident, role, bbox):
            return dict(type='way', ref=ident, role=role, geometry=[
                dict(lon=x, lat=y) for x, y in box(*bbox).exterior.coords])
        geometry, is_area = feature_geometry(dict(type='relation', tags={'type':'multipolygon'}, members=[
            member(1, 'outer', (0,0,10,10)), member(2, 'inner', (2,2,8,8)),
            member(3, 'outer', (4,4,6,6))]), 'vegetation')
        self.assertTrue(is_area)
        self.assertAlmostEqual(geometry.area, 68)
        self.assertTrue(geometry.covers(Point(5,5)))
        self.assertFalse(geometry.covers(Point(3,3)))

    def test_index_export_clips_overlaps_water_and_preserves_laser_canvas(self):
        def feature(ident, tags, geometry):
            from shapely.geometry import mapping
            return dict(type='Feature', id=ident, properties=tags, geometry=mapping(geometry))
        bounds = [0,0,.01,.01]
        park = box(-.002,.001,.008,.009)
        meadow = box(.003,.003,.006,.007)
        water = box(.001,.004,.002,.006)
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            raw = root / 'map.json'
            raw.write_text(json.dumps({'type':'FeatureCollection','features':[
                feature(1, {'leisure':'park'}, park), feature(2, {'landuse':'meadow'}, meadow),
                feature(3, {'natural':'water'}, water), feature(4, {'natural':'tree'}, Point(.008,.009))]}))
            database = str(root / 'source.sqlite')
            meta = ingest(str(raw), database, {'source':'test'})
            self.assertEqual(meta['counts']['vegetation'], 3)
            settings = dict(width=70, margin=2, vegetation=dict(enabled=True, style='silhouette', boundary='clip'),
                            layers=[dict(id='water', name='Water', enabled=True, operation='cut', color='#0000ff', stroke=.1)])
            for target in ('first', 'second'):
                export(database, root / target, bounds, settings)
            first = root / 'first'
            print_svg = first / 'vegetation-print.svg'
            self.assertEqual(print_svg.read_bytes(), (root/'second'/print_svg.name).read_bytes())
            ink = ElementTree.parse(print_svg).getroot()
            laser = ElementTree.parse(first/'map.svg').getroot()
            preview = ElementTree.parse(first/'preview.svg').getroot()
            self.assertEqual(ink.attrib, laser.attrib)
            self.assertEqual([g.get('id') for g in preview.findall(SVG+'g')], ['vegetation','water'])
            self.assertIsNone(laser.find(f"{SVG}g[@id='vegetation']"))
            height, project = layout(bounds, 70, 2)
            frame = box(2, 2, 68, height-2)
            projected_water = transform(project, water)
            projected_meadow = transform(project, meadow)
            marks = list(ink.iter(SVG+'path'))
            self.assertEqual({p.get('data-category') for p in marks}, {'park','meadow','tree'})
            for path in marks:
                geom = svg_area(path.get('d'))
                self.assertTrue(frame.buffer(.0002).covers(geom))
                self.assertLess(geom.intersection(projected_water.buffer(-.0002)).area, 1e-8)
                if path.get('data-category') == 'park':
                    self.assertLess(geom.intersection(projected_meadow.buffer(-.0002)).area, 1e-8)
