import { loadEnv } from '../env';
import { logger } from '../lib/logger';
import { TeamRepository } from '../modules/team/repository';
import { openDatabase } from './client';
import { seedTeam } from './seed-data';

const env = loadEnv();
const db = openDatabase(env.DATABASE_PATH);
const team = new TeamRepository(db);

if (team.count() === 0) {
  team.replaceAll(seedTeam);
  logger.info('seed_team', { members: seedTeam.length });
} else logger.info('seed_team_skipped', { reason: 'tabela já tem dados' });

db.close();
