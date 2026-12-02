import type { ApplicationStatus } from '@radio-tora/shared';
import { useState } from 'react';
import { useApplicationChange, useApplications } from '../../api/backoffice';
import { HabboAvatar } from '../../components/HabboAvatar';
import { Window } from '../../components/Window';
import { formatLetterTime } from '../../lib/time';

const FILTERS: { status: ApplicationStatus; label: string }[] = [
  { status: 'new', label: 'Novas' },
  { status: 'read', label: 'Lidas' },
  { status: 'archived', label: 'Arquivadas' },
];

/** Admin: "Venha trabalhar conosco" applications. */
export function ApplicationsAdmin() {
  const [status, setStatus] = useState<ApplicationStatus>('new');
  const list = useApplications(status);
  const change = useApplicationChange();
  const busy = change.setStatus.isPending || change.remove.isPending;
  const counts = list.data?.counts;

  return (
    <Window
      title="CANDIDATURAS"
      subtitle="Quem quer trabalhar na rádio. Apagadas sozinhas depois de 90 dias."
      aside={
        <div className="bo-filtros" role="tablist" aria-label="Filtrar candidaturas">
          {FILTERS.map((f) => (
            <button
              key={f.status}
              type="button"
              role="tab"
              aria-selected={status === f.status}
              className={`bo-tab px ${status === f.status ? 'ativo' : ''}`}
              onClick={() => setStatus(f.status)}
            >
              {f.label}
              {counts ? ` (${counts[f.status]})` : ''}
            </button>
          ))}
        </div>
      }
    >
      <div className="bo-lista">
        {list.isLoading && <p className="dim">Carregando…</p>}
        {list.isError && <p className="aviso">Não deu pra carregar as candidaturas.</p>}
        {list.data?.applications.length === 0 && <p className="dim">Nada por aqui.</p>}
        {[change.setStatus, change.remove].map(
          (m, i) =>
            m.error instanceof Error && (
              <p key={i === 0 ? 'status' : 'remove'} className="aviso">
                {m.error.message}
              </p>
            ),
        )}
        {list.data?.applications.map((a) => (
          <article key={a.id} className="bo-carta">
            <span className="mini">
              <HabboAvatar nick={a.nick} size="m" />
            </span>
            <div className="bo-carta-txt">
              <p className="bo-carta-topo">
                <b>{a.nick}</b>
                <time dateTime={a.createdAt}>{formatLetterTime(a.createdAt)}</time>
              </p>
              <p className="bo-candidatura">{a.message}</p>
            </div>
            <div className="bo-acoes">
              {a.status !== 'read' && (
                <button
                  type="button"
                  className="btn btn-verde px bo-mini"
                  disabled={busy}
                  onClick={() => change.setStatus.mutate({ id: a.id, status: 'read' })}
                >
                  Lida
                </button>
              )}
              {a.status !== 'archived' && (
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  disabled={busy}
                  onClick={() => change.setStatus.mutate({ id: a.id, status: 'archived' })}
                >
                  Arquivar
                </button>
              )}
              {a.status !== 'new' && (
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  disabled={busy}
                  onClick={() => change.setStatus.mutate({ id: a.id, status: 'new' })}
                >
                  Voltar pra novas
                </button>
              )}
              <button
                type="button"
                className="btn btn-vermelho px bo-mini"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Apagar a candidatura de ${a.nick}?`)) {
                    change.remove.mutate(a.id);
                  }
                }}
              >
                Apagar
              </button>
            </div>
          </article>
        ))}
      </div>
    </Window>
  );
}
