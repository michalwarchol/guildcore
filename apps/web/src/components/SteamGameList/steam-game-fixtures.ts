import type { SteamGame } from '../../api/steam';

/** Sample games for stories and tests. Icons are left out: no network. */
export const sampleGames: SteamGame[] = [
  {
    appId: 730,
    name: 'Counter-Strike 2',
    iconUrl: null,
    playtimeMinutes: 48_120,
    playtime2WeeksMinutes: 610,
  },
  {
    appId: 570,
    name: 'Dota 2',
    iconUrl: null,
    playtimeMinutes: 12_400,
    playtime2WeeksMinutes: 95,
  },
  {
    appId: 1_086_940,
    name: "Baldur's Gate 3",
    iconUrl: null,
    playtimeMinutes: 7_260,
    playtime2WeeksMinutes: 0,
  },
  {
    appId: 440,
    name: 'Team Fortress 2',
    iconUrl: null,
    playtimeMinutes: 40,
    playtime2WeeksMinutes: 0,
  },
];
