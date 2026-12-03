import { SkySlopeWidget } from './globalScript';

export interface ModalProps {
  /**
   * Should the modal be open
   */
  open: boolean;
  /**
   * Should the modal have a rounded edges
   */
  roundedEdges: boolean;
  /**
   * Should the modal have a maximum width
   */
  shouldConstrainMaxWidth: boolean;
  /**
   * Should the modal have a rounded edges
   */
  showHeaderButtons: boolean;
  /**
   * Should the modal have an overlay
   */
  showOverlay: boolean;
  /**
   * Classes override for custom styling
   */
  styleOverrides?: {
    modalWrapper?: { [key: string]: string };
    modalOverlay?: { [key: string]: string };
    modalHeader?: { [key: string]: string };
    modalContent?: { [key: string]: string };
    maxWidthContainer?: { [key: string]: string };
  };
}

export interface SkyslopeConfig {
  idp?: string | null;
  openInline?: boolean;
  headerVariant?: string | null;
  /**
   * Elements to hide inside the embedded Forms screens. Unknown values are ignored.
   */
  hide?: WidgetHideableElement[] | null;
  /**
   * Set to false to render the SkySlope Forms logo without its link to the Forms home screen.
   * Defaults to true.
   */
  logoClickable?: boolean | null;
  /**
   * Optional callback that returns a SkySlope access token for the current user.
   * When provided, the widget passes the token to the embedded Forms app (in the iframe URL
   * fragment for the first sign-in, by postMessage for renewals and for DigiSign) so it can
   * authenticate without third-party cookies. This is what lets the widget work in Safari (and
   * other cookie-blocking browsers). With authMode 'token' it is called on every load. Otherwise it
   * is called only on the token path: after Forms reports its cookie sign-in failed, or when the
   * frame is already signed in from a widget token (after a host reload or remount). May be sync or async. Returning null on the first sign-in raises authError on
   * the container; during a renewal it is retried once before authError. Passing null
   * here is the same as leaving getToken out.
   */
  getToken?: GetTokenCallback | null;
  /**
   * How Forms signs the user in. 'auto' (the default) uses the SkySlope login cookie when the
   * browser allows it and getToken only when that fails. 'token' signs in only with tokens from
   * getToken, in every browser, never from the cookie, which can belong to another user of the
   * browser; it requires getToken, and the frame stays blank until getToken returns a token.
   * 'token' needs Forms and DigiSign on the @skyslope/auth-js release with credentialSource; before
   * that they can still sign in from the cookie. Release order: auth-js, then Forms and DigiSign
   * deployed on it, then this widget, then the host sets 'token'.
   * The mode lasts until the page reloads. A call that leaves it out keeps it. 'token' can be set
   * by any later call, and a mounted widget then reloads with a token; 'auto' after 'token' is
   * ignored with a console warning. An unknown value logs a console error and counts as 'token'
   * when getToken is set, else 'auto'.
   */
  authMode?: WidgetAuthMode | null;
}

export type WidgetAuthMode = 'token' | 'auto';

export type WidgetHideableElement = 'breadcrumb' | 'add-forms';

export type GetTokenCallback = () => string | null | Promise<string | null>;

declare global {
  interface Window {
    skyslope?: {
      widget?: SkySlopeWidget;
      onLoad?: () => void;
    };
  }
}

export default Window;
