import { vi } from 'vitest';

type FakeInput = { deviceId: string; label: string };

export function deny(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

/** jsdom has no media devices, no recorder and no sound; this stands in. */
export function installFakeMicrophone(
  inputs: FakeInput[] = [
    { deviceId: 'default', label: 'Default - Headset' },
    { deviceId: 'headset', label: 'Headset' },
    { deviceId: 'webcam', label: 'Webcam' },
  ],
) {
  const fake = {
    inputs,
    /** Whether names are shown, as after access was allowed. */
    named: false,
    tracks: [] as { stop: ReturnType<typeof vi.fn> }[],
    recorders: [] as FakeRecorder[],
    players: [] as FakeAudio[],
    play: vi.fn(async () => undefined),
    revokeUrl: vi.fn(),
    getUserMedia: vi.fn(async (_constraints: unknown) => {
      fake.named = true;
      return fake.openStream();
    }),
    openStream() {
      const track = { stop: vi.fn() };
      fake.tracks.push(track);
      return { getTracks: () => [track] };
    },
    changeDevices(next: FakeInput[]) {
      fake.inputs = next;
      devices.dispatchEvent(new Event('devicechange'));
    },
  };

  const devices = Object.assign(new EventTarget(), {
    getUserMedia: fake.getUserMedia,
    enumerateDevices: vi.fn(async () =>
      fake.inputs.map(({ deviceId, label }) => ({
        kind: 'audioinput',
        deviceId: fake.named ? deviceId : '',
        label: fake.named ? label : '',
      })),
    ),
  });

  class FakeRecorder {
    state = 'inactive';
    mimeType = 'audio/webm';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor() {
      fake.recorders.push(this);
    }
    start(): void {
      this.state = 'recording';
    }
    stop(): void {
      this.state = 'inactive';
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob(['sound']) });
        this.onstop?.();
      });
    }
  }

  class FakeAudio {
    onended: (() => void) | null = null;
    pause = vi.fn();
    play = fake.play;
    src: string;
    constructor(src: string) {
      this.src = src;
      fake.players.push(this);
    }
  }

  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('Audio', FakeAudio);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: devices,
  });
  URL.createObjectURL = vi.fn(() => 'blob:recording');
  URL.revokeObjectURL = fake.revokeUrl;
  return fake;
}
