import { useEvents, useSupporters, useTeam } from '../api/hooks';
import { config } from '../lib/config';
import { daysUntil, formatEventDate } from '../lib/time';
import { AutoDjAvatar, HabboAvatar } from './HabboAvatar';
import { SawIcon } from './Icons';
import { Window } from './Window';

/** Loading state in the carpentry tone: a little saw at work. */
export function Sawing() {
  return (
    <span className="serrando-txt">
      <SawIcon size={18} className="serra-mini" /> Serrando…
    </span>
  );
}

export function ChristmasCountdown() {
  const { month, day } = config.christmasDate;
  const days = daysUntil(month, day, config.timeZone);
  return (
    <Window title="CONTAGEM PRO NATAL" subtitle="Até 25/12">
      <div className="contagem">
        <div className="dias px">
          <b>{days}</b>
          <span>{days === 1 ? 'dia' : 'dias'}</span>
        </div>
        <p>
          {days === 0 ? (
            <strong>Feliz Natal, lenhadores!</strong>
          ) : (
            <>
              Aquece a serra que o Natal tá chegando! Manda sua <strong>cartinha</strong> e pede
              aquela música pra embalar a carpintaria.
            </>
          )}
        </p>
      </div>
    </Window>
  );
}

export function UpcomingEvents() {
  const { data, isLoading, isError } = useEvents();
  const upcoming = data ?? [];
  return (
    <Window id="eventos" title="PRÓXIMOS EVENTOS" subtitle="Anota na agenda, lenhador">
      <ul className="eventos">
        {isLoading && (
          <li className="dim">
            <Sawing />
          </li>
        )}
        {isError && <li className="dim">A serra travou: não deu pra carregar os eventos.</li>}
        {data?.length === 0 && <li className="dim">Nenhum evento na bancada por enquanto.</li>}
        {upcoming.map((e) => {
          const { day, weekday } = formatEventDate(e.date);
          return (
            <li key={e.id} className="evento">
              <span className="evento-data px">
                <b>{day}</b>
                <span>{weekday}</span>
              </span>
              <span className="grow-wrap">
                <b>{e.title}</b>
                {e.details && <small>{e.details}</small>}
                <small className="evento-hora">
                  {e.time ? `${e.time} · horário de Brasília` : 'Horário a confirmar'}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    </Window>
  );
}

export function Team() {
  const { data } = useTeam();
  return (
    <Window
      id="equipe"
      title="EQUIPE"
      subtitle="Quem faz a rádio acontecer"
      aside={
        <a className="link-trabalhe" href="#trabalhe">
          Quer fazer parte? Venha trabalhar conosco ↓
        </a>
      }
    >
      <div className="grade-prog">
        {data?.members.map((m) => (
          <div key={m.id} className="slot">
            <span className="mini">
              <HabboAvatar nick={m.nick} size="m" />
            </span>
            <span>
              <b>{m.nick}</b>
              <small>{m.role}</small>
            </span>
          </div>
        ))}
      </div>
    </Window>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** Top supporters: position, Habbo head and nick (amounts stay private). */
export function TopSupporters() {
  const { data, isLoading, isError } = useSupporters();
  return (
    <Window id="apoiadores" title="TOP APOIADORES" subtitle="Valeu por manter a rádio no ar!">
      <ol className="apoio">
        {isLoading && (
          <li className="dim">
            <Sawing />
          </li>
        )}
        {isError && <li className="dim">A serra travou: não deu pra carregar os apoiadores.</li>}
        {data?.length === 0 && <li className="dim">Seja o primeiro a apoiar a rádio!</li>}
        {data?.map((s) => (
          <li key={s.nick} className={s.rank <= 3 ? 'podio' : ''}>
            <span className="apoio-pos px">
              <span aria-hidden="true">{MEDALS[s.rank - 1] ?? `${s.rank}º`}</span>
              <span className="sr">{s.rank}º lugar</span>
            </span>
            <span className="apoio-cabeca">
              <HabboAvatar nick={s.nick} size="s" headOnly />
            </span>
            <b>{s.nick}</b>
          </li>
        ))}
      </ol>
    </Window>
  );
}
