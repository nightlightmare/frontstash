/**
 * Whether a `setItem` error means "storage full": the standard `QuotaExceededError`, legacy
 * WebKit `code 22`, and old Firefox `NS_ERROR_DOM_QUOTA_REACHED` / `code 1014`.
 */
export function isQuotaError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const { name, code } = err as { name?: unknown; code?: unknown }
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  )
}
