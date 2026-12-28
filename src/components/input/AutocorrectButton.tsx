// The switch in the menu header: whether the box the player last typed in corrects, and one tap to change it.
import { autocorrectMode, autocorrectOn, flipAutocorrect, PLACE_NAMES, setAutocorrectMode, touchTyping, typingPlace, useAutocorrect } from '../../../packages/model-view/src/typing';
import './autocorrect.css';

export function AutocorrectButton() {
  useAutocorrect();
  if (!touchTyping()) return null;
  const place = typingPlace();
  const on = autocorrectOn(place);
  return (
    <button type="button" className="ac-switch" aria-pressed={on} onClick={() => flipAutocorrect(place)}>
      <span>Autocorrect {on ? 'On' : 'Off'}</span>
      <small>{PLACE_NAMES[place]}</small>
    </button>
  );
}

const NEXT = { auto: 'on', on: 'off', off: 'auto' } as const;
const MODE_NAMES = { auto: 'Automatic', on: 'Always on', off: 'Always off' } as const;

/** The setting kept further down: automatic, always on or always off. */
export function AutocorrectModeRow() {
  useAutocorrect();
  if (!touchTyping()) return null;
  const mode = autocorrectMode();
  return (
    <button type="button" onClick={() => setAutocorrectMode(NEXT[mode])}>
      Autocorrect: {MODE_NAMES[mode]}
    </button>
  );
}
