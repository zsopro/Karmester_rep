export type TraceNodeKind = "requirement" | "task" | "agent_run" | "change" | "test" | "evidence" | "decision";
export interface TraceNode { id: string; kind: TraceNodeKind; label: string; }
export interface TraceEdge { fromId: string; toId: string; relation: string; }
export interface TraceabilityGraph { nodes: readonly TraceNode[]; edges: readonly TraceEdge[]; }
export interface TraceabilityReport {
  valid: boolean;
  errors: string[];
  orphanNodeIds: string[];
  requirementsWithoutTests: string[];
  changesWithoutEvidence: string[];
}
export function validateTraceability(graph: TraceabilityGraph): TraceabilityReport {
  const errors: string[] = [];
  const byId = new Map<string, TraceNode>();
  for (const node of graph.nodes) {
    if (!node.id.trim() || !node.label.trim()) errors.push("TRACE_NODE_FIELDS_REQUIRED");
    if (byId.has(node.id)) errors.push("TRACE_DUPLICATE_NODE:" + node.id);
    byId.set(node.id, node);
  }
  const outgoing = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (!byId.has(edge.fromId) || !byId.has(edge.toId)) {
      errors.push("TRACE_EDGE_ENDPOINT_MISSING:" + edge.fromId + "->" + edge.toId);
      continue;
    }
    if (!edge.relation.trim()) errors.push("TRACE_EDGE_RELATION_REQUIRED");
    const out = outgoing.get(edge.fromId) ?? new Set<string>(); out.add(edge.toId); outgoing.set(edge.fromId, out);
    const inc = incoming.get(edge.toId) ?? new Set<string>(); inc.add(edge.fromId); incoming.set(edge.toId, inc);
  }
  const orphanNodeIds = graph.nodes.filter((node) =>
    !incoming.has(node.id) && !outgoing.has(node.id)
  ).map((node) => node.id).sort();
  const requirementsWithoutTests = graph.nodes.filter((node) => node.kind === "requirement")
    .filter((node) => ![...(outgoing.get(node.id) ?? [])].some((id) => byId.get(id)?.kind === "test"))
    .map((node) => node.id).sort();
  const changesWithoutEvidence = graph.nodes.filter((node) => node.kind === "change")
    .filter((node) => ![...(outgoing.get(node.id) ?? [])].some((id) => byId.get(id)?.kind === "evidence"))
    .map((node) => node.id).sort();
  return { valid: errors.length === 0 && requirementsWithoutTests.length === 0 && changesWithoutEvidence.length === 0,
    errors, orphanNodeIds, requirementsWithoutTests, changesWithoutEvidence };
}
