import { VOLUME_STEPS } from '../player/AudioProvider';

/**
 * Volume: speaker (mute), "−", ten bars, "+" and the percentage, with a "VOLUME" label,
 * so nobody mistakes it for something else.
 */
export function VolumeBars({
  value,
  muted,
  onChange,
  onToggleMute,
}: {
  value: number;
  muted: boolean;
  onChange: (v: number) => void;
  onToggleMute: () => void;
}) {
  const shown = muted ? 0 : value;
  const percent = shown * (100 / VOLUME_STEPS);
  return (
    <fieldset className="vol">
      <legend className="vol-rotulo px">
        VOLUME <span className="sr">{percent}%</span>
      </legend>
      <div className="vol-linha">
        <button
          type="button"
          className="vol-btn vol-som"
          aria-label={muted ? 'Ligar o som' : 'Silenciar'}
          aria-pressed={muted}
          title={muted ? 'Ligar o som' : 'Silenciar'}
          onClick={onToggleMute}
        >
          <SpeakerIcon muted={muted || value === 0} />
        </button>
        <button
          type="button"
          className="vol-btn px"
          aria-label="Diminuir o volume"
          title="Diminuir o volume"
          disabled={shown === 0}
          onClick={() => onChange(shown - 1)}
        >
          −
        </button>
        <div className="vol-barras">
          {Array.from({ length: VOLUME_STEPS }, (_, i) => i + 1).map((level) => (
            <button
              key={level}
              type="button"
              className={level <= shown ? 'on' : ''}
              style={{ height: 6 + level * 2 }}
              aria-label={`Volume ${level * (100 / VOLUME_STEPS)}%`}
              title={`${level * (100 / VOLUME_STEPS)}%`}
              onClick={() => onChange(level === shown ? level - 1 : level)}
            />
          ))}
        </div>
        <button
          type="button"
          className="vol-btn px"
          aria-label="Aumentar o volume"
          title="Aumentar o volume"
          disabled={shown === VOLUME_STEPS}
          onClick={() => onChange(shown + 1)}
        >
          +
        </button>
        <span className="vol-pct px" aria-hidden="true">
          {percent}%
        </span>
      </div>
    </fieldset>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
      {muted ? (
        <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="2" />
      ) : (
        <path d="M11 5v6M13 3v10" stroke="currentColor" strokeWidth="2" />
      )}
    </svg>
  );
}
