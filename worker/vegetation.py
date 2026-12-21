"""Deterministic vegetation placement and exact clipping in manufacturing coordinates."""

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path

from shapely import prepare
from shapely.affinity import affine_transform, rotate
from shapely.geometry import MultiPolygon, Point, Polygon

from botanical_symbols import SYMBOLS
from vegetation_templates import FRESH, template_for


TAGS = json.loads((Path(__file__).resolve().parents[1] / 'shared/vegetation-tags.json').read_text())
DISTRIBUTIONS = ('template', 'uniform', 'even', 'clusters', 'dense', 'rows', 'noise')
STYLES = ('organic', 'silhouette', 'outline', 'stippled', 'monochrome')
BOUNDARIES = ('template', 'clip', 'inside', 'margin')
MAX_SYMBOLS_PER_FEATURE = 6000
MAX_GRID_CANDIDATES = 48000


@dataclass(frozen=True)
class Options:
    seed: int
    style: str
    distribution: str
    boundary: str
    margin: float
    density: float
    spacing: float
    rotation: float
    forest: str
    tint: bool

    @classmethod
    def from_settings(cls, settings):
        data = settings.get('vegetation', {})
        if not isinstance(data, dict):
            raise ValueError('Invalid vegetation settings')

        def choice(key, values):
            value = data.get(key, values[0])
            if value not in values:
                raise ValueError(f'Invalid vegetation {key}')
            return value

        def quantity(key, default, low, high):
            value = data.get(key, default)
            if type(value) not in (int, float) or not low <= value <= high:
                raise ValueError(f'Invalid vegetation {key}: use {low} to {high}')
            return value

        seed = quantity('seed', 1, 0, 2147483647)
        if int(seed) != seed:
            raise ValueError('Vegetation seed must be an integer')
        return cls(int(seed), choice('style', STYLES), choice('distribution', DISTRIBUTIONS),
                   choice('boundary', BOUNDARIES), quantity('margin', .6, 0, 20),
                   quantity('density', 1, .25, 3), quantity('spacing', 4, 1, 30),
                   quantity('rotation', 0, -180, 180),
                   choice('forest', ('mixed', 'deciduous', 'coniferous')), data.get('tint') is True)


def category(tags):
    # A land cover takes precedence over the leisure use when both describe the same geometry.
    for key in ('natural', 'landuse', 'leisure'):
        result = TAGS[key].get(tags.get(key))
        if result:
            return result
    return None


def polygons(geometry):
    if isinstance(geometry, Polygon) and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, 'geoms'):
        for part in geometry.geoms:
            yield from polygons(part)


def polygonal(geometry):
    parts = list(polygons(geometry))
    if len(parts) == 1:
        return parts[0]
    return MultiPolygon(parts)


def positions(area, mode, spacing, target, rng, rotation, clustering):
    left, top, right, bottom = area.bounds
    if mode == 'uniform':
        for _ in range(min(MAX_GRID_CANDIDATES, target * 24)):
            yield Point(rng.uniform(left, right), rng.uniform(top, bottom))
        return

    radians = math.radians(rotation if mode == 'rows' else 0)
    c, s = math.cos(radians), math.sin(radians)
    extent = rotate(area, -math.degrees(radians), origin=(0, 0))
    left, top, right, bottom = extent.bounds
    columns = range(math.floor(left / spacing), math.ceil(right / spacing) + 1)
    rows = range(math.floor(top / spacing), math.ceil(bottom / spacing) + 1)
    budget = MAX_SYMBOLS_PER_FEATURE if mode == 'rows' else MAX_GRID_CANDIDATES
    stride = max(1, math.ceil(math.sqrt(len(columns) * len(rows) / budget)))
    while len(columns[::stride]) * len(rows[::stride]) > budget:
        stride += 1
    phase = rng.uniform(0, math.tau)
    jitter = {'rows': 0, 'even': .23, 'clusters': .45, 'dense': .48, 'noise': .38}[mode]
    for row in rows[::stride]:
        for column in columns[::stride]:
            x = (column + rng.uniform(-jitter, jitter)) * spacing
            y = (row + rng.uniform(-jitter, jitter)) * spacing
            if mode in ('clusters', 'noise'):
                wave = (math.sin(x / (spacing * 2.3) + phase) * math.cos(y / (spacing * 2.8) - phase)
                        + .45 * math.sin((x + y) / (spacing * 1.7) - phase)) / 1.45
                threshold = .66 + clustering * wave
                if mode == 'clusters' and wave < -.34 and rng.random() < clustering:
                    continue
                if rng.random() > threshold:
                    continue
            yield Point(x*c-y*s, x*s+y*c)


def symbol_shapes(symbol, style, palette, detail):
    outline = symbol.silhouette
    dark, mid, light = palette
    if style == 'monochrome':
        yield outline, '#28382a'
    elif style == 'silhouette':
        yield outline, dark
    elif style == 'outline':
        yield outline.difference(outline.buffer(-.043)), dark
        for foliage in symbol.foliage[:detail]:
            yield foliage.difference(foliage.buffer(-.025)), mid
    elif style == 'stippled':
        left, top, right, bottom = outline.bounds
        for row in range(8):
            for col in range(8):
                x = left + (right-left)*(col+.35+row%2*.3)/8
                y = top + (bottom-top)*(row+.5)/8
                dot = Point(x, y).buffer(.017 if (row+col)%3 else .023, quad_segs=2)
                if outline.covers(dot):
                    yield dot, dark if (row+col)%3 else mid
    else:
        yield outline, dark
        for index, foliage in enumerate(symbol.foliage[:detail+2]):
            yield foliage, mid if index % 3 else light


def stamp(point, family, size, angle, rng, options, region, mode, palette, detail):
    symbol = rng.choice(SYMBOLS[family])
    c, s = size*math.cos(angle), size*math.sin(angle)
    matrix = (c, -s, s, c, point.x, point.y)
    outline = affine_transform(symbol.silhouette, matrix)
    if mode != 'clip' and not region.covers(outline):
        return
    fully_inside = region.covers(outline)
    for geom, color in symbol_shapes(symbol, options.style, palette, detail):
        shape = affine_transform(geom, matrix)
        shape = polygonal(shape if fully_inside else shape.intersection(region))
        if not shape.is_empty:
            yield shape, color


def artwork(geom, kind, tags, identity, options, frame):
    rng = random.Random(f'{options.seed}:{identity}')
    forest = options.forest
    if forest == 'mixed':
        forest = {'needleleaved': 'coniferous', 'broadleaved': 'deciduous'}.get(tags.get('leaf_type'), 'mixed')
    if kind in ('tree', 'treeRow'):
        family = 'conifer' if forest == 'coniferous' else 'deciduous'
        region = frame.buffer(-options.margin) if options.boundary == 'margin' else frame
        if region.is_empty:
            return
        prepare(region)
        lines = geom.geoms if hasattr(geom, 'geoms') else (geom,)
        for line in lines:
            if kind == 'tree':
                points = (line,)
            elif line.geom_type == 'LineString' and line.length:
                count = max(1, min(MAX_SYMBOLS_PER_FEATURE, math.ceil(line.length / options.spacing)))
                points = (line.interpolate(line.length * (i+.5) / count) for i in range(count))
            else:
                continue
            for point in points:
                if region.covers(point):
                    mode = 'clip' if options.boundary in ('template', 'clip') else 'inside'
                    yield from stamp(point, family, 3, rng.uniform(0, math.tau), rng, options, region, mode, FRESH, 3)
        return

    template = template_for(kind, geom.area)
    mode = template.boundary if options.boundary == 'template' else options.boundary
    region = geom.buffer(-options.margin) if mode == 'margin' else geom
    family_choices = template.motifs
    if kind in ('woodland', 'forest') and forest != 'mixed':
        family_choices = ('conifer' if forest == 'coniferous' else 'deciduous',)
    distribution = template.distribution if options.distribution == 'template' else options.distribution

    for area in polygons(region):
        prepare(area)
        background = template.background
        if options.tint and kind in ('meadow', 'grass', 'grassland', 'openGrass'):
            background = '#e8e9ce'
        if background:
            yield area, '#28382a' if options.style == 'monochrome' else background
        density = template.density * options.density
        target = max(1, min(MAX_SYMBOLS_PER_FEATURE, round(area.area * density)))
        spacing = options.spacing if distribution == 'rows' else math.sqrt(area.area / target)
        if distribution in ('clusters', 'noise', 'dense'):
            spacing *= .8
        spacing = max(.35, spacing)
        accepted = 0
        candidates = list(positions(area, distribution, spacing, target, rng, options.rotation, template.clustering))
        if distribution != 'rows':
            rng.shuffle(candidates)
        for point in candidates:
            if not area.covers(point):
                continue
            size = rng.uniform(*template.size)
            if distribution != 'rows' and area.area < template.size[1] ** 2:
                size = min(size, max(.7, math.sqrt(area.area)))
            marks = list(stamp(point, rng.choice(family_choices), size, rng.uniform(0, math.tau),
                               rng, options, area, mode, template.palette, template.detail))
            if marks:
                yield from marks
                accepted += 1
                if distribution != 'rows' and accepted == target:
                    break
        if not accepted and distribution != 'rows':
            point = area.representative_point()
            size = min(template.size[0], max(.7, math.sqrt(area.area)))
            yield from stamp(point, rng.choice(family_choices), size, 0, rng,
                             options, area, mode, template.palette, template.detail)
