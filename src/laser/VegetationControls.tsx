import {defaultVegetation, vegetationModes, type VegetationSettings} from './geometry';

const options = {
  style: ['Organic botanical', 'Minimal silhouette', 'Architectural outline', 'Stippled', 'Solid monochrome'],
  distribution: ['By vegetation type', 'Uniform random', 'Even natural spacing', 'Organic clusters', 'Dense overlapping canopy', 'Regular rows', 'Noise-based'],
  boundary: ['By vegetation type', 'Clip at boundary', 'Keep symbols inside', 'Inward margin'],
  forest: ['Mixed / use OSM leaf type', 'Deciduous', 'Coniferous'],
};

export function VegetationControls({value = defaultVegetation, onChange}: {
  value?: VegetationSettings;
  onChange: (settings: VegetationSettings) => void;
}) {
  const change = <Key extends keyof VegetationSettings>(key: Key, next: VegetationSettings[Key]) =>
    onChange({...value, [key]: next});
  const select = <Key extends keyof typeof vegetationModes>(key: Key, label: string) =>
    <label>{label}<select value={value[key]} onChange={event => change(key, event.target.value as VegetationSettings[Key])}>
      {vegetationModes[key].map((mode, index) => <option key={mode} value={mode}>{options[key][index]}</option>)}
    </select></label>;
  const number = (key: 'seed' | 'density' | 'margin' | 'spacing' | 'rotation', label: string,
    min: number, max: number, step: number) => <label>{label}
    <input type="number" min={min} max={max} step={step} value={value[key]} onChange={event => {
      const next = event.target.valueAsNumber;
      if (next >= min && next <= max && (key !== 'seed' || Number.isInteger(next))) change(key, next);
    }}/>
  </label>;

  return <section>
    <h3>Botanical inkjet layer</h3>
    <label className="check"><input type="checkbox" checked={value.enabled}
      onChange={event => change('enabled', event.target.checked)}/> Generate vegetation print SVG</label>
    {value.enabled && <>
      <p>The print SVG uses the same dimensions and origin as the laser layers.</p>
      <div className="two">{select('style', 'Illustration style')}{select('forest', 'Forest canopy')}</div>
      <details>
        <summary>Distribution and boundaries</summary>
        <div className="two">{select('distribution', 'Distribution')}{select('boundary', 'Boundary handling')}</div>
        <div className="two">{number('seed', 'Seed', 0, 2147483647, 1)}{number('density', 'Density multiplier', .25, 3, .05)}</div>
        <div className="two">{number('spacing', 'Row spacing (mm)', 1, 30, .1)}{number('rotation', 'Row rotation (°)', -180, 180, 1)}</div>
        {value.boundary === 'margin' && number('margin', 'Inward margin (mm)', 0, 20, .1)}
        <label className="check"><input type="checkbox" checked={value.tint}
          onChange={event => change('tint', event.target.checked)}/> Light background tint for grass and meadow</label>
      </details>
    </>}
  </section>;
}
