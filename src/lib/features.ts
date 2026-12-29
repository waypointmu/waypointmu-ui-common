// SPDX-License-Identifier: GPL-3.0-or-later

import { can } from './caps';

// Mudlet support exists in the engine, but its UI is hidden on every platform until it has been
// tested further (owner ruling). Flip this on when it is ready to show.
export const SHOW_MUDLET = false;

/** Is the Mudlet UI shown here? */
export const showMudlet = (): boolean => SHOW_MUDLET && can('mudletScripts');
