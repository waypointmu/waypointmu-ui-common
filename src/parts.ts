// The seams between the common UI and the parts only one form of the app has.
//
// The common UI never imports desktop or mobile code. Where it has a place for something only one of them
// draws, it asks here. Each app registers what it ships before it renders: the desktop app the desktop
// parts, the phone apps the mobile parts, the web client both. A part that was not registered is simply
// not drawn.
import type { ComponentType, ReactNode } from 'react';
import type { CSSProperties } from 'react';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Part = ComponentType<any>;
type Frame = ComponentType<any>;

export interface DesktopParts {
  DesktopHeader: Part;
  MenuBar: Part;
  WindowControls: Part;
  RemoteControl: Part;
  DevToolsRow: Frame;
  WidgetSpace: Part;
  MudletFrame: Frame;
  MudletOverlay: Part;
  useMudletInsetStyle: (session: string) => CSSProperties | undefined;
  isMudletWindow: (window: string) => boolean;
  EditorPane: Part;
  CodeEditor: Part;
  /** The built-in File Manager screen (dialog id 'files'); given { onClose }. */
  FileManager: Part;
  /** Is the File Manager on? Off by default: the menu entry is hidden and the 'files' action does nothing. */
  filesEnabled: () => boolean;
  /** Load the accessible shell (the package wp-screenreader, through a dynamic import) with this app's host. Called only while Accessibility mode is on. */
  loadScreenReader: () => Promise<{ ScreenReaderShell: ComponentType; ScreenReaderDialog: ComponentType<{ id: string | null }> }>;
}

export interface MobileParts {
  PhoneKeys: Part;
  LoginCard: Part;
  /** What is sent for a line typed on a phone, after the Cmd / Say / Pose choice. */
  outgoing: (text: string, session: string, world: string) => string;
  CompactWidgets: Part;
  /** The button beside the input that shows and hides what is around the game text; given { session }. */
  ExtrasButton: Part;
  worlds: {
    Card: Part;
    GroupHead: Part;
    WorldCard: Part;
    WorldMenu: Part;
    useLandscape: (on: boolean) => boolean;
    useCoarse: (on: boolean) => boolean;
    useVisibleHeight: (on: boolean) => void;
  };
}

const registered: Partial<DesktopParts & MobileParts> = {};

/** Call before the app renders. Parts must not change after that: some of them are hooks. */
export function registerParts(p: Partial<DesktopParts & MobileParts>): void {
  Object.assign(registered, p);
}

export function parts(): Readonly<Partial<DesktopParts & MobileParts>> {
  return registered;
}

/** Stands in for a frame that was not registered: its children, as they are. */
export const Pass: Frame = ({ children }: { children?: ReactNode }) => children;
