import { config } from '../lib/config';
import { TreeIcon } from './Icons';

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

export function Header() {
  return (
    <header className="topo">
      {config.christmas && <div className="neve" aria-hidden="true" />}
      <Lights />
      <div className="topo-in">
        <a className="marca" href="#inicio" aria-label="Rádio Tora, início">
          <span className="placa px">
            {config.christmas && <span className="neve-placa" aria-hidden="true" />}
            <TreeIcon />
            <span className="placa-nome">RÁDIO TORA</span>
          </span>
          {config.christmas && <span className="selo px">EDIÇÃO DE NATAL</span>}
        </a>
        <nav className="menu" aria-label="Principal">
          <a href="#inicio">Início</a>
          <a href="#programacao">Programação</a>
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
