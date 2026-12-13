import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { StashError, type StashErrorCode } from '../src/shared/errors'
import { devWarn, getDocument, getWindow, isBrowser } from '../src/shared/env'

describe('StashError', () => {
  it('carries a code, a message and an optional cause', () => {
    const cause = new Error('boom')
    const err = new StashError('quota', 'storage is full', { cause })
    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(StashError)
    expect(err.name).toBe('StashError')
    expect(err.code).toBe('quota')
    expect(err.message).toBe('storage is full')
    expect(err.cause).toBe(cause)
  })

  it('has a closed set of codes', () => {
    expectTypeOf<StashErrorCode>().toEqualTypeOf<
      'unavailable' | 'quota' | 'corrupt' | 'migration_failed'
    >()
  })
})

describe('env (plain Node, no DOM)', () => {
  it('reports no browser and returns undefined globals', () => {
    expect(isBrowser()).toBe(false)
    expect(getWindow()).toBeUndefined()
    expect(getDocument()).toBeUndefined()
  })

  it('detects a browser once window and document exist', () => {
    const doc = {} as Document
    vi.stubGlobal('window', { document: doc })
    vi.stubGlobal('document', doc)
    try {
      expect(isBrowser()).toBe(true)
      expect(getWindow()).toBe(globalThis.window)
      expect(getDocument()).toBe(doc)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('warns outside production only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.stubEnv('NODE_ENV', 'development')
      devWarn('hello')
      expect(warn).toHaveBeenCalledWith('[frontstash] hello')
      warn.mockClear()
      vi.stubEnv('NODE_ENV', 'production')
      devWarn('hello')
      expect(warn).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
      warn.mockRestore()
    }
  })

  it('still warns when reading process.env throws (Deno without --allow-env)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = Object.getOwnPropertyDescriptor(process, 'env')!
    Object.defineProperty(process, 'env', {
      configurable: true,
      get() {
        throw new Error('NotCapable: Requires env access')
      },
    })
    try {
      expect(() => devWarn('hello')).not.toThrow()
      expect(warn).toHaveBeenCalledWith('[frontstash] hello')
    } finally {
      Object.defineProperty(process, 'env', env)
      warn.mockRestore()
    }
  })
})
