# storage: cookieStorage adapter for SSR

Part of #6. Spec: `docs/spec.md` §4.1 "Stage 2 additions"; ADR 19; design log Q45.

## What to build

`cookieStorage(opts?: CookieOptions): StorageLike` in `src/storage/cookie.ts`, exported from
`frontstash/storage` and the root.

- Browser: reads/writes `document.cookie`; names and values `encodeURIComponent`ed; attributes
  `Max-Age` (default 34 560 000), `Path` (`/`), `Domain`, `SameSite` (`Lax`), `Secure` (default
  when `location.protocol === 'https:'`). `removeItem` writes `Max-Age=0` with the same path/domain.
- `key(i)`/`length` parse the cookie string on each call (only cookies, in document order).
- After `setItem`, read back; if missing, throw a `DOMException` named `QuotaExceededError`.
- With `cookie` (a `Cookie` header string): read-only snapshot; `setItem`/`removeItem` throw a
  `TypeError`. Without `document` and without `cookie`: an empty snapshot.
- Nothing touched at import or creation.

## Acceptance criteria

- [ ] Unit tests (happy-dom): round trip through `createStore`, special characters in names and
      values, oversize value → `set` returns `false` with `onError('quota')` and `evict-expired`
      runs, snapshot parsing (spaces, `=` in values, malformed pairs ignored), snapshot writes →
      `set` false + `unavailable`, server reads an envelope written by the browser store.
- [ ] e2e (Playwright, 3 browsers): a real cookie written by the store is sent to `e2e/server.mjs`
      and parsed there by a snapshot store.
- [ ] SSR test: `cookieStorage({ cookie })` works in plain Node; import is side-effect free.
- [ ] Coverage thresholds pass; `cookie.ts` fully covered.
- [ ] `size-limit` entry `frontstash/storage { cookieStorage }` ≤ **0.5 kB**; `{ createStore }`
      unchanged; full subpath and root limits set to measured + margin.
- [ ] README: "Cookies for SSR" section with a Next.js `cookies()` example, the 4 KB limit, "sent
      with every request", no secrets (no `HttpOnly`), `maxAge` ≥ longest TTL.
- [ ] Changeset (`minor`).

Dependencies: none.
