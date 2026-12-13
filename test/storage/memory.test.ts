import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../../src/storage/memory'

describe('MemoryStorage', () => {
  it('behaves like the Web Storage API', () => {
    const s = new MemoryStorage()
    expect(s.length).toBe(0)
    expect(s.getItem('a')).toBeNull()
    s.setItem('a', '1')
    s.setItem('b', '2')
    s.setItem('a', '3')
    expect(s.length).toBe(2)
    expect(s.getItem('a')).toBe('3')
    expect([s.key(0), s.key(1), s.key(2)]).toEqual(['a', 'b', null])
    s.removeItem('a')
    s.removeItem('missing')
    expect(s.length).toBe(1)
    expect(s.key(0)).toBe('b')
  })

  it('stores strings, like the real thing', () => {
    const s = new MemoryStorage()
    s.setItem('n', 5 as never)
    expect(s.getItem('n')).toBe('5')
  })
})
