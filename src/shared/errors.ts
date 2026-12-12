/** Machine-readable reason attached to every {@link StashError}. */
export type StashErrorCode = 'unavailable' | 'quota' | 'corrupt' | 'migration_failed'

/** The single error type frontstash reports. Branch on `code`, not on `message`. */
export class StashError extends Error {
  override readonly name: 'StashError' = 'StashError'
  readonly code: StashErrorCode

  constructor(code: StashErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.code = code
  }
}
