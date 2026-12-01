import { useRanking, useScheduleToday, useTeam } from '../api/hooks';
import { config } from '../lib/config';
import { daysUntil } from '../lib/time';
import { HabboAvatar } from './HabboAvatar';
import { Window } from './Window';

export function ChristmasCountdown() {
  const { month, day } = config.christmasDate;
  const days = daysUntil(month, day, config.timeZone);
  return (
    <Window title="CONTAGEM PRO NATAL" subtitle="Programação especial até 25/12">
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
              Toda noite às 20h: <strong>Fogueira Natalina</strong> com pedidos ao vivo e brindes no
              quarto.
            </>
          )}
        </p>
      </div>
    </Window>
  );
}

export function Helpers() {
  const { data, isLoading } = useRanking();
  const entries = data?.entries ?? [];
  return (
    <Window title="AJUDANTES DA RÁDIO" subtitle="Quem mais mandou cartinhas (30 dias)">
      <ol className="lista">
        {isLoading && <li className="dim">Carregando…</li>}
        {!isLoading && entries.length === 0 && (
          <li className="dim">Seja o primeiro a mandar uma cartinha!</li>
        )}
        {entries.map((e, i) => (
          <li key={e.nick}>
            <span className="pos">{i + 1}</span>
            <span className="grow">{e.nick}</span>
            <span className="dim">{e.letters}</span>
          </li>
        ))}
      </ol>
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
            <span className="mini">{s.live && <HabboAvatar nick={s.presenter} size="s" />}</span>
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
              <HabboAvatar nick={m.nick} size="s" />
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
