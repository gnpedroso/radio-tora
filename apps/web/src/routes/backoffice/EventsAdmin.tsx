import { EVENT_LIMITS, type RadioEvent } from '@radio-tora/shared';
import { type FormEvent, useState } from 'react';
import { useEventChange, useEventsAdmin } from '../../api/backoffice';
import { Window } from '../../components/Window';
import { formatEventDate } from '../../lib/time';

/** Admin: the "Próximos eventos" block of the website (add, edit, delete). */
export function EventsAdmin() {
  const events = useEventsAdmin();
  const change = useEventChange();
  const [editing, setEditing] = useState<RadioEvent | null>(null);
  const busy = change.add.isPending || change.update.isPending || change.remove.isPending;
  const error = [change.add, change.update, change.remove].find(
    (m) => m.error instanceof Error,
  )?.error;

  const remove = (e: RadioEvent) => {
    if (!window.confirm(`Apagar o evento "${e.title}"?`)) return;
    change.remove.mutate(e.id, { onSuccess: () => editing?.id === e.id && setEditing(null) });
  };

  return (
    <Window
      title="EVENTOS"
      subtitle="O bloco “Próximos eventos” do site. Cada evento some sozinho no dia seguinte."
    >
      <div className="bo-lista">
        <section className="bo-grupo">
          <h3 className="px">{editing ? `Editando: ${editing.title}` : 'Novo evento'}</h3>
          <EventForm
            key={editing?.id ?? 'novo'}
            initial={editing}
            busy={busy}
            onCancel={editing ? () => setEditing(null) : undefined}
            onSubmit={(input, reset) =>
              editing
                ? change.update.mutate(
                    { id: editing.id, input },
                    { onSuccess: () => setEditing(null) },
                  )
                : change.add.mutate(input, { onSuccess: reset })
            }
          />
          {error instanceof Error && <p className="aviso">{error.message}</p>}
        </section>

        {events.isLoading && <p className="dim">Carregando…</p>}
        {events.isError && <p className="aviso">Não deu pra carregar os eventos.</p>}
        {events.data && (
          <>
            <EventGroup
              title="No site agora"
              empty="Nenhum evento marcado."
              items={events.data.upcoming}
              busy={busy}
              onEdit={setEditing}
              onRemove={remove}
            />
            <EventGroup
              title="Já passaram (últimos 30 dias)"
              empty="Nenhum."
              items={events.data.past}
              busy={busy}
              onRemove={remove}
            />
          </>
        )}
      </div>
    </Window>
  );
}

function EventGroup({
  title,
  empty,
  items,
  busy,
  onEdit,
  onRemove,
}: {
  title: string;
  empty: string;
  items: RadioEvent[];
  busy: boolean;
  onEdit?: (e: RadioEvent) => void;
  onRemove: (e: RadioEvent) => void;
}) {
  return (
    <section className="bo-grupo">
      <h3 className="px">
        {title} <span className="dim">({items.length})</span>
      </h3>
      {items.length === 0 && <p className="dim">{empty}</p>}
      {items.map((e) => {
        const { day, weekday } = formatEventDate(e.date);
        return (
          <div key={e.id} className="bo-pessoa">
            <span className="evento-data px">
              <b>{day}</b>
              <span>{weekday}</span>
            </span>
            <div className="grow-wrap">
              <b>{e.title}</b>
              {e.details && <small>{e.details}</small>}
              <small className="evento-hora">{e.time ?? 'Horário a confirmar'}</small>
            </div>
            <div className="bo-acoes">
              {onEdit && (
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  disabled={busy}
                  onClick={() => onEdit(e)}
                >
                  Editar
                </button>
              )}
              <button
                type="button"
                className="btn btn-vermelho px bo-mini"
                disabled={busy}
                onClick={() => onRemove(e)}
              >
                Apagar
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function EventForm({
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: RadioEvent | null;
  busy: boolean;
  onSubmit: (
    input: { date: string; time: string | null; title: string; details: string | null },
    reset: () => void,
  ) => void;
  onCancel?: () => void;
}) {
  const [date, setDate] = useState(initial?.date ?? '');
  const [time, setTime] = useState(initial?.time ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [details, setDetails] = useState(initial?.details ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!date || title.trim().length < 2) return;
    onSubmit(
      { date, time: time || null, title: title.trim(), details: details.trim() || null },
      () => {
        setDate('');
        setTime('');
        setTitle('');
        setDetails('');
      },
    );
  };

  return (
    <form className="bo-form bo-form-evento" onSubmit={submit}>
      <label>
        Data
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label>
        <span>
          Hora <span className="opcional">(opcional, Brasília)</span>
        </span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label className="bo-form-largo">
        Título
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={EVENT_LIMITS.title}
          placeholder="Premiação dos rankings"
          required
        />
      </label>
      <label className="bo-form-largo">
        <span>
          Detalhes <span className="opcional">(opcional)</span>
        </span>
        <input
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={EVENT_LIMITS.details}
          placeholder="Uma frase sobre o evento"
        />
      </label>
      <div className="bo-acoes bo-acoes-esq">
        <button
          type="submit"
          className="btn btn-verde px bo-mini"
          disabled={busy || !date || title.trim().length < 2}
        >
          {initial ? 'Salvar alterações' : 'Adicionar evento'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-cinza px bo-mini" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
