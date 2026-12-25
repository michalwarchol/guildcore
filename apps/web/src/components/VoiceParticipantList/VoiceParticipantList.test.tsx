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
        onVolumeChange={vi.fn()}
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
        onVolumeChange={vi.fn()}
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

  it('changes how loud a person is, without other actions', () => {
    const onVolumeChange = vi.fn();
    render(
      <VoiceParticipantList
        channelName="Raid"
        participants={[ada, { ...bea, volume: 60 }]}
        onDisconnect={vi.fn()}
        onVolumeChange={onVolumeChange}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Voice actions for Bea' }),
    );
    const slider = screen.getByRole('slider', { name: 'Volume' });
    expect(slider).toHaveAttribute('aria-valuetext', '60%');
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '0' } });
    expect(onVolumeChange).toHaveBeenCalledWith('bea', 0);
    expect(slider).toBeInTheDocument();
  });

  it('offers moderators the volume and disconnecting', () => {
    render(
      <VoiceParticipantList
        channelName="Raid"
        participants={[{ ...bea, volume: 0, canDisconnect: true }]}
        onDisconnect={vi.fn()}
        onVolumeChange={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Voice actions for Bea' }),
    );
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveValue('0');
    expect(
      screen.getByRole('menuitem', { name: 'Disconnect from voice' }),
    ).toBeInTheDocument();
  });
});
