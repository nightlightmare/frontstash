---
'frontstash': minor
---

Storage: `cookieStorage()`, a `StorageLike` over cookies for data the server needs during SSR. Use
it as a store backend in the browser (`createStore({ namespace, backend: cookieStorage() })`) and
read the same typed values on the server from the request's `Cookie` header
(`cookieStorage({ cookie })`, a read-only snapshot). A cookie the browser drops for being too large
makes `set` return `false` with `onError('quota')`. Exported from `frontstash/storage` and the root.
