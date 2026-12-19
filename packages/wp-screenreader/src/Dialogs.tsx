import { ManagerDialog } from './Manager';
import { SettingsPage } from './SettingsPage';
import { WorldsPage } from './WorldsPage';

/** The dialogs of the accessible shell, by the app's dialog id. */
export function ScreenReaderDialog({ id }: { id: string | null }) {
  switch (id) {
    case 'worlds':
      return <WorldsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'a11y-manager':
      return <ManagerDialog />;
    default:
      return null;
  }
}
