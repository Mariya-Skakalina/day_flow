export type FlatGoalNode = {
  id: number;
  title: string;
  parent_id: number | null;
  is_group: boolean;
  position: number;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  completed_count?: number;
  total_count?: number;
  progress?: number;
};

export type GoalNode = FlatGoalNode & { children: GoalNode[] };

export function buildGoalTree(flat: FlatGoalNode[]): GoalNode[] {
  const byId = new Map<number, GoalNode>();
  for (const item of flat) byId.set(item.id, { ...item, children: [] });
  const roots: GoalNode[] = [];
  for (const item of flat) {
    const node = byId.get(item.id)!;
    const parent = item.parent_id != null ? byId.get(item.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function countDescendants(flat: FlatGoalNode[], id: number): { groups: number; leaves: number } {
  const childrenOf = new Map<number | null, FlatGoalNode[]>();
  for (const item of flat) {
    const key = item.parent_id ?? null;
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key)!.push(item);
  }
  let groups = 0;
  let leaves = 0;
  const stack = [...(childrenOf.get(id) ?? [])];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.is_group) groups += 1;
    else leaves += 1;
    stack.push(...(childrenOf.get(node.id) ?? []));
  }
  return { groups, leaves };
}

export type BulkItem = { title: string; children?: BulkItem[] };
export type BulkParseResult = { items: BulkItem[]; count: number; errors: string[] };

export const BULK_MAX_NODES = 500;
export const BULK_MAX_DEPTH = 20;

export function parseBulkText(text: string): BulkParseResult {
  const items: BulkItem[] = [];
  const errors: string[] = [];
  const stack: { item: BulkItem; level: number }[] = [];
  let count = 0;
  let previousLevel = 0;
  for (const rawLine of text.split("\n")) {
    if (!rawLine.trim()) continue;
    const indent = (rawLine.match(/^[ \t]*/) ?? [""])[0].replace(/\t/g, "  ");
    const requested = Math.floor(indent.length / 2);
    const level = Math.min(requested, previousLevel + 1);
    const title = rawLine.trim();
    count += 1;
    if (count > BULK_MAX_NODES) {
      errors.push(`Слишком много элементов за один раз (максимум ${BULK_MAX_NODES}).`);
      break;
    }
    if (level + 1 > BULK_MAX_DEPTH) {
      errors.push(`Слишком глубокая вложенность (максимум ${BULK_MAX_DEPTH} уровней).`);
      break;
    }
    if (title.length > 200) {
      errors.push(`Название «${title.slice(0, 30)}…» длиннее 200 символов.`);
      continue;
    }
    const item: BulkItem = { title };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    if (stack.length) {
      const parent = stack[stack.length - 1].item;
      parent.children = parent.children ?? [];
      parent.children.push(item);
    } else {
      items.push(item);
    }
    stack.push({ item, level });
    previousLevel = level;
  }
  return { items, count, errors };
}

export function toItemsPayload(items: BulkItem[]): BulkItem[] {
  return items.map((item) => item.children?.length
    ? { title: item.title, children: toItemsPayload(item.children) }
    : { title: item.title });
}
