import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect } from 'react';
import { useNowPlaying } from './api/hooks';
import { config } from './lib/config';
import { AudioProvider } from './player/AudioProvider';
import { Home } from './routes/Home';
import { PopupPlayer } from './routes/PopupPlayer';

// The team area is a separate chunk: listeners never download it.
const Backoffice = lazy(() =>
  import('./routes/Backoffice').then((m) => ({ default: m.Backoffice })),
);
const isBackoffice = /^\/backoffice(\/|$)/.test(window.location.pathname);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
});

function Shell() {
  const { data } = useNowPlaying();
  const isPopup = window.location.pathname.replace(/\/$/, '') === '/player';

  useEffect(() => {
    document.body.classList.toggle('sem-natal', !config.christmas);
    document.body.classList.toggle('modo-popup', isPopup);
  }, [isPopup]);

  useEffect(() => {
    if (!data) return;
    const song = data.song.artist ? `${data.song.title} — ${data.song.artist}` : data.song.title;
    document.title = `${song} · Rádio Tora`;
  }, [data]);

  return <AudioProvider nowPlaying={data}>{isPopup ? <PopupPlayer /> : <Home />}</AudioProvider>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {isBackoffice ? (
        <Suspense fallback={<p className="bo-msg">Carregando…</p>}>
          <Backoffice />
        </Suspense>
      ) : (
        <Shell />
      )}
    </QueryClientProvider>
  );
}
