/** The names written in a TypeScript source: words of its strings, and names of the properties it reads or makes. */
import ts from 'typescript'

/** Inside a template string only the text; what stands in `${...}` is code and is walked as such. */
function isText(node: ts.Node): node is ts.LiteralLikeNode {
  return (
    ts.isStringLiteralLike(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddleOrTemplateTail(node) ||
    ts.isRegularExpressionLiteral(node)
  )
}

const isModulePath = ({ parent }: ts.Node): boolean =>
  ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)

/** Whether an identifier names a property: `x.name`, `{ name: 1 }`, `{ name }`, `const { name } = x`, a member. */
function namesProperty(node: ts.Identifier): boolean {
  const { parent } = node
  if (ts.isBindingElement(parent))
    return ts.isObjectBindingPattern(parent.parent) && (parent.propertyName ?? parent.name) === node
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node
  const member = ts.isObjectLiteralElement(parent) || ts.isTypeElement(parent)
  return (member || ts.isClassElement(parent) || ts.isEnumMember(parent)) && parent.name === node
}

/** weldNo -> weld_no: an id of a definition written the way of the language. */
const asId = (name: string): string =>
  name.replaceAll(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`)

/** With `camelCase` false a name of the language stays as it is written: `partyId` is not `party_id`. */
export function sourceWords(text: string, { camelCase = true } = {}): string[] {
  const words: string[] = []
  const walk = (node: ts.Node): void => {
    if (isText(node) && !isModulePath(node))
      words.push(...(node.text.match(/[A-Za-z][A-Za-z0-9_]*/gu) ?? []))
    if (ts.isIdentifier(node) && namesProperty(node))
      words.push(camelCase ? asId(node.text) : node.text)
    ts.forEachChild(node, walk)
  }
  // with parents: what a name means depends on where it stands
  walk(ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest, true))
  return words
}
