import type { LetterStatus, Me, StaffMember, StaffRole } from '@radio-tora/shared';
import { type ReactNode, useEffect, useState } from 'react';
import {
  devLoginUrl,
  loginUrl,
  useLetters,
  useLogout,
  useMe,
  useSetLetterStatus,
  useStaff,
  useUpdateStaff,
} from '../api/backoffice';
import { HabboAvatar } from '../components/HabboAvatar';
import { TreeIcon } from '../components/Icons';
import { Window } from '../components/Window';
import { formatLetterTime } from '../lib/time';

type User = Me['user'];
type Tab = 'cartinhas' | 'acessos';

const ROLE_LABEL: Record<StaffRole, string> = { admin: 'Admin', locutor: 'Locutor' };

const LOGIN_ERRORS: Record<string, string> = {
  login: 'Não deu pra entrar agora. Tenta de novo.',
  cancelado: 'Login cancelado.',
  pendente: 'Pedido enviado! Um admin precisa liberar o seu acesso. Depois é só entrar de novo.',
  'sem-acesso': 'Seu acesso ao backoffice foi removido. Fala com um admin da rádio.',
};

/** Team area: letters for everyone, access management for admins. */
export function Backoffice() {
  const me = useMe();

  useEffect(() => {
    document.title = 'Backoffice · Rádio Tora';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.append(robots);
    return () => robots.remove();
  }, []);

  return (
    <>
      <BoHeader user={me.data ?? null} />
      <main className="bo">
        {me.isLoading && <p className="bo-msg">Carregando…</p>}
        {me.isError && (
          <p className="bo-msg">Não deu pra falar com a rádio. Tenta de novo já já.</p>
        )}
        {me.data === null && <Login />}
        {me.data && <Panel user={me.data} />}
      </main>
    </>
  );
}

function BoHeader({ user }: { user: User | null }) {
  const logout = useLogout();
  return (
    <header className="topo">
      <div className="topo-in">
        <a className="marca" href="/backoffice" aria-label="Backoffice da Rádio Tora">
          <span className="placa px">
            <TreeIcon />
            <span className="placa-nome">RÁDIO TORA</span>
          </span>
          <span className="selo px">BACKOFFICE</span>
        </a>
        <nav className="menu" aria-label="Backoffice">
          <a href="/">Ver o site</a>
          {user && (
            <span className="bo-user">
              {user.avatarUrl && (
                <img
                  src={user.avatarUrl}
                  alt=""
                  width={28}
                  height={28}
                  referrerPolicy="no-referrer"
                />
              )}
              <span>
                {user.name} · {ROLE_LABEL[user.role]}
              </span>
              <button
                type="button"
                className="btn btn-vermelho px bo-mini"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
              >
                Sair
              </button>
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}

function Login() {
  const erro = new URLSearchParams(window.location.search).get('erro');
  const message = erro ? LOGIN_ERRORS[erro] : undefined;
  return (
    <Window
      title="ÁREA DA EQUIPE"
      subtitle="Só para quem faz a rádio acontecer"
      className="bo-login"
    >
      <div className="bo-login-in">
        {message && (
          <p className={erro === 'pendente' ? 'bo-ok' : 'aviso'} role="status">
            {message}
          </p>
        )}
        <p>
          Entre com a sua conta do Discord. No primeiro acesso, um admin da rádio precisa liberar a
          sua entrada.
        </p>
        <a className="btn btn-vermelho btn-grande px" href={loginUrl}>
          Entrar com Discord
        </a>
        {import.meta.env.DEV && (
          <p className="dim bo-dev">
            Teste local (precisa de AUTH_DEV_LOGIN=true na API):{' '}
            <a href={devLoginUrl('admin')}>admin</a> · <a href={devLoginUrl('locutor')}>locutor</a>{' '}
            · <a href={devLoginUrl('pending')}>pedido pendente</a>
          </p>
        )}
      </div>
    </Window>
  );
}

function Panel({ user }: { user: User }) {
  const [tab, setTab] = useState<Tab>('cartinhas');
  const isAdmin = user.role === 'admin';
  return (
    <>
      {isAdmin && (
        <div className="bo-tabs" role="tablist" aria-label="Seções">
          <TabButton current={tab} value="cartinhas" onSelect={setTab}>
            Cartinhas
          </TabButton>
          <TabButton current={tab} value="acessos" onSelect={setTab}>
            Acessos
          </TabButton>
        </div>
      )}
      {tab === 'cartinhas' || !isAdmin ? <Letters /> : <Access me={user} />}
    </>
  );
}

function TabButton<T extends string>({
  current,
  value,
  onSelect,
  children,
}: {
  current: T;
  value: T;
  onSelect: (v: T) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={current === value}
      className={`bo-tab px ${current === value ? 'ativo' : ''}`}
      onClick={() => onSelect(value)}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- letters

const FILTERS: { status: LetterStatus; label: string }[] = [
  { status: 'new', label: 'Novas' },
  { status: 'read', label: 'Lidas' },
  { status: 'played', label: 'Tocadas' },
  { status: 'rejected', label: 'Rejeitadas' },
];

const ACTIONS: Record<LetterStatus, { to: LetterStatus; label: string; tone: string }[]> = {
  new: [
    { to: 'played', label: 'Tocada', tone: 'btn-verde' },
    { to: 'read', label: 'Lida', tone: 'btn-cinza' },
    { to: 'rejected', label: 'Rejeitar', tone: 'btn-vermelho' },
  ],
  read: [
    { to: 'played', label: 'Tocada', tone: 'btn-verde' },
    { to: 'new', label: 'Voltar pra novas', tone: 'btn-cinza' },
    { to: 'rejected', label: 'Rejeitar', tone: 'btn-vermelho' },
  ],
  played: [{ to: 'new', label: 'Voltar pra novas', tone: 'btn-cinza' }],
  rejected: [{ to: 'new', label: 'Restaurar', tone: 'btn-cinza' }],
};

function Letters() {
  const [status, setStatus] = useState<LetterStatus>('new');
  const letters = useLetters(status);
  const setLetter = useSetLetterStatus();
  const counts = letters.data?.counts;

  return (
    <Window
      title="CARTINHAS"
      subtitle="Atualiza sozinho a cada 15 segundos"
      aside={
        <div className="bo-filtros" role="tablist" aria-label="Filtrar cartinhas">
          {FILTERS.map((f) => (
            <TabButton key={f.status} current={status} value={f.status} onSelect={setStatus}>
              {f.label}
              {counts ? ` (${counts[f.status]})` : ''}
            </TabButton>
          ))}
        </div>
      }
    >
      <div className="bo-lista">
        {letters.isLoading && <p className="dim">Carregando…</p>}
        {letters.isError && <p className="aviso">Não deu pra carregar as cartinhas.</p>}
        {letters.data?.letters.length === 0 && (
          <p className="dim">
            {status === 'new' ? 'Nenhuma cartinha nova. Bora tocar música!' : 'Nada por aqui.'}
          </p>
        )}
        {setLetter.error instanceof Error && <p className="aviso">{setLetter.error.message}</p>}
        {letters.data?.letters.map((l) => (
          <article key={l.id} className="bo-carta">
            <span className="mini">
              <HabboAvatar nick={l.nick} size="s" />
            </span>
            <div className="bo-carta-txt">
              <p className="bo-carta-topo">
                <b>{l.nick}</b>
                <time dateTime={l.createdAt}>{formatLetterTime(l.createdAt)}</time>
              </p>
              <p className="bo-musica">♪ {l.song}</p>
              {l.message && <p className="bo-recado">“{l.message}”</p>}
            </div>
            <div className="bo-acoes">
              {ACTIONS[l.status].map((a) => (
                <button
                  key={a.to}
                  type="button"
                  className={`btn ${a.tone} px bo-mini`}
                  disabled={setLetter.isPending}
                  onClick={() => setLetter.mutate({ id: l.id, status: a.to })}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </article>
        ))}
      </div>
    </Window>
  );
}

// ---------------------------------------------------------------- access (admin)

function Access({ me }: { me: User }) {
  const staff = useStaff();
  const update = useUpdateStaff();
  const groups: { title: string; items: StaffMember[] }[] = [
    { title: 'Pedidos de acesso', items: staff.data?.filter((s) => s.status === 'pending') ?? [] },
    { title: 'Com acesso', items: staff.data?.filter((s) => s.status === 'active') ?? [] },
    { title: 'Sem acesso', items: staff.data?.filter((s) => s.status === 'disabled') ?? [] },
  ];

  const set = (s: StaffMember, change: Parameters<typeof update.mutate>[0]['change']) =>
    update.mutate({ id: s.id, change });

  return (
    <Window
      title="ACESSOS"
      subtitle="Quem entra no backoffice. Admin gere tudo; Locutor só vê as cartinhas."
    >
      <div className="bo-lista">
        {staff.isLoading && <p className="dim">Carregando…</p>}
        {staff.isError && <p className="aviso">Não deu pra carregar os acessos.</p>}
        {update.error instanceof Error && <p className="aviso">{update.error.message}</p>}
        {staff.data &&
          groups.map((g) => (
            <section key={g.title} className="bo-grupo">
              <h3 className="px">
                {g.title} <span className="dim">({g.items.length})</span>
              </h3>
              {g.items.length === 0 && <p className="dim">Ninguém aqui.</p>}
              {g.items.map((s) => (
                <div key={s.id} className="bo-pessoa">
                  {s.avatarUrl ? (
                    <img
                      src={s.avatarUrl}
                      alt=""
                      width={36}
                      height={36}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="bo-sem-foto" aria-hidden="true" />
                  )}
                  <div className="grow-wrap">
                    <b>
                      {s.name}
                      {s.id === me.id && <span className="dim"> (você)</span>}
                    </b>
                    <small>
                      {s.role ? ROLE_LABEL[s.role] : 'Sem papel'}
                      {s.lastLoginAt
                        ? ` · último acesso ${formatLetterTime(s.lastLoginAt)}`
                        : ` · pediu ${formatLetterTime(s.createdAt)}`}
                    </small>
                  </div>
                  {s.id !== me.id && (
                    <div className="bo-acoes">
                      {s.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-verde px bo-mini"
                            disabled={update.isPending}
                            onClick={() => set(s, { role: 'locutor', status: 'active' })}
                          >
                            Liberar como Locutor
                          </button>
                          <button
                            type="button"
                            className="btn btn-cinza px bo-mini"
                            disabled={update.isPending}
                            onClick={() => set(s, { role: 'admin', status: 'active' })}
                          >
                            Liberar como Admin
                          </button>
                          <button
                            type="button"
                            className="btn btn-vermelho px bo-mini"
                            disabled={update.isPending}
                            onClick={() => set(s, { status: 'disabled' })}
                          >
                            Recusar
                          </button>
                        </>
                      )}
                      {s.status === 'active' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-cinza px bo-mini"
                            disabled={update.isPending}
                            onClick={() =>
                              set(s, { role: s.role === 'admin' ? 'locutor' : 'admin' })
                            }
                          >
                            {s.role === 'admin' ? 'Tornar Locutor' : 'Tornar Admin'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-vermelho px bo-mini"
                            disabled={update.isPending}
                            onClick={() => {
                              if (window.confirm(`Remover o acesso de ${s.name}?`))
                                set(s, { status: 'disabled' });
                            }}
                          >
                            Remover acesso
                          </button>
                        </>
                      )}
                      {s.status === 'disabled' && (
                        <button
                          type="button"
                          className="btn btn-verde px bo-mini"
                          disabled={update.isPending}
                          onClick={() => set(s, { role: s.role ?? 'locutor', status: 'active' })}
                        >
                          Devolver acesso ({ROLE_LABEL[s.role ?? 'locutor']})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          ))}
      </div>
    </Window>
  );
}
