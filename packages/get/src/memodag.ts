import { invariant } from '@getlang/lib'

export type Stage<Result = unknown> = () => Promise<Result>
export type Factory = (...args: any[]) => Node
type Initializer = (this: any) => Node
declare const initialized: unique symbol
type Initialized<F extends Initializer> = F & { readonly [initialized]: true }
declare const registered: unique symbol
type Registered<F extends Factory> = F & { readonly [registered]: true }
export type Node = {
  [name: string]: Stage | Registered<Factory> | Initialized<Initializer> | Node
}

export type GraphOf<T extends Node> = {
  [K in keyof T]: T[K] extends Initialized<infer F>
    ? GraphOf<ReturnType<F>>
    : T[K] extends Registered<infer F>
      ? (...args: Parameters<F>) => GraphOf<ReturnType<F>>
      : T[K] extends Node
        ? GraphOf<T[K]>
        : T[K]
}

type StageArtifact<R> =
  | undefined
  | { readonly value: R }
  | { readonly error: unknown }

type ArtifactOf<V> =
  V extends Initialized<infer F>
    ? ArtifactsOf<ReturnType<F>>
    : V extends Registered<Factory>
      ? Readonly<Partial<Record<string, ArtifactsOf<ReturnType<V>>>>>
      : V extends Stage<infer R>
        ? StageArtifact<Awaited<R>>
        : V extends Node
          ? ArtifactsOf<V>
          : never

type ArtifactsOf<T extends Node> = {
  readonly [K in keyof T]: ArtifactOf<T[K]>
}

export type Artifacts = {
  [name: string]: Artifacts | { value: unknown } | { error: unknown }
}
type RecordArtifact = (entry: Artifacts[string]) => void
type CachedCall = { value: Node } | { error: unknown }
const tree = (): Artifacts => Object.create(null)

type FactoryOptions<Args extends any[] = any[]> = Partial<{
  keyBy: (...args: Args) => string
}>
const factories = new WeakMap<Factory, Required<FactoryOptions>>()
function keyFromArg(key: unknown) {
  invariant(typeof key === 'string', 'Factory keys must be strings')
  return key as string
}
export function factory<F extends Factory>(
  fn: F,
  options: FactoryOptions<Parameters<F>> = {},
): Registered<F> {
  const { keyBy = keyFromArg } = options
  factories.set(fn, { keyBy })
  return fn as Registered<F>
}

const initializers = new WeakSet<Initializer>()
export function node<F extends Initializer>(fn: F): Initialized<F> {
  initializers.add(fn)
  return fn as Initialized<F>
}

export function memodag<T extends Node>(dag: T) {
  function wrapNode<T extends Node>(
    node: T,
  ): { graph: GraphOf<T>; artifacts: Artifacts } {
    const artifacts = tree()
    const receiver: Record<string, Stage | Factory | Node> = { ...node }
    for (const [key, value] of Object.entries(node)) {
      if (factories.has(value as any)) {
        const calls = tree()
        artifacts[key] = calls
        receiver[key] = wrapFactory(value as Factory, calls)
      } else if (initializers.has(value as Initializer)) {
        const child = wrapNode((value as Initializer).call(receiver))
        receiver[key] = child.graph
        artifacts[key] = child.artifacts
      } else if (typeof value === 'function') {
        receiver[key] = wrapStage(value as Stage, entry => {
          artifacts[key] = entry
        })
      } else {
        const child = wrapNode(value)
        receiver[key] = child.graph
        artifacts[key] = child.artifacts
      }
    }
    return { graph: receiver as GraphOf<T>, artifacts }
  }

  function wrapStage(fn: Stage, record: RecordArtifact): Stage {
    let task: Promise<unknown> | undefined
    return function (this: unknown) {
      if (!task) {
        try {
          task = Promise.resolve(fn.call(this)).then(
            value => {
              record({ value })
              return value
            },
            error => {
              record({ error })
              throw error
            },
          )
        } catch (error) {
          record({ error })
          task = Promise.reject(error)
        }
      }
      return task
    }
  }

  function wrapFactory(fn: Factory, artifacts: Artifacts): Factory {
    const options = factories.get(fn)!
    const calls = new Map<string, CachedCall>()
    return function (this: unknown, ...args: any[]) {
      const key = options.keyBy(...args)
      invariant(typeof key === 'string', 'Factory keys must be strings')
      if (!calls.has(key)) {
        try {
          const child = wrapNode(fn.apply(this, args))
          artifacts[key] = child.artifacts
          calls.set(key, { value: child.graph })
        } catch (error) {
          calls.set(key, { error })
        }
      }
      const cached = calls.get(key)!
      if ('error' in cached) {
        throw cached.error
      }
      return cached.value
    }
  }

  const { graph, artifacts } = wrapNode(dag)
  return { graph, artifacts: artifacts as ArtifactsOf<T> }
}
