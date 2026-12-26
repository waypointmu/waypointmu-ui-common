import { describe, expect, it } from 'vitest';
import { applyModes, inputModeCommand, useInputModeStore } from '../src/components/input/inputModes';

const say = { id: 'say', label: 'SAY', prefix: 'say ' };
const sets = [{ package: 'me/p', modes: [say] }];

describe('input modes', () => {
  it('drops to CMD when the chosen mode changes, goes, or the package asks', () => {
    const choose = () => useInputModeStore.setState({ chosen: { s: { package: 'me/p', mode: say } } });
    const chosen = () => useInputModeStore.getState().chosen.s;
    choose();
    applyModes('s', sets);
    expect(chosen()).toBeDefined();
    applyModes('s', [{ package: 'me/p', modes: [{ ...say, prefix: 'tell bob ' }] }]);
    expect(chosen()).toBeUndefined();
    choose();
    applyModes('s', []);
    expect(chosen()).toBeUndefined();
    choose();
    applyModes('s', sets, true);
    expect(chosen()).toBeUndefined();
  });
  it('/inputmode switches the packages off for a world', () => {
    expect(inputModeCommand('say hi', 's', 'w')).toBeNull();
    expect(inputModeCommand('/inputmode off', 's', 'w')).toContain('off');
    expect(useInputModeStore.getState().off).toContain('w');
    inputModeCommand('/inputmode on', 's', 'w');
    expect(useInputModeStore.getState().off).not.toContain('w');
  });
});
