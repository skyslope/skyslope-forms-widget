/* eslint-disable @stencil-community/strict-boolean-conditions */

import type { GetTokenCallback, ModalProps, SkyslopeConfig, WidgetAuthMode, WidgetHideableElement } from './window';
import { SkyslopePaths } from './components/ss-container-inline/types';

// Kept in module scope so embedding pages get no well-known global to call (see threat model FW-08).
let storedGetToken: GetTokenCallback | null = null;

export function readGetToken(): GetTokenCallback | null {
  return storedGetToken;
}

// The page's mode, kept until the page reloads. A closed container resets every other setting,
// but a reopen that leaves authMode out must not fall back to the cookie, which can belong to
// another user of this browser. It can move from 'auto' to 'token' at any time, never back.
// Null until the first initialize() or the first container load.
let pageAuthMode: WidgetAuthMode | null = null;

const AUTH_MODES: readonly WidgetAuthMode[] = ['token', 'auto'];

// Mounted containers, told when the page moves to 'token' so they reload through the token path.
const tokenModeListeners = new Set<() => void>();

// Returns the function that stops listening.
export function onTokenModeStart(listener: () => void): () => void {
  tokenModeListeners.add(listener);
  return () => tokenModeListeners.delete(listener);
}

// Only for specs, which share this module across cases.
export function resetAuthModeForTests(): void {
  pageAuthMode = null;
  tokenModeListeners.clear();
}

// The mode a container loads with. A container that loads before any initialize() sets 'auto'.
export function readAuthModeAtLoad(): WidgetAuthMode {
  pageAuthMode ??= 'auto';
  return pageAuthMode;
}

// A call that leaves authMode out keeps the page's mode. 'token' always wins over 'auto', so a page
// that first initialized without authMode still moves to 'token' when a later call asks for it.
// Going back to 'auto' is refused. An unknown value fails closed when there is a getToken to sign
// in with, and stays on 'auto' when there is not (token mode without one stays blank).
function settleAuthMode(requested: unknown, hasGetToken: boolean): void {
  let mode: WidgetAuthMode | null = null;
  if (requested != null) {
    if (AUTH_MODES.includes(requested as WidgetAuthMode)) {
      mode = requested as WidgetAuthMode;
    } else {
      mode = hasGetToken ? 'token' : 'auto';
      // Only the type goes in the message: some values cannot be turned into a string.
      console.error(`skyslope widget: authMode must be 'token' or 'auto', got a ${typeof requested}; using '${mode}'.`);
    }
  }
  if (mode === 'token') {
    if (pageAuthMode === 'token') return;
    const upgrading = pageAuthMode === 'auto';
    pageAuthMode = 'token';
    if (upgrading) tokenModeListeners.forEach(listener => listener());
    return;
  }
  if (pageAuthMode == null) {
    pageAuthMode = 'auto';
  } else if (pageAuthMode === 'token' && requested === 'auto') {
    console.warn(`skyslope widget: authMode is already 'token' for this page; ignoring 'auto'.`);
  }
}

// Kept in step with WidgetHideableElement. Anything else a host passes is dropped, so only values
// Forms knows reach its URL.
const HIDEABLE_ELEMENTS: readonly WidgetHideableElement[] = ['breadcrumb', 'add-forms'];

export class SkySlopeWidget {
  private _path: string;
  private _idp: string | null;
  private _openInline: boolean;
  private _headerVariant: string | null;
  private _hide: WidgetHideableElement[];
  private _logoClickable: boolean;
  private _reloadCallback: () => void;
  private _navigateCallback: (path: string) => void;
  private _refreshCallback: () => Promise<void>;
  private _clearTokenCallback: () => Promise<void>;

  constructor() {
    this._path = '';
  }

  initialize = (
    { idp, openInline, headerVariant, hide, logoClickable, getToken, authMode }: SkyslopeConfig = {
      idp: null,
      openInline: false,
      headerVariant: null,
      hide: null,
      logoClickable: null,
      getToken: null,
    },
  ) => {
    this._idp = idp ?? null;
    this._openInline = openInline ?? false;
    this._headerVariant = headerVariant ?? null;
    this._hide = Array.isArray(hide) ? HIDEABLE_ELEMENTS.filter(element => hide.includes(element)) : [];
    this._logoClickable = logoClickable !== false;
    storedGetToken = getToken ?? null;
    settleAuthMode(authMode, storedGetToken != null);
  };

  openModal = (
    { open, shouldConstrainMaxWidth, showHeaderButtons, showOverlay, styleOverrides, roundedEdges }: ModalProps = {
      open: true,
      shouldConstrainMaxWidth: true,
      roundedEdges: true,
      styleOverrides: {},
      showOverlay: true,
      showHeaderButtons: true,
    },
  ) => {
    const skyslopeForms = document.createElement('ss-container-modal');
    skyslopeForms.open = open;
    skyslopeForms.shouldConstrainMaxWidth = shouldConstrainMaxWidth;
    skyslopeForms.showHeaderButtons = showHeaderButtons;
    skyslopeForms.showOverlay = showOverlay;
    skyslopeForms.styleOverrides = styleOverrides;
    skyslopeForms.roundedEdges = roundedEdges;

    document.body.appendChild(skyslopeForms);
  };

  closeModal = () => {
    const skyslopeForms = document.querySelector('ss-container-modal');

    if (skyslopeForms) {
      skyslopeForms.remove();
    }
  };

  navigateTo = path => {
    this._path = path;
    this._navigateCallback?.(path);
  };
  reload = () => {
    this._reloadCallback?.();
  };
  // Push a fresh token to the app in the frame (Forms, or DigiSign when it is there) by postMessage,
  // not the URL, so it renews in place without a reload. Hosts call this when their token rotates.
  // Does nothing until an inline container is mounted, or on the cookie path.
  refreshToken = async (): Promise<void> => {
    await this._refreshCallback?.();
  };
  // Make the frame forget the user (host sign-out or user switch). Resolves once the reload without
  // a token has started. Does nothing until an inline container is mounted.
  clearToken = async (): Promise<void> => {
    await this._clearTokenCallback?.();
  };
  navigateToCreateTransaction = () => this.navigateTo(SkyslopePaths.CreateTransaction);
  navigateToCreateListing = () => this.navigateTo(SkyslopePaths.CreateListing);
  navigateToBrowseLibraries = () => this.navigateTo(SkyslopePaths.BrowseLibraries);
  navigateToStartBuyerAgreement = () => this.navigateTo(SkyslopePaths.QuickCreateBuyerAgreement);
  navigateToViewAllFiles = () => this.navigateTo(SkyslopePaths.ViewFiles);
  navigateToEnvelope = envelopeId => this.navigateTo(`envelopes/${envelopeId}/fill`);

  registerReload = (reloadCallback: () => void) => {
    if (this._reloadCallback) {
      throw new Error('Reload Callback is already defined. Is more than one inline container running?');
    }
    this._reloadCallback = reloadCallback;
  };

  registerNavigateTo = (navigateCallback: (path: string) => void) => {
    if (this._navigateCallback) {
      throw new Error('Navigate Callback is already defined. Is more than one inline container running?');
    }
    this._navigateCallback = navigateCallback;
  };

  registerRefresh = (refreshCallback: () => Promise<void>) => {
    if (this._refreshCallback) {
      throw new Error('Refresh Callback is already defined. Is more than one inline container running?');
    }
    this._refreshCallback = refreshCallback;
  };

  registerClearToken = (clearTokenCallback: () => Promise<void>) => {
    if (this._clearTokenCallback) {
      throw new Error('Clear Token Callback is already defined. Is more than one inline container running?');
    }
    this._clearTokenCallback = clearTokenCallback;
  };

  get openInline(): boolean {
    return this._openInline;
  }

  get idp(): string {
    return this._idp;
  }

  get path(): string {
    return this._path;
  }

  get headerVariant(): string {
    return this._headerVariant;
  }

  get hide(): WidgetHideableElement[] {
    return this._hide ?? [];
  }

  get logoClickable(): boolean {
    return this._logoClickable ?? true;
  }
}

export default function () {
  storedGetToken = null;
  if (!window.skyslope) window.skyslope = {};
  const onLoad = window.skyslope?.onLoad;
  window.skyslope.widget = new SkySlopeWidget();
  onLoad?.();
}
