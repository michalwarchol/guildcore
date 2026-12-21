import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VoiceParticipantList } from './VoiceParticipantList';

const ada = { userId: 'ada', displayName: 'Ada', avatarUrl: null };
const bea = { userId: 'bea', displayName: 'Bea', avatarUrl: null };

describe('VoiceParticipantList', () => {
  it('shows who is speaking and who is muted', () => {
    render(
      <VoiceParticipantList
        channelName="Raid"
        participants={[
          { ...ada, speaking: true },
          { ...bea, muted: true },
        ]}
        onDisconnect={vi.fn()}
      />,
    );

    expect(screen.getByRole('list', { name: 'In Raid' })).toBeInTheDocument();
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveAttribute('data-speaking', 'true');
    expect(second).not.toHaveAttribute('data-speaking');
    expect(second).toContainElement(screen.getByRole('img', { name: 'Muted' }));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('disconnects a person from their menu', () => {
    const onDisconnect = vi.fn();
    render(
      <VoiceParticipantList
        channelName="Raid"
        participants={[ada, { ...bea, canDisconnect: true }]}
        onDisconnect={onDisconnect}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Voice actions for Bea' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Disconnect from voice' }),
    );
    expect(onDisconnect).toHaveBeenCalledWith('bea');
  });
});
