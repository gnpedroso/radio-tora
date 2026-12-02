import { HABBO_NICK_REGEX, type Supporter, TOP_SUPPORTERS } from '@radio-tora/shared';
import { type FormEvent, useState } from 'react';
import { useSupporterChange, useSupportersAdmin } from '../../api/backoffice';
import { HabboAvatar } from '../../components/HabboAvatar';
import { Window } from '../../components/Window';

const coins = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'moeda' : 'moedas'}`;

/** Admin: who supported the radio and how much (Habbo coins). The site shows only the top 10. */
export function SupportersAdmin() {
  const supporters = useSupportersAdmin();
  const change = useSupporterChange();
  const [editing, setEditing] = useState<number | null>(null);
  const busy = change.add.isPending || change.update.isPending || change.remove.isPending;
  const error = [change.add, change.update, change.remove].find(
    (m) => m.error instanceof Error,
  )?.error;

  return (
    <Window
      title="APOIADORES"
      subtitle={`O site mostra só o top ${TOP_SUPPORTERS} (posição e nick). Os valores ficam só aqui.`}
    >
      <div className="bo-lista">
        <SupporterForm
          submitLabel="Adicionar"
          busy={busy}
          onSubmit={(input, reset) => change.add.mutate(input, { onSuccess: reset })}
        />
        <p className="dim">
          Se a pessoa já está na lista, use <b>Editar</b> para somar o novo apoio ao total.
        </p>
        {error instanceof Error && <p className="aviso">{error.message}</p>}
        {supporters.isLoading && <p className="dim">Carregando…</p>}
        {supporters.isError && <p className="aviso">Não deu pra carregar os apoiadores.</p>}
        {supporters.data?.length === 0 && <p className="dim">Ninguém na lista ainda.</p>}
        {supporters.data?.map((s, i) =>
          editing === s.id ? (
            <div key={s.id} className="bo-pessoa">
              <SupporterForm
                initial={s}
                submitLabel="Salvar"
                busy={busy}
                onCancel={() => setEditing(null)}
                onSubmit={(input) =>
                  change.update.mutate({ id: s.id, input }, { onSuccess: () => setEditing(null) })
                }
              />
            </div>
          ) : (
            <div key={s.id} className="bo-pessoa">
              <span className="apoio-pos px">{i + 1}º</span>
              <span className="apoio-cabeca">
                <HabboAvatar nick={s.nick} size="s" headOnly />
              </span>
              <div className="grow-wrap">
                <b>{s.nick}</b>
                <small>
                  {coins(s.coins)}
                  {i >= TOP_SUPPORTERS && ' · fora do top do site'}
                  {s.coins === 0 && ' · não aparece no site'}
                </small>
              </div>
              <div className="bo-acoes">
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  disabled={busy}
                  onClick={() => setEditing(s.id)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn-vermelho px bo-mini"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Tirar ${s.nick} dos apoiadores?`))
                      change.remove.mutate(s.id);
                  }}
                >
                  Remover
                </button>
              </div>
            </div>
          ),
        )}
      </div>
    </Window>
  );
}

function SupporterForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: Supporter;
  submitLabel: string;
  busy: boolean;
  onSubmit: (input: { nick: string; coins: number }, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const [nick, setNick] = useState(initial?.nick ?? '');
  const [amount, setAmount] = useState(initial ? String(initial.coins) : '');
  const value = Number(amount);
  const validNick = HABBO_NICK_REGEX.test(nick.trim());
  const validAmount = amount !== '' && Number.isInteger(value) && value >= 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!validNick || !validAmount) return;
    onSubmit({ nick: nick.trim(), coins: value }, () => {
      setNick('');
      setAmount('');
    });
  };

  return (
    <form className="bo-form" onSubmit={submit}>
      <span className="apoio-cabeca">
        {validNick && <HabboAvatar nick={nick.trim()} size="s" headOnly />}
      </span>
      <label>
        Nick no Habbo
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={32} required />
      </label>
      <label>
        Total apoiado (moedas)
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </label>
      <div className="bo-acoes bo-acoes-esq">
        <button
          type="submit"
          className="btn btn-verde px bo-mini"
          disabled={busy || !validNick || !validAmount}
        >
          {submitLabel}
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
