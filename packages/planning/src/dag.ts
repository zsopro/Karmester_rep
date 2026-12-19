export interface DagNode {
  id: string;
}

export interface DagEdge {
  /** The prerequisite node that must finish first. */
  prerequisiteId: string;
  /** The node that depends on the prerequisite. */
  dependentId: string;
}

export interface DagValidationResult {
  valid: boolean;
  topologicalOrder: string[];
  errors: string[];
  cycleNodeIds: string[];
}

/**
 * Validates a directed acyclic dependency graph using Kahn's algorithm.
 * Edges always point prerequisite -> dependent, which makes the returned
 * order directly executable from left to right.
 */
export function validateDag(
  nodes: readonly DagNode[],
  edges: readonly DagEdge[]
): DagValidationResult {
  const errors: string[] = [];
  const nodeIds = new Set<string>();

  for (const node of nodes) {
    if (!node.id.trim()) errors.push("Node IDs must not be empty.");
    if (nodeIds.has(node.id)) errors.push(`Duplicate node ID: ${node.id}`);
    nodeIds.add(node.id);
  }

  const adjacency = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const id of nodeIds) {
    adjacency.set(id, new Set());
    indegree.set(id, 0);
  }

  const edgeKeys = new Set<string>();
  for (const edge of edges) {
    if (!nodeIds.has(edge.prerequisiteId)) {
      errors.push(`Unknown prerequisite node: ${edge.prerequisiteId}`);
      continue;
    }
    if (!nodeIds.has(edge.dependentId)) {
      errors.push(`Unknown dependent node: ${edge.dependentId}`);
      continue;
    }
    if (edge.prerequisiteId === edge.dependentId) {
      errors.push(`Self-dependency is not allowed: ${edge.prerequisiteId}`);
      continue;
    }

    const key = `${edge.prerequisiteId}->${edge.dependentId}`;
    if (edgeKeys.has(key)) {
      errors.push(`Duplicate dependency edge: ${key}`);
      continue;
    }
    edgeKeys.add(key);

    const outgoing = adjacency.get(edge.prerequisiteId)!;
    outgoing.add(edge.dependentId);
    indegree.set(edge.dependentId, indegree.get(edge.dependentId)! + 1);
  }

  if (errors.length > 0) {
    return { valid: false, topologicalOrder: [], errors, cycleNodeIds: [] };
  }

  const ready = [...indegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([id]) => id)
    .sort();
  const order: string[] = [];

  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);

    for (const dependentId of [...adjacency.get(id)!].sort()) {
      const nextDegree = indegree.get(dependentId)! - 1;
      indegree.set(dependentId, nextDegree);
      if (nextDegree === 0) {
        ready.push(dependentId);
        ready.sort();
      }
    }
  }

  const cycleNodeIds = [...indegree.entries()]
    .filter(([, degree]) => degree > 0)
    .map(([id]) => id)
    .sort();

  if (cycleNodeIds.length > 0) {
    errors.push(`Dependency cycle detected among: ${cycleNodeIds.join(", ")}`);
  }

  return {
    valid: errors.length === 0,
    topologicalOrder: errors.length === 0 ? order : [],
    errors,
    cycleNodeIds
  };
}

/** Returns IDs whose prerequisites are all in the completed set. */
export function findReadyNodes(
  nodes: readonly DagNode[],
  edges: readonly DagEdge[],
  completedIds: ReadonlySet<string>
): string[] {
  const prerequisites = new Map<string, Set<string>>();
  for (const node of nodes) prerequisites.set(node.id, new Set());

  for (const edge of edges) {
    prerequisites.get(edge.dependentId)?.add(edge.prerequisiteId);
  }

  return nodes
    .filter((node) =>
      !completedIds.has(node.id) &&
      [...(prerequisites.get(node.id) ?? [])].every((id) => completedIds.has(id))
    )
    .map((node) => node.id)
    .sort();
}
