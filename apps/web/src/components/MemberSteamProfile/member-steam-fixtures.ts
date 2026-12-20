import type { MemberSteamProfile } from '../../api/steam';
import { sampleGames } from '../SteamGameList/steam-game-fixtures';

/** A public profile with a readable library, for stories and tests. */
export const publicSteamProfile: MemberSteamProfile = {
  profile: {
    personaName: 'rowan_ash',
    avatarUrl: null,
    profileUrl: 'https://steamcommunity.com/id/rowan_ash/',
    visibility: 'public',
    playing: { gameId: '730', name: 'Counter-Strike 2' },
  },
  games: {
    status: 'visible',
    recent: sampleGames.slice(0, 2),
    shared: sampleGames.slice(1),
    viewerLibrary: 'visible',
  },
};
