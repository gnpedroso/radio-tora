import { HABBO_NICK_REGEX, LETTER_COOLDOWN_SECONDS, LIMITS } from '@radio-tora/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { useSendLetter } from '../api/hooks';
import { storage } from '../lib/storage';
import { formatCountdown } from '../lib/time';
import { HammerIcon } from './Icons';

const NICK_KEY = 'radiotora:nick';
const NEXT_KEY = 'radiotora:next-letter-at';

/** Timestamp (ms) when the next letter is allowed, remembered across reloads. */
function readNextAt(): number {
  const value = Number(storage.get(NEXT_KEY));
  return Number.isFinite(value) ? value : 0;
}

/** Seconds left until the next letter; ticks every second while waiting. */
function useCooldown() {
  const [nextAt, setNextAt] = useState(readNextAt);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (nextAt <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= nextAt) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [nextAt]);

  const start = (seconds: number) => {
    const at = Date.now() + seconds * 1000;
    storage.set(NEXT_KEY, String(at));
    setNow(Date.now());
    setNextAt(at);
  };

  return { secondsLeft: Math.max(0, Math.ceil((nextAt - now) / 1000)), start };
}

const NAIL_MS = 2800;

/** After sending: the letter gets nailed to the board (three hammer hits). */
function NailedLetter({ song }: { song: string }) {
  return (
    <div className="mural" aria-hidden="true">
      <div className="mural-tabua">
        <div className="mural-papel">
          <i className="prego" />
          <span>♪ {song}</span>
        </div>
        <HammerIcon className="martelo" size={34} />
        <span className="toc toc-1">TOC</span>
        <span className="toc toc-2">TOC</span>
        <span className="toc toc-3">TOC!</span>
      </div>
    </div>
  );
}

export function LetterForm({ onSent }: { onSent: (msg: string) => void }) {
  const send = useSendLetter();
  const cooldown = useCooldown();
  const [error, setError] = useState<string | null>(null);
  const [nailed, setNailed] = useState<string | null>(null);
  const waiting = cooldown.secondsLeft > 0;

  useEffect(() => {
    if (!nailed) return;
    const id = window.setTimeout(() => setNailed(null), NAIL_MS);
    return () => window.clearTimeout(id);
  }, [nailed]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (waiting) return;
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
      cooldown.start(LETTER_COOLDOWN_SECONDS);
      form.reset();
      const nickInput = form.elements.namedItem('nick');
      if (nickInput instanceof HTMLInputElement) nickInput.value = nick;
      setNailed(song.trim().slice(0, 40));
      onSent('Cartinha pregada no mural! Fica de ouvido na rádio.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429 && err.retryAfter) {
        cooldown.start(err.retryAfter);
      }
      setError(err instanceof Error ? err.message : 'A serra travou: não deu pra enviar agora.');
    }
  }

  return (
    <form className="cartinha" onSubmit={onSubmit}>
      {nailed && <NailedLetter song={nailed} />}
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
      {/* Honeypot: invisible to people, bots tend to fill it. */}
      <label className="hp" aria-hidden="true">
        Site
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      {error && !waiting && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
      {waiting && (
        <p className="aviso" role="status">
          O locutor já recebeu sua cartinha. Dá pra mandar outra em{' '}
          {formatCountdown(cooldown.secondsLeft)}.
        </p>
      )}
      <button className="btn btn-vermelho px" type="submit" disabled={send.isPending || waiting}>
        {send.isPending
          ? 'Embrulhando…'
          : waiting
            ? `Próxima em ${formatCountdown(cooldown.secondsLeft)}`
            : 'Enviar cartinha'}
      </button>
    </form>
  );
}
