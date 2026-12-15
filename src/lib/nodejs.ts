export function cloneAstNode<T>(node: T): T {
  return structuredClone(node);
}
