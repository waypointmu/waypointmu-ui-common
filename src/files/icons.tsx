// The Workbench's icon family: 24px grid, 1.75 stroke, round caps and joins, currentColor, decorative
// (aria-hidden: the button or row carries the name). File type icons take their accent from a CSS
// variable (--wpf-c-<kind>) that is defined for the dark and the light theme in files.css.
import type { ReactNode, SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

const make =
  (draw: ReactNode, displayName: string) => {
    const Icon = ({ size = 18, ...rest }: IconProps) => (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...rest}
      >
        {draw}
      </svg>
    );
    Icon.displayName = displayName;
    return Icon;
  };

const FOLDER = 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z';
const FILE = 'M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z M14 3v5h5';

// ---- toolbar
export const IconUp = make(<path d="M12 19V6 M6 11.5 12 5.5l6 6" />, 'IconUp');
export const IconHome = make(<path d="M4 11 12 4l8 7 M6 9.5V20h12V9.5 M10 20v-5.5h4V20" />, 'IconHome');
export const IconNewFile = make(<><path d={FILE} /><path d="M12 11.5v5 M9.5 14h5" /></>, 'IconNewFile');
export const IconNewFolder = make(<><path d={FOLDER} /><path d="M12 11v5 M9.5 13.5h5" /></>, 'IconNewFolder');
export const IconUpload = make(<path d="M12 16V4 M7 9l5-5 5 5 M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />, 'IconUpload');
export const IconDownload = make(<path d="M12 4v12 M7 11l5 5 5-5 M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />, 'IconDownload');
export const IconRename = make(<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z M14 7l3 3" />, 'IconRename');
export const IconDelete = make(<path d="M4 7h16 M9 7V4.5h6V7 M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12 M10 11v5.5 M14 11v5.5" />, 'IconDelete');
export const IconOpenFolder = make(<path d="M3 18.5V7A2 2 0 0 1 5 5h3.5l2 2.5H17A2 2 0 0 1 19 9.5V11 M3 18.5 5.6 12.5A2 2 0 0 1 7.4 11.5H21l-2.6 6.2a2 2 0 0 1-1.8 1.3H3" />, 'IconOpenFolder');
export const IconSearch = make(<path d="M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z M15.5 15.5 20 20" />, 'IconSearch');
export const IconEye = make(<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>, 'IconEye');
export const IconEyeOff = make(<path d="M3.5 3.5l17 17 M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8 M6.4 7.6A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 3.2-.6 M10 10a2.8 2.8 0 0 0 4 4" />, 'IconEyeOff');
export const IconExpand = make(<path d="M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7" />, 'IconExpand');
export const IconCollapse = make(<path d="M20 10h-6V4 M14 10l7-7 M4 14h6v6 M10 14l-7 7" />, 'IconCollapse');
export const IconExportZip = make(<><path d="M5 8V5.5A1.5 1.5 0 0 1 6.5 4H14l5 5v9.5a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 18.5V16 M14 4v5h5 M3 12h9 M9 9l3 3-3 3" /></>, 'IconExportZip');
export const IconImportZip = make(<><path d="M19 8V5.5A1.5 1.5 0 0 0 17.5 4H10L5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V16 M10 4v5H5 M21 12h-9 M15 9l-3 3 3 3" /></>, 'IconImportZip');
export const IconImportFolder = make(<path d="M12 11V3.5 M9 6.5l3-3 3 3 M3 13a2 2 0 0 1 2-2h3 M16 11h3a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />, 'IconImportFolder');
export const IconRefresh = make(<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4 M19.5 4v4.5H15" />, 'IconRefresh');
export const IconViewList = make(<path d="M8.5 6.5H20 M8.5 12H20 M8.5 17.5H20 M4 6.5h.01 M4 12h.01 M4 17.5h.01" />, 'IconViewList');
export const IconViewGrid = make(<path d="M4.5 4.5h6v6h-6z M13.5 4.5h6v6h-6z M4.5 13.5h6v6h-6z M13.5 13.5h6v6h-6z" />, 'IconViewGrid');
export const IconSortAsc = make(<path d="M12 19V6 M7 10.5l5-5 5 5" />, 'IconSortAsc');
export const IconSortDesc = make(<path d="M12 5v13 M7 13.5l5 5 5-5" />, 'IconSortDesc');
export const IconClose = make(<path d="M6 6l12 12 M18 6 6 18" />, 'IconClose');
export const IconMore = make(<><circle cx="5.5" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="18.5" cy="12" r="1.2" fill="currentColor" /></>, 'IconMore');
export const IconSave = make(<path d="M5 4h11l3 3v11.5A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5z M8 4v5h7V4 M8 20v-6h8v6" />, 'IconSave');
export const IconLoadWorld = make(<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17 M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5S14.4 18.1 12 20.5 M12 3.5C9.6 5.9 8.5 8.7 8.5 12s1.1 6.1 3.5 8.5" /><path d="M16 16.5l3 3 M19 16.5v3h-3" /></>, 'IconLoadWorld');
export const IconCopy = make(<path d="M9 9h9.5A1.5 1.5 0 0 1 20 10.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 19.5V9z M16 9V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" />, 'IconCopy');
export const IconInfo = make(<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5 M12 7.8h.01" /></>, 'IconInfo');
export const IconOpen = make(<path d="M14 4h6v6 M20 4l-9 9 M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />, 'IconOpen');
export const IconDuplicate = make(<><path d="M8 8h11v11H8z" /><path d="M5 15V5h10 M13.5 11v5 M11 13.5h5" /></>, 'IconDuplicate');
export const IconMove = make(<path d="M4 12h13 M12.5 6.5 18 12l-5.5 5.5 M20 5v14" />, 'IconMove');
export const IconUndo = make(<path d="M9 8H15a4.5 4.5 0 0 1 0 9H8 M12 4.5 8.5 8 12 11.5" />, 'IconUndo');
export const IconRedo = make(<path d="M15 8H9a4.5 4.5 0 0 0 0 9h7 M12 4.5 15.5 8 12 11.5" />, 'IconRedo');
export const IconCut = make(<><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /><path d="M8 15.5 17 4 M16 15.5 7 4" /></>, 'IconCut');
export const IconPaste = make(<path d="M9 5H7a2 2 0 0 0-2 2v11.5A1.5 1.5 0 0 0 6.5 20H12 M9 5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v1H9z M14 14h7 M17.5 10.5V17.5" />, 'IconPaste');
export const IconSelectAll = make(<path d="M5 5h14v14H5z M9 12l2.2 2.2L15.5 9.8" />, 'IconSelectAll');
export const IconGoto = make(<path d="M5 8h14 M5 16h14 M10 4 8 20 M16 4l-2 16" />, 'IconGoto');
export const IconFormat = make(<path d="M4 7h16 M4 12h10 M4 17h13" />, 'IconFormat');
export const IconReveal = make(<><path d="M3 18.5V7A2 2 0 0 1 5 5h3.5l2 2.5H17A2 2 0 0 1 19 9.5V12" /><circle cx="16" cy="16" r="3.5" /><path d="m18.6 18.6 2.4 2.4" /></>, 'IconReveal');
export const IconReopen = make(<path d="M4 12a8 8 0 1 0 2.5-5.8 M4 4v4.5h4.5 M12 8v4.5l3 1.5" />, 'IconReopen');
export const IconCheck = make(<path d="M5 12.5l4.5 4.5L19 7.5" />, 'IconCheck');
export const IconCaret = make(<path d="M7 10l5 5 5-5" />, 'IconCaret');
export const IconBack = make(<path d="M19 12H6 M11.5 6.5 6 12l5.5 5.5" />, 'IconBack');

// ---- file types (a single accent each; the shape alone reads, too)
export const IconFolder = make(<path d={FOLDER} />, 'IconFolder');
export const IconFolderOpen = make(<path d="M3 18V7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h6.5A2.5 2.5 0 0 1 20 10v1 M3.5 19 6 12.5A2 2 0 0 1 7.9 11.5H21.5L19 18.1a2 2 0 0 1-1.9 1.4H3.5" />, 'IconFolderOpen');
export const IconFolderApp = make(<><path d="M12 19.5H5.5A2.5 2.5 0 0 1 3 17V7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v2" /><circle cx="17" cy="17" r="2" /><path d="M17 12.8v1.2 M17 20v1.2 M12.8 17H14 M20 17h1.2 M14 14l.8.8 M19.2 19.2l.8.8 M20 14l-.8.8 M14.8 19.2l-.8.8" /></>, 'IconFolderApp');
export const IconFileGeneric = make(<path d={FILE} />, 'IconFileGeneric');
export const IconFileText = make(<><path d={FILE} /><path d="M9 12.5h6 M9 16h6" /></>, 'IconFileText');
export const IconFileTf = make(<><path d={FILE} /><path d="M9 12.5h6 M12 12.5v5" /></>, 'IconFileTf');
export const IconFileLua = make(<><path d={FILE} /><circle cx="11.5" cy="15.5" r="2.3" /><circle cx="14.8" cy="11.8" r=".6" fill="currentColor" /></>, 'IconFileLua');
export const IconFileJs = make(<><path d={FILE} /><path d="M10 12v4.2A1.3 1.3 0 0 1 8.7 17.5 M13.5 17.2c.5.4 1 .5 1.5.5s1.2-.3 1.2-1-.5-.9-1.2-1.1-1.2-.4-1.2-1 .6-1 1.3-1c.4 0 .9.1 1.2.4" /></>, 'IconFileJs');
export const IconFileJson = make(<><path d={FILE} /><path d="M10.5 12c-1 0-1 .8-1 1.5s-.5 1-1 1c.5 0 1 .3 1 1s0 1.5 1 1.5 M13.5 12c1 0 1 .8 1 1.5s.5 1 1 1c-.5 0-1 .3-1 1s0 1.5-1 1.5" /></>, 'IconFileJson');
export const IconFileMush = make(<><path d={FILE} /><path d="M9 17v-5l3 3 3-3v5" /></>, 'IconFileMush');
export const IconFileWorld = make(<><path d={FILE} /><circle cx="12" cy="15" r="3.2" /><path d="M8.8 15h6.4 M12 11.8c1 1 1.3 2 1.3 3.2s-.3 2.2-1.3 3.2 M12 11.8c-1 1-1.3 2-1.3 3.2s.3 2.2 1.3 3.2" /></>, 'IconFileWorld');
export const IconFileZip = make(<><path d={FILE} /><path d="M11 3v2 M13 5v2 M11 7v2 M13 9v2 M10.5 12.5h3v3.5h-3z" /></>, 'IconFileZip');
export const IconFileImage = make(<><path d={FILE} /><circle cx="10" cy="12.5" r="1.1" /><path d="m7.5 18.5 3.5-3.5 2.5 2.5 1.5-1.5 2 2.5" /></>, 'IconFileImage');
export const IconFileSound = make(<><path d={FILE} /><path d="M9.5 14.5v2.5l-1 .5 M9.5 14.5 14 13.5v3.5 M14 17l-1 .5" /><circle cx="8.5" cy="17.8" r=".8" /><circle cx="13" cy="17.8" r=".8" /></>, 'IconFileSound');
export const IconFileLocked = make(<><path d={FILE} /><rect x="9" y="14" width="6" height="4.5" rx="1" /><path d="M10.5 14v-1.2a1.5 1.5 0 0 1 3 0V14" /></>, 'IconFileLocked');

export type Kind =
  | 'folder' | 'app' | 'file' | 'text' | 'tf' | 'lua' | 'js' | 'json' | 'mush' | 'world' | 'zip' | 'image' | 'sound' | 'locked';

/** Which kind of file a name is. */
export function kindOf(name: string, dir: boolean, appData = false): Kind {
  if (dir) return appData ? 'app' : 'folder';
  const n = name.toLowerCase();
  if (n === '.wpmu/device' || n === 'device') return 'locked';
  const ext = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : '';
  if (n === 'tfrc' || ['tf', 'tfrc'].includes(ext)) return 'tf';
  if (ext === 'world') return 'world';
  if (ext === 'lua') return 'lua';
  if (['js', 'mjs', 'cjs', 'ts'].includes(ext)) return 'js';
  if (ext === 'json') return 'json';
  if (['mush', 'umpp', 'mu', 'pp'].includes(ext)) return 'mush';
  if (['zip', 'gz', 'tar', '7z', 'mudcpk'].includes(ext)) return 'zip';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'm3b'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'ogg', 'flac', 'm4a', 'opus'].includes(ext)) return 'sound';
  if (['txt', 'md', 'log', 'csv', 'ini', 'cfg', 'conf', 'text'].includes(ext)) return 'text';
  return 'file';
}

export const KIND_NAME: Record<Kind, string> = {
  folder: 'Folder', app: 'App data folder', file: 'File', text: 'Text file', tf: 'TF script', lua: 'Lua script',
  js: 'JavaScript', json: 'JSON', mush: 'MUSH code', world: 'World file', zip: 'Archive', image: 'Image', sound: 'Sound', locked: 'System file',
};

const BY_KIND: Record<Kind, (p: IconProps) => ReactNode> = {
  folder: IconFolder, app: IconFolderApp, file: IconFileGeneric, text: IconFileText, tf: IconFileTf, lua: IconFileLua, js: IconFileJs,
  json: IconFileJson, mush: IconFileMush, world: IconFileWorld, zip: IconFileZip, image: IconFileImage, sound: IconFileSound, locked: IconFileLocked,
};

/** A file or folder's icon, tinted by its kind. */
export function FileIcon({ name, dir, appData, open, size = 18 }: { name: string; dir: boolean; appData?: boolean; open?: boolean; size?: number }) {
  const kind = kindOf(name, dir, appData);
  const Icon = kind === 'folder' && open ? IconFolderOpen : BY_KIND[kind];
  return (
    <span className="wpf-ficon" data-kind={kind} aria-hidden="true">
      <Icon size={size} />
    </span>
  );
}
