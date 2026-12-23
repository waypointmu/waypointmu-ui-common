import type { SVGProps } from 'react';
import { FolderIcon, GearIcon, GlobeIcon, HelpIcon, LayoutIcon, MapIcon, PackageIcon, PlugIcon, SearchIcon, StarIcon, WidgetsIcon } from '../icons';

type P = SVGProps<SVGSVGElement>;

/** A package's icon token (wpmu.ui.commands, the launcher) as a glyph; an unknown token draws none. */
export function IconFor({ name, ...p }: { name?: string } & P) {
  switch (name) {
    case 'package':
      return <PackageIcon {...p} />;
    case 'widgets':
      return <WidgetsIcon {...p} />;
    case 'layout':
      return <LayoutIcon {...p} />;
    case 'folder':
      return <FolderIcon {...p} />;
    case 'gear':
      return <GearIcon {...p} />;
    case 'help':
      return <HelpIcon {...p} />;
    case 'search':
      return <SearchIcon {...p} />;
    case 'star':
      return <StarIcon {...p} />;
    case 'map':
      return <MapIcon {...p} />;
    case 'globe':
      return <GlobeIcon {...p} />;
    case 'plug':
      return <PlugIcon {...p} />;
    default:
      return null;
  }
}
