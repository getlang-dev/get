import { describe, expect, test } from 'bun:test'
import { execute } from '../helpers.js'

describe('INBOX', () => {
  // Ordered by priority (1 = highest); enable each test when tackling its fix.
  // Priority 3: Restores basic call-site context inference for macros.
  test.skip('macro selects HTML from a struct context', async () => {
    const result = await execute({
      Home: `
      set obj = { nested: "<p>hello</p>" -> @html }
      extract $obj -> @Pick -> p
    `,
      Pick: 'extract nested',
    })

    expect(result).toEqual('hello')
  })

  // Priority 4: Ensures inferred macro types stay isolated across call sites.
  test.skip('same macro selects fields with different types at different call sites', async () => {
    const result = await execute({
      Home: `
      set html = { nested: "<p>hello</p>" -> @html }
      set plain = { nested: "world" }
      extract {
        html: $html -> @Pick -> p
        plain: $plain -> @Pick
      }
    `,
      Pick: 'extract nested',
    })

    expect(result).toEqual({ html: 'hello', plain: 'world' })
  })
})
