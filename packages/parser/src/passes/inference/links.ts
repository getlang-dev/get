import type { ModifierExpr } from '@getlang/ast'
import { Type, t } from '@getlang/ast'
import { invariant } from '@getlang/lib'
import { QuerySyntaxError } from '@getlang/lib/errors'
import { render, tx } from '../../utils.js'

function buildSelector() {
  return t.drillExpr([
    tx.ident(''),
    t.testExpr(
      tx.select('./self::a/@href'),
      undefined,
      tx.select('./self::img/@src'),
    ),
  ])
}

export function addLinkSelectors(node: ModifierExpr, contextType?: Type) {
  if (node.modifier.value !== 'link') {
    return
  }

  invariant(
    node.args.kind === 'ObjectLiteralExpr',
    new QuerySyntaxError('Modifier options must be an object'),
  )
  const hasSelect = node.args.entries.some(e => render(e.key) === 'select')
  if (hasSelect || contextType !== Type.Html) {
    return
  }

  const key = tx.template('select')
  const value = buildSelector()
  node.args.entries.push(t.objectEntryExpr(key, value, true))
}
