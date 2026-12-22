import { VoiceSettingsService } from './voice-settings.service';

describe('VoiceSettingsService', () => {
  const repository = { findOne: jest.fn(), upsert: jest.fn() };
  const service = new VoiceSettingsService(repository as never);

  beforeEach(() => jest.clearAllMocks());

  it('uses the defaults until something is saved', async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(service.get('user')).resolves.toEqual({
      inputMode: 'voice_activity',
      voiceKey: null,
    });
  });

  it('returns only the saved settings', async () => {
    repository.findOne.mockResolvedValue({
      userId: 'user',
      inputMode: 'push_to_talk',
      voiceKey: 'KeyV',
      updatedAt: new Date(),
    });
    await expect(service.get('user')).resolves.toEqual({
      inputMode: 'push_to_talk',
      voiceKey: 'KeyV',
    });
  });

  it('writes the one row of the user', async () => {
    const settings = { inputMode: 'push_to_talk', voiceKey: null } as const;
    await expect(service.save('user', settings)).resolves.toEqual(settings);
    expect(repository.upsert).toHaveBeenCalledWith(
      { userId: 'user', ...settings },
      ['userId'],
    );
  });
});
