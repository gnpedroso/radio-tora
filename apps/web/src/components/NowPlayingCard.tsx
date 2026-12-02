import { useNowPlayingSnapshot } from '../api/hooks';
import { useAudio } from '../player/AudioProvider';
import { AutoDjAvatar, HabboAvatar } from './HabboAvatar';
import { ProgressBar } from './ProgressBar';
import { VolumeBars } from './VolumeBars';

export function NowPlayingCard({ compact = false }: { compact?: boolean }) {
  // The stream is opened once by App (Shell); here we only read the shared cache.
  const { data: np, isError } = useNowPlayingSnapshot();
  const audio = useAudio();
  const active = audio.status === 'playing' || audio.status === 'loading';
  const label = audio.status === 'loading' ? '… CONECTANDO' : active ? '❚❚ PAUSAR' : '▶ OUVIR';

  const status = !np || isError ? 'carregando' : np.live ? 'ao-vivo' : np.online ? 'autodj' : 'off';
  const badge = { 'ao-vivo': '● AO VIVO', autodj: '♪ AUTODJ', off: 'FORA DO AR', carregando: '…' }[
    status
  ];

  return (
    <div className={`player ${compact ? 'player-compacto' : ''}`}>
      <div className="avatar px">
        {np?.live && <HabboAvatar nick={np.presenter.nick} size={compact ? 'm' : 'l'} />}
        {np && !np.live && np.online && <AutoDjAvatar size={compact ? 'm' : 'l'} />}
      </div>
      <div className="info">
        <span className={`ao-vivo px ${status !== 'ao-vivo' ? 'off' : ''}`}>{badge}</span>
        <span className="meta">
          Locutor: <strong>{np?.presenter.nick ?? '—'}</strong> · Programa:{' '}
          <b>{np?.presenter.show ?? '—'}</b>
        </span>
        <span className="musica" aria-live="polite">
          {np?.song.title ?? 'Rádio Tora'}
        </span>
        <span className="artista">{np?.song.artist || ' '}</span>
        <ProgressBar
          elapsed={np?.elapsed ?? null}
          duration={np?.duration ?? null}
          playing={audio.status === 'playing'}
          segments={compact ? 18 : 22}
        />
        <div className="controles">
          <button
            type="button"
            className="btn btn-vermelho btn-grande px"
            data-audio-toggle
            onClick={audio.toggle}
            aria-pressed={active}
          >
            {label}
          </button>
          <VolumeBars
            value={audio.volume}
            muted={audio.muted}
            onChange={audio.setVolume}
            onToggleMute={audio.toggleMute}
          />
          {np?.listeners != null && (
            <span className="ouvintes">
              {np.listeners} {np.listeners === 1 ? 'ouvinte' : 'ouvintes'}
            </span>
          )}
        </div>
        {audio.waitingForClick && (
          <p className="dica-play" role="status">
            Seu navegador segurou o som: clique em qualquer lugar da página pra rádio começar.
          </p>
        )}
        {audio.error && (
          <p className="aviso" role="alert">
            {audio.error}
          </p>
        )}
      </div>
    </div>
  );
}
