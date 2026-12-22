import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineAPI, RelayLink, RelayLinkOffer, SessionInfo } from '../src/api/types';
import { LinkOfferPrompt } from '../src/components/session/LinkOfferPrompt';
import { RelayLinkBadge, RelayLinkSection } from '../src/components/dialogs/RelayLinkNote';
import { TabMenu } from '../src/components/tabs/TabMenu';
import { reconnectTarget } from '../src/components/tabs/reconnect';
import { acceptOffer, applyLocalWorld, describeLink, offerKey, resetRelayLinks, useRelayLinks } from '../src/state/relayLinks';
import { resetStores, useSessions, useUi } from '../src/state/stores';
import { worldOf } from '../src/lib/worldof';
import { useTheme } from '../src/state/hooks';
import { renderHook } from '@testing-library/react';
import { findTheme } from '../src/themes';

afterEach(() => {
  cleanup();
  resetStores();
  resetRelayLinks();
});

const offer = (o: Partial<RelayLinkOffer> = {}): RelayLinkOffer => ({
  localWorldId: 'w1', holder: 'H', recordId: 'r1', name: 'Hub', session: '@sq/9', ...o,
});
const link = (o: Partial<RelayLink> = {}): RelayLink => ({ localWorldId: 'w1', holder: 'H', recordId: 'r1', state: 'linked', ...o });
const relayTab = (o: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id: '@sq/9', name: 'Hub', worldId: '', localWorldId: 'w1', holder: 'H', host: 'h', port: 1, tls: false, state: 'connected', via: 'sq', unread: 0, remoteEcho: false, ...o }) as unknown as SessionInfo;

describe('the offer prompt state machine', () => {
  it('queues an offer once, however often the relay repeats it', () => {
    const s = useRelayLinks.getState();
    expect(s.offer(offer())).toBe(true);
    expect(useRelayLinks.getState().offer(offer())).toBe(false);
    expect(useRelayLinks.getState().offers).toHaveLength(1);
  });
  it('remembers an ignored offer and never queues it again', () => {
    useRelayLinks.getState().offer(offer());
    useRelayLinks.getState().ignore(offerKey(offer()));
    expect(useRelayLinks.getState().offers).toHaveLength(0);
    expect(useRelayLinks.getState().offer(offer({ session: '@sq/10' }))).toBe(false);
    // another record is another offer
    expect(useRelayLinks.getState().offer(offer({ recordId: 'r2' }))).toBe(true);
  });
  it('does not offer a world that already has a working link, but does for a broken one', () => {
    useRelayLinks.getState().setLinks([link()]);
    expect(useRelayLinks.getState().offer(offer())).toBe(false);
    useRelayLinks.getState().setLinks([link({ state: 'broken' })]);
    expect(useRelayLinks.getState().offer(offer())).toBe(true);
  });
  it('drops the offers of an ended session without remembering them', () => {
    useRelayLinks.getState().offer(offer());
    useRelayLinks.getState().dropSession('@sq/9');
    expect(useRelayLinks.getState().offers).toHaveLength(0);
    expect(useRelayLinks.getState().offer(offer())).toBe(true);
  });
  it('accept links the world and drops the offer; a refusal keeps it and says why', async () => {
    const say = vi.fn();
    const ok = { linkWorld: vi.fn(async () => undefined), relayLinks: vi.fn(async () => [link()]) } as unknown as EngineAPI;
    useRelayLinks.getState().offer(offer());
    expect(await acceptOffer(ok, offer(), say)).toBe(true);
    expect(ok.linkWorld).toHaveBeenCalledWith('w1', 'H', 'r1');
    expect(useRelayLinks.getState().offers).toHaveLength(0);
    expect(useRelayLinks.getState().links).toHaveLength(1);

    resetRelayLinks();
    useRelayLinks.getState().offer(offer());
    const no = { linkWorld: vi.fn(async () => { throw new Error('already linked to another world'); }) } as unknown as EngineAPI;
    expect(await acceptOffer(no, offer(), say)).toBe(false);
    expect(useRelayLinks.getState().offers).toHaveLength(1);
    expect(say).toHaveBeenLastCalledWith('error', expect.stringContaining('already linked to another world'));
  });
});

describe('the offer strip', () => {
  const setup = () => {
    const engine = { linkWorld: vi.fn(async () => undefined), relayLinks: vi.fn(async () => []) } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    useRelayLinks.getState().offer(offer());
    render(<LinkOfferPrompt sessionId="@sq/9" />);
    return engine;
  };
  it('is a status region with two keyboard-reachable buttons; Link calls LinkWorld', async () => {
    const engine = setup();
    expect(screen.getByRole('status')).toHaveTextContent('Link Hub to this relay world?');
    const u = userEvent.setup();
    await u.tab();
    expect(screen.getByRole('button', { name: 'Link' })).toHaveFocus();
    await u.keyboard('{Enter}');
    await waitFor(() => expect(engine.linkWorld).toHaveBeenCalledWith('w1', 'H', 'r1'));
  });
  it('Not now, or Escape, remembers the choice', async () => {
    setup();
    const u = userEvent.setup();
    await u.tab();
    await u.keyboard('{Escape}');
    expect(useRelayLinks.getState().ignored).toEqual([offerKey(offer())]);
    expect(screen.queryByTestId('link-offer')).toBeNull();
  });
  it('shows nothing for another tab', () => {
    useUi.getState().setEngine({} as EngineAPI);
    useRelayLinks.getState().offer(offer());
    render(<LinkOfferPrompt sessionId="@sq/other" />);
    expect(screen.queryByTestId('link-offer')).toBeNull();
  });
});

describe('link states in the World manager', () => {
  it('describes each state, and only broken needs the eye', () => {
    expect(describeLink(link()).problem).toBe(false);
    expect(describeLink(link({ state: 'broken-offline', relayName: 'Home' })).detail).toContain('cannot be reached now');
    const b = describeLink(link({ state: 'broken', reason: 'record deleted' }));
    expect(b.problem).toBe(true);
    expect(b.detail).toContain('record deleted');
    expect(b.detail).toContain('kept');
  });
  it('shows a badge for a linked world and none for an unlinked one', () => {
    useRelayLinks.getState().setLinks([link({ state: 'broken-offline' })]);
    render(<><RelayLinkBadge worldId="w1" /><RelayLinkBadge worldId="w2" /></>);
    expect(screen.getByTestId('link-w1')).toHaveTextContent('relay offline');
    expect(screen.queryByTestId('link-w2')).toBeNull();
  });
  it('the section explains a broken link and Unlink removes nothing else', async () => {
    const unlink = vi.fn(async () => undefined);
    const broken = link({ state: 'broken', reason: 'relay forgotten' });
    useUi.getState().setEngine({ unlinkWorld: unlink, relayLinks: vi.fn(async () => [broken]) } as unknown as EngineAPI);
    useRelayLinks.getState().setLinks([broken]);
    render(<RelayLinkSection worldId="w1" />);
    expect(screen.getByRole('alert')).toHaveTextContent('relay forgotten');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Unlink from relay world' }));
    expect(unlink).toHaveBeenCalledWith('w1');
  });
});

describe('a relay tab reads its world through worldOf', () => {
  it('reconnects through the linked world, not the raw session id', async () => {
    useUi.getState().setWorlds([{ id: 'w1', name: 'Hub' } as never]);
    const connect = vi.fn(async () => relayTab());
    const reconnect = vi.fn();
    await reconnectTarget({ connect, reconnect } as unknown as EngineAPI, relayTab());
    expect(connect).toHaveBeenCalledWith({ worldId: 'w1', via: 'sq' });
    expect(reconnect).not.toHaveBeenCalled();
  });
  it('falls back to the session when the linked world is not in the list', async () => {
    const connect = vi.fn();
    const reconnect = vi.fn(async () => relayTab());
    await reconnectTarget({ connect, reconnect } as unknown as EngineAPI, relayTab());
    expect(reconnect).toHaveBeenCalledWith('@sq/9');
  });
  it('session-local-world updates the tab: world, key, and an empty world unlinks it', () => {
    useSessions.getState().upsert(relayTab({ localWorldId: undefined }));
    applyLocalWorld({ session: '@sq/9', localWorldId: 'w1', holder: 'H', recordId: 'r1', tabKey: 'H|w:w1|1' });
    const t = useSessions.getState().sessions['@sq/9'];
    expect(worldOf(t)).toBe('w1');
    expect(t.tabKey).toBe('H|w:w1|1');
    applyLocalWorld({ session: '@sq/9', localWorldId: '' });
    expect(worldOf(useSessions.getState().sessions['@sq/9'])).toBe('');
    applyLocalWorld({ session: 'gone', localWorldId: 'x' }); // no such tab: nothing happens
  });
  it('the foreground relay tab gets its local world\'s theme', () => {
    useUi.getState().setWorlds([{ id: 'w1', name: 'Hub', theme: 'solarized-dark' } as never]);
    useSessions.getState().upsert(relayTab());
    useSessions.getState().setFg('@sq/9');
    const { result } = renderHook(() => useTheme());
    expect(result.current.id).toBe(findTheme('solarized-dark').id);
  });
});

describe('the relay tab menu', () => {
  const menu = (s: SessionInfo) => render(<TabMenu session={s} x={0} y={0} onClose={() => undefined} onCloseSession={() => undefined} />);
  it('offers Unlink and Connect another for a linked relay tab, and Edit world by the local world', async () => {
    const engine = {
      unlinkWorld: vi.fn(async () => undefined),
      connectAnother: vi.fn(async () => relayTab({ id: '@sq/10' })),
      relayLinks: vi.fn(async () => []),
    } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    useRelayLinks.getState().setLinks([link()]);
    menu(relayTab());
    expect(screen.getByRole('menuitem', { name: 'Edit world...' })).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(screen.getByRole('menuitem', { name: 'Unlink from relay world' }));
    expect(engine.unlinkWorld).toHaveBeenCalledWith('w1');
  });
  it('Connect another opens a second connection of the world', async () => {
    const engine = { connectAnother: vi.fn(async () => relayTab({ id: '@sq/10' })), relayLinks: vi.fn(async () => []) } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    menu(relayTab());
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Connect another' }));
    expect(engine.connectAnother).toHaveBeenCalledWith('w1');
  });
  it('offers the pending link from the keyboard path too, and nothing relay-ish on a local tab', () => {
    useUi.getState().setEngine({ linkWorld: vi.fn() } as unknown as EngineAPI);
    useRelayLinks.getState().offer(offer());
    menu(relayTab({ localWorldId: undefined }));
    expect(screen.getByRole('menuitem', { name: 'Link Hub to this relay world' })).toBeInTheDocument();
    cleanup();
    menu(relayTab({ holder: undefined, localWorldId: undefined, worldId: 'w3', via: 'direct' }));
    expect(screen.queryByRole('menuitem', { name: 'Connect another' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Unlink from relay world' })).toBeNull();
  });
});
