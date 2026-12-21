"""Template data in physical millimetres. Density is symbols per square millimetre."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Template:
    motifs: tuple[str, ...]
    distribution: str
    density: float
    size: tuple[float, float]
    clustering: float
    background: str | None
    palette: tuple[str, str, str]
    boundary: str = 'clip'
    detail: int = 3


FRESH = ('#59734a', '#798c56', '#b2b980')
DEEP = ('#344e3b', '#577452', '#859a61')
LIGHT = ('#85925e', '#9da875', '#bac18f')
WET = ('#596f60', '#779083', '#9da995')
GARDEN = ('#646e49', '#86976b', '#afb082')

TEMPLATES = {
    'smallPark': Template(('deciduous', 'deciduous', 'grass'), 'even', .075, (1.8, 3.8), .25, None, FRESH, 'inside'),
    'largePark': Template(('deciduous', 'deciduous', 'grass'), 'clusters', .105, (2.1, 4.7), .67, None, FRESH),
    'forest': Template(('deciduous', 'conifer'), 'dense', .29, (3.0, 5.7), .35, '#687f57', DEEP),
    'woodland': Template(('deciduous', 'conifer', 'deciduous'), 'clusters', .079, (2.8, 4.7), .44, None, FRESH),
    'meadow': Template(('grass',), 'noise', .16, (.95, 2.3), .45, None, LIGHT, detail=2),
    'garden': Template(('shrub', 'deciduous', 'grass', 'shrub'), 'rows', .14, (1.5, 3.1), .3, None, GARDEN, 'inside'),
    'orchard': Template(('deciduous',), 'rows', .0625, (2.6, 2.6), 0, None, FRESH, 'inside'),
    'wetland': Template(('reed', 'reed', 'grass'), 'clusters', .15, (1.4, 3), .75, None, WET),
    'shrubland': Template(('shrub', 'shrub', 'grass'), 'clusters', .13, (1.4, 3), .68, None, GARDEN),
    'heath': Template(('shrub', 'grass', 'grass'), 'noise', .13, (1.1, 2.2), .6, None, LIGHT),
}
CATEGORY_TEMPLATES = {
    'grass': 'meadow', 'grassland': 'meadow', 'openGrass': 'meadow', 'urbanGreen': 'smallPark',
}
LARGE_PARK_AREA_MM2 = 650


def template_for(category, area):
    if category == 'park':
        return TEMPLATES['largePark' if area >= LARGE_PARK_AREA_MM2 else 'smallPark']
    return TEMPLATES[CATEGORY_TEMPLATES.get(category, category)]
