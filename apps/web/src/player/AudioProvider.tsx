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
  volume: number; // 0–5 (barrinhas)
  error: string | null;
  toggle: () => void;
  setVolume: (v: number) => void;
};

const AudioContext = createContext<AudioState | null>(null);
const VOLUME_KEY = 'radiotora:volume';
const isSafeStream = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url);

/**
 * Um único <audio> para o site inteiro. Ao pausar, desligamos o stream
 * (removendo o src) para não ficar baixando áudio à toa; ao dar play de novo,
 * reconecta no ao vivo.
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
    const saved = Number(storage.get(VOLUME_KEY));
    return Number.isInteger(saved) && saved >= 0 && saved <= 5 ? saved : 3;
  });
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
    if (audioRef.current) audioRef.current.volume = (volume / 5) ** 2;
  }, [volume]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setStatus('stopped');
  }, []);

  const play = useCallback(async () => {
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
    } catch {
      setStatus('error');
      setError('O navegador bloqueou o som. Clica em ouvir de novo.');
    }
  }, [streamUrl]);

  const toggle = useCallback(() => {
    if (status === 'playing' || status === 'loading') stop();
    else void play();
  }, [status, play, stop]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(5, Math.round(v)));
    setVolumeState(clamped);
    storage.set(VOLUME_KEY, String(clamped));
  }, []);

  // Controles na tela de bloqueio / teclas de mídia.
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
