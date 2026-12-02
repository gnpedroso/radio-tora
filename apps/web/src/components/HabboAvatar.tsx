import {
  HABBO_FIGURE_REGEX,
  HABBO_NICK_REGEX,
  habboAvatarUrl,
  habboFigureUrl,
} from '@radio-tora/shared';
import { useState } from 'react';
import { config } from '../lib/config';

type Size = 's' | 'm' | 'l';

/** Official Habbo avatar. Invalid nicks or missing avatars render an empty box. */
export function HabboAvatar({
  nick,
  size = 'l',
  headOnly = false,
  className,
}: {
  nick: string;
  size?: Size;
  /** Only the head (small square pictures, e.g. the backoffice). */
  headOnly?: boolean;
  className?: string;
}) {
  const valid = HABBO_NICK_REGEX.test(nick) && !nick.startsWith('[');
  return (
    <HabboImage
      src={valid ? habboAvatarUrl(nick, { hotel: config.hotel, size, headOnly }) : null}
      alt={`Avatar de ${nick}`}
      className={className}
    />
  );
}

/** The AutoDJ: a Habbo lumberjack drawn from `config.autoDjFigure` (no account behind it). */
export function AutoDjAvatar({ size = 'l', className }: { size?: Size; className?: string }) {
  const valid = HABBO_FIGURE_REGEX.test(config.autoDjFigure);
  return (
    <HabboImage
      src={valid ? habboFigureUrl(config.autoDjFigure, { hotel: config.hotel, size }) : null}
      alt="O lenhador do AutoDJ"
      className={className}
    />
  );
}

function HabboImage({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={`avatar-vazio ${className ?? ''}`} aria-hidden="true" />;
  }
  return (
    <img
      className={`pixel ${className ?? ''}`}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
