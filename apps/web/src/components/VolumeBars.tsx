export function VolumeBars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="vol">
      <legend className="sr">Volume {value} de 5</legend>
      {[1, 2, 3, 4, 5].map((level) => (
        <button
          key={level}
          type="button"
          className={level <= value ? 'on' : ''}
          style={{ height: 4 + level * 4 }}
          aria-label={`Volume ${level}`}
          aria-pressed={level <= value}
          onClick={() => onChange(level === value ? level - 1 : level)}
        />
      ))}
    </fieldset>
  );
}
