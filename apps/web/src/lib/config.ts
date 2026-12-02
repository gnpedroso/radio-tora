import { HABBO_HOTELS, type HabboHotel } from '@radio-tora/shared';

const apiUrl = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const hotelEnv = import.meta.env.VITE_HABBO_HOTEL;

export const config = {
  apiUrl,
  hotel: (HABBO_HOTELS as readonly string[]).includes(hotelEnv ?? '')
    ? (hotelEnv as HabboHotel)
    : ('com.br' as HabboHotel),
  christmas: (import.meta.env.VITE_CHRISTMAS ?? 'true') !== 'false',
  christmasDate: { month: 12, day: 25 },
  timeZone: 'America/Sao_Paulo',
  /**
   * AutoDJ's avatar: a Habbo lumberjack drawn from this outfit recipe (no account behind it).
   * To change it: dress a character in the hotel, then copy its "figureString" from
   * https://www.habbo.com.br/api/public/users?name=<nick>
   */
  autoDjFigure:
    'hr-3247-1401.hd-3093-1.ch-3059-1429.lg-270-109.sh-3252-1325-1408.ha-3150-1429-1320.ea-1401-1410.fa-1205-1330',
} as const;
