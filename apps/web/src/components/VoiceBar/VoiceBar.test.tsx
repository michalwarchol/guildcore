import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playSound } from '../../voice/sounds';
import { defaultVoiceSettings } from '../../voice/voice-settings';
import { VoiceBar, type VoiceBarProps } from './VoiceBar';

vi.mock('../../voice/sounds', () => ({ playSound: vi.fn() }));

function renderBar(props: Partial<VoiceBarProps> = {}) {
  const handlers = {
    onToggleMute: vi.fn(),
    onToggleDeafen: vi.fn(),
    onEnableSound: vi.fn(),
    onLeave: vi.fn(),
  };
  render(
    <VoiceBar
      channelName="Raid"
      status="connected"
      canSpeak
      muted={false}
      deafened={false}
      soundBlocked={false}
      settings={defaultVoiceSettings}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('VoiceBar', () => {
  beforeEach(() => vi.mocked(playSound).mockClear());

  it('names the channel and runs its controls', () => {
    const handlers = renderBar();
    expect(screen.getByRole('status')).toHaveTextContent('Voice connected');
    expect(screen.getByText('Raid')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deafen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave voice' }));
    expect(handlers.onToggleMute).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleDeafen).toHaveBeenCalledTimes(1);
    expect(handlers.onLeave).toHaveBeenCalledTimes(1);
  });

  it.each([
    [false, 'mute'],
    [true, 'unmute'],
  ] as const)('with muted %s, a click plays %s', (muted, sound) => {
    const { onToggleMute } = renderBar({ muted });
    expect(playSound).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(vi.mocked(playSound).mock.calls).toEqual([[sound]]);
    expect(onToggleMute).toHaveBeenCalledTimes(1);
  });

  it('shows muted and deafened as pressed', () => {
    renderBar({ muted: true, deafened: true });
    expect(screen.getByRole('button', { name: 'Mute' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Deafen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('offers to enable sound only when the browser blocks it', () => {
    const { onEnableSound } = renderBar({ soundBlocked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Enable sound' }));
    expect(onEnableSound).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['KeyV', 'Hold V to talk'],
    [null, 'Set a push-to-talk key in settings'],
  ])('explains push-to-talk with key %s', (voiceKey, hint) => {
    renderBar({ settings: { inputMode: 'push_to_talk', voiceKey } });
    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it('has no microphone control for listeners', () => {
    renderBar({ canSpeak: false });
    expect(
      screen.queryByRole('button', { name: 'Mute' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('You can only listen here')).toBeInTheDocument();
  });
});
