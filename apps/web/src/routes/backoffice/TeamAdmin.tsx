import { HABBO_NICK_REGEX, TEAM_LIMITS, type TeamMember } from '@radio-tora/shared';
import { type FormEvent, useState } from 'react';
import { useTeamAdmin, useTeamChange } from '../../api/backoffice';
import { HabboAvatar } from '../../components/HabboAvatar';
import { Window } from '../../components/Window';

/** Admin: the "Equipe" block of the website (add, edit, reorder, remove). */
export function TeamAdmin() {
  const team = useTeamAdmin();
  const change = useTeamChange();
  const [editing, setEditing] = useState<number | null>(null);
  const members = team.data ?? [];
  const busy =
    change.add.isPending ||
    change.update.isPending ||
    change.remove.isPending ||
    change.reorder.isPending;
  const error = [change.add, change.update, change.remove, change.reorder].find(
    (m) => m.error instanceof Error,
  )?.error;

  const move = (index: number, delta: -1 | 1) => {
    const ids = members.map((m) => m.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target] as number, ids[index] as number];
    change.reorder.mutate(ids);
  };

  return (
    <Window
      title="EQUIPE DO SITE"
      subtitle="Quem aparece no bloco “Equipe” da página inicial. As mudanças aparecem em até 1 minuto."
    >
      <div className="bo-lista">
        <MemberForm
          submitLabel="Adicionar"
          busy={busy}
          onSubmit={(input, reset) => change.add.mutate(input, { onSuccess: reset })}
        />
        {error instanceof Error && <p className="aviso">{error.message}</p>}
        {team.isLoading && <p className="dim">Carregando…</p>}
        {team.isError && <p className="aviso">Não deu pra carregar a equipe.</p>}
        {team.data?.length === 0 && <p className="dim">Ninguém na equipe ainda.</p>}
        {members.map((m, i) =>
          editing === m.id ? (
            <div key={m.id} className="bo-pessoa">
              <MemberForm
                initial={m}
                submitLabel="Salvar"
                busy={busy}
                onCancel={() => setEditing(null)}
                onSubmit={(input) =>
                  change.update.mutate({ id: m.id, input }, { onSuccess: () => setEditing(null) })
                }
              />
            </div>
          ) : (
            <div key={m.id} className="bo-pessoa">
              <span className="mini">
                <HabboAvatar nick={m.nick} size="m" />
              </span>
              <div className="grow-wrap">
                <b>{m.nick}</b>
                <small>
                  {m.role}
                  {m.show && <> · Programa: {m.show}</>}
                </small>
              </div>
              <div className="bo-acoes">
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  aria-label={`Subir ${m.nick}`}
                  disabled={busy || i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  aria-label={`Descer ${m.nick}`}
                  disabled={busy || i === members.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn btn-cinza px bo-mini"
                  disabled={busy}
                  onClick={() => setEditing(m.id)}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn-vermelho px bo-mini"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Tirar ${m.nick} da equipe do site?`)) {
                      change.remove.mutate(m.id);
                    }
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

function MemberForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: TeamMember;
  submitLabel: string;
  busy: boolean;
  onSubmit: (input: { nick: string; role: string; show: string }, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const [nick, setNick] = useState(initial?.nick ?? '');
  const [role, setRole] = useState(initial?.role ?? '');
  const [show, setShow] = useState(initial?.show ?? '');
  const validNick = HABBO_NICK_REGEX.test(nick.trim());

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!validNick || !role.trim()) return;
    onSubmit({ nick: nick.trim(), role: role.trim(), show: show.trim() }, () => {
      setNick('');
      setRole('');
      setShow('');
    });
  };

  return (
    <form className="bo-form" onSubmit={submit}>
      <span className="mini">{validNick && <HabboAvatar nick={nick.trim()} size="m" />}</span>
      <label>
        Nick no Habbo
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={32} required />
      </label>
      <label>
        Cargo
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          maxLength={TEAM_LIMITS.role}
          placeholder="Locutor, Moderação…"
          required
        />
      </label>
      <label>
        Programa (opcional)
        <input
          value={show}
          onChange={(e) => setShow(e.target.value)}
          maxLength={TEAM_LIMITS.show}
          placeholder="Ex.: Torando a Tarde"
        />
      </label>
      <div className="bo-acoes bo-acoes-esq">
        <button
          type="submit"
          className="btn btn-verde px bo-mini"
          disabled={busy || !validNick || !role.trim()}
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
