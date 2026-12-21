import type { Pair, Ring } from 'polygon-clipping';

export type BotanicalKind = 'deciduous' | 'conifer' | 'shrub' | 'grass' | 'reed';
type Tone = 0 | 1 | 2 | 3 | 4;
export type BotanicalPart = { ring: Ring; tone: Tone; detailMm?: number };
export type BotanicalSymbol = { name: string; parts: BotanicalPart[] };

const point = (radius: number, angle: number): Pair => [radius * Math.cos(angle), radius * Math.sin(angle)];

function close(points: Pair[]): Ring {
  return [...points, points[0]];
}

// Sample a softly rounded outline through measured canopy radii.
function crown(radii: number[], smoothing: number, width = 1, height = 1): Ring {
  const anchors = radii.map((radius, i) => point(radius, i * 2 * Math.PI / radii.length));
  const rounded = anchors.flatMap((b, i) => {
    const a = anchors[(i + anchors.length - 1) % anchors.length];
    const c = anchors[(i + 1) % anchors.length];
    return [0, .25, .5, .75, 1].map(t => {
      const before = (1 - t) ** 2 * smoothing;
      const after = t ** 2 * smoothing;
      return [
        (a[0] * before + b[0] * (1 - before - after) + c[0] * after) * width,
        (a[1] * before + b[1] * (1 - before - after) + c[1] * after) * height
      ] satisfies Pair;
    });
  });
  return close(rounded);
}

function foliage(name: string, radial: number[], smoothing: number, aspect: number, tuftAngle: number): BotanicalSymbol {
  const shell = crown(radial, smoothing, 1, aspect);
  const tuft = (scale: number, angle: number, distance: number): Ring => {
    const [x, y] = point(distance, angle);
    return crown(radial.slice(3).concat(radial.slice(0, 3)), .31).map(([a, b]) =>
      [x + a * scale, y + b * scale * aspect]);
  };
  return { name, parts: [
    { ring: shell, tone: 0 },
    { ring: shell.map(([x, y]) => [x * .91 - .012, y * .91 - .015]), tone: 1, detailMm: 1 },
    { ring: tuft(.49, tuftAngle, .15), tone: 2, detailMm: 1.1 },
    { ring: tuft(.32, tuftAngle + 1.42, .19), tone: 3, detailMm: 1.7 },
    { ring: tuft(.23, tuftAngle + 3.46, .22), tone: 2, detailMm: 2.2 }
  ] };
}

function sprays(name: string, angles: number[], lengths: number[], reed = false): BotanicalSymbol {
  return { name, parts: angles.flatMap((angle, index): BotanicalPart[] => {
    const length = lengths[index], bend = (index % 2 ? -1 : 1) * .22;
    const turn = ([x, y]: Pair): Pair => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
    const blade: BotanicalPart = { ring: close([
      [-.035, -.09], [.06, length * .27], [bend * .55, length * .72], [bend, length],
      [bend * .22, length * .72], [-.09, length * .3]
    ].map(p => turn(p as Pair))), tone: index % 2 ? 2 : 4, detailMm: index === 0 ? 0 : .85 };
    if (!reed || index % 2) return [blade];
    return [blade, { ring: close([
      [bend - .065, length - .10], [bend + .015, length - .11], [bend + .07, length + .04],
      [bend + .035, length + .09], [bend - .04, length + .06]
    ].map(p => turn(p as Pair))), tone: 1, detailMm: 1.15 }];
  }) };
}

export const botanicalSymbols: Record<BotanicalKind, BotanicalSymbol[]> = {
  deciduous: [
    foliage('Broad oak', [.49,.34,.49,.42,.32,.49,.38,.47,.33], .30, .91, 2.8),
    foliage('Lobed oak', [.37,.49,.31,.49,.38,.46,.32,.49,.43,.30], .24, .92, 3.4),
    foliage('Spreading beech', [.48,.44,.41,.46,.38,.48,.46,.42], .39, .82, 4.0),
    foliage('Copper beech', [.43,.49,.47,.39,.47,.44,.49,.4,.45], .44, .96, 4.6),
    foliage('Silver birch', [.42,.31,.43,.49,.32,.4,.49,.35], .23, .91, 2.1),
    foliage('River birch', [.49,.28,.43,.48,.34,.46,.41,.31,.46], .28, .87, 3.8),
    foliage('Field maple', [.49,.31,.45,.3,.49,.35,.47,.33,.44,.32], .24, .95, 4.3),
    foliage('Round maple', [.43,.48,.42,.49,.40,.46,.41,.49,.44], .37, .94, 5.0),
    foliage('Small-leaved lime', [.44,.45,.49,.42,.33,.47,.49,.45], .34, .98, 5.7),
    foliage('Spreading elm', [.49,.42,.37,.39,.48,.46,.41,.48,.36], .32, .77, 2.5),
    foliage('Willow', [.45,.36,.43,.48,.40,.36,.49,.43,.48,.37,.44], .31, .89, 3.1),
    foliage('Ash', [.48,.30,.49,.37,.45,.29,.42,.47,.32,.44,.36], .26, .90, 4.8)
  ],
  conifer: [
    foliage('Spruce', [.49,.23,.45,.28,.49,.25,.46,.28,.49,.22], .12, .97, 4.6),
    foliage('Silver fir', [.46,.25,.49,.22,.46,.26,.48,.24,.47,.26,.49,.24], .09, .95, 3.8),
    foliage('Scots pine', [.48,.34,.46,.29,.42,.49,.35,.45,.36], .21, .88, 4.1),
    foliage('Larch', [.49,.29,.46,.27,.44,.28,.49,.24,.43,.3,.49,.27,.45,.26], .14, .97, 5.2),
    foliage('Cedar', [.49,.33,.45,.22,.44,.48,.28,.49,.34,.43], .16, .87, 2.9),
    foliage('Hemlock', [.44,.31,.48,.22,.46,.28,.38,.49,.24,.42,.29], .12, .92, 3.2)
  ],
  shrub: [
    foliage('Hawthorn', [.49,.34,.42,.47,.33,.49,.4], .3, .9, 3.5),
    foliage('Juniper', [.49,.26,.46,.31,.45,.47,.32,.43], .18, .85, 4.2),
    foliage('Box', [.45,.47,.42,.49,.45,.47,.42], .36, .95, 4.8),
    foliage('Heather', [.49,.29,.41,.35,.47,.37,.48,.31,.43], .25, .8, 2.8),
    foliage('Bramble', [.46,.34,.49,.27,.45,.34,.47,.32], .22, .9, 3.8),
    foliage('Myrtle', [.49,.43,.36,.45,.49,.39,.46], .34, .85, 5)
  ],
  grass: [
    sprays('Fescue', [0,.92,2.4,4.4,5.1], [.44,.31,.35,.3,.37]),
    sprays('Bent', [0,1.12,2.8,4.1], [.39,.45,.35,.29]),
    sprays('Tufted hair-grass', [.2,1.1,1.9,3.1,4.8], [.43,.34,.4,.3,.36]),
    sprays('Bluegrass', [.3,2,3.8], [.37,.45,.34]),
    sprays('Timothy', [.4,1.7,3.3,4.6], [.44,.34,.36,.4]),
    sprays('Sweet vernal', [.15,2.5,4.1,5.4], [.42,.31,.29,.4]),
    sprays('Oat grass', [0,1.2,3,4.6,5.6], [.44,.35,.41,.3,.32]),
    sprays('Sedge', [.15,2.1,3.9], [.33,.44,.43])
  ],
  reed: [
    sprays('Common reed', [0,1.45,3.6,5.2], [.42,.4,.37,.34], true),
    sprays('Cattail', [.3,2.1,4.0], [.43,.36,.4], true),
    sprays('Bulrush', [.1,1.7,3.5,4.5], [.39,.31,.43,.33], true),
    sprays('Reed canary grass', [0,1.4,2.75,4.1,5.25], [.4,.34,.42,.28,.36], true)
  ]
};
