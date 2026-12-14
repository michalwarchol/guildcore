import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

installDialogPolyfill();
installScrollIntoView();

afterEach(() => {
  cleanup();
});

function installDialogPolyfill(): void {
  const prototype = HTMLDialogElement.prototype;
  if (typeof prototype.showModal !== 'function') {
    prototype.showModal = function showModal(this: HTMLDialogElement): void {
      if (this.open) {
        throw new DOMException(
          'The dialog is already open as a modal.',
          'InvalidStateError',
        );
      }
      this.open = true;
    };
  }
  if (typeof prototype.close !== 'function') {
    prototype.close = function close(this: HTMLDialogElement): void {
      this.open = false;
    };
  }
}

/** jsdom does no layout, so it leaves scrollIntoView out; spy on this one. */
function installScrollIntoView(): void {
  const prototype = Element.prototype;
  if (typeof prototype.scrollIntoView !== 'function') {
    prototype.scrollIntoView = function scrollIntoView(): void {};
  }
}
