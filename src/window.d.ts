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
   * is called only after Forms reports its cookie sign-in failed, or when the frame is already
   * signed in from a widget token (after a host reload or remount). May be sync or async.
   * Returning null on the first sign-in raises authError on the container; during a renewal it is
   * retried once before authError. Passing null here is the same as leaving getToken out.
   */
  getToken?: GetTokenCallback | null;
  /**
   * 'auto' (default) signs Forms in from the SkySlope cookie and calls getToken only when that
   * fails. 'token' signs in only with getToken's tokens, never the cookie; the frame stays blank
   * until getToken returns one. Needs Forms and DigiSign deployed on the auth-js release with
   * credentialSource before this widget. Lasts until the page reloads; a call that leaves it out
   * keeps it. Any later call can switch to 'token'; 'auto' after 'token' is ignored with a
   * warning. An unknown value logs an error and counts as 'token' when getToken is set, else 'auto'.
   */
  authMode?: WidgetAuthMode | null;
}

export type WidgetAuthMode = 'token' | 'auto';

export type WidgetHideableElement =
  | 'breadcrumb'
  | 'add-forms'
  | 'forms-list'
  | 'forms-panel'
  | 'zoom'
  | 'primary'
  | 'send-for-signatures'
  | 'more'
  | 'import-data'
  | 'save-as-template'
  | 'email-single-pdf'
  | 'email-zip'
  | 'email-editable-pdf'
  | 'download'
  | 'download-editable-pdf'
  | 'print'
  | 'save-template'
  | 'save-as-draft'
  | 'save-and-share'
  | 'duplicate-and-edit'
  | 'save-and-exit';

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
