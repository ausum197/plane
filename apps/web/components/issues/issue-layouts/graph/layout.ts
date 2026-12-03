/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TGraphEdgeType = "parent" | "blocks";

export type TGraphEdge = { source: string; target: string; type: TGraphEdgeType };

export type TGraphPosition = { x: number; y: number };

export type TGraphNodeSize = { width: number; height: number };

// a top-level parent work item: a frame around its sub-work items
export type TGraphGroup = { id: string; x: number; y: number; width: number; height: number };

export type TGraphEdgePath = TGraphEdge & { key: string; d: string };

export type TGraphLayout = {
  // positions of the work items that are nodes (the group parents are not)
  positions: Record<string, TGraphPosition>;
  groups: TGraphGroup[];
  edges: TGraphEdgePath[];
  width: number;
  height: number;
};

export const GRAPH_GROUP_HEADER_HEIGHT = 40;
const GROUP_PADDING = 16;
// distance between groups
const GAP_GROUP = 32;
// distance between layers (room for the edge curves) and between nodes of one layer
const GAP_LAYER = 96;
const GAP_NODE = 20;
// height of the slot that an edge uses when it goes through a layer
const ROUTE_HEIGHT = 4;
// largest distance between two edges that connect to the same side of a node
const PORT_STEP = 12;

const UNGROUPED = "";

type TSlot = { id: string; isRoute: boolean };

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  // horizontal tangents: the curve stays in the gap between two layers
  const bend = x2 > x1 ? (x2 - x1) / 2 : -Math.max(32, (x1 - x2) / 2);
  return `C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`;
};

const edgeKey = (edge: TGraphEdge) => `${edge.type}:${edge.source}:${edge.target}`;

/**
 * Layered (left to right) layout for a dependency graph.
 * - A top-level parent is a group (a frame); its sub-work items are the nodes of one horizontal band.
 *   The parent → sub-work item edges of a group are not drawn: the frame shows them.
 * - Layer (column) = longest path from a node without blockers. It is the same for all groups, so all
 *   nodes of one level are in one column.
 * - An edge that goes through layers gets a slot in each of them, so it does not go through a node.
 * Edges that close a cycle are ignored for the layer calculation only.
 */
export const computeGraphLayout = (nodeIds: string[], edges: TGraphEdge[], nodeSize: TGraphNodeSize): TGraphLayout => {
  // --- groups: each node goes to the band of its top-level parent
  const parentOf = new Map<string, string>();
  for (const edge of edges) if (edge.type === "parent") parentOf.set(edge.target, edge.source);
  const rootOf = (id: string) => {
    const seen = new Set([id]);
    let current = id;
    for (;;) {
      const parent = parentOf.get(current);
      if (!parent || seen.has(parent)) return current;
      seen.add(parent);
      current = parent;
    }
  };
  const bandOf = new Map<string, string>();
  const roots = new Set<string>();
  for (const id of nodeIds) {
    const root = rootOf(id);
    if (root === id) continue;
    bandOf.set(id, root);
    roots.add(root);
  }
  const members = nodeIds.filter((id) => !roots.has(id));
  for (const id of members) if (!bandOf.has(id)) bandOf.set(id, UNGROUPED);
  const bands = nodeIds.filter((id) => roots.has(id));
  if (members.some((id) => bandOf.get(id) === UNGROUPED)) bands.push(UNGROUPED);
  const bandIndex = new Map(bands.map((band, index) => [band, index]));

  // --- layers: only edges between nodes; the edges of a group parent connect to its frame
  const flow = edges.filter((edge) => !roots.has(edge.source) && !roots.has(edge.target));
  const incoming = new Map<string, string[]>();
  for (const { source, target } of flow) incoming.set(target, [...(incoming.get(target) ?? []), source]);

  const layerOf = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = layerOf.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return -1;
    visiting.add(id);
    let layer = 0;
    for (const source of incoming.get(id) ?? []) layer = Math.max(layer, visit(source) + 1);
    visiting.delete(id);
    layerOf.set(id, layer);
    return layer;
  };
  for (const id of members) visit(id);
  const layerCount = Math.max(0, ...members.map((id) => (layerOf.get(id) ?? 0) + 1));

  // --- slots: columns[band][layer] is an ordered list of nodes and edge routes
  const columns = new Map<string, TSlot[][]>(bands.map((band) => [band, Array.from({ length: layerCount }, () => [])]));
  for (const id of members)
    columns.get(bandOf.get(id) ?? UNGROUPED)?.[layerOf.get(id) ?? 0].push({ id, isRoute: false });

  // chain of an edge: source, one route slot for each layer it goes through, target
  const chains = new Map<string, string[]>();
  const before = new Map<string, string[]>();
  const after = new Map<string, string[]>();
  for (const edge of flow) {
    const sourceLayer = layerOf.get(edge.source) ?? 0;
    const targetLayer = layerOf.get(edge.target) ?? 0;
    // an edge that closes a cycle goes back: no route
    if (targetLayer <= sourceLayer) continue;
    const chain = [edge.source];
    for (let layer = sourceLayer + 1; layer < targetLayer; layer++) {
      const id = `${edgeKey(edge)}@${layer}`;
      columns.get(bandOf.get(edge.source) ?? UNGROUPED)?.[layer].push({ id, isRoute: true });
      chain.push(id);
    }
    chain.push(edge.target);
    chains.set(edgeKey(edge), chain);
    for (let i = 1; i < chain.length; i++) {
      before.set(chain[i], [...(before.get(chain[i]) ?? []), chain[i - 1]]);
      after.set(chain[i - 1], [...(after.get(chain[i - 1]) ?? []), chain[i]]);
    }
  }

  // --- order in each column: mean position of the connected slots in the adjacent layer (sweeps)
  const order = new Map<string, number>();
  const setOrder = (band: string, column: TSlot[]) =>
    column.forEach((slot, index) => order.set(slot.id, (bandIndex.get(band) ?? 0) * 10000 + index));
  const sortColumn = (band: string, column: TSlot[], neighbours: Map<string, string[]>) => {
    const score = (id: string) => {
      const placed = (neighbours.get(id) ?? []).filter((n) => order.has(n));
      if (!placed.length) return order.get(id) ?? 0;
      return placed.reduce((sum, n) => sum + (order.get(n) ?? 0), 0) / placed.length;
    };
    const scores = new Map(column.map((slot) => [slot.id, score(slot.id)]));
    column.sort((a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0));
    setOrder(band, column);
  };
  for (const band of bands) columns.get(band)?.forEach((column) => setOrder(band, column));
  for (let sweep = 0; sweep < 3; sweep++) {
    for (let layer = 1; layer < layerCount; layer++)
      for (const band of bands) sortColumn(band, columns.get(band)?.[layer] ?? [], before);
    for (let layer = layerCount - 2; layer >= 0; layer--)
      for (const band of bands) sortColumn(band, columns.get(band)?.[layer] ?? [], after);
  }

  // --- coordinates
  const stepX = nodeSize.width + GAP_LAYER;
  const layerX = (layer: number) => GROUP_PADDING + layer * stepX;
  const slotHeight = (slot: TSlot) => (slot.isRoute ? ROUTE_HEIGHT : nodeSize.height);
  const columnHeight = (column: TSlot[]) =>
    column.reduce((sum, slot) => sum + slotHeight(slot), 0) + Math.max(0, column.length - 1) * GAP_NODE;

  const positions: Record<string, TGraphPosition> = {};
  // vertical centre of each slot
  const centreY = new Map<string, number>();
  const groups: TGraphGroup[] = [];
  const groupById = new Map<string, TGraphGroup>();
  let cursorY = 0;
  let width = nodeSize.width + GROUP_PADDING * 2;
  for (const band of bands) {
    const bandColumns = columns.get(band) ?? [];
    const isGroup = band !== UNGROUPED;
    const contentHeight = Math.max(nodeSize.height, ...bandColumns.map(columnHeight));
    const contentTop = cursorY + (isGroup ? GRAPH_GROUP_HEADER_HEIGHT + GROUP_PADDING : 0);
    let firstLayer = layerCount;
    let lastLayer = 0;
    bandColumns.forEach((column, layer) => {
      if (!column.length) return;
      firstLayer = Math.min(firstLayer, layer);
      lastLayer = Math.max(lastLayer, layer);
      let y = contentTop + (contentHeight - columnHeight(column)) / 2;
      for (const slot of column) {
        const height = slotHeight(slot);
        centreY.set(slot.id, y + height / 2);
        if (!slot.isRoute) positions[slot.id] = { x: layerX(layer), y };
        y += height + GAP_NODE;
      }
    });
    width = Math.max(width, layerX(lastLayer) + nodeSize.width + GROUP_PADDING);
    if (isGroup) {
      const group = {
        id: band,
        x: layerX(firstLayer) - GROUP_PADDING,
        y: cursorY,
        width: (lastLayer - firstLayer) * stepX + nodeSize.width + GROUP_PADDING * 2,
        height: GRAPH_GROUP_HEADER_HEIGHT + GROUP_PADDING + contentHeight + GROUP_PADDING,
      };
      groups.push(group);
      groupById.set(band, group);
      cursorY += group.height + GAP_GROUP;
    } else {
      cursorY += contentHeight + GAP_GROUP;
    }
  }

  // --- ports: edges on the same side of a node get different y positions, in the order of their other end
  const portOffsets = (side: "out" | "in") => {
    const byNode = new Map<string, { key: string; otherY: number }[]>();
    for (const [key, chain] of chains) {
      const node = side === "out" ? chain[0] : chain[chain.length - 1];
      const other = side === "out" ? chain[1] : chain[chain.length - 2];
      byNode.set(node, [...(byNode.get(node) ?? []), { key, otherY: centreY.get(other) ?? 0 }]);
    }
    const offsets = new Map<string, number>();
    for (const ports of byNode.values()) {
      ports.sort((a, b) => a.otherY - b.otherY);
      const step = Math.min(PORT_STEP, (nodeSize.height - 16) / Math.max(1, ports.length - 1));
      ports.forEach((port, index) => offsets.set(port.key, (index - (ports.length - 1) / 2) * step));
    }
    return offsets;
  };
  const outOffsets = portOffsets("out");
  const inOffsets = portOffsets("in");

  // --- edge paths
  const edgePaths: TGraphEdgePath[] = [];
  for (const edge of edges) {
    const key = edgeKey(edge);
    const chain = chains.get(key);
    let d: string | undefined;
    if (chain) {
      // forward edge between two nodes, through its route slots
      const source = positions[edge.source];
      const target = positions[edge.target];
      let x = source.x + nodeSize.width;
      let y = source.y + nodeSize.height / 2 + (outOffsets.get(key) ?? 0);
      d = `M${x},${y}`;
      const firstRouteLayer = (layerOf.get(edge.source) ?? 0) + 1;
      chain.slice(1, -1).forEach((routeId, index) => {
        const routeX = layerX(firstRouteLayer + index);
        const routeY = centreY.get(routeId) ?? y;
        d += ` ${curve(x, y, routeX, routeY)} L${routeX + nodeSize.width},${routeY}`;
        x = routeX + nodeSize.width;
        y = routeY;
      });
      d += ` ${curve(x, y, target.x, target.y + nodeSize.height / 2 + (inOffsets.get(key) ?? 0))}`;
    } else {
      // an edge of a group parent (connects to the header of the frame), or an edge that closes a cycle.
      // the parent → sub-work item edges inside a group are not drawn
      if (edge.type === "parent" && roots.has(edge.source) && bandOf.get(edge.target) === edge.source) continue;
      const anchor = (id: string, side: "left" | "right") => {
        const group = groupById.get(id);
        if (group)
          return { x: group.x + (side === "right" ? group.width : 0), y: group.y + GRAPH_GROUP_HEADER_HEIGHT / 2 };
        const position = positions[id];
        if (!position) return undefined;
        return { x: position.x + (side === "right" ? nodeSize.width : 0), y: position.y + nodeSize.height / 2 };
      };
      const source = anchor(edge.source, "right");
      const target = anchor(edge.target, "left");
      if (!source || !target) continue;
      d = `M${source.x},${source.y} ${curve(source.x, source.y, target.x, target.y)}`;
    }
    edgePaths.push({ ...edge, key, d });
  }

  return {
    positions,
    groups,
    edges: edgePaths,
    width,
    height: Math.max(nodeSize.height, cursorY - GAP_GROUP),
  };
};
