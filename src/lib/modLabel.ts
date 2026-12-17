const isMac = (): boolean => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
export const modLabel = (): string => (isMac() ? 'Cmd' : 'Ctrl');
