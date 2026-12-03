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
  /** 0–5 (bars). */
  volume: number;
  error: string | null;
  toggle: () => void;
  setVolume: (v: number) => void;
};

const AudioContext = createContext<AudioState | null>(null);
// New key: everyone starts again on the middle bar.
const VOLUME_KEY = 'radiotora:volume5';
export const VOLUME_STEPS = 5;
const DEFAULT_VOLUME = 3;
const isSafeStream = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url);

/**
 * A single <audio> for the whole site. On pause the stream is disconnected
 * (src removed) so no audio keeps downloading; play reconnects to the live
 * stream.
 *
 * Autoplay: the radio tries to start once, as soon as the stream URL is known. If the browser
 * blocks sound (common before any interaction), nothing else happens: the OUVIR button works
 * as usual.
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
      setError('A serra travou: não deu pra conectar na rádio. Tenta de novo.');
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
    // Ears hear loudness roughly logarithmically: the curve makes the middle bar sound like "half".
    if (audioRef.current) audioRef.current.volume = (volume / VOLUME_STEPS) ** 1.7;
  }, [volume]);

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
        setError('A serraria tá fechada agora: a rádio está fora do ar. Volta daqui a pouco!');
        return;
      }
      setError(null);
      setStatus('loading');
      audio.src = streamUrl;
      try {
        await audio.play();
      } catch (err) {
        if (auto && err instanceof DOMException && err.name === 'NotAllowedError') {
          // Autoplay blocked: stay quiet; the OUVIR button works as usual.
          audio.removeAttribute('src');
          audio.load();
          setStatus('stopped');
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

  const toggle = useCallback(() => {
    if (status === 'playing' || status === 'loading') stop();
    else void play();
  }, [status, play, stop]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(VOLUME_STEPS, Math.round(v)));
    setVolumeState(clamped);
    storage.set(VOLUME_KEY, String(clamped));
  }, []);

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
    () => ({ status, volume, error, toggle, setVolume }),
    [status, volume, error, toggle, setVolume],
  );
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

export function useAudio(): AudioState {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error('useAudio precisa estar dentro de <AudioProvider>');
  return ctx;
}
