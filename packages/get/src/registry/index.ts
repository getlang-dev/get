import type { TypeInfo } from '@getlang/ast'
import type { Hooks } from '@getlang/lib'
import { invariant, RecursiveCallError } from '@getlang/lib/errors'
import { factory } from '../memodag.js'
import type { InstancePipeline } from './instance.ts'
import { buildKey, instancePipeline } from './instance.ts'
import { modifierPipeline } from './modifier.ts'
import type { ModulePipeline } from './module.ts'
import { modulePipeline } from './module.ts'

export type Registry = ReturnType<typeof createRegistry>

export function createRegistry(hooks: Hooks = {}) {
  const importModifier = factory((modifier: string) =>
    modifierPipeline(modifier, hooks.modifier),
  )
  const importModule = factory(
    (module: string): ModulePipeline =>
      modulePipeline(module, importModifier, importModule, hooks.import),
  )
  const importInstance = factory(
    (
      module: string,
      contextType?: TypeInfo,
      ancestors: ReadonlySet<string> = new Set(),
    ): InstancePipeline => {
      const path = new Set([...ancestors, module])
      return instancePipeline(
        importModifier,
        importModule,
        (callee, contextType) => {
          invariant(
            !path.has(callee),
            new RecursiveCallError([...path, callee]),
          )
          return importInstance(callee, contextType, path)
        },
        () => importModule(module),
        contextType,
      )
    },
    { keyBy: buildKey },
  )
  return { importModifier, importModule, importInstance }
}
