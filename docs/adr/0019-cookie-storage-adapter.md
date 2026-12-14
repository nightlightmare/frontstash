# 19. `cookieStorage`: a `StorageLike` over cookies for SSR

Date: 2026-12-14 · Status: accepted

## Context

§10 asks for "a cookies adapter for data the server needs during SSR". Cookies have a 4 KB limit
per cookie that browsers enforce by silently dropping the write, a restricted name alphabet, and
no change events. The server only sees the `Cookie` request header.

## Decision

- `cookieStorage(opts?): StorageLike` in `frontstash/storage`, used as a custom backend:
  `createStore({ namespace, backend: cookieStorage() })`. In the browser it reads and writes
  `document.cookie`; given `{ cookie: request.headers.cookie }` it is a read-only snapshot for the
  server. Both sides use the same store, namespace and envelope, so the server reads the typed
  value the browser wrote.
- Options: `cookie`, `maxAge` (seconds, default 400 days, the Chrome cap), `path` (`'/'`),
  `domain`, `sameSite` (`'lax'`), `secure` (default: the page is `https:`).
- Names and values are `encodeURIComponent`ed (`:` is not allowed in a cookie name).
- A write the browser dropped is detected by reading back and thrown as a `QuotaExceededError`, so
  the store's quota policy and `set() === false` apply. Writes to a snapshot throw, so `set`
  returns `false` with `onError('unavailable')`.
- On a snapshot (a `cookie` header given, or no `document`) `removeItem` does nothing: the server
  cannot delete the browser's cookies, and the store calls `removeItem` while reading (expired
  entries, records a migration drops), so a throw would make `get` throw on the server. Expired
  entries still read as missing. (Amended during implementation; the first draft threw a
  `TypeError` from `removeItem` too.)
- The read-back compares loosely (`!=`), so a non-string value passed to `setItem` (Web Storage
  stringifies it) is not mistaken for a dropped write.
- No cross-tab events (cookies have none in every browser); only the local bus notifies.
- The envelope's `e` is the TTL; cookie expiry is `maxAge`. The README says to keep
  `maxAge` ≥ the longest TTL, values small (they travel with every request) and secrets out
  (`HttpOnly` cannot be set from scripts).

## Alternatives considered

- Writing `Set-Cookie` headers on the server: framework-specific, out of scope.
- `cookieStore` change events: not available in every engine; can be added later.
