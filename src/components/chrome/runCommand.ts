import { handleMenuAction } from '../../state/controller';
import type { Controller } from '../../state/controller';
import { useSessions, useUi } from '../../state/stores';
import { openWidgetMenu } from '../../widgets/store';
import { useWidgetList } from '../../widgets/widgetList';
import type { ChromeCmd } from './commands';

/** Run a registry command: a built-in through the menu actions, a package's through the engine. */
export function runChromeCmd(cmd: ChromeCmd, controller: Controller | null): void {
  if (cmd.source) {
    const engine = useUi.getState().engine;
    void engine
      ?.runChromeCommand?.(cmd.source, cmd.set ?? '', cmd.action ?? '')
      .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
    return;
  }
  if (cmd.action === 'layout-menu') openWidgetMenu();
  // the same list as "Widgets ▾"; a world with no view switch has only the player's own: the Manager
  else if (cmd.action === 'widget-list') {
    // a phone hides the view switch the list hangs from, so it gets the Manager
    const phone = document.documentElement.dataset.wpmuForm === 'phone';
    if ((phone || !useWidgetList.getState().show()) && controller) handleMenuAction('widget-manager', controller);
  }
  else if (cmd.action && controller) handleMenuAction(cmd.action, controller);
}

/**
 * Run what a launcher entry from a package manifest names: "/name args" is typed into the world in
 * front (or says there is none), anything else is an app action id.
 */
export function runLauncherCommand(command: string, controller: Controller | null): void {
  const u = useUi.getState();
  if (command.startsWith('/')) {
    const fg = useSessions.getState().fg;
    if (fg && u.engine) void u.engine.input(fg, command).catch((e: unknown) => u.toast('error', String(e instanceof Error ? e.message : e)));
    else u.toast('info', 'Open a world first: this entry runs a command in it.');
    return;
  }
  if (controller) handleMenuAction(command, controller);
}
