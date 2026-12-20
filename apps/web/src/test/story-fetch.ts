import { useEffect, useState } from 'react';

/** Answers an API call in a story; return null to fall through. */
export type StoryApiHandler = (
  path: string,
  init: RequestInit | undefined,
) => Response | Promise<Response> | null;

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

/**
 * Replaces `fetch` for `/api/v1/` calls while the story is mounted. Calls the
 * handler does not answer never settle, which shows the loading state rather
 * than reaching a real API.
 */
export function useStoryFetch(handler: StoryApiHandler): void {
  const restore = useState(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const index = url.indexOf('/api/v1/');
      if (index === -1) {
        return original(input, init);
      }
      const response = await handler(url.slice(index), init);
      return response ?? new Promise<Response>(() => undefined);
    };
    return () => {
      window.fetch = original;
    };
  })[0];

  useEffect(() => restore, [restore]);
}
