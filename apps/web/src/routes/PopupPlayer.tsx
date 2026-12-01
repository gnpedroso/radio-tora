import { Lights } from '../components/Header';
import { NowPlayingCard } from '../components/NowPlayingCard';
import { config } from '../lib/config';

/** Small window to keep open next to the Habbo client. */
export function PopupPlayer() {
  return (
    <div className="popup">
      <section className="janela" aria-label="Rádio Tora">
        {config.christmas && <div className="fita fita-popup" aria-hidden="true" />}
        <header className="janela-topo">
          <h1 className="titulo">RÁDIO TORA</h1>
          <a href="/" target="_blank" rel="noopener noreferrer" className="link-site">
            Abrir site
          </a>
        </header>
        <div className="popup-luzes">
          <Lights count={16} />
        </div>
        <NowPlayingCard compact />
      </section>
    </div>
  );
}
