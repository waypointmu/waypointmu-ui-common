import { useCallback } from 'react';
import { useChromeCommandSets } from '../chrome/useChromeCommands';
import { useMenuSections } from '../menu/menuSections';
import { contribOf, type Contrib } from '../../lib/pkgContrib';

/** What one package contributes to the app's chrome (a function of the package id, so every row can ask). */
export function usePkgContrib(): (id: string) => Contrib {
  const sections = useMenuSections();
  const sets = useChromeCommandSets();
  return useCallback((id: string) => contribOf(id, sections, sets), [sections, sets]);
}
