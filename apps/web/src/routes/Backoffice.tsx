import {
  HABBO_NICK_REGEX,
  INVITE_TOKEN_REGEX,
  type LetterStatus,
  type Me,
  type StaffMember,
  type StaffRole,
} from '@radio-tora/shared';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  devInviteUrl,
  devLoginUrl,
  inviteLoginUrl,
  loginUrl,
  useCreateInvite,
  useInvites,
  useLetters,
  useLogout,
  useMe,
  useRevokeInvite,
  useSetHabboNick,
  useSetLetterStatus,
  useStaff,
  useUpdateStaff,
} from '../api/backoffice';
import { HabboAvatar } from '../components/HabboAvatar';
import { TreeIcon } from '../components/Icons';
import { Window } from '../components/Window';
import { formatDateTime, formatLetterTime } from '../lib/time';
import { ApplicationsAdmin } from './backoffice/ApplicationsAdmin';
import { EventsAdmin } from './backoffice/EventsAdmin';
import { SupportersAdmin } from './backoffice/SupportersAdmin';
import { TeamAdmin } from './backoffice/TeamAdmin';

type User = Me['user'];
type Tab = 'cartinhas' | 'equipe' | 'eventos' | 'apoiadores' | 'candidaturas' | 'acessos';

const ROLE_LABEL: Record<StaffRole, string> = { admin: 'Admin', locutor: 'Locutor' };

const LOGIN_ERRORS: Record<string, string> = {
  login: 'Não deu pra entrar agora. Tenta de novo.',
  cancelado: 'Login cancelado.',
  indisponivel: 'O login com Discord ainda não foi ligado. Tenta de novo mais tarde.',
  'sem-acesso':
    'Essa conta do Discord não faz parte da equipe. Para entrar, peça um convite a um admin da rádio.',
  'convite-invalido':
    'Esse convite não vale mais: já foi usado, expirou ou foi cancelado. Peça outro a um admin.',
};

const isInvitePage = window.location.pathname.replace(/\/$/, '') === '/backoffice/convite';

/** Reads the invite token from the link (#...) once and removes it from the address bar. */
function takeInviteToken(): string | null {
  const token = window.location.hash.slice(1);
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  return INVITE_TOKEN_REGEX.test(token) ? token : null;
}

/** Team area: letters for everyone, access management for admins. */
export function Backoffice() {
  const me = useMe();
  const [editingNick, setEditingNick] = useState(false);
  const [inviteToken] = useState(() => (isInvitePage ? takeInviteToken() : null));

  useEffect(() => {
    // Already on the team: the invite page just leads to the backoffice.
    if (me.data && isInvitePage) window.history.replaceState(null, '', '/backoffice');
  }, [me.data]);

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
      <BoHeader user={me.data ?? null} onEditNick={() => setEditingNick(true)} />
      <main className="bo">
        {me.isLoading && <p className="bo-msg">Carregando…</p>}
        {me.isError && (
          <p className="bo-msg">Não deu pra falar com a rádio. Tenta de novo já já.</p>
        )}
        {me.data === null && (isInvitePage ? <InviteLanding token={inviteToken} /> : <Login />)}
        {me.data && (!me.data.habboNick || editingNick) && (
          <HabboStep current={me.data.habboNick} onDone={() => setEditingNick(false)} />
        )}
        {me.data?.habboNick && !editingNick && <Panel user={me.data} />}
      </main>
    </>
  );
}

function BoHeader({ user, onEditNick }: { user: User | null; onEditNick: () => void }) {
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
              <PersonPicture person={user} variant="small" />
              <span>
                {user.habboNick ?? user.name} · {ROLE_LABEL[user.role]}
              </span>
              {user.habboNick && (
                <button type="button" className="btn btn-cinza px bo-mini" onClick={onEditNick}>
                  Meu nick
                </button>
              )}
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
          <p className="aviso" role="status">
            {message}
          </p>
        )}
        <p>
          Entre com a sua conta do Discord. Para o primeiro acesso, você precisa do link de convite
          que um admin da rádio te mandou.
        </p>
        <a className="btn btn-vermelho btn-grande px" href={loginUrl}>
          Entrar com Discord
        </a>
        {import.meta.env.DEV && (
          <p className="dim bo-dev">
            Teste local (precisa de AUTH_DEV_LOGIN=true na API):{' '}
            <a href={devLoginUrl('admin')}>admin</a> · <a href={devLoginUrl('locutor')}>locutor</a>
          </p>
        )}
      </div>
    </Window>
  );
}

function InviteLanding({ token }: { token: string | null }) {
  return (
    <Window title="CONVITE PRA EQUIPE" subtitle="Rádio Tora" className="bo-login">
      <div className="bo-login-in">
        {token ? (
          <>
            <p className="bo-ok">Você foi convidado pra equipe da Rádio Tora!</p>
            <p>
              Entre com a sua conta do Discord pra aceitar. O convite vale uma vez só; depois disso
              é só entrar com o Discord pelo endereço <b>/backoffice</b>.
            </p>
            <a className="btn btn-vermelho btn-grande px" href={inviteLoginUrl(token)}>
              Aceitar com Discord
            </a>
            {import.meta.env.DEV && (
              <p className="dim bo-dev">
                Teste local: <a href={devInviteUrl(token)}>aceitar sem Discord</a>
              </p>
            )}
          </>
        ) : (
          <>
            <p className="aviso">Esse link de convite está incompleto.</p>
            <p>Abra o link exatamente como o admin mandou, ou peça um novo.</p>
          </>
        )}
      </div>
    </Window>
  );
}

/**
 * Habbo avatar when the nick is linked, otherwise the Discord picture.
 * - small (header): only the head, at its real size.
 * - card (lists): head and chest, the same frame the public site uses.
 * Habbo pixel art is never scaled (it blurs).
 */
function PersonPicture({ person, variant }: { person: StaffMember; variant: 'small' | 'card' }) {
  if (person.habboNick) {
    return variant === 'card' ? (
      <span className="mini">
        <HabboAvatar nick={person.habboNick} size="m" />
      </span>
    ) : (
      <span className="bo-cabeca">
        <HabboAvatar nick={person.habboNick} size="s" headOnly />
      </span>
    );
  }
  const px = variant === 'card' ? 48 : 28;
  if (person.avatarUrl) {
    return (
      <img
        className="bo-foto"
        src={person.avatarUrl}
        alt=""
        width={px}
        height={px}
        referrerPolicy="no-referrer"
      />
    );
  }
  return <span className="bo-sem-foto" style={{ width: px, height: px }} aria-hidden="true" />;
}

/** First access (and "Meu nick"): link the Discord account to a Habbo nick. */
function HabboStep({ current, onDone }: { current: string | null; onDone: () => void }) {
  const save = useSetHabboNick();
  const [nick, setNick] = useState(current ?? '');
  const [preview, setPreview] = useState(current ?? '');

  useEffect(() => {
    const id = window.setTimeout(() => setPreview(nick.trim()), 500);
    return () => window.clearTimeout(id);
  }, [nick]);

  const valid = HABBO_NICK_REGEX.test(nick.trim());
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    save.mutate(nick.trim(), { onSuccess: onDone });
  };

  return (
    <Window
      title={current ? 'TROCAR NICK DO HABBO' : 'SEU NICK NO HABBO'}
      subtitle="Pra equipe saber quem é quem no hotel"
      className="bo-login"
    >
      <form className="bo-login-in bo-nick" onSubmit={onSubmit}>
        {!current && <p>Antes de entrar, diga qual é o seu nick no Habbo. Dá pra trocar depois.</p>}
        <div className="bo-nick-linha">
          <span className="mini">
            {HABBO_NICK_REGEX.test(preview) && <HabboAvatar nick={preview} size="m" />}
          </span>
          <label>
            Nick no Habbo
            <input
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              maxLength={32}
              required
              autoComplete="nickname"
              placeholder="Seu nick"
            />
          </label>
        </div>
        {save.error instanceof Error && <p className="aviso">{save.error.message}</p>}
        {nick && !valid && (
          <p className="aviso">Esse nick tem caracteres que o Habbo não aceita.</p>
        )}
        <div className="bo-acoes bo-acoes-esq">
          <button type="submit" className="btn btn-vermelho px" disabled={!valid || save.isPending}>
            {save.isPending ? 'Conferindo no Habbo…' : 'Salvar'}
          </button>
          {current && (
            <button type="button" className="btn btn-cinza px" onClick={onDone}>
              Cancelar
            </button>
          )}
        </div>
      </form>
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
          <TabButton current={tab} value="equipe" onSelect={setTab}>
            Equipe
          </TabButton>
          <TabButton current={tab} value="eventos" onSelect={setTab}>
            Eventos
          </TabButton>
          <TabButton current={tab} value="apoiadores" onSelect={setTab}>
            Apoiadores
          </TabButton>
          <TabButton current={tab} value="candidaturas" onSelect={setTab}>
            Candidaturas
          </TabButton>
          <TabButton current={tab} value="acessos" onSelect={setTab}>
            Acessos
          </TabButton>
        </div>
      )}
      {(tab === 'cartinhas' || !isAdmin) && <Letters />}
      {isAdmin && tab === 'equipe' && <TeamAdmin />}
      {isAdmin && tab === 'eventos' && <EventsAdmin />}
      {isAdmin && tab === 'apoiadores' && <SupportersAdmin />}
      {isAdmin && tab === 'candidaturas' && <ApplicationsAdmin />}
      {isAdmin && tab === 'acessos' && <Access me={user} />}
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
              <HabboAvatar nick={l.nick} size="m" />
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
        <Invites />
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
                  <PersonPicture person={s} variant="card" />
                  <div className="grow-wrap">
                    <b>
                      {s.habboNick ?? s.name}
                      {s.id === me.id && <span className="dim"> (você)</span>}
                    </b>
                    <small>
                      {s.habboNick ? `Discord: ${s.name}` : 'Ainda sem nick do Habbo'} ·{' '}
                      {ROLE_LABEL[s.role]}
                      {s.lastLoginAt && ` · último acesso ${formatLetterTime(s.lastLoginAt)}`}
                    </small>
                  </div>
                  {s.id !== me.id && (
                    <div className="bo-acoes">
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
                          onClick={() => set(s, { status: 'active' })}
                        >
                          Devolver acesso ({ROLE_LABEL[s.role]})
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

function Invites() {
  const invites = useInvites();
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const [copied, setCopied] = useState(false);
  const created = create.data;

  const newInvite = (role: StaffRole) => {
    setCopied(false);
    create.mutate(role);
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="bo-grupo">
      <h3 className="px">Convidar</h3>
      <p className="dim">
        Gere um link e mande pra pessoa (Discord, WhatsApp…). Ele vale uma vez só, por 24 horas.
        Depois do primeiro acesso, ela entra sempre com o próprio Discord.
      </p>
      <div className="bo-acoes bo-acoes-esq">
        <button
          type="button"
          className="btn btn-verde px bo-mini"
          disabled={create.isPending}
          onClick={() => newInvite('locutor')}
        >
          Convidar Locutor
        </button>
        <button
          type="button"
          className="btn btn-cinza px bo-mini"
          disabled={create.isPending}
          onClick={() => newInvite('admin')}
        >
          Convidar Admin
        </button>
      </div>
      {create.error instanceof Error && <p className="aviso">{create.error.message}</p>}
      {created && (
        <div className="bo-convite">
          <p>
            Link pra <b>{ROLE_LABEL[created.invite.role]}</b>. <b>Copie agora:</b> por segurança ele
            não aparece de novo.
          </p>
          <div className="bo-convite-link">
            <input
              readOnly
              value={created.url}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Link do convite"
            />
            <button
              type="button"
              className="btn btn-vermelho px bo-mini"
              onClick={() => copy(created.url)}
            >
              {copied ? 'Copiado!' : 'Copiar'}
            </button>
          </div>
        </div>
      )}
      {(invites.data?.length ?? 0) > 0 && (
        <>
          <p className="dim">Convites abertos (ainda não usados):</p>
          {invites.data?.map((i) => (
            <div key={i.id} className="bo-pessoa">
              <div className="grow-wrap">
                <b>Convite pra {ROLE_LABEL[i.role]}</b>
                <small>
                  criado {formatLetterTime(i.createdAt)}
                  {i.createdBy && ` por ${i.createdBy}`} · vale até {formatDateTime(i.expiresAt)}
                </small>
              </div>
              <div className="bo-acoes">
                <button
                  type="button"
                  className="btn btn-vermelho px bo-mini"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(i.id)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
