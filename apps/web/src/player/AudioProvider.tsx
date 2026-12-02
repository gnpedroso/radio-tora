import type { NowPlaying } from '@radio-tora/shared';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { storage } from '../lib/storage';

type Status = 'stopped' | 'loading' | 'playing' | 'error';

type AudioState = {
  status: Status;
  /** 0–10 (each step is 10%). */
  volume: number;
  muted: boolean;
  error: string | null;
  /** The browser blocked autoplay: the first click/tap anywhere starts the radio. */
  waitingForClick: boolean;
  toggle: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
};

const AudioContext = createContext<AudioState | null>(null);
// New key (scale 0–10): everyone starts again at 50%.
const VOLUME_KEY = 'radiotora:volume10';
export const VOLUME_STEPS = 10;
const DEFAULT_VOLUME = 5;
const isSafeStream = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url);

/**
 * A single <audio> for the whole site. On pause the stream is disconnected
 * (src removed) so no audio keeps downloading; play reconnects to the live
 * stream.
 *
 * Autoplay: the radio tries to start as soon as the stream URL is known. Browsers often block
 * sound before the visitor interacts with the page; then the first click, tap or key press
 * anywhere starts it (the play button itself keeps working as usual).
 */
export function AudioProvider({
  nowPlaying,
  children,
}: {
  nowPlaying: NowPlaying | undefined;
  children: ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<Status>('stopped');
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(() => {
    const raw = storage.get(VOLUME_KEY);
    const saved = raw === null ? Number.NaN : Number(raw);
    return Number.isInteger(saved) && saved >= 0 && saved <= VOLUME_STEPS ? saved : DEFAULT_VOLUME;
  });
  const [muted, setMuted] = useState(false);
  const [waitingForClick, setWaitingForClick] = useState(false);
  const autoplayTried = useRef(false);
  const streamUrl = nowPlaying?.streamUrl ?? null;

  if (!audioRef.current && typeof Audio !== 'undefined') {
    audioRef.current = new Audio();
    audioRef.current.preload = 'none';
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlaying = () => setStatus('playing');
    const onWaiting = () => setStatus((s) => (s === 'stopped' ? s : 'loading'));
    const onError = () => {
      if (!audio.getAttribute('src')) return;
      setStatus('error');
      setError('Não deu pra conectar na rádio. Tenta de novo.');
    };
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('error', onError);
      audio.pause();
    };
  }, []);

  useEffect(() => {
    // Ears hear loudness roughly logarithmically: a curve makes 50% sound like "half".
    if (audioRef.current) audioRef.current.volume = muted ? 0 : (volume / VOLUME_STEPS) ** 1.7;
  }, [volume, muted]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setStatus('stopped');
  }, []);

  const play = useCallback(
    async (auto = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!isSafeStream(streamUrl)) {
        setStatus('error');
        setError('A rádio está fora do ar agora. Volta daqui a pouco!');
        return;
      }
      setError(null);
      setStatus('loading');
      audio.src = streamUrl;
      try {
        await audio.play();
        setWaitingForClick(false);
      } catch (err) {
        if (auto && err instanceof DOMException && err.name === 'NotAllowedError') {
          // Autoplay blocked: wait quietly for the first interaction.
          audio.removeAttribute('src');
          audio.load();
          setStatus('stopped');
          setWaitingForClick(true);
          return;
        }
        setStatus('error');
        setError('O navegador bloqueou o som. Clica em ouvir de novo.');
      }
    },
    [streamUrl],
  );

  // Try to start on its own once the stream URL is known.
  useEffect(() => {
    if (autoplayTried.current || !isSafeStream(streamUrl)) return;
    autoplayTried.current = true;
    void play(true);
  }, [streamUrl, play]);

  // Blocked: the first click/tap/key anywhere starts it. The play button handles itself.
  useEffect(() => {
    if (!waitingForClick) return;
    const start = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-audio-toggle]')) return;
      setWaitingForClick(false);
      void play();
    };
    const opts = { once: true, capture: true } as const;
    document.addEventListener('pointerdown', start, opts);
    document.addEventListener('keydown', start, opts);
    return () => {
      document.removeEventListener('pointerdown', start, opts);
      document.removeEventListener('keydown', start, opts);
    };
  }, [waitingForClick, play]);

  const toggle = useCallback(() => {
    setWaitingForClick(false);
    if (status === 'playing' || status === 'loading') stop();
    else void play();
  }, [status, play, stop]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(VOLUME_STEPS, Math.round(v)));
    setVolumeState(clamped);
    setMuted(false);
    storage.set(VOLUME_KEY, String(clamped));
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  // Lock-screen controls / media keys.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !nowPlaying) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: nowPlaying.song.title,
      artist: nowPlaying.song.artist || 'Rádio Tora',
      album: `Rádio Tora · ${nowPlaying.presenter.show}`,
    });
    navigator.mediaSession.setActionHandler('play', () => void play());
    navigator.mediaSession.setActionHandler('pause', stop);
    navigator.mediaSession.setActionHandler('stop', stop);
  }, [nowPlaying, play, stop]);

  const value = useMemo(
    () => ({ status, volume, muted, error, waitingForClick, toggle, setVolume, toggleMute }),
    [status, volume, muted, error, waitingForClick, toggle, setVolume, toggleMute],
  );
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

export function useAudio(): AudioState {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error('useAudio precisa estar dentro de <AudioProvider>');
  return ctx;
}
