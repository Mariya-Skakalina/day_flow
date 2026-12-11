from collections import defaultdict


def children_map(nodes):
    mapping = defaultdict(list)
    for node in nodes:
        mapping[node.parent_id].append(node)
    return mapping


def compute_node_stats(nodes):
    """Счётчики листьев для каждого узла: лист даёт 1/0, группа — сумму детей."""
    nodes = list(nodes)
    by_parent = children_map(nodes)
    stats = {}

    def visit(node):
        if not node.is_group:
            total, completed = 1, int(node.is_completed)
        else:
            total = completed = 0
            for child in by_parent.get(node.pk, []):
                child_total, child_completed = visit(child)
                total += child_total
                completed += child_completed
        stats[node.pk] = (completed, total)
        return total, completed

    for root in by_parent.get(None, []):
        visit(root)
    return stats


def ancestor_path(node, by_id):
    path = []
    parent_id = node.parent_id
    seen = set()
    while parent_id is not None and parent_id not in seen:
        seen.add(parent_id)
        parent = by_id.get(parent_id)
        if parent is None:
            break
        path.append(parent.title)
        parent_id = parent.parent_id
    path.reverse()
    return path
