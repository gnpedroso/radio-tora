import { useScheduleToday, useTeam } from '../api/hooks';
import { events } from '../content/events';
import { config } from '../lib/config';
import { daysUntil, formatEventDate, todayIso } from '../lib/time';
import { HabboAvatar } from './HabboAvatar';
import { Window } from './Window';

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
  const today = todayIso(config.timeZone);
  const upcoming = events
    .filter((e) => e.date >= today)
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
  return (
    <Window id="eventos" title="PRÓXIMOS EVENTOS" subtitle="Anota na agenda, lenhador">
      <ul className="eventos">
        {upcoming.length === 0 && <li className="dim">Nenhum evento marcado por enquanto.</li>}
        {upcoming.map((e) => {
          const { day, weekday } = formatEventDate(e.date);
          return (
            <li key={`${e.date}-${e.title}`} className="evento">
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

export function ScheduleToday() {
  const { data, isLoading, isError } = useScheduleToday();
  return (
    <Window id="programacao" title="PROGRAMAÇÃO DE HOJE" subtitle="Horários de Brasília">
      <div className="grade-prog">
        {isLoading && <p className="dim">Carregando…</p>}
        {isError && <p className="dim">Não deu pra carregar a programação.</p>}
        {data?.slots.length === 0 && <p className="dim">Hoje é dia de AutoDJ tocando sem parar!</p>}
        {data?.slots.map((s) => (
          <div key={s.id} className={`slot ${s.isNow ? 'agora' : ''}`}>
            <span className="mini">{s.live && <HabboAvatar nick={s.presenter} size="m" />}</span>
            <span>
              <b>{s.show}</b>
              <small>
                {s.start}–{s.end} · {s.live ? s.presenter : 'AutoDJ'}
                {s.isNow && <em className="no-ar"> · no ar</em>}
              </small>
            </span>
          </div>
        ))}
      </div>
    </Window>
  );
}

export function Team() {
  const { data } = useTeam();
  return (
    <Window id="equipe" title="EQUIPE" subtitle="Quem faz a rádio acontecer">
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
