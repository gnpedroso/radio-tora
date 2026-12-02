import { z } from 'zod';

/**
 * Discord OAuth2 (authorization code flow, confidential client, scope `identify`).
 * We only read the user's id, name and avatar. The Discord access token is used once
 * and never stored.
 */
export type DiscordProfile = { id: string; name: string; avatarHash: string | null };

export interface DiscordOAuth {
  authorizeUrl(state: string): string;
  /** Exchanges the code for the user's profile. Throws on any failure. */
  profileFromCode(code: string): Promise<DiscordProfile>;
}

const tokenSchema = z.object({ access_token: z.string().min(1), token_type: z.string() });
const userSchema = z.object({
  id: z.string().regex(/^\d{5,25}$/),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
});

/** Display name without control characters, at most 64 characters. */
export function cleanName(raw: string): string {
  const name = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (name || 'Sem nome').slice(0, 64);
}

const API = 'https://discord.com/api/v10';

export class DiscordOAuthClient implements DiscordOAuth {
  constructor(
    private readonly cfg: { clientId: string; clientSecret: string; redirectUri: string },
  ) {}

  authorizeUrl(state: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.cfg.clientId,
      scope: 'identify',
      state,
      redirect_uri: this.cfg.redirectUri,
      prompt: 'none',
    });
    return `https://discord.com/oauth2/authorize?${params.toString()}`;
  }

  async profileFromCode(code: string): Promise<DiscordProfile> {
    const tokenRes = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.cfg.redirectUri,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!tokenRes.ok) throw new Error(`discord_token_http_${tokenRes.status}`);
    const token = tokenSchema.parse(await tokenRes.json());

    const userRes = await fetch(`${API}/users/@me`, {
      headers: { authorization: `Bearer ${token.access_token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!userRes.ok) throw new Error(`discord_user_http_${userRes.status}`);
    const user = userSchema.parse(await userRes.json());
    return {
      id: user.id,
      name: cleanName(user.global_name || user.username),
      avatarHash: user.avatar ?? null,
    };
  }
}
