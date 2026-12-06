// Import the testing entry so the mock `window` global is installed.
import { newSpecPage } from '@stencil/core/testing';
import { Env } from '@stencil/core';
import { SsContainerInline } from '../ss-container-inline';
import { SkySlopeWidget, resetAuthModeForTests } from '../../../globalScript';
import { GetTokenCallback as GetToken } from '../../../window';

// Run: npx jest ss-container-inline.auth-mode.spec --preset @stencil/core/testing --testRunner jest-jasmine2

Env.formsUrl = Env.formsUrl ?? 'http://localhost:3001/';
Env.digisignUrl = Env.digisignUrl ?? 'http://localhost:3000/';
const FORMS_ORIGIN = new URL(Env.formsUrl).origin;
const DIGISIGN_ORIGIN = new URL(Env.digisignUrl).origin;

// Token loads navigate the window (recorded in loads); cookie loads set src. fireLoad() plays the
// frame's load event.
type FakeFrame = {
  src: string;
  loads: string[];
  contentWindow: any;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
  fireLoad: () => void;
};

function newFrame(): FakeFrame {
  const onLoad = new Set<() => void>();
  const frame: FakeFrame = {
    src: '',
    loads: [],
    contentWindow: null,
    addEventListener: (type, listener) => type === 'load' && onLoad.add(listener),
    removeEventListener: (type, listener) => onLoad.delete(listener),
    fireLoad: () => [...onLoad].forEach(listener => listener()),
  };
  frame.contentWindow = { postMessage: jest.fn(), location: { replace: (url: string) => frame.loads.push(url) } };
  return frame;
}

function expectFormsClearLoad(url: string | undefined) {
  expect(url).toBeDefined();
  const parsed = new URL(url);
  expect(parsed.searchParams.get('tokenOnly')).toBe('1');
  expect(parsed.hash).toBe('#forms-clear=1');
}

// render() plays Stencil's re-render after a frame swap. Pass undefined as mode to leave authMode out.
function mount(getToken: GetToken | null, ...mode: unknown[]) {
  const authMode = mode.length > 0 ? mode[0] : 'token';
  resetAuthModeForTests();
  const widget = new SkySlopeWidget();
  widget.initialize({ getToken, authMode: authMode as any });
  (window as any).skyslope = { widget };
  const component = new SsContainerInline() as any;
  const emitted: Array<{ reason: string; error?: unknown }> = [];
  component.authError = { emit: (detail: any) => emitted.push(detail) };
  const frames: FakeFrame[] = [newFrame()];
  component.iframe = () => frames[frames.length - 1];
  const harness = {
    component,
    emitted,
    frames,
    autoRender: true,
    frame: () => frames[frames.length - 1],
    allLoads: () => frames.flatMap(f => f.loads),
    render: () => {
      if (component.frameSwap != null) frames.push(newFrame());
      component.componentDidRender();
    },
  };
  const swap = component.swapFrame.bind(component);
  component.swapFrame = () => {
    const pending = swap();
    if (harness.autoRender) void Promise.resolve().then(harness.render);
    return pending;
  };
  component.componentWillLoad();
  return harness;
}

function expectTokenLoad(url: string | undefined, token: string) {
  expect(url).toBeDefined();
  const parsed = new URL(url);
  expect(parsed.searchParams.get('tokenOnly')).toBe('1');
  expect(parsed.searchParams.get('frameOrigin')).toBe(window.location.origin);
  expect(parsed.hash).toBe(`#t=${encodeURIComponent(token)}`);
  expect(parsed.search).not.toContain(token);
}

function expectNoTokenlessLoad(frames: FakeFrame[]) {
  for (const frame of frames) {
    expect(frame.src).toBe('');
    for (const url of frame.loads) expect(new URL(url).hash).toMatch(/^#t=./);
  }
}

function message(frame: FakeFrame, data: unknown, origin = FORMS_ORIGIN) {
  return { source: frame.contentWindow, origin, data } as any;
}

function pageMode(): 'token' | 'auto' {
  const probe = new SsContainerInline() as any;
  probe.componentWillLoad();
  return probe.tokenOnly ? 'token' : 'auto';
}

async function settle(rounds = 10) {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

afterEach(() => {
  delete (window as any).skyslope;
  resetAuthModeForTests();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("authMode 'auto' (default): unchanged", () => {
  it.each([[undefined], ['auto']])('with authMode %p, renders the cookie src and never calls getToken on load', async authMode => {
    const getToken = jest.fn(() => 'token');
    const { component, frame } = mount(getToken, authMode);
    expect(component.tokenOnly).toBe(false);
    const src = component.render().$children$[0].$attrs$.src;
    expect(src).toBe(component.getUrl());
    expect(new URL(src).searchParams.has('tokenOnly')).toBe(false);
    expect(new URL(src).searchParams.get('frameOrigin')).toBe(window.location.origin);
    component.componentDidLoad();
    await settle();
    expect(getToken).not.toHaveBeenCalled();
    expect(frame().loads).toEqual([]);
  });

  it('reload() still asks Forms to reload itself', () => {
    const { component, frame } = mount(() => 'token', 'auto');
    component.reloadIframe();
    expect(frame().contentWindow.postMessage).toHaveBeenCalledWith('reload', FORMS_ORIGIN);
    expect(frame().loads).toEqual([]);
  });

  it('the cookie-wall fallback loads its token without tokenOnly', async () => {
    const { component, frame } = mount(() => 'token', 'auto');
    await component.handleAuthFailed();
    const url = new URL(frame().loads[0]);
    expect(url.searchParams.has('tokenOnly')).toBe(false);
    expect(url.hash).toBe('#t=token');
  });

  it('renders the iframe style unchanged', () => {
    const { component } = mount(null, 'auto');
    expect(component.render().$children$[0].$attrs$.style).toEqual({ backgroundColor: '#f4f8fc' });
  });
});

describe("authMode 'token': every load carries tokenOnly=1 and #t=", () => {
  it('starts blank and loads the first token through the frame window, never src', async () => {
    const getToken = jest.fn(async () => 'token-a');
    const { component, frame, frames, emitted } = mount(getToken);
    expect(component.render().$children$[0].$attrs$.src).toBeUndefined();
    await component.componentDidLoad();
    await settle();
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(frame().loads).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-a');
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([]);
  });

  it('puts tokenOnly=1 in the query next to frameOrigin', () => {
    const { component } = mount(() => 'token');
    const url = new URL(component.getUrl());
    expect(url.searchParams.get('tokenOnly')).toBe('1');
    expect(url.searchParams.get('frameOrigin')).toBe(window.location.origin);
  });

  it('URL-encodes the token in the fragment', async () => {
    const { component, frame } = mount(() => 'a+b/c=');
    component.componentDidLoad();
    await settle();
    expect(frame().loads[0].endsWith('#t=a%2Bb%2Fc%3D')).toBe(true);
  });

  it('reload() fetches a fresh token and loads it in a new frame, instead of asking Forms to reload', async () => {
    const getToken = jest.fn().mockReturnValueOnce('token-a').mockReturnValue('token-a2');
    const { component, frames, frame } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const first = frame();
    component.reloadIframe();
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(first.contentWindow.postMessage).not.toHaveBeenCalledWith('reload', expect.anything());
    expect(frames).toHaveLength(2);
    expect(first.loads).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-a2');
  });

  it('navigateTo() fetches a fresh token and loads the new path, with the token as the whole fragment', async () => {
    const getToken = jest.fn().mockReturnValueOnce('token-a').mockReturnValue('token-a2');
    const { component, frame } = mount(getToken);
    component.connectedCallback();
    component.componentDidLoad();
    await settle();
    (window as any).skyslope.widget.navigateTo('files#section');
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(new URL(frame().loads[0]).pathname.endsWith('/files')).toBe(true);
    expectTokenLoad(frame().loads[0], 'token-a2');
    component.disconnectedCallback();
  });

  it('a load superseded while it waits on getToken never lands', async () => {
    let resolveFirst: (token: string) => void;
    const getToken = jest
      .fn()
      .mockReturnValueOnce(new Promise<string>(resolve => (resolveFirst = resolve)))
      .mockReturnValue('token-b');
    const { component, frame, allLoads } = mount(getToken);
    component.componentDidLoad();
    component.reloadIframe();
    await settle();
    resolveFirst('token-a');
    await settle();
    expect(allLoads()).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-b');
  });
});

describe("authMode 'token': a newer load wins", () => {
  it('a load that was superseded reports nothing when its token arrives late', async () => {
    let resolveFirst: (token: string) => void;
    const getToken = jest
      .fn()
      .mockReturnValueOnce(new Promise<string>(resolve => (resolveFirst = resolve)))
      .mockReturnValue(null);
    const { component, allLoads, emitted } = mount(getToken);
    component.componentDidLoad();
    component.reloadIframe();
    await settle();
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
    resolveFirst('token-a');
    await settle();
    expect(allLoads()).toEqual([]);
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
  });

  it('a load superseded while it waits for the new frame never lands', async () => {
    let user = 'token-a';
    const harness = mount(() => user);
    const { component, frames } = harness;
    component.componentDidLoad();
    await settle();
    harness.autoRender = false;
    component.reloadIframe();
    await settle();
    user = 'token-b';
    let resolveSecond: (token: string) => void;
    (window as any).skyslope.widget.initialize({ getToken: () => new Promise<string>(resolve => (resolveSecond = resolve)) });
    component.reloadIframe();
    await settle();
    harness.render();
    await settle();
    expect(frames[frames.length - 1].loads).toEqual([]);
    resolveSecond('token-b');
    await settle();
    expect(frames[frames.length - 1].loads).toHaveLength(1);
    expectTokenLoad(frames[frames.length - 1].loads[0], 'token-b');
  });
});

describe("authMode 'token': Forms is never loaded without a token", () => {
  it.each([
    ['getToken missing', null],
    ['getToken returns null', () => null],
    ['getToken returns an empty string', () => ''],
  ])('%s: stays blank and reports iframe-auth-failed', async (_label, getToken: GetToken | null) => {
    const { component, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    expect(frames).toHaveLength(1);
    expect(frames[0].loads).toEqual([]);
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
  });

  it('getToken throws: reports token-callback-failed then iframe-auth-failed, loads nothing', async () => {
    const boom = new Error('mint failed');
    const { component, frames, emitted } = mount(() => {
      throw boom;
    });
    component.componentDidLoad();
    await settle();
    expect(frames[0].loads).toEqual([]);
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([{ reason: 'token-callback-failed', error: boom }, { reason: 'iframe-auth-failed' }]);
  });

  it('refuses a tokenless loadFrame() and never writes src', () => {
    const { component, frame } = mount(() => 'token');
    expect(component.loadFrame()).toBe(false);
    expect(frame().src).toBe('');
    expect(frame().loads).toEqual([]);
  });

  it('a frame with no window: refuses the load and reports, never writes src', async () => {
    const { component, frame, emitted } = mount(() => 'token');
    frame().contentWindow = null;
    component.componentDidLoad();
    await settle();
    expect(frame().src).toBe('');
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
  });

  it('a load that throws is reported with its error and leaves the frame blank', async () => {
    const boom = new Error('bad url');
    const { component, frame, emitted } = mount(() => 'token');
    frame().contentWindow.location.replace = () => {
      throw boom;
    };
    component.componentDidLoad();
    await settle();
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed', error: boom }]);
    expect(component.tokenMode).toBe(false);
  });

  it('reload() tries again after a failed start', async () => {
    const getToken = jest.fn().mockReturnValueOnce(null).mockReturnValue('token-a');
    const { component, frame } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.reloadIframe();
    await settle();
    expectTokenLoad(frame().loads[0], 'token-a');
  });
});

describe("authMode 'token': forms-auth-failed (C4)", () => {
  it('answers with a fresh getToken and a reload in a new frame that carries the new token', async () => {
    const getToken = jest.fn().mockReturnValueOnce('token-a').mockReturnValue('token-a2');
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(frames).toHaveLength(2);
    expectTokenLoad(frame().loads[0], 'token-a2');
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([]);
  });

  it('reports instead of looping when Forms refuses the reload token too', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
    expect(frames).toHaveLength(3);
    expect(frame().loads).toEqual([]);
  });

  it('reloads again for a forms-auth-failed more than a minute after the last automatic reload', async () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    now += 60 * 1000;
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(3);
    expect(emitted).toEqual([]);
    expectTokenLoad(frame().loads[0], 'token-a');
  });

  it('a host reload() gives a fresh automatic retry', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    component.reloadIframe();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(4);
    expect(emitted).toEqual([]);
  });

  it('blanks the frame and reports when getToken has no token for the reload', async () => {
    const getToken = jest.fn().mockReturnValueOnce('token-a').mockReturnValue(null);
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
    expect(frames).toHaveLength(2);
    expect(frame().loads).toEqual([]);
    expectNoTokenlessLoad(frames);
  });

  it('ignores what the old page says while its replacement is pending', async () => {
    const getToken = jest.fn(() => 'token-a');
    const harness = mount(getToken);
    const { component, frame, emitted } = harness;
    component.componentDidLoad();
    await settle();
    const old = frame();
    // Hold the render, so the swap stays pending.
    harness.autoRender = false;
    component.handleMessage(message(old, { status: 'forms-auth-failed' }));
    component.handleMessage(message(old, { status: 'forms-auth-failed' }));
    await settle();
    harness.render();
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expectTokenLoad(frame().loads[0], 'token-a');
    expect(emitted).toEqual([]);
  });

  it('does not take up a session a frame claims outside a load it started', async () => {
    const { component, frame } = mount(() => null);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-session-expiry', exp: Math.floor(Date.now() / 1000) + 3600, sessionless: true }));
    expect(component.tokenMode).toBe(false);
    expect(component.renewalDueAt).toBeNull();
  });
});

describe("authMode 'token': clearToken() and user switch", () => {
  it('hides the frame, asks Forms to clear at its exact origin, then loads the new user in a new frame', async () => {
    let user = 'token-a';
    const { component, frame, frames, emitted } = mount(() => user);
    component.componentDidLoad();
    await settle();
    const old = frame();
    user = 'token-b';
    const cleared = component.clearToken();
    expect(component.frameHidden).toBe(true);
    expect(component.render().$children$[0].$attrs$.style).toEqual({ backgroundColor: '#f4f8fc', visibility: 'hidden' });
    expect(old.contentWindow.postMessage).toHaveBeenCalledWith({ status: 'forms-clear-token' }, FORMS_ORIGIN);
    expect(old.contentWindow.postMessage).toHaveBeenCalledWith({ status: 'digisign-clear-token' }, DIGISIGN_ORIGIN);
    component.handleMessage(message(old, { status: 'forms-token-cleared', ok: true }));
    await cleared;
    expect(frames).toHaveLength(2);
    expect(old.loads).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-b');
    expect(component.frameHidden).toBe(false);
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([]);
  });

  it('ignores the old frame after the switch', async () => {
    let user = 'token-a';
    const getToken = jest.fn(() => user);
    const { component, frame, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const old = frame();
    user = 'token-b';
    const cleared = component.clearToken();
    component.handleMessage(message(old, { status: 'forms-token-cleared', ok: true }));
    await cleared;
    component.handleMessage(message(old, { status: 'forms-auth-failed' }));
    component.handleMessage(message(old, { status: 'digisign-auth-required' }, DIGISIGN_ORIGIN));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(emitted).toEqual([]);
  });

  it('after a sign-out (getToken null), stays blank and reports iframe-auth-failed', async () => {
    let user: string | null = 'token-a';
    const { component, frame, frames, emitted } = mount(() => user);
    component.componentDidLoad();
    await settle();
    user = null;
    const cleared = component.clearToken();
    component.handleMessage(message(frame(), { status: 'forms-token-cleared', ok: true }));
    await cleared;
    expect(frames).toHaveLength(2);
    expect(frame().loads).toEqual([]);
    expectNoTokenlessLoad(frames);
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
  });

  it('goes on after 3 seconds when nothing answers the clear, still with the new token', async () => {
    jest.useFakeTimers();
    let user = 'token-a';
    const { component, frame, frames } = mount(() => user);
    component.componentDidLoad();
    await settle();
    user = 'token-b';
    const cleared = component.clearToken();
    await settle();
    expect(frames).toHaveLength(1);
    jest.advanceTimersByTime(3000);
    await cleared;
    expectTokenLoad(frame().loads[0], 'token-b');
    expectNoTokenlessLoad(frames);
  });

  it('ignores forms-auth-failed from the old page while the clear waits', async () => {
    let user = 'token-a';
    const getToken = jest.fn(() => user);
    const { component, frame, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const old = frame();
    user = 'token-b';
    const cleared = component.clearToken();
    component.handleMessage(message(old, { status: 'forms-auth-failed' }));
    component.handleMessage(message(old, { status: 'forms-signed-out' }));
    await settle();
    expect(getToken).toHaveBeenCalledTimes(1);
    component.handleMessage(message(old, { status: 'forms-token-cleared', ok: true }));
    await cleared;
    expect(getToken).toHaveBeenCalledTimes(2);
    expectTokenLoad(frame().loads[0], 'token-b');
    expect(emitted).toEqual([]);
  });

  it('switching before the first token arrives drops it, skips the handshake and loads the new user', async () => {
    let resolveFirst: (token: string) => void;
    const getToken = jest
      .fn()
      .mockReturnValueOnce(new Promise<string>(resolve => (resolveFirst = resolve)))
      .mockReturnValue('token-b');
    const { component, frame, allLoads } = mount(getToken);
    component.componentDidLoad();
    await component.clearToken();
    resolveFirst('token-a');
    await settle();
    expect(frame().contentWindow.postMessage).not.toHaveBeenCalled();
    expect(allLoads()).toHaveLength(1);
    expectTokenLoad(allLoads()[0], 'token-b');
  });

  it('overlapping clears share one handshake, and the earlier one resolves only after the latest has loaded', async () => {
    let user = 'token-a';
    const getToken = jest.fn(() => user);
    const { component, frame, frames } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const old = frame();
    user = 'token-b';
    let firstDone = false;
    let loadedWhenFirstDone: string[] = [];
    const first = component.clearToken().then(() => {
      firstDone = true;
      loadedWhenFirstDone = frame().loads.slice();
    });
    user = 'token-c';
    const second = component.clearToken();
    const asks = old.contentWindow.postMessage.mock.calls.filter(([data]: [any]) => data?.status === 'forms-clear-token');
    expect(asks).toHaveLength(1);
    await settle();
    expect(firstDone).toBe(false);
    component.handleMessage(message(old, { status: 'forms-token-cleared', ok: true }));
    await Promise.all([first, second]);
    expect(firstDone).toBe(true);
    expect(loadedWhenFirstDone).toHaveLength(1);
    expectTokenLoad(loadedWhenFirstDone[0], 'token-c');
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(frames).toHaveLength(2);
    expectTokenLoad(frame().loads[0], 'token-c');
  });

  it('a clear superseded while it loads resolves only after the newer clear has loaded', async () => {
    const { component, frame, allLoads } = mount(() => 'token-a');
    component.componentDidLoad();
    await settle();
    let resolveB: (token: string) => void;
    let resolveC: (token: string) => void;
    const widget = (window as any).skyslope.widget;
    widget.initialize({ getToken: () => new Promise<string>(resolve => (resolveB = resolve)) });
    let firstDone = false;
    const first = component.clearToken().then(() => (firstDone = true));
    component.handleMessage(message(frame(), { status: 'forms-token-cleared', ok: true }));
    await settle();
    widget.initialize({ getToken: () => new Promise<string>(resolve => (resolveC = resolve)) });
    const second = component.clearToken();
    resolveB('token-b');
    await settle();
    expect(firstDone).toBe(false);
    resolveC('token-c');
    await Promise.all([first, second]);
    expect(firstDone).toBe(true);
    const loads = allLoads();
    expectTokenLoad(loads[loads.length - 1], 'token-c');
    expect(loads.some(url => url.endsWith('#t=token-b'))).toBe(false);
  });

  it('a reload during the clear handshake ends the wait at once and loads the next user', async () => {
    let user = 'token-a';
    const { component, frame } = mount(() => user);
    component.componentDidLoad();
    await settle();
    user = 'token-b';
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.reloadIframe();
    await settle();
    // Without the reload ending the wait, it would run 3 seconds.
    expect(done).toBe(true);
    await cleared;
    expectTokenLoad(frame().loads[0], 'token-b');
    expect(component.frameHidden).toBe(false);
  });

  it('a clear that a reload takes over resolves only after the reload has loaded', async () => {
    const { component, frame } = mount(() => 'token-a');
    component.componentDidLoad();
    await settle();
    let resolveB: (token: string) => void;
    (window as any).skyslope.widget.initialize({ getToken: () => new Promise<string>(resolve => (resolveB = resolve)) });
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.reloadIframe();
    await settle();
    expect(done).toBe(false);
    resolveB('token-b');
    await cleared;
    expectTokenLoad(frame().loads[0], 'token-b');
  });

  it('a clear stays pending while a reload started from an authError listener waits on getToken', async () => {
    const { component, frame } = mount(() => 'token-a');
    component.componentDidLoad();
    await settle();
    let resolveRetry: (token: string) => void;
    let calls = 0;
    (window as any).skyslope.widget.initialize({
      getToken: () => {
        calls++;
        if (calls === 1) throw new Error('mint failed');
        return new Promise<string>(resolve => (resolveRetry = resolve));
      },
    });
    component.authError = {
      emit: (detail: any) => {
        if (detail.reason === 'token-callback-failed') component.reloadIframe();
      },
    };
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.reloadIframe();
    await settle();
    expect(done).toBe(false);
    resolveRetry('token-b');
    await cleared;
    expectTokenLoad(frame().loads[0], 'token-b');
  });

  it('a sign-out clear resolves only once the old frame has been swapped out', async () => {
    let user: string | null = 'token-a';
    const harness = mount(() => user);
    const { component, frame } = harness;
    component.componentDidLoad();
    await settle();
    harness.autoRender = false;
    user = null;
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.handleMessage(message(frame(), { status: 'forms-token-cleared', ok: false }));
    await settle();
    expect(done).toBe(false);
    harness.render();
    await settle();
    // ok:false: Forms may still hold the session, so it gets a hidden #forms-clear=1 load first.
    expectFormsClearLoad(frame().loads[0]);
    frame().fireLoad();
    await settle();
    expect(done).toBe(false);
    harness.render();
    await cleared;
    expect(frame().loads).toEqual([]);
  });

  it('a sign-out while DigiSign is open loads Forms hidden with #forms-clear=1, then blanks the frame', async () => {
    let user: string | null = 'token-a';
    const getToken = jest.fn(() => user);
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const old = frame();
    component.handleMessage(message(old, { status: 'digisign-auth-required' }, DIGISIGN_ORIGIN));
    await settle();
    user = null;
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.handleMessage(message(old, { status: 'digisign-token-cleared', ok: true }, DIGISIGN_ORIGIN));
    await settle();
    expect(frames).toHaveLength(2);
    const clearFrame = frame();
    expect(clearFrame.src).toBe('');
    expect(clearFrame.loads).toHaveLength(1);
    expectFormsClearLoad(clearFrame.loads[0]);
    expect(component.frameHidden).toBe(true);
    // The cleared page asks for a token; that must not start another load.
    component.handleMessage(message(clearFrame, { status: 'forms-auth-failed' }));
    await settle();
    expect(done).toBe(false);
    clearFrame.fireLoad();
    await cleared;
    expect(frames).toHaveLength(3);
    expect(frame().loads).toEqual([]);
    expect(component.frameHidden).toBe(false);
    expect(getToken).toHaveBeenCalledTimes(3);
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
  });

  it('a sign-out that Forms confirmed does not load Forms again', async () => {
    let user: string | null = 'token-a';
    const { component, frame, frames } = mount(() => user);
    component.componentDidLoad();
    await settle();
    user = null;
    const cleared = component.clearToken();
    component.handleMessage(message(frame(), { status: 'forms-token-cleared', ok: true }));
    await cleared;
    expect(frames).toHaveLength(2);
    expect(frames.flatMap(f => f.loads).filter(url => url.includes('forms-clear'))).toEqual([]);
  });

  it('a switch to a new user while DigiSign is open loads only the new token, with no clear load', async () => {
    let user = 'token-a';
    const { component, frame, frames } = mount(() => user);
    component.componentDidLoad();
    await settle();
    user = 'token-b';
    const cleared = component.clearToken();
    component.handleMessage(message(frame(), { status: 'digisign-token-cleared', ok: true }, DIGISIGN_ORIGIN));
    await cleared;
    expect(frames).toHaveLength(2);
    expect(frame().loads).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-b');
  });

  it('a detach during the clear handshake ends the wait, and the reattached frame loads again', async () => {
    let user = 'token-a';
    const { component, frame } = mount(() => user);
    component.connectedCallback();
    component.componentDidLoad();
    await settle();
    user = 'token-b';
    let done = false;
    const cleared = component.clearToken().then(() => (done = true));
    component.disconnectedCallback();
    await settle();
    expect(done).toBe(true);
    await cleared;
    expect(component.frameHidden).toBe(false);
    (window as any).skyslope.widget.initialize({ getToken: () => user });
    component.connectedCallback();
    await settle();
    expectTokenLoad(frame().loads[frame().loads.length - 1], 'token-b');
    component.disconnectedCallback();
  });
});

describe("authMode 'token': sign-out inside the frame and DigiSign", () => {
  it('an in-frame sign-out blanks the frame, reports signed-out and does not sign the user back in', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'forms-signed-out' }));
    await settle();
    expect(emitted).toEqual([{ reason: 'signed-out' }]);
    expect(frames).toHaveLength(2);
    expect(frame().loads).toEqual([]);
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it('a sign-out inside DigiSign loads Forms hidden with #forms-clear=1, then blanks the frame', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, frames, emitted } = mount(getToken);
    component.componentDidLoad();
    await settle();
    const page = frame();
    component.handleMessage(message(page, { status: 'digisign-auth-required' }, DIGISIGN_ORIGIN));
    await settle();
    component.handleMessage(message(page, { status: 'digisign-signed-out' }, DIGISIGN_ORIGIN));
    await settle();
    expect(emitted).toEqual([]);
    expect(frames).toHaveLength(1);
    expect(page.loads).toHaveLength(2);
    expectFormsClearLoad(page.loads[1]);
    expect(component.frameHidden).toBe(true);
    // The cleared page asks for a token; that must not start another load.
    component.handleMessage(message(page, { status: 'forms-auth-failed' }));
    await settle();
    expect(page.loads).toHaveLength(2);
    page.fireLoad();
    await settle();
    expect(frames).toHaveLength(2);
    expect(frame().loads).toEqual([]);
    expect(component.frameHidden).toBe(false);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(emitted).toEqual([{ reason: 'signed-out' }]);
  });

  it('a sign-out inside DigiSign raises signed-out only after the hidden Forms clear has loaded', async () => {
    const { component, frame, emitted } = mount(jest.fn(() => 'token-a'));
    component.componentDidLoad();
    await settle();
    const page = frame();
    component.handleMessage(message(page, { status: 'digisign-auth-required' }, DIGISIGN_ORIGIN));
    await settle();
    component.handleMessage(message(page, { status: 'digisign-signed-out' }, DIGISIGN_ORIGIN));
    await settle();
    expectFormsClearLoad(page.loads[1]);
    // A host that closes the widget on signed-out would cancel the clear load.
    expect(emitted).toEqual([]);
    page.fireLoad();
    await settle();
    expect(emitted).toEqual([{ reason: 'signed-out' }]);
  });

  it('answers digisign-auth-required with a host token at the DigiSign origin', async () => {
    const getToken = jest.fn().mockReturnValueOnce('token-a').mockReturnValue('token-a2');
    const { component, frame } = mount(getToken);
    component.componentDidLoad();
    await settle();
    component.handleMessage(message(frame(), { status: 'digisign-auth-required' }, DIGISIGN_ORIGIN));
    await settle();
    expect(frame().contentWindow.postMessage).toHaveBeenCalledWith({ status: 'digisign-set-token', token: 'token-a2' }, DIGISIGN_ORIGIN);
  });
});

describe('the page authMode across initialize() calls', () => {
  it('a later initialize() that leaves authMode out keeps token mode, without a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { component } = mount(() => 'token', 'token');
    (window as any).skyslope.widget.initialize({ getToken: () => 'token' });
    expect(pageMode()).toBe('token');
    expect(warn).not.toHaveBeenCalled();
    expect(new URL(component.getUrl()).searchParams.get('tokenOnly')).toBe('1');
  });

  it("ignores a later initialize() that asks for 'auto', with a warning", () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mount(() => 'token', 'token');
    (window as any).skyslope.widget.initialize({ getToken: () => 'token', authMode: 'auto' });
    expect(pageMode()).toBe('token');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("a page that first initialized without authMode moves to 'token' when a later call asks for it", () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mount(() => 'token', undefined);
    (window as any).skyslope.widget.initialize({ getToken: () => 'token', authMode: 'token' });
    expect(pageMode()).toBe('token');
    expect(warn).not.toHaveBeenCalled();
  });

  it("a mounted 'auto' container reloads into a fresh frame through the token path on the move", async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame, frames } = mount(getToken, undefined);
    component.connectedCallback();
    component.componentDidLoad();
    await settle();
    expect(getToken).not.toHaveBeenCalled();
    const cookieFrame = frame();
    (window as any).skyslope.widget.initialize({ getToken, authMode: 'token' });
    await settle();
    expect(component.tokenOnly).toBe(true);
    expect(frames).toHaveLength(2);
    expect(cookieFrame.loads).toEqual([]);
    expect(frame().loads).toHaveLength(1);
    expectTokenLoad(frame().loads[0], 'token-a');
    expect(component.render().$children$[0].$attrs$.src).toBeUndefined();
    component.disconnectedCallback();
  });

  it('the move drops a token session the cookie path had started', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame } = mount(getToken, undefined);
    component.connectedCallback();
    component.componentDidLoad();
    await component.handleAuthFailed();
    expect(new URL(frame().loads[0]).searchParams.has('tokenOnly')).toBe(false);
    (window as any).skyslope.widget.initialize({ getToken, authMode: 'token' });
    await settle();
    expectTokenLoad(frame().loads[0], 'token-a');
    component.handleMessage(message(frame(), { status: 'forms-auth-failed' }));
    await settle();
    expectTokenLoad(frame().loads[0], 'token-a');
    component.disconnectedCallback();
  });

  it('a container that loads before any initialize() moves to token mode on a later token call', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    resetAuthModeForTests();
    const widget = new SkySlopeWidget();
    (window as any).skyslope = { widget };
    const component = new SsContainerInline() as any;
    const frames: FakeFrame[] = [newFrame()];
    component.iframe = () => frames[frames.length - 1];
    component.authError = { emit: () => undefined };
    component.connectedCallback();
    component.componentWillLoad();
    const getToken = jest.fn(() => 'token-a');
    widget.initialize({ getToken, authMode: 'token' });
    expect(component.tokenOnly).toBe(true);
    expect(warn).not.toHaveBeenCalled();
    await settle();
    expect(getToken).not.toHaveBeenCalled();
    component.componentDidLoad();
    // Play the re-render the swap asks for.
    await settle();
    frames.push(newFrame());
    component.componentDidRender();
    await settle();
    expectTokenLoad(frames[frames.length - 1].loads[0], 'token-a');
    expect(getToken).toHaveBeenCalledTimes(1);
    component.disconnectedCallback();
  });

  it('a container reattached after the page moved to token mode loads through the token path', async () => {
    const getToken = jest.fn(() => 'token-a');
    const { component, frame } = mount(getToken, undefined);
    component.connectedCallback();
    component.componentDidLoad();
    component.disconnectedCallback();
    const widget = (window as any).skyslope.widget as SkySlopeWidget;
    widget.initialize({ getToken, authMode: 'token' });
    expect(component.tokenOnly).toBe(false);
    component.connectedCallback();
    await settle();
    expect(component.tokenOnly).toBe(true);
    expectTokenLoad(frame().loads[frame().loads.length - 1], 'token-a');
    component.disconnectedCallback();
  });

  it('a reattach after the page moved to token mode swaps out the cookie frame, and blanks it with no token', async () => {
    const { component, frames, emitted } = mount(() => null, undefined);
    component.connectedCallback();
    component.componentDidLoad();
    component.disconnectedCallback();
    (window as any).skyslope.widget.initialize({ getToken: () => null, authMode: 'token' });
    component.connectedCallback();
    await settle();
    expect(frames).toHaveLength(2);
    expect(component.render().$children$[0].$attrs$.src).toBeUndefined();
    expect(emitted).toEqual([{ reason: 'iframe-auth-failed' }]);
    expectNoTokenlessLoad(frames);
    component.disconnectedCallback();
  });

  it("an 'auto' page that never asks for 'token' sees no change across initialize() calls", async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const getToken = jest.fn(() => 'token');
    const { component, frames } = mount(getToken, undefined);
    component.connectedCallback();
    component.componentDidLoad();
    (window as any).skyslope.widget.initialize({ getToken, authMode: 'auto' });
    (window as any).skyslope.widget.initialize({ getToken });
    await settle();
    expect(pageMode()).toBe('auto');
    expect(component.tokenOnly).toBe(false);
    expect(frames).toHaveLength(1);
    expect(frames[0].loads).toEqual([]);
    expect(getToken).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    component.disconnectedCallback();
  });

  it('a container mounted after a close stays in token mode when the reopen leaves authMode out', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const first = mount(() => 'token-a', 'token');
    first.component.connectedCallback();
    first.component.disconnectedCallback();
    // The close replaced window.skyslope.widget.
    const widget = (window as any).skyslope.widget as SkySlopeWidget;
    widget.initialize({ getToken: () => 'token-b' });
    const component = new SsContainerInline() as any;
    component.componentWillLoad();
    expect(component.tokenOnly).toBe(true);
    expect(component.render().$children$[0].$attrs$.src).toBeUndefined();
  });

  it("an unknown value with a getToken is treated as 'token', with an error", () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { component } = mount(() => 'token', 'cookie');
    expect(pageMode()).toBe('token');
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain("'token' or 'auto', got 'cookie'; using 'token'.");
    expect(component.render().$children$[0].$attrs$.src).toBeUndefined();
  });

  it("an unknown value without a getToken stays 'auto', with an error", () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { component } = mount(null, 'cookie');
    expect(pageMode()).toBe('auto');
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain("got 'cookie'; using 'auto'.");
    expect(component.render().$children$[0].$attrs$.src).toBe(component.getUrl());
  });

  it('an unknown value with a getToken moves a mounted auto container to token mode', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { component, frame } = mount(() => 'token-a', undefined);
    component.connectedCallback();
    component.componentDidLoad();
    (window as any).skyslope.widget.initialize({ getToken: () => 'token-a', authMode: 'Token' });
    await settle();
    expectTokenLoad(frame().loads[0], 'token-a');
    component.disconnectedCallback();
  });

  it('an unknown value on a page already in token mode keeps token mode, with one error', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mount(() => 'token', 'token');
    (window as any).skyslope.widget.initialize({ authMode: 'bogus' });
    expect(pageMode()).toBe('token');
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain("got 'bogus'; using 'token'.");
  });

  it('the error shows a long value cut to 40 characters, and a value with no string form by its type', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mount(null, 'x'.repeat(60));
    expect(error.mock.calls[0][0]).toContain(`got '${'x'.repeat(39)}...; using 'auto'.`);
    mount(null, Object.create(null));
    expect(error.mock.calls[1][0]).toContain("got a object; using 'auto'.");
    mount(null, 42);
    expect(error.mock.calls[2][0]).toContain("got 42; using 'auto'.");
  });

  it('an unknown value that cannot be turned into JSON still gets one error', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const circular: any = {};
    circular.self = circular;
    expect(() => mount(() => 'token', circular)).not.toThrow();
    expect(pageMode()).toBe('token');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("'auto' is the mode before any initialize()", () => {
    resetAuthModeForTests();
    expect(pageMode()).toBe('auto');
  });
});

describe("authMode 'token': real render", () => {
  it('renders a blank iframe, and a swap puts a new blank iframe element in its place', async () => {
    resetAuthModeForTests();
    const page = await newSpecPage({ components: [SsContainerInline] });
    const widget = new SkySlopeWidget();
    widget.initialize({ getToken: () => null, authMode: 'token' });
    (window as any).skyslope = { widget };
    await page.setContent('<ss-container-inline></ss-container-inline>');
    const host = page.body.querySelector('ss-container-inline');
    expect((page.rootInstance as any).tokenOnly).toBe(true);
    const first = host.shadowRoot.getElementById('ss-container-iframe');
    expect(first).not.toBeNull();
    expect(first.hasAttribute('src')).toBe(false);
    const swapped = (page.rootInstance as any).swapFrame();
    await page.waitForChanges();
    await swapped;
    const second = host.shadowRoot.getElementById('ss-container-iframe');
    expect(second).not.toBe(first);
    expect(second.hasAttribute('src')).toBe(false);
  });

  it("a mounted 'auto' container moved to 'token' replaces its cookie iframe with a blank one", async () => {
    resetAuthModeForTests();
    const page = await newSpecPage({ components: [SsContainerInline] });
    const widget = new SkySlopeWidget();
    widget.initialize({ getToken: () => null, authMode: 'auto' });
    (window as any).skyslope = { widget };
    await page.setContent('<ss-container-inline></ss-container-inline>');
    const host = page.body.querySelector('ss-container-inline');
    const first = host.shadowRoot.getElementById('ss-container-iframe');
    expect(first.getAttribute('src')).toBeTruthy();
    window.skyslope.widget.initialize({ getToken: () => null, authMode: 'token' });
    await page.waitForChanges();
    const second = host.shadowRoot.getElementById('ss-container-iframe');
    expect(second).not.toBe(first);
    expect(second.hasAttribute('src')).toBe(false);
  });
});
