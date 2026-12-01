import { useEffect, useState } from 'react';

/**
 * Segmented bar (inspired by the trees' health bar in the room).
 * With a known duration it shows the song's progress; without one it
 * animates while playing.
 */
export function ProgressBar({
  elapsed,
  duration,
  playing,
  segments = 22,
}: {
  elapsed: number | null;
  duration: number | null;
  playing: boolean;
  segments?: number;
}) {
  const [tick, setTick] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the counter when a new "elapsed" arrives
  useEffect(() => {
    setTick(0);
  }, [elapsed]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const known = elapsed !== null && duration !== null && duration > 0;
  const ratio = known ? Math.min(1, (elapsed + tick) / duration) : 0;
  const filled = known ? Math.round(ratio * segments) : 0;
  const chase = !known && playing ? tick % segments : -1;

  const cells = Array.from({ length: segments }, (_, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: fixed segments
    <i key={i} className={i < filled || (chase >= 0 && Math.abs(i - chase) <= 2) ? 'on' : ''} />
  ));

  if (!known) {
    return (
      <div className="barra" aria-hidden="true">
        {cells}
      </div>
    );
  }
  return (
    <div
      className="barra"
      role="progressbar"
      aria-label="Progresso da música"
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {cells}
    </div>
  );
}
