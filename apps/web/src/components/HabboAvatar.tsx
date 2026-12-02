import { HABBO_NICK_REGEX, habboAvatarUrl } from '@radio-tora/shared';
import { useState } from 'react';
import { config } from '../lib/config';

/** Official Habbo avatar. Invalid nicks or missing avatars render an empty box. */
export function HabboAvatar({
  nick,
  size = 'l',
  headOnly = false,
  className,
}: {
  nick: string;
  size?: 's' | 'm' | 'l';
  /** Only the head (small square pictures, e.g. the backoffice). */
  headOnly?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !HABBO_NICK_REGEX.test(nick) || nick.startsWith('[')) {
    return <span className={`avatar-vazio ${className ?? ''}`} aria-hidden="true" />;
  }
  return (
    <img
      className={`pixel ${className ?? ''}`}
      src={habboAvatarUrl(nick, { hotel: config.hotel, size, headOnly })}
      alt={`Avatar de ${nick}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
