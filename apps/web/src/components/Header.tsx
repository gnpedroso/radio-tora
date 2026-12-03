import { useEffect, useRef, useState } from 'react';
import { config } from '../lib/config';
import { TreeIcon, WoodpeckerIcon } from './Icons';

const LIGHTS = Array.from({ length: 32 }, (_, i) => i);

export function openPopupPlayer(event?: { preventDefault: () => void }) {
  event?.preventDefault();
  window.open('/player', 'radiotora-player', 'popup,width=470,height=430');
}

export function Lights({ count = LIGHTS.length }: { count?: number }) {
  if (!config.christmas) return null;
  return (
    <div className="luzes" aria-hidden="true">
      {LIGHTS.slice(0, count).map((i) => (
        <i key={i} />
      ))}
    </div>
  );
}

const PECK_CLICKS = 5;
const PECK_WINDOW_MS = 3000;
const PECK_SHOW_MS = 4200;

/** Easter egg: five quick clicks on the tree call a woodpecker to peck the sign. */
function useWoodpecker() {
  const clicks = useRef<number[]>([]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const id = window.setTimeout(() => setVisible(false), PECK_SHOW_MS);
    return () => window.clearTimeout(id);
  }, [visible]);

  const onTreeClick = (event: { preventDefault: () => void }) => {
    // The tree is the game, not the link: do not jump to the top of the page.
    event.preventDefault();
    const now = Date.now();
    clicks.current = [...clicks.current.filter((t) => now - t < PECK_WINDOW_MS), now];
    if (clicks.current.length >= PECK_CLICKS) {
      clicks.current = [];
      setVisible(true);
    }
  };
  return { visible, onTreeClick };
}

export function Header() {
  const woodpecker = useWoodpecker();
  return (
    <header className="topo">
      {config.christmas && <div className="neve" aria-hidden="true" />}
      <Lights />
      <div className="topo-in">
        <a className="marca" href="#inicio" aria-label="Rádio Tora, início">
          <span className="placa-wrap">
            <span className="placa px">
              {config.christmas && <span className="neve-placa" aria-hidden="true" />}
              <span className="arvore-logo" onClick={woodpecker.onTreeClick} aria-hidden="true">
                <TreeIcon />
              </span>
              <span className="placa-nome">RÁDIO TORA</span>
            </span>
            {woodpecker.visible && (
              <span className="pica-pau" aria-hidden="true">
                <WoodpeckerIcon size={36} />
                <span className="pica-pau-toc">toc toc toc</span>
                <i className="lasca" />
                <i className="lasca" />
              </span>
            )}
          </span>
          {config.christmas && <span className="selo px">EDIÇÃO DE NATAL</span>}
        </a>
        <nav className="menu" aria-label="Principal">
          <a href="#inicio">Início</a>
          <a href="#cartinha">Cartinha</a>
          <a href="#equipe">Equipe</a>
          <a href="/player" onClick={openPopupPlayer}>
            Player no hotel
          </a>
        </nav>
      </div>
    </header>
  );
}
