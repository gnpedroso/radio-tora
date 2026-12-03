import { useRef } from 'react';
import { VOLUME_STEPS } from '../player/AudioProvider';

const percent = (level: number) => Math.round((level / VOLUME_STEPS) * 100);

let volumeSupport: boolean | undefined;
/**
 * iPhone/iPad Safari ignores volume set by a page (only the hardware buttons change it).
 * Feature test instead of reading the user agent: the value simply does not stick there.
 */
function canSetVolume(): boolean {
  if (volumeSupport === undefined) {
    try {
      const probe = new Audio();
      probe.volume = 0.5;
      volumeSupport = probe.volume === 0.5;
    } catch {
      volumeSupport = false;
    }
  }
  return volumeSupport;
}

/** Pixel wooden speaker; sound waves when on, a red X when muted. */
function Speaker({ muted }: { muted: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 11 11" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#6e3f20" d="M0 3h3v5H0z" />
      <path fill="#d9a35b" d="M1 4h2v3H1zM3 2h1v7H3zM4 1h1v9H4z" />
      <path fill="#8a5a2b" d="M5 1h1v9H5z" />
      {muted ? (
        <path
          fill="#e2564d"
          d="M7 3h1v1H7zM10 3h1v1h-1zM8 4h2v1H8zM8 6h2v1H8zM8 5h2v1H8zM7 7h1v1H7zM10 7h1v1h-1z"
        />
      ) : (
        <path fill="#ffd27a" d="M7 4h1v3H7zM8 2h1v1H8zM9 3h1v5H9zM8 8h1v1H8z" />
      )}
    </svg>
  );
}

/**
 * Volume: a wooden speaker (mute) and five planks of growing height (the middle one by
 * default). On iPhone/iPad the page cannot change the volume, so it says to use the buttons.
 */
export function VolumeBars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const beforeMute = useRef(value > 0 ? value : 3);
  if (value > 0) beforeMute.current = value;

  if (!canSetVolume()) {
    return (
      <span className="vol vol-ios">
        <Speaker muted={false} />
        <small>Volume nos botões do celular</small>
      </span>
    );
  }

  const muted = value === 0;
  return (
    <fieldset className="vol">
      <legend className="sr">Volume {percent(value)}%</legend>
      <button
        type="button"
        className="vol-som"
        aria-label={muted ? 'Ligar o som' : 'Silenciar'}
        title={muted ? 'Ligar o som' : 'Silenciar'}
        aria-pressed={muted}
        onClick={() => onChange(muted ? beforeMute.current : 0)}
      >
        <Speaker muted={muted} />
      </button>
      {Array.from({ length: VOLUME_STEPS }, (_, i) => i + 1).map((level) => (
        <button
          key={level}
          type="button"
          className={`vol-tabua${level <= value ? ' on' : ''}`}
          style={{ height: 6 + level * 4 }}
          aria-label={`Volume ${percent(level)}%`}
          title={`Volume ${percent(level)}%`}
          aria-pressed={level <= value}
          onClick={() => onChange(level === value ? level - 1 : level)}
        />
      ))}
      <span className="vol-pct" aria-hidden="true">
        {muted ? 'MUDO' : `${percent(value)}%`}
      </span>
    </fieldset>
  );
}
