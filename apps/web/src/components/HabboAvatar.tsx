import { HABBO_NICK_REGEX, habboAvatarUrl } from '@radio-tora/shared';
import { useState } from 'react';
import { config } from '../lib/config';

/** Avatar oficial do Habbo. Nicks inválidos ou sem avatar mostram um espaço vazio. */
export function HabboAvatar({
  nick,
  size = 'l',
  className,
}: {
  nick: string;
  size?: 's' | 'm' | 'l';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !HABBO_NICK_REGEX.test(nick) || nick.startsWith('[')) {
    return <span className={`avatar-vazio ${className ?? ''}`} aria-hidden="true" />;
  }
  return (
    <img
      className={`pixel ${className ?? ''}`}
      src={habboAvatarUrl(nick, { hotel: config.hotel, size })}
      alt={`Avatar de ${nick}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
