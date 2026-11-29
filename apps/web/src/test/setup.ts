import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

installDialogPolyfill();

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
