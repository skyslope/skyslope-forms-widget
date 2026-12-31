# Threat model: SkySlope Forms Widget

## Scope and assessment basis

`@skyslope/forms-widget` is a Stencil web-component library that runs in an embedding application's page and creates an iframe for SkySlope Forms. Its buttons navigate to listing, transaction, library, buyer-agreement, and envelope routes; containers present the frame inline or in a modal. The parent-side library does not implement Forms authentication, tenant authorization, document storage, or signing. Those controls belong to the framed applications and their APIs.

This assessment uses local source, configuration, documentation, tests, package manifests/lockfile, and release workflows inspected on 2026-09-11. It covers the shipped component/control surface and documented integration contract. It excludes remote Forms/DigiSign implementation, identity-provider configuration, actual framing/CSP/cookie headers, host applications, CDN/Argo configuration, npm account controls, and live deployments. No network requests, browser navigation, authentication, installations, publishing, or application mutations were performed. No credentials were found necessary for this review or reproduced here.

P1 means prioritize because compromise could affect embedding hosts or sensitive workflows. P2 means a bounded integration weakness or conditional risk needing deployment verification. A documented prerequisite or intended control is not treated as proof that deployed enforcement exists.

## Components, assets, and actors

| Component | Security-relevant behavior and evidence |
| --- | --- |
| Global controller | `src/globalScript.ts:SkySlopeWidget` places a mutable singleton on `window.skyslope.widget`; holds path, IDP, inline mode, header variant, and navigation/reload/refresh/clear-token callbacks. The host's optional `getToken` callback is kept in module scope, not on the singleton. |
| Inline iframe | `src/components/ss-container-inline/ss-container-inline.tsx` constructs URLs, adds tracking/configuration query parameters, assigns `iframe.src`, and sends a fixed reload message. When Forms reports that its cookie sign-in failed (`forms-auth-failed`) and a `getToken` callback exists, it reloads the frame with a host token in the `#t=` fragment. On that path, or when it takes up a widget token session the frame already has, it renews the session by posting `forms-set-token` and `digisign-set-token`, each to that app's exact origin so only the app in the frame receives it, and on `clearToken()` asks both apps to drop the session and reloads Forms without a token. |
| Modal and buttons | `ss-container-modal.tsx` wraps the inline frame with customizable styles, overlay, and header controls. Button components call controller helpers and optionally open a modal. |
| Environment binding | `environment.ts` defines development, integration, staging, and production Forms URLs. `stencil.config.ts` chooses one at build time; development is the default. |
| Event integration | `readme.md:Listening for Events` documents a host-owned `message` listener and file/document/envelope metadata. The runtime library contains no inbound `window.message` validation/dispatch implementation. |
| Distribution | `package.json`, `release.config.js`, and `.github/workflows/release.yml` build/publish the package. README examples also load CDN scripts through a mutable `latest` path. CDN publication details are not implemented in the inspected workflow. |

Assets include the embedding application's DOM/session/storage, user trust in the displayed Forms/signing UI, correct environment and SSO selection, continuity of unsaved work, file/document/envelope identifiers emitted to the host, route/tracking metadata, and the integrity of npm/CDN artifacts and release authority. Forms credentials and document bytes may exist inside the remote frame but are not explicitly read, stored, or posted by this parent-side code.

Actors include host integrators, end users, Forms/DigiSign and identity-provider owners, package/CDN maintainers, and CI administrators. Relevant attackers could compromise a host or one of its same-origin scripts, alter a distributed widget build, control less-trusted values passed by an integrator, or send unrelated `postMessage` traffic from another window. Merely controlling an unrelated origin does not grant parent DOM access or permission to read the Forms iframe.

## Data flows and trust boundaries

```mermaid
flowchart LR
    SRC[Reviewed source and locked dependencies] --> CI[Build and release]
    CI --> NPM[npm package]
    CDN[CDN script distribution] --> HOST
    NPM --> HOST
    subgraph Parent[Embedding application's origin]
        HOST[Widget JavaScript and custom elements]
        CFG[Host configuration and route input]
        LISTEN[Integrator-owned message listener]
        CFG --> HOST
    end
    HOST -->|Iframe URL with IDP and widgetTrack| FRAME[Forms iframe]
    HOST -->|reload with configured target origin| FRAME
    CFG -->|getToken callback, module scope| HOST
    HOST -->|"#t= token fragment; forms-set-token and forms-clear-token to the Forms origin"| FRAME
    FRAME -->|"forms-auth-failed, forms-token-installed, forms-token-cleared, forms-session-expiry, forms-signed-out (origin and frame checked)"| HOST
    FRAME -->|Documented status and identifier messages| LISTEN
    FRAME -->|Authentication and application workflows| REMOTE[Forms APIs and identity provider]
    FRAME -->|Workflow navigation, externally implemented| SIGN[DigiSign application]
    SIGN -->|Documented signing events, contract unverified here| LISTEN
    HOST -->|"digisign-set-token and digisign-clear-token to the DigiSign origin (token sessions only)"| SIGN
    SIGN -->|"digisign-auth-required, -token-installed, -token-cleared, -auth-failed, -signed-out (origin and frame checked)"| HOST
```

The principal boundaries are executable distribution into the host origin; host-controlled navigation/configuration into a remote authenticated application; browser same-origin isolation between host and iframe; remote-window messages into host business logic; and development versus production build endpoints. The README's CDN/Argo description is an external distribution claim, not a verified deployment flow.

1. `initialize` stores host-supplied `idp`, `openInline`, `headerVariant`, `hide` (filtered to a fixed list of element names), and `logoClickable`. These are configuration hints, not authentication assertions; hiding an element is not an access control.
2. Navigation helpers set a path. `getUrl` concatenates the build-time Forms base and path, then uses `URL`/`URLSearchParams` to set query parameters.
3. `widgetTrack` includes the host's origin, the literal event label `click`, and the pathname part of the configured widget path (everything before the first `?` or `#`). It does not collect the host page's full URL. The pathname can still contain identifiers, and a query in the supplied path still reaches Forms through the navigation itself.
4. The iframe handles user authentication and Forms workflows externally. The parent sends the string `reload`, and on the token path `{status: '<app>-set-token', token}` and `{status: '<app>-clear-token'}`, always with that app's configured origin (Forms or DigiSign) as `targetOrigin`. The token path starts only after Forms posts `forms-auth-failed` (its cookie sign-in failed, as with Safari's third-party cookie block) and the host configured `getToken`; the widget then reloads the frame with the token in the `#t=` fragment, which Forms reads and removes from history. The widget also takes up a token session the frame already has, as after a host reload or a remount (Forms restores that session from the frame's storage): when DigiSign posts `digisign-auth-required`, or Forms posts `forms-session-expiry` with `sessionless: true`, and the host configured `getToken`. Both come only from an app running on a widget token, and neither is believed right after a sign-out inside the frame. Browsers whose cookie sign-in works never receive a token, unless the host sets `authMode: 'token'`.
   With `initialize({ authMode: 'token', getToken })` the frame starts with no `src`. Every load fetches a fresh token, swaps in a new iframe if the old one had a page, and navigates the frame window to the Forms URL with `tokenOnly=1` in the query and the token as the whole `#t=` fragment, so Forms never signs in from the SkySlope cookie, which can belong to another user of the browser. With no token the frame stays or goes blank and the widget emits `authError`. `forms-auth-failed` gets at most one token reload per minute. The widget never takes up a session it did not start in this mode. `clearToken()` hides the frame, asks both apps to clear (up to 3 seconds), then loads the current `getToken` token into a new iframe; with no token and no Forms confirmation, it loads Forms hidden with `#forms-clear=1` before blanking the frame. An in-frame sign-out blanks the frame; a sign-out inside DigiSign first loads Forms hidden with `#forms-clear=1`, since DigiSign drops only its own session, and emits `signed-out` only after that load so a host that closes the widget does not cancel it.
   The mode lasts until the page reloads. A container that loads before any `initialize()` starts in `'auto'`; a call that leaves it out keeps it; any later call can set `'token'`, and a mounted container then reloads through the token path; `'auto'` after `'token'` is ignored with a warning; an unknown value logs an error and counts as `'token'` when `getToken` is set, else `'auto'`.
5. Integrators are expected to receive remote status/identifier messages themselves. Their validation, follow-up API authorization, and handling of signing-origin transitions are outside this implementation.
6. Removing an inline container reinitializes the global controller. Multiple containers compete for a single callback registration and global configuration.

## Existing controls and limitations

- Production, staging, and integration URLs are fixed HTTPS values in `environment.ts`; ordinary runtime initialization cannot select an arbitrary iframe base. The development URL is HTTP localhost.
- `URLSearchParams` encodes added query values. With the checked-in trailing-slash base, an absolute-looking supplied path remains a path under that base; a local check confirmed this behavior. No direct arbitrary-origin navigation or script-URL execution is established by simple `navigateTo` input.
- `reload` and the set-token and clear-token messages use the exact origin of the receiving app (Forms or DigiSign) rather than wildcard `*`; only set-token carries a token. The container's own listener accepts only messages whose `event.source` is its own iframe window and whose `event.origin` is the origin of the app named by the status prefix (`forms-` from the Forms origin, `digisign-` from the DigiSign origin), and ignores malformed payloads. This protects outbound delivery but does not verify messages received by an integrator. If the frame has navigated to a different origin, reload delivery requires a separately verified protocol decision.
- A cross-origin iframe preserves browser same-origin isolation. Shadow DOM provides component/style encapsulation, not a security boundary against the parent page's scripts. The iframe has no sandbox or explicit referrer policy and allows fullscreen.
- The README explicitly requires integrators to obtain framing approval and configure company SSO. The actual server-side frame allowlist, authentication policy, and object authorization are not in this repository.
- Duplicate navigation/reload callback registration throws rather than silently replacing an existing callback. This detects unsupported multiple-container use but does not provide robust instance ownership or lifecycle recovery.
- Release uses `npm ci`, an existing lockfile, an explicit production build, output-directory checks, and `npm pack --dry-run`; npm packaging is limited to `dist/` and `loader/`. The checks do not exercise security or message/lifecycle behavior.

## Prioritized threats

### FW-01 — Distributed widget code executes with the embedding host's authority

**Priority/category:** P1; supply-chain tampering, information disclosure, elevation of privilege. **Likelihood:** Conditional on compromise of package/release/CDN authority or a consumed dependency; mutable updates increase change exposure.

**Path and impact:** A malicious widget artifact runs as JavaScript in every integrating host page, before any iframe isolation helps. It can read host-origin data accessible to page scripts, alter login/signing presentation, replace the iframe, or exfiltrate host information. The README's default `latest` CDN integration can introduce new executable code without a host version change. This does not mean the legitimate widget currently reads host credentials or that it can directly read a cross-origin Forms document.

**Controls/evidence:** npm consumers can pin a package/lockfile; CDN documentation offers versioned examples; release uses `npm ci` and a production build. See `readme.md:Installation with CDN`, `package.json`, `package-lock.json`, `release.config.js`, and `.github/workflows/release.yml`. `CODEOWNERS` assigns `.github/` and `CODEOWNERS` itself to `@skyslope/devops` alone, and the organization ruleset requires code-owner review for pull requests into `main`, so workflow changes reach `main` only with DevOps approval. This does not govern what a pull request's own workflow run executes before merge. Script examples have no integrity attribute; the release job has access to publishing authority and pins its external actions to immutable commit SHAs. Actual CDN publishing, permissions, and provenance are unknown.

**Mitigation:** Prefer immutable vetted versions and verify the complete lazy-loaded artifact set, not only the initial loader. Apply appropriate integrity/provenance controls, restrictive host CSP, protected publishing/release approvals, and narrowly scoped short-lived publishing credentials where supported. Document update/rollback responsibilities and verify CDN version paths against real artifacts through an authorized release review.

**Residual risk:** An approved release can still contain application defects. Host integration should minimize unrelated sensitive functionality and third-party scripts on the embedding page.

### FW-02 — The documented inbound message contract is incomplete

**Priority/category:** P2; message integrity and availability, potentially P1 if consumers turn events into privileged actions. **Likelihood:** Medium for integrators copying the example exactly; injection impact depends on how an integration changes or supplements it.

**Path and impact:** The example accepts only messages whose `event.origin` exactly matches the production Forms origin (`https://forms.skyslope.com`) or DigiSign sender origin (`https://send.skyslope.com`), from a window framed directly in the host page (`event.source.parent === window`), and parses JSON string payloads inside a `try`. It cannot bind to the widget's own iframe, because the iframe sits in the component's shadow DOM and the library exposes no handle to it, so another Forms iframe the host embeds directly would pass. It also lacks payload-size/schema checks and status-specific identifier validation. Unrelated origins, tabs or popups the host opened, and nested frames are rejected; this is not a proven arbitrary-origin bypass in shipped runtime code.

**Controls/evidence:** The README example checks the exact origin and the sending window's parent, and outgoing reload uses a fixed target origin. See `readme.md:Listening for Events` and `ss-container-inline.tsx:reloadIframe`. The library's only receive-side listener handles its own `forms-*` and `digisign-*` auth statuses; integrators still receive workflow messages themselves. Most workflow statuses that reach a host come from Forms (`files-ui` `use-post-message.ts`), including `forms-bulk-fill-save-and-exit` (fileId and optional formsEnvelopeId), posted only to the framing origin. DigiSign's sender posts the host its sign-in handshake (`digisign3-ui` `packages/sender/src/auth/widget-token.ts`), which the library handles, and `digisign-envelope-sent` (digisignEnvelopeId) as a JSON string to the exact `frameOrigin` Forms forwarded, never to `*`, and only for envelopes Forms handed off, so standalone DigiSign envelope IDs are not sent (`packages/sender/src/utils/post-message.ts` `postMessageToWidget`). The documented host action on both exit statuses is to close the widget and re-read data through the SkySlope API, so a forged exit message can at most close the widget early or trigger a refresh.

**Mitigation:** Publish or implement a validated receiver in the library (for example re-emitting workflow statuses as DOM events, like `authError`) that checks exact environment-specific origins and the widget's own frame window, validates versioned discriminated payloads, catches parse errors, and correlates messages to a specific workflow. Treat returned IDs as references requiring server-side access checks, not proof of authorization or completion. Add tests for unexpected origins/sources, malformed data, and signing transitions.

**Residual risk:** A compromised genuinely trusted remote application can emit valid-looking messages. Sensitive follow-up actions need independent server authorization and business-state verification.

### FW-03 — Embedded presentation depends on the trustworthiness of approved hosts

**Priority/category:** P2; UI redressing, phishing, and user-intent integrity. **Likelihood:** Conditional on a malicious/compromised approved embedder, excessive framing permissions, or compromised framed application.

**Path and impact:** A host controls the surrounding page, modal positioning, overlay, header buttons, and other visual cues. It can misrepresent the context of a real Forms workflow or obscure important application chrome. The unsandboxed iframe and fullscreen capability also leave more browser behavior available to the remote application than a deliberately minimized embedding policy would. Browser restrictions still apply; no unconditional top-navigation or parent-DOM escape is asserted.

**Controls/evidence:** Cross-origin isolation prevents ordinary direct DOM reads. Framing approval is required by `readme.md`, while `ss-container-modal.tsx` intentionally exposes styling/chrome options and `ss-container-inline.tsx:render` sets no sandbox and enables fullscreen. `headerVariant=focused` is documented as hiding navigation/settings, not as an authorization mode.

**Mitigation:** Enforce precise server-side `frame-ancestors` policies on every relevant Forms/DigiSign/login surface, review host onboarding, and retain clear identity/transaction/confirmation cues for consequential steps. Evaluate a minimal compatible sandbox and permissions policy through realistic authentication/download/signing tests; do not add permissions blindly or assume every workflow supports full sandboxing.

**Residual risk:** An approved host can always mislead users with its own page. Server-side confirmation, identity checks, and trusted high-impact workflow presentation remain necessary.

### FW-04 — Navigation and SSO hints may be mistaken for access control

**Priority/category:** P2; confused identity/context and unauthorized object access if downstream enforcement is missing. **Likelihood:** Conditional on integrators feeding less-trusted route values or remote authorization weaknesses.

**Path and impact:** The API accepts arbitrary paths and interpolates envelope IDs without runtime type/format validation. A caller can choose another route, identifier, query, or fragment inside the configured application. IDP and focused-header values are likewise caller-controlled presentation/login hints. An integrator or backend that treats those choices, or an event's returned file ID, as authorization can show the wrong workflow or fetch an object outside intended scope. This repository alone does not establish a Forms/DigiSign IDOR, authentication bypass, or cross-origin open redirect.

**Controls/evidence:** Convenience buttons use fixed `SkyslopePaths` values, the base origin is build-controlled, and URL query values are encoded. See `src/globalScript.ts:navigateTo/navigateToEnvelope/initialize`, `src/components/ss-container-inline/types.ts`, and `ss-container-inline.tsx:getUrl`. Any downstream redirects/auth behavior is external.

**Mitigation:** Validate and encode identifiers; constrain public integration inputs to supported routes and parameters; distinguish trusted host configuration from user-supplied URLs. Require remote APIs to enforce user/tenant/object authorization independently of iframe hints and require SSO configuration to bind approved identities/companies. Test wrong IDs and invalid hints against isolated mock contracts before authorized integration tests.

**Residual risk:** Even valid navigation can reference an inaccessible or stale object. The application must display clear authorization/context errors rather than implying the host selected an authorized target.

### FW-05 — Tracking query parameters disclose and misattribute navigation context

**Priority/category:** P2; information disclosure and telemetry integrity. **Likelihood:** Medium when integrations put sensitive data in a custom path's pathname or query, or downstream URL logs/analytics have broad access.

**Path and impact:** Every iframe URL includes JSON tracking with the embedding origin and the pathname part of `widget.path`, so identifiers in the pathname reach the destination, its URL-processing infrastructure, and analytics. A query in the supplied path is left out of the tracking but still reaches Forms as part of the iframe URL, except that the widget's own parameters replace supplied ones with the same name. A supplied fragment is also left out of the tracking; it stays in the iframe URL's fragment, which browsers do not send to servers, unless `authMode: 'token'` replaces it with `#t=`. IDP/header hints also travel in the URL. `widgetSourceEvent` is always `click`, including programmatic navigation, and the supplied route is not trustworthy audit evidence.

**Controls/evidence:** The code collects the host origin, not the full host page URL, cuts the tracked path at the first `?` or `#`, and uses proper query encoding. Encoding is not redaction, and the pathname is tracked as supplied. Evidence: `ss-container-inline.tsx:getUrl/addUrlParams`, `ss-container-inline.tracking-path.spec.tsx`, and the public `navigateTo` API. The iframe specifies no explicit `referrerPolicy`; browser defaults and remote response policies were not tested. No current credential-bearing path or deployed log exposure is established.

**Mitigation:** Prohibit secrets and unnecessary personal data in route/configuration inputs; consider tracking a bounded route label instead of the pathname. Document collection purpose, recipients, and retention; set an appropriate explicit referrer policy. Treat all client-supplied tracking as untrusted and distinguish actual user gestures from programmatic calls.

**Residual risk:** Required file/envelope identifiers and host origins may still be sensitive metadata. Remote logging and analytics need access and retention controls.

### FW-06 — Global lifecycle resets can lose SSO configuration and interrupt active work

**Priority/category:** P2; workflow integrity and availability. **Likelihood:** Medium to high in single-page applications with repeated mounting, multiple modal triggers, or direct initialization without a restoring `onLoad` hook.

**Path and impact:** `openModal` appends a new modal without checking whether one already exists, but only one navigation/reload callback may register. Removing an inline container reconstructs the global widget, clearing its path, IDP, inline mode, and header variant unless the host's `onLoad` restores them. Closing one instance can therefore change behavior for another, and subsequent navigation may use a different login presentation or interrupt unsaved work. It does not clear or switch the remote authentication session by itself, so cross-tenant access is not demonstrated.

**Controls/evidence:** Duplicate registration fails explicitly and `closeModal` removes the first matching modal. `src/globalScript.ts:openModal/registerReload/registerNavigateTo` and `ss-container-inline.tsx:disconnectedCallback` establish the singleton coupling. Local source-derived checks confirmed duplicate registration rejection and configuration loss on reset with no restoring callback.

**Mitigation:** Define an instance lifecycle: enforce one live container or give each independent controller state. Unregister only the disconnecting instance's callbacks, preserve immutable initialization settings, prevent duplicate open operations, and expose predictable teardown/ready behavior. Test mount/unmount, repeated opens, route changes, and pending-edit flows with mocked frames.

**Residual risk:** Host applications can still destroy an iframe or navigate away. Remote drafts/recovery and clear user warnings are needed for unsaved transactions.

### FW-07 — Build/environment drift and shallow release checks can ship the wrong integration

**Priority/category:** P2; environment integrity, availability, and assurance. **Likelihood:** Medium for manual/custom builds; lower for the checked-in release command, which explicitly selects production.

**Path and impact:** The Stencil configuration defaults to development and processes environment flags in order. A build with missing or conflicting flags can embed the localhost or wrong-environment endpoint, yielding failed loads or unexpected login/data context when distributed to a production host. The release workflow verifies directories and package contents, but runs neither component tests nor source lint. Current inline/modal spec expectations are slot-only scaffold markup rather than the iframe/modal structures in source, leaving security-relevant URL, message, and lifecycle behavior without demonstrated release coverage.

**Controls/evidence:** `package.json` provides explicit environment-specific scripts; `.github/workflows/release.yml` calls `build:prod`; lockfile installation and package allowlisting help reproducibility. See `stencil.config.ts`, `environment.ts`, `src/components/ss-container-inline/test/`, `ss-container-modal/test/`, and `.github/workflows/commitlint.yml`. Tests were inspected, not run; no claim is made about their observed pass/fail status. CDN instructions contain differing example paths, while actual CDN automation is not present here.

**Mitigation:** Fail release builds on ambiguous/missing environment selection, inspect the built endpoint/artifact manifest, require unit/contract/browser tests with network interception, and verify published version paths. Keep production and test artifacts clearly separated and immutable. Add explicit checks for iframe origin, receiver validation, SSO hints, and lifecycle restoration to the real release gate.

**Residual risk:** Correctly built code still depends on remote APIs, cookies, framing policies, and browser behavior. Maintain an authorized cross-origin integration test matrix and rollback process.

### FW-08 — Host tokens pass into the Forms frame and the session can outlast the host's sign-out

**Priority/category:** P2; credential disclosure and stale identity. **Likelihood:** Medium where hosts record the page or never call `clearToken()`.

**Path and impact:** On the token path a bearer token from the host's `getToken` is put in the `#t=` fragment of the frame's navigation URL for the reload, and later posted to the app in the frame (Forms, or DigiSign after the hand-off) for its sign-in and renewals. The widget navigates the frame's own window (`location.replace`), so the token is not written to the `src` attribute in the host DOM, where session-replay or monitoring tools that record element attributes could read it; if the frame has no window, the token load is refused instead. Fragments are not sent to servers, and Forms strips the fragment from its URL and history as it reads it. Forms keeps the resulting session in its tab's `sessionStorage`, so it survives a host sign-out or page reload in the same tab unless the host calls `clearToken()` while the widget is mounted. In `'auto'` mode a browser that allows third-party cookies signs Forms in from the SkySlope login cookie, which `clearToken()` does not end, so after a host user switch the widget can open as whoever last signed in to SkySlope in that browser.

**Controls/evidence:** `getToken` lives in module scope. In `'auto'` mode it is called only after `forms-auth-failed`, or after the frame shows it is already on a widget token session (`digisign-auth-required`, or `forms-session-expiry` with `sessionless: true`); outbound messages target the receiving app's exact origin; inbound statuses must come from the widget's own frame and from the origin of the app their prefix names. `clearToken()` asks both apps to clear and waits up to 3 seconds for an answer. If Forms confirms, it reloads the frame without a token; otherwise (DigiSign confirmed, or no answer, as mid hand-off) it loads Forms with `#forms-clear=1`, which makes Forms drop the session stored in the frame, and waits up to 3 seconds for that load. Token work still waiting on `getToken` when a clear, an in-frame sign-out or unmount happens stops instead of sending the earlier token. That tokenless reload after a clear happens only in `'auto'` mode. In `'token'` mode `getToken` is called on every load, every frame load carries `tokenOnly=1` and `#t=`, a load without a token is refused, and a clear swaps in a new iframe and loads the next user's token, or leaves the frame blank when `getToken` returns `null`; if Forms did not confirm that clear, the widget first loads Forms hidden with `tokenOnly=1` and `#forms-clear=1`, ignores that page's messages, and blanks the frame once it loads (up to 3 seconds). Honoring `tokenOnly=1` (no cookie sign-in, no Okta sign-out from the frame) is Forms' and DigiSign's job. See `globalScript.ts:readGetToken` and `ss-container-inline.tsx:handleAuthFailed`/`clearToken`/`loadWithToken`.

**Mitigation:** Integrators should exclude the widget iframe from session replay and call `clearToken()` on sign-out and user switch, after their own sign-out or switch has taken effect: the reload after a clear asks `getToken` again in cookie-blocked browsers, and a host that still returns the old user's token signs that user back in. Hosts whose users switch accounts in one browser should set `authMode: 'token'`. Prefer short-lived, audience-limited tokens.

**Residual risk:** Any script running in the host origin can read the token the host itself hands over; the widget cannot protect it from the host page.

## Open questions and recommended validation

1. **Forms/DigiSign owners:** Which exact origins emit each event, what serializes the payload, and which parent origins may receive it? Are sender-side `targetOrigin`, `frame-ancestors`, object authorization, and sensitive-action confirmation enforced on every transition?
2. **Host integrators:** Can untrusted input reach route/IDP/style settings? Where are returned identifiers used? Does every receiver verify both origin and frame source, validate payloads, and distinguish status notifications from authoritative backend state?
3. **Identity owners:** What binds IDP hints to a company, and how do framed SSO, existing sessions, third-party cookie restrictions, logout, and focused-header navigation behave? The widget contains no independent identity proof.
4. **Release/CDN owners:** Which workflow publishes CDN artifacts, are version URLs immutable, how is `latest` promoted, and what account/branch/provenance controls govern publishing? Do the documented module/nomodule paths resolve to the intended version?
5. **Privacy owners:** Can custom paths contain personal data or tokens, and who can read destination/CDN/proxy analytics? Does analytics need the identifiers that `widgetTrack` carries in the pathname? What retention and referrer policies apply?
6. **Component owners:** Is exactly one container supported, and does the host restore initialization on every teardown? Are refresh semantics defined after DigiSign or SSO navigation changes the frame origin?

Start with isolated tests using synthetic origins and mock frames: URL construction/parameter encoding, tracking redaction, unknown route/ID rejection, exact source/origin checks, malformed or repeated messages, configuration preservation, and multiple-instance handling. Then perform an explicitly authorized browser matrix for SSO, framing policies, signing transitions, downloads/fullscreen, cookies, and teardown recovery. Do not use the demo site or production Forms as incidental unit-test dependencies.

## Validation performed and limitations

- Initial worktree status was clean. No repository-specific `AGENTS.md` was found. Only this document was added; no source, release configuration, credentials, or Git history was changed.
- Source-derived in-memory checks used the real controller and extracted URL-construction methods with mocked globals and synthetic `.invalid` origins. They confirmed parameter encoding/tracking, configured-origin preservation for an absolute-looking path, duplicate callback rejection, configuration loss on reset, and browser-origin scheme semantics. An initial harness-only syntax mistake was corrected before the successful run; no repository source was edited for testing.
- `node --check` passed for `release.config.js` and `deployment/getPackageVersion.js`. Package, lockfile, TypeScript configuration, and ESLint JSON parsed successfully.
- These are narrow source/contract checks, not a Stencil component build or real cross-origin browser test. Full spec/E2E tests, dependency installation, remote header checks, package publishing, and live integrations were not run.

## Release CI

The release workflow and the CodeQL workflow run on `skyslope-public-release`,
an ARM64 runner in the `public-release` group in ops-west. That group is the
only self-hosted group open to this public repository. GitHub restricts it to
`.github/workflows/release.yml` and `.github/workflows/codeql.yml` on `main`,
so a `pull_request` run, including a fork's, cannot use it. The release
workflow triggers only on a push to `main`. CodeQL also triggers on
`pull_request_target`, which runs this file from `main` and checks out the
pull request commit with credentials disabled. It does not run that commit's
scripts. The release job runs in the `release` environment, which only `main`
can use and which needs a reviewer's approval. It reads `NPM_TOKEN` and a
GitHub App private key from Actions secrets, publishes with the former, and
pushes the release commit and tag with a short-lived installation token minted
from the latter. The workflow's own token is read-only. The CodeQL job is not
in that environment and has no write access to repository contents, so it
cannot publish the package or push to `main`. Its token can upload code
scanning results. Release, CodeQL, and `commitlint` pin their external
actions to immutable commit SHAs (matching upstream release tags) and
disable Git credential persistence at checkout.
The runner pod has no Docker or privilege, but it shares nodes with CI jobs
that run privileged Docker. devops-deployments documents that accepted risk
in `devops/actions-runners-ci/README.md`.
