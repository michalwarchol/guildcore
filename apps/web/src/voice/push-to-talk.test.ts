import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenForKey } from './push-to-talk';

describe('listenForKey', () => {
  const onHeld = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    onHeld.mockClear();
    stop = listenForKey('KeyV', onHeld);
  });

  afterEach(() => {
    stop();
    document.body.replaceChildren();
  });

  it('reports only its own key, once per press', () => {
    fireEvent.keyDown(document.body, { code: 'KeyB' });
    fireEvent.keyUp(document.body, { code: 'KeyB' });
    expect(onHeld).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { code: 'KeyV' });
    fireEvent.keyDown(document.body, { code: 'KeyV', repeat: true });
    fireEvent.keyUp(document.body, { code: 'KeyV' });
    expect(onHeld.mock.calls).toEqual([[true], [false]]);
  });

  it('works in a text field without stopping the typing', () => {
    const input = document.createElement('input');
    input.addEventListener('keydown', (event) => event.stopPropagation());
    document.body.append(input);
    // fireEvent returns false when the default was prevented.
    expect(fireEvent.keyDown(input, { code: 'KeyV' })).toBe(true);
    expect(onHeld).toHaveBeenLastCalledWith(true);
  });

  it('lets go when the window loses focus or is hidden', () => {
    fireEvent.blur(window);
    expect(onHeld.mock.calls).toEqual([[false]]);
    fireEvent(document, new Event('visibilitychange'));
    expect(onHeld.mock.calls).toEqual([[false], [false]]);
  });

  it('is not left held by Cmd', () => {
    fireEvent.keyDown(document.body, { code: 'KeyV', metaKey: true });
    expect(onHeld).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { code: 'KeyV' });
    fireEvent.keyUp(document.body, { code: 'MetaLeft', key: 'Meta' });
    expect(onHeld).toHaveBeenLastCalledWith(false);
  });

  describe('in the desktop app', () => {
    const stopWatching = vi.fn();
    let system: (held: boolean) => void;

    beforeEach(() => {
      stop();
      stopWatching.mockClear();
      vi.stubGlobal('guildcoreDesktop', {
        watchKey: vi.fn((_code: string, report: typeof system) => {
          system = report;
          return stopWatching;
        }),
      });
      stop = listenForKey('KeyV', onHeld);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('follows the key while another app has focus', () => {
      expect(window.guildcoreDesktop?.watchKey).toHaveBeenCalledWith(
        'KeyV',
        expect.any(Function),
      );
      system(true);
      system(false);
      expect(onHeld.mock.calls).toEqual([[true], [false]]);
    });

    it('stays held when the user switches to another app', () => {
      fireEvent.keyDown(document.body, { code: 'KeyV' });
      system(true);
      fireEvent.blur(window);
      expect(onHeld).toHaveBeenLastCalledWith(true);
      system(false);
      expect(onHeld).toHaveBeenLastCalledWith(false);
    });

    it('works in the page when the system reports nothing', () => {
      fireEvent.keyDown(document.body, { code: 'KeyV' });
      expect(onHeld).toHaveBeenLastCalledWith(true);
      fireEvent.blur(window);
      expect(onHeld).toHaveBeenLastCalledWith(false);
    });

    it('stops both', () => {
      stop();
      fireEvent.keyDown(document.body, { code: 'KeyV' });
      expect(stopWatching).toHaveBeenCalledOnce();
      expect(onHeld).not.toHaveBeenCalled();
    });
  });

  it('stops listening', () => {
    stop();
    fireEvent.keyDown(document.body, { code: 'KeyV' });
    expect(onHeld).not.toHaveBeenCalled();
  });
});
