export type MicrophoneProblem = 'blocked' | 'missing' | 'failed';

/** Why the browser did not hand out a microphone. */
export function microphoneProblem(error: unknown): MicrophoneProblem {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'blocked';
  }
  return name === 'NotFoundError' ? 'missing' : 'failed';
}
