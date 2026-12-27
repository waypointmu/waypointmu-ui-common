// The theme a tab with no saved world was given (a package's offer on a Quick connect): it lasts
// while the tab does, since there is no world to keep it in. Saving the world moves it there.
import { create } from 'zustand';

export const useTabThemes = create<{ by: Record<string, string | undefined> }>(() => ({ by: {} }));

export const setTabTheme = (session: string, theme: string | undefined): void =>
  useTabThemes.setState((s) => {
    const by = { ...s.by };
    if (theme) by[session] = theme;
    else delete by[session];
    return { by };
  });
