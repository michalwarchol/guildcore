import { useCallback, useEffect, useRef, useState } from 'react';
import { openChosenMicrophone } from './microphone-choice';
import {
  microphoneProblem,
  type MicrophoneProblem,
} from './microphone-problem';
import { silenceMicrophone } from './voice-session';

export const MAX_TEST_SECONDS = 30;

export type MicrophoneTestStatus =
  'idle' | 'starting' | 'recording' | 'playing' | 'recorded';

type TestState = {
  status: MicrophoneTestStatus;
  /** Length of the recording so far. */
  seconds: number;
  problem: MicrophoneProblem | null;
};

/** One test. The recording is held in memory only and never sent anywhere. */
type Run = {
  closed: boolean;
  stream: MediaStream | null;
  recorder: MediaRecorder | null;
  timer: number | undefined;
  audio: HTMLAudioElement | null;
  /** Gives the microphone back to a call in progress. */
  release: (() => void) | null;
};

const idle: TestState = { status: 'idle', seconds: 0, problem: null };

type MicrophoneTest = TestState & {
  start: () => Promise<void>;
  finish: () => void;
  replay: () => Promise<void>;
  clearProblem: () => void;
  /** Stops the test, also while it records, and drops the recording. */
  discard: () => void;
};

/**
 * Records the chosen microphone and plays it back. `onOpened` runs while the
 * microphone is open, when every browser tells the names of the devices.
 */
export function useMicrophoneTest(onOpened: () => void): MicrophoneTest {
  const [state, setState] = useState(idle);
  const current = useRef<Run | null>(null);

  const discard = useCallback(() => {
    if (current.current) {
      close(current.current);
      current.current = null;
    }
    // Also on unmount, as strict mode remounts with the same state.
    setState(idle);
  }, []);

  useEffect(() => discard, [discard]);

  const play = useCallback(async (run: Run) => {
    const { audio } = run;
    if (!audio) {
      return;
    }
    setState((before) => ({ ...before, status: 'playing' }));
    const done = (): void => {
      if (!run.closed) {
        release(run);
        setState((before) => ({ ...before, status: 'recorded' }));
      }
    };
    audio.onended = done;
    try {
      await silence(run);
      if (!run.closed) {
        await audio.play();
      }
    } catch {
      // Refused by the browser; Play again starts it from a click.
      done();
    }
  }, []);

  const start = useCallback(async () => {
    const run: Run = {
      closed: false,
      stream: null,
      recorder: null,
      timer: undefined,
      audio: null,
      release: null,
    };
    if (current.current) {
      // Handed over, so a call does not hear the moment between two tests.
      run.release = current.current.release;
      current.current.release = null;
      close(current.current);
    }
    current.current = run;
    setState({ ...idle, status: 'starting' });

    function fail(error: unknown): void {
      if (!run.closed) {
        close(run);
        setState({ ...idle, problem: microphoneProblem(error) });
      }
    }

    try {
      const stream = await openChosenMicrophone((audio) =>
        navigator.mediaDevices.getUserMedia({ audio }),
      );
      run.stream = stream;
      if (run.closed) {
        stopStream(run);
        return;
      }
      onOpened();
      await silence(run);
      if (run.closed) {
        return;
      }
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.ondataavailable = (event) => parts.push(event.data);
      // Also runs when the microphone is unplugged.
      recorder.onstop = () => {
        if (run.closed) {
          return;
        }
        stopStream(run);
        const recording = new Blob(parts, { type: recorder.mimeType });
        if (recording.size === 0) {
          fail(null);
          return;
        }
        run.audio = new Audio(URL.createObjectURL(recording));
        void play(run);
      };
      run.recorder = recorder;
      recorder.start();
      setState({ ...idle, status: 'recording' });

      const startedAt = Date.now();
      run.timer = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        setState((before) => ({ ...before, seconds }));
        if (seconds >= MAX_TEST_SECONDS) {
          stopRecording(run);
        }
      }, 1000);
    } catch (error) {
      fail(error);
    }
  }, [onOpened, play]);

  const finish = useCallback(() => {
    if (current.current) {
      stopRecording(current.current);
    }
  }, []);

  const replay = useCallback(async () => {
    if (current.current) {
      await play(current.current);
    }
  }, [play]);

  const clearProblem = useCallback(() => {
    setState((before) => ({ ...before, problem: null }));
  }, []);

  return { ...state, start, finish, replay, clearProblem, discard };
}

/** Keeps the test, and its playback from the speakers, out of a call. */
async function silence(run: Run): Promise<void> {
  if (run.release) {
    return;
  }
  const letGo = await silenceMicrophone();
  if (run.closed) {
    letGo();
  } else {
    run.release = letGo;
  }
}

function release(run: Run): void {
  run.release?.();
  run.release = null;
}

function stopRecording(run: Run): void {
  window.clearInterval(run.timer);
  if (run.recorder?.state === 'recording') {
    run.recorder.stop();
  }
}

function stopStream(run: Run): void {
  window.clearInterval(run.timer);
  run.stream?.getTracks().forEach((track) => track.stop());
  run.stream = null;
}

function close(run: Run): void {
  run.closed = true;
  stopRecording(run);
  stopStream(run);
  if (run.audio) {
    run.audio.pause();
    URL.revokeObjectURL(run.audio.src);
    run.audio = null;
  }
  release(run);
}
