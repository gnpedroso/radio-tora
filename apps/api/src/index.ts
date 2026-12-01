import { createApp } from './app';
import { openDatabase } from './db/client';
import { loadEnv } from './env';
import { logger } from './lib/logger';
import { DiscordNotifier } from './modules/letters/discord';

const env = loadEnv();
const db = openDatabase(env.DATABASE_PATH);
const { app, nowPlaying, letters, discord, shutdown } = createApp({ env, db });

nowPlaying.start();

// Limpeza diária das cartinhas antigas.
const DAY = 24 * 60 * 60 * 1000;
const purge = () => {
  const removed = letters.purgeOlderThan(env.LETTER_RETENTION_DAYS * DAY);
  if (removed) logger.info('letters_purged', { removed });
};
purge();
const purgeTimer = setInterval(purge, DAY);

const server = Bun.serve({
  hostname: env.HOST,
  port: env.PORT,
  fetch: app.fetch,
  // SSE fica aberto; o heartbeat (25s) mantém a conexão viva.
  idleTimeout: 60,
  maxRequestBodySize: 64 * 1024,
});

logger.info('api_started', { url: `http://${server.hostname}:${server.port}`, env: env.NODE_ENV });

if (discord) logger.info('discord_enabled');

const stop = async (signal: string) => {
  logger.info('api_stopping', { signal });
  clearInterval(purgeTimer);
  shutdown();
  server.stop();
  // Dá até 3s para as cartinhas pendentes chegarem no Discord.
  if (discord instanceof DiscordNotifier) {
    await Promise.race([discord.flush(), new Promise((r) => setTimeout(r, 3000))]);
  }
  db.close();
  process.exit(0);
};
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
