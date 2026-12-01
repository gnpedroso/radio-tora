import { HABBO_NICK_REGEX, LIMITS } from '@radio-tora/shared';
import { type FormEvent, useState } from 'react';
import { useSendLetter } from '../api/hooks';
import { storage } from '../lib/storage';

const NICK_KEY = 'radiotora:nick';

export function LetterForm({ onSent }: { onSent: (msg: string) => void }) {
  const send = useSendLetter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const nick = String(data.get('nick') ?? '').trim();
    const song = String(data.get('song') ?? '');
    const message = String(data.get('message') ?? '');
    const website = String(data.get('website') ?? '');

    if (!HABBO_NICK_REGEX.test(nick)) {
      setError('Confere o seu nick do Habbo.');
      return;
    }
    setError(null);
    try {
      await send.mutateAsync({ nick, song, message, website });
      storage.set(NICK_KEY, nick);
      form.reset();
      const nickInput = form.elements.namedItem('nick');
      if (nickInput instanceof HTMLInputElement) nickInput.value = nick;
      onSent('Cartinha entregue! Fica de ouvido na rádio.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não deu pra enviar agora.');
    }
  }

  return (
    <form className="cartinha" onSubmit={onSubmit}>
      <label>
        Seu nick
        <input
          name="nick"
          required
          maxLength={LIMITS.nick}
          placeholder="Habbo"
          autoComplete="nickname"
          defaultValue={storage.get(NICK_KEY) ?? ''}
        />
      </label>
      <label>
        Música
        <input
          name="song"
          required
          minLength={2}
          maxLength={LIMITS.song}
          placeholder="Artista — música"
        />
      </label>
      <label>
        Recado <span className="opcional">(opcional)</span>
        <input name="message" maxLength={LIMITS.message} placeholder="Feliz Natal, lenhadores!" />
      </label>
      {/* Honeypot: invisível para pessoas, bots costumam preencher. */}
      <label className="hp" aria-hidden="true">
        Site
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-vermelho px" type="submit" disabled={send.isPending}>
        {send.isPending ? 'Embrulhando…' : 'Enviar cartinha'}
      </button>
    </form>
  );
}
