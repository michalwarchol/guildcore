import { useRef, useState } from 'react';
import { formatKey } from '../../voice/format-key';
import { Button } from '../Button/Button';

type KeyBindingInputProps = {
  label: string;
  /** A `KeyboardEvent.code`; null when no key is set. */
  value: string | null;
  onChange: (code: string) => void;
};

/**
 * Click, then press the key to bind. Escape or leaving the button cancels;
 * Tab is not bindable, so keyboard users can always move on.
 */
export function KeyBindingInput({
  label,
  value,
  onChange,
}: KeyBindingInputProps): React.JSX.Element {
  const [recording, setRecording] = useState(false);
  const boundKey = useRef<string | null>(null);
  const text = recording
    ? 'Press a key…'
    : value
      ? formatKey(value)
      : 'Set a key';

  function onKeyDown(event: React.KeyboardEvent): void {
    boundKey.current = null;
    if (!recording || event.code === 'Tab') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    // Some virtual keyboards send no code. A repeat is the key that started it.
    if (event.repeat || !event.code) {
      return;
    }
    boundKey.current = event.code;
    setRecording(false);
    if (event.code !== 'Escape' && event.code !== value) {
      onChange(event.code);
    }
  }

  return (
    <Button
      variant="outline"
      aria-label={`${label}: ${text}`}
      onClick={(event) => {
        // Safari does not focus a clicked button.
        event.currentTarget.focus();
        setRecording(true);
      }}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        // Releasing a just bound Space would click the button again.
        if (event.code === boundKey.current) {
          event.preventDefault();
        }
      }}
      onBlur={() => setRecording(false)}
    >
      {text}
    </Button>
  );
}
