import { invariant } from '@getlang/lib'

type Failure = { readonly error: unknown }
type Result<T> = { readonly value: T } | Failure

export type ArtifactsOf<T> = T extends (...args: any[]) => Promise<infer R>
  ? Result<R> | undefined
  : T extends (...args: any[]) => infer N
    ? Readonly<Partial<Record<string, ArtifactsOf<N>>>>
    : { readonly [K in keyof T]: ArtifactsOf<T[K]> }

const snapshots = new WeakMap<object, () => unknown>()

/** Cache a stage's promise and record its outcome. */
export function stage<R>(fn: () => Promise<R>) {
  let task: Promise<R> | undefined
  let result: Result<R> | undefined
  const memoized = () => {
    task ??= Promise.resolve()
      .then(fn)
      .then(
        value => {
          result = { value }
          return value
        },
        error => {
          result = { error }
          throw error
        },
      )
    return task
  }
  snapshots.set(memoized, () => result)
  return memoized
}

/** Cache constructed nodes by string key. */
export function factory<Args extends any[], N extends object>(
  fn: (...args: Args) => N,
  { keyBy }: { keyBy?: NoInfer<(...args: Args) => string> } = {},
) {
  const calls = new Map<string, N>()
  const memoized = (...args: Args): N => {
    const key = keyBy ? keyBy(...args) : args[0]
    invariant(typeof key === 'string', 'Factory keys must be strings')
    if (!calls.has(key)) {
      calls.set(key, fn(...args))
    }
    return calls.get(key)!
  }
  snapshots.set(memoized, () =>
    Object.fromEntries([...calls].map(([key, node]) => [key, snapshot(node)])),
  )
  return memoized
}

/** Read a snapshot of the DAG without invoking its stages or factories. */
export function snapshot<T extends object>(dag: T): ArtifactsOf<T> {
  if (typeof dag === 'function') {
    const read = snapshots.get(dag)
    invariant(read, 'Expected a memoized stage or factory')
    return read() as ArtifactsOf<T>
  }
  return Object.fromEntries(
    Object.entries(dag).map(([key, value]) => [key, snapshot(value)]),
  ) as ArtifactsOf<T>
}
