import { VOLUME_STEPS } from '../player/AudioProvider';

const percent = (level: number) => Math.round((level / VOLUME_STEPS) * 100);

/** Volume: five bars (the middle one by default). Hovering a bar shows its percentage. */
export function VolumeBars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="vol">
      <legend className="sr">Volume {percent(value)}%</legend>
      {Array.from({ length: VOLUME_STEPS }, (_, i) => i + 1).map((level) => (
        <button
          key={level}
          type="button"
          className={level <= value ? 'on' : ''}
          style={{ height: 4 + level * 4 }}
          aria-label={`Volume ${percent(level)}%`}
          title={`Volume ${percent(level)}%`}
          aria-pressed={level <= value}
          onClick={() => onChange(level === value ? level - 1 : level)}
        />
      ))}
    </fieldset>
  );
}
