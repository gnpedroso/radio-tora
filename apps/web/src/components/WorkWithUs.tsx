import { APPLICATION_LIMITS, HABBO_NICK_REGEX, LIMITS } from '@radio-tora/shared';
import { type FormEvent, useState } from 'react';
import { useApply } from '../api/hooks';
import { Window } from './Window';

/** "Venha trabalhar conosco": nick + a few words; admins read it in the backoffice. */
export function WorkWithUs({ onSent }: { onSent: (msg: string) => void }) {
  const apply = useApply();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [length, setLength] = useState(0);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const nick = String(data.get('nick') ?? '').trim();
    const message = String(data.get('message') ?? '');
    const website = String(data.get('website') ?? '');
    if (!HABBO_NICK_REGEX.test(nick)) {
      setError('Confere o seu nick do Habbo.');
      return;
    }
    if (message.trim().length < APPLICATION_LIMITS.minMessage) {
      setError(
        `Conta um pouco mais sobre você (mínimo ${APPLICATION_LIMITS.minMessage} caracteres).`,
      );
      return;
    }
    setError(null);
    try {
      await apply.mutateAsync({ nick, message, website });
      form.reset();
      setLength(0);
      setSent(true);
      onSent('Candidatura enviada! A equipe vai ler com carinho.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A serra travou: não deu pra enviar agora.');
    }
  }

  return (
    <Window
      id="trabalhe"
      title="VENHA TRABALHAR CONOSCO"
      subtitle="Locução, moderação, eventos… conta pra gente o que você curte fazer!"
    >
      <form className="cartinha trabalhe" onSubmit={onSubmit}>
        {sent ? (
          <p className="bo-ok" role="status">
            Recebemos a sua candidatura! A equipe vai ler e falar com você no Habbo.
          </p>
        ) : (
          <>
            <label>
              Seu nick no Habbo
              <input name="nick" required maxLength={LIMITS.nick} placeholder="Habbo" />
            </label>
            <label>
              Sobre você{' '}
              <span className="opcional">
                ({length}/{APPLICATION_LIMITS.message})
              </span>
              <textarea
                name="message"
                required
                rows={5}
                minLength={APPLICATION_LIMITS.minMessage}
                maxLength={APPLICATION_LIMITS.message}
                placeholder="Em que você quer ajudar? Já fez algo parecido? Quando costuma estar on?"
                onChange={(e) => setLength(e.target.value.length)}
              />
            </label>
            {/* Honeypot: invisible to people, bots tend to fill it. */}
            <label className="hp" aria-hidden="true">
              Site
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
            {error && (
              <p className="aviso" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-vermelho px" type="submit" disabled={apply.isPending}>
              {apply.isPending ? 'Enviando…' : 'Enviar candidatura'}
            </button>
          </>
        )}
      </form>
    </Window>
  );
}
