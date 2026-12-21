"""Original overhead botanical motifs in normalized, unitless coordinates."""

import math
import random
from dataclasses import dataclass

from shapely.geometry import Polygon
from shapely.ops import unary_union


@dataclass(frozen=True)
class Symbol:
    silhouette: Polygon
    foliage: tuple


def radial(vertices, radius, rng, lobes, strength, aspect=1):
    phase = rng.uniform(0, math.tau)
    outline = []
    for i in range(vertices):
        angle = math.tau * i / vertices
        length = radius * (1 + strength * math.cos(lobes * angle + phase) + rng.uniform(-.07, .07))
        outline.append((length * math.cos(angle), aspect * length * math.sin(angle)))
    return Polygon(outline)


def canopy(index, family):
    rng = random.Random(f'{family}:{index}')
    conifer = family == 'conifer'
    outline = radial(36, .40, rng, (7 + index % 4) if conifer else (4 + index % 5),
                     .24 if conifer else .15, rng.uniform(.76, 1))
    foliage = []
    for i in range(4 if family == 'shrub' else 7):
        angle = i * math.tau / 7 + rng.uniform(-.16, .16)
        offset = rng.uniform(.12, .23)
        origin = (math.cos(angle) * offset, math.sin(angle) * offset)
        if conifer:
            tip = (.37 * math.cos(angle), .37 * math.sin(angle))
            normal = (-math.sin(angle) * .065, math.cos(angle) * .065)
            shape = Polygon([(0, 0), (origin[0]+normal[0], origin[1]+normal[1]), tip,
                             (origin[0]-normal[0], origin[1]-normal[1])])
        else:
            leaf = radial(13, rng.uniform(.075, .14), rng, 3, .14, .76)
            shape = Polygon([(x+origin[0], y+origin[1]) for x, y in leaf.exterior.coords])
        foliage.append(shape.intersection(outline))
    return Symbol(outline, tuple(foliage))


def blades(index, reed=False):
    rng = random.Random(f'blade:{reed}:{index}')
    leaves = []
    count = 4 + index % (2 if reed else 4)
    phase = rng.uniform(0, math.tau)
    for i in range(count):
        angle = phase + math.tau * i / count + rng.uniform(-.2, .2)
        length = rng.uniform(.23, .47)
        width = rng.uniform(.025, .055)
        curve = rng.uniform(-.12, .12)
        c, s = math.cos(angle), math.sin(angle)
        vertices = [(0, 0), (length*.44, width), (length*.76, curve*.45+width*.6),
                    (length, curve), (length*.71, curve*.42-width*.6), (length*.37, -width*.5)]
        leaves.append(Polygon([(x*c-y*s, x*s+y*c) for x,y in vertices]))
        if reed:
            tip = Polygon([(.79*length,-width), (length,-width*.7), (length*1.04,0),
                           (length,width*.7), (.79*length,width)])
            leaves.append(Polygon([(x*c-(y+curve)*s, x*s+(y+curve)*c) for x,y in tip.exterior.coords]))
    return Symbol(unary_union(leaves), tuple(leaves[::2]))


SYMBOLS = {
    'deciduous': tuple(canopy(i, 'deciduous') for i in range(12)),
    'conifer': tuple(canopy(i, 'conifer') for i in range(6)),
    'shrub': tuple(canopy(i, 'shrub') for i in range(6)),
    'grass': tuple(blades(i) for i in range(8)),
    'reed': tuple(blades(i, reed=True) for i in range(4)),
}
