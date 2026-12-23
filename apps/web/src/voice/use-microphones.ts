import { useCallback, useEffect, useState } from 'react';
import { openChosenMicrophone, type Microphone } from './microphone-choice';
import {
  microphoneProblem,
  type MicrophoneProblem,
} from './microphone-problem';

/** Chrome lists these besides the real device they stand for. */
const aliases = new Set(['default', 'communications']);

type Microphones = {
  microphones: readonly Microphone[];
  /** Whether the browser tells which microphones there are. */
  allowed: boolean;
  problem: MicrophoneProblem | null;
  /** Asks for access; call from a click. */
  allow: () => Promise<void>;
  /** Reads the list again, best while a microphone is open. */
  refresh: () => Promise<void>;
};

export function useMicrophones(): Microphones {
  const [microphones, setMicrophones] = useState<readonly Microphone[]>([]);
  const [allowed, setAllowed] = useState(false);
  const [problem, setProblem] = useState<MicrophoneProblem | null>(null);

  const refresh = useCallback(async () => {
    const inputs = await listInputs();
    const named = inputs.filter((input) => input.label);
    if (named.length > 0) {
      setAllowed(true);
      setProblem(null);
    } else if (inputs.length > 0) {
      // Firefox hides the names again once no microphone is open.
      return;
    }
    setMicrophones(
      named
        .filter((input) => !aliases.has(input.deviceId))
        .map(({ deviceId, label }) => ({ deviceId, label })),
    );
  }, []);

  useEffect(() => {
    void refresh();
    // Missing on pages that are not secure, where no microphone works.
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    const onChange = (): void => void refresh();
    devices?.addEventListener('devicechange', onChange);
    return () => devices?.removeEventListener('devicechange', onChange);
  }, [refresh]);

  const allow = useCallback(async () => {
    setProblem(null);
    let stream: MediaStream | null = null;
    try {
      stream = await openChosenMicrophone((audio) =>
        navigator.mediaDevices.getUserMedia({ audio }),
      );
      await refresh();
    } catch (error) {
      setProblem(microphoneProblem(error));
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  }, [refresh]);

  return { microphones, allowed, problem, allow, refresh };
}

async function listInputs(): Promise<MediaDeviceInfo[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === 'audioinput');
  } catch {
    return [];
  }
}
