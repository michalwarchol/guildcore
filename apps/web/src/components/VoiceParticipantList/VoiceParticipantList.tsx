import type { MemberTier } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MemberName } from '../MemberName/MemberName';
import { MenuButton } from '../MenuButton/MenuButton';
import { RangeInput } from '../RangeInput/RangeInput';
import styles from './VoiceParticipantList.module.scss';

export type VoiceListEntry = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  tier?: MemberTier;
  /** Known only to people in the same call. */
  muted?: boolean;
  speaking?: boolean;
  /** The reader may take this person out of the channel. */
  canDisconnect?: boolean;
  /** How loud the reader hears them, in percent; set when they may change it. */
  volume?: number;
};

export type VoiceParticipantListProps = {
  channelName: string;
  participants: readonly VoiceListEntry[];
  onDisconnect: (userId: string) => void;
  onVolumeChange: (userId: string, volume: number) => void;
};

/** The people in one voice channel, shown under it in the sidebar. */
export function VoiceParticipantList({
  channelName,
  participants,
  onDisconnect,
  onVolumeChange,
}: VoiceParticipantListProps): React.JSX.Element {
  return (
    <ul className={styles.list} aria-label={`In ${channelName}`}>
      {participants.map((person) => (
        <li
          key={person.userId}
          className={styles.person}
          data-speaking={person.speaking ? 'true' : undefined}
        >
          <span className={styles.avatar}>
            <Avatar
              name={person.displayName}
              src={person.avatarUrl}
              size="sm"
              decorative
            />
          </span>
          <MemberName className={styles.name} tier={person.tier}>
            {person.displayName}
          </MemberName>
          {person.muted ? (
            <span className={styles.muted} role="img" aria-label="Muted">
              <Icon name={Icons.MicrophoneOff} />
            </span>
          ) : null}
          {person.canDisconnect || person.volume !== undefined ? (
            <span className={styles.actions}>
              <MenuButton
                label={`Voice actions for ${person.displayName}`}
                header={
                  person.volume === undefined ? undefined : (
                    <RangeInput
                      id={`voice-volume-${person.userId}`}
                      label="Volume"
                      min={0}
                      max={100}
                      step={5}
                      value={person.volume}
                      formatValue={(volume) => `${volume}%`}
                      onChange={(volume) =>
                        onVolumeChange(person.userId, volume)
                      }
                    />
                  )
                }
                options={
                  person.canDisconnect
                    ? [
                        {
                          id: 'disconnect',
                          label: 'Disconnect from voice',
                          variant: 'danger',
                          onClick: () => onDisconnect(person.userId),
                        },
                      ]
                    : []
                }
              />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
