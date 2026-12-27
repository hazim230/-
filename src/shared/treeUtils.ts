import type { Product, ProductNode, ProductNodeWithMeta } from './types.ts';

export function sortNodes(a: ProductNode, b: ProductNode): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.createdAt.localeCompare(b.createdAt);
}

export function buildProductTree(nodes: ProductNode[]): ProductNodeWithMeta[] {
  const byParent = new Map<string | null, ProductNode[]>();
  for (const node of nodes) {
    const key = node.parentId ?? null;
    const list = byParent.get(key) ?? [];
    list.push(node);
    byParent.set(key, list);
  }
  for (const list of byParent.values()) {
    list.sort(sortNodes);
  }

  const visit = (node: ProductNode, parentPath: string, seen: Set<string>): ProductNodeWithMeta => {
    if (seen.has(node.id)) {
      return {
        ...node,
        isLeaf: true,
        totalQuantity: Math.max(0, node.quantity),
        pathLabel: parentPath ? `${parentPath} ← ${node.name}` : node.name,
        children: [],
      };
    }
    const nextSeen = new Set(seen);
    nextSeen.add(node.id);
    const pathLabel = parentPath ? `${parentPath} ← ${node.name}` : node.name;
    const rawChildren = byParent.get(node.id) ?? [];
    const children = rawChildren.map((child) => visit(child, pathLabel, nextSeen));
    const isLeaf = children.length === 0;
    const totalQuantity = isLeaf
      ? Math.max(0, node.quantity)
      : children.reduce((sum, c) => sum + c.totalQuantity, 0);

    return {
      ...node,
      isLeaf,
      totalQuantity,
      pathLabel,
      children,
    };
  };

  const roots = byParent.get(null) ?? [];
  // Handle orphaned nodes whose parentId points to a missing node safely
  const nodeIds = new Set(nodes.map((n) => n.id));
  const orphans = nodes.filter((n) => n.parentId !== null && !nodeIds.has(n.parentId));
  orphans.sort(sortNodes);

  return [...roots, ...orphans].map((root) => visit(root, '', new Set()));
}

export function flattenTreeWithMeta(tree: ProductNodeWithMeta[]): ProductNodeWithMeta[] {
  const result: ProductNodeWithMeta[] = [];
  const walk = (items: ProductNodeWithMeta[]) => {
    for (const item of items) {
      result.push(item);
      if (item.children.length > 0) walk(item.children);
    }
  };
  walk(tree);
  return result;
}

export function getNodePathLabel(nodes: Array<{ id: string; parentId: string | null; name: string }>, nodeId: string): string {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  const seen = new Set<string>();
  let curr = map.get(nodeId);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    parts.unshift(curr.name);
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
  }
  return parts.join(' ← ');
}

export function wouldCreateCycle(
  nodes: Array<{ id: string; parentId: string | null }>,
  nodeId: string,
  newParentId: string | null
): boolean {
  if (!newParentId) return false;
  if (newParentId === nodeId) return true;
  const map = new Map(nodes.map((n) => [n.id, n.parentId]));
  const seen = new Set<string>([nodeId]);
  let current: string | null | undefined = newParentId;
  while (current) {
    if (seen.has(current)) return true;
    seen.add(current);
    current = map.get(current);
  }
  return false;
}

export function getStockStatus(quantity: number, threshold: number): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= threshold) return 'low_stock';
  return 'in_stock';
}

export function computeProductMetrics(
  baseStock: number,
  nodes: ProductNode[],
  threshold: number
): {
  totalStock: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  leafCount: number;
  outOfStockLeafCount: number;
  lowStockLeafCount: number;
} {
  if (nodes.length === 0) {
    const safeStock = Math.max(0, baseStock);
    return {
      totalStock: safeStock,
      stockStatus: getStockStatus(safeStock, threshold),
      leafCount: 0,
      outOfStockLeafCount: safeStock === 0 ? 1 : 0,
      lowStockLeafCount: safeStock > 0 && safeStock <= threshold ? 1 : 0,
    };
  }

  const tree = buildProductTree(nodes);
  const flat = flattenTreeWithMeta(tree);
  const leaves = flat.filter((n) => n.isLeaf);
  const totalStock = leaves.reduce((sum, n) => sum + Math.max(0, n.quantity), 0);
  const outOfStockLeafCount = leaves.filter((n) => n.quantity <= 0).length;
  const lowStockLeafCount = leaves.filter((n) => n.quantity > 0 && n.quantity <= threshold).length;

  return {
    totalStock,
    stockStatus: getStockStatus(totalStock, threshold),
    leafCount: leaves.length,
    outOfStockLeafCount,
    lowStockLeafCount,
  };
}

export function matchesProductSearch(product: Product, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (product.name.toLowerCase().includes(q)) return true;
  if (product.code.toLowerCase().includes(q)) return true;
  if (product.category.toLowerCase().includes(q)) return true;
  if (product.notes.toLowerCase().includes(q)) return true;
  for (const spec of product.specs) {
    if (spec.key.toLowerCase().includes(q) || spec.value.toLowerCase().includes(q)) {
      return true;
    }
  }
  for (const node of product.nodes) {
    if (node.name.toLowerCase().includes(q) || node.notes.toLowerCase().includes(q)) {
      return true;
    }
    for (const spec of node.specs) {
      if (spec.key.toLowerCase().includes(q) || spec.value.toLowerCase().includes(q)) {
        return true;
      }
    }
  }
  return false;
}

export function formatNumber(val: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatPrice(val: number, currencyLabel: string): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val);
  return currencyLabel.trim() ? `${formatted} ${currencyLabel.trim()}` : formatted;
}

export function formatDateTimeAr(isoString: string): string {
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return isoString;
  }
}

export function mediaUrl(imageId: string | null | undefined): string | null {
  if (!imageId) return null;
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(imageId)) return null;
  return `/api/media/${imageId}`;
}
