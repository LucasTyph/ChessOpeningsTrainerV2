// Move trees. A tree is { children: [node] }, and a node is
// { san, children: [node], comment? }. The first child is the main line.

/** Number of moves below `node` (not counting the node itself). */
export function countMoves(node) {
  let n = 0;
  const stack = [...node.children];
  while (stack.length) {
    const x = stack.pop();
    n++;
    for (const c of x.children) stack.push(c);
  }
  return n;
}

/** The child of `parent` playing `san`, added if missing. Returns { child, added }. */
export function addChild(parent, san) {
  let child = parent.children.find((c) => c.san === san);
  if (child) return { child, added: false };
  child = { san, children: [] };
  parent.children.push(child);
  return { child, added: true };
}

/** The nodes for the moves `sans`, from the root, as far as the tree has them. */
export function nodesAlong(tree, sans) {
  const nodes = [];
  let node = tree;
  for (const san of sans) {
    node = node.children.find((c) => c.san === san);
    if (!node) break;
    nodes.push(node);
  }
  return nodes;
}

/** The node reached by the moves `sans` (the root itself for none), or null if the tree stops before. */
export function nodeAt(tree, sans) {
  const nodes = nodesAlong(tree, sans);
  if (nodes.length < sans.length) return null;
  return nodes.length ? nodes[nodes.length - 1] : tree;
}
