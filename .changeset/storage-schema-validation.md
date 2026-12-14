---
'frontstash': minor
---

Storage: validate values on read with any Standard Schema library through the new `schema` option
of `createStore` (`schema: { theme: z.enum(['light', 'dark']) }`). Invalid data is reported as
`corrupt` with the issues as `cause` and reads as missing; the schema's output is returned but never
written back; writes are not validated. The store type is inferred from `schema` when no type
argument is given. The `StandardSchemaV1` type is exported from `frontstash/storage` and the root.

`StashError.message` is now just the key or storage name (it no longer repeats the code); branch on
`code` as before.
