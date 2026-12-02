import { useCallback, useState } from 'react';
import {
  ChristmasCountdown,
  ScheduleToday,
  Team,
  TopSupporters,
  UpcomingEvents,
} from '../components/Blocks';
import { Header } from '../components/Header';
import { LetterForm } from '../components/LetterForm';
import { NowPlayingCard } from '../components/NowPlayingCard';
import { Toast } from '../components/Toast';
import { Window } from '../components/Window';
import { WorkWithUs } from '../components/WorkWithUs';
import { config } from '../lib/config';

export function Home() {
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  return (
    <>
      <Header />
      <main id="inicio">
        <div className="linha">
          <Window title="NO AR AGORA" bar ribbon={config.christmas} className="col-player">
            <NowPlayingCard />
          </Window>
          <Window
            id="cartinha"
            title="CARTINHA PRO LOCUTOR"
            subtitle="Seu pedido de música vai embrulhado pra presente."
            bar
            className="col-cartinha"
          >
            <LetterForm onSent={setToast} />
          </Window>
        </div>

        <div className="grade3">
          {config.christmas && <ChristmasCountdown />}
          <UpcomingEvents />
          <TopSupporters />
        </div>

        <ScheduleToday />
        <Team />
        <WorkWithUs onSent={setToast} />
      </main>
      <footer>Rádio Tora · fã-site sem ligação oficial com a Sulake/Habbo.</footer>
      <Toast message={toast} onDone={clearToast} />
    </>
  );
}
