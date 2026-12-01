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
} as const;
