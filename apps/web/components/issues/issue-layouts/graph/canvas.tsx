/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// plane imports
import { cn } from "@plane/utils";
// local imports
import { computeGraphLayout } from "./layout";
import type { TGraphEdge } from "./layout";
import { GRAPH_NODE_VARIANTS, GraphGroup, GraphNode } from "./nodes";
import type { TGraphNodeVariant } from "./nodes";

type TView = { x: number; y: number; scale: number };

const MIN_SCALE = 0.15;
const MAX_SCALE = 2;
const FIT_PADDING = 48;
// pointer travel (px) above which a press is a pan and not a click
const DRAG_THRESHOLD = 4;
// "Fit" moves the full graph on screen: ease-in-out, and short
const FIT_TRANSITION = "transform 240ms cubic-bezier(0.77, 0, 0.175, 1)";
const VARIANT_STORAGE_KEY = "plane.graph.node_variant";

const BLOCKS_COLOR = "var(--txt-danger-primary)";
const PARENT_COLOR = "var(--txt-icon-tertiary)";

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const getStoredVariant = (): TGraphNodeVariant => {
  try {
    const stored = localStorage.getItem(VARIANT_STORAGE_KEY);
    return GRAPH_NODE_VARIANTS.find((variant) => variant.key === stored)?.key ?? "card";
  } catch {
    return "card";
  }
};

type Props = {
  issueIds: string[];
  edges: TGraphEdge[];
  // number of completed and cancelled work items that are not shown
  hiddenCount: number;
  showClosed: boolean;
  onShowClosedChange: (value: boolean) => void;
  onNodeClick: (issueId: string) => void;
};

export function GraphCanvas(props: Props) {
  const { issueIds, edges, hiddenCount, showClosed, onShowClosedChange, onNodeClick } = props;
  // refs
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const draggedRef = useRef(false);
  // states
  const [view, setView] = useState<TView>({ x: FIT_PADDING, y: FIT_PADDING, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const [isFitAnimated, setIsFitAnimated] = useState(false);
  const [variant, setVariant] = useState<TGraphNodeVariant>(getStoredVariant);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // derived values
  const nodeSize = (GRAPH_NODE_VARIANTS.find((v) => v.key === variant) ?? GRAPH_NODE_VARIANTS[0]).size;
  const nodeKeys = issueIds.join("|");
  // nodeKeys describes the full content of issueIds, which is a new array on each render
  // oxlint-disable-next-line eslint-plugin-react-hooks/exhaustive-deps
  const layout = useMemo(() => computeGraphLayout(issueIds, edges, nodeSize), [nodeKeys, edges, nodeSize]);

  // the nodes connected to the node in focus; the other nodes and edges go back
  const focusedNeighbours = useMemo(() => {
    if (!focusedId) return null;
    const neighbours = new Set<string>([focusedId]);
    for (const edge of edges) {
      if (edge.source === focusedId) neighbours.add(edge.target);
      if (edge.target === focusedId) neighbours.add(edge.source);
    }
    // a node without edges has nothing to show: do not dim the graph
    return neighbours.size > 1 ? neighbours : null;
  }, [focusedId, edges]);

  const fitToView = useCallback(
    (animated = false) => {
      const container = containerRef.current;
      if (!container) return;
      const { clientWidth, clientHeight } = container;
      if (!clientWidth || !clientHeight) return;
      const scale = Math.min(
        1,
        clampScale(
          Math.min((clientWidth - FIT_PADDING * 2) / layout.width, (clientHeight - FIT_PADDING * 2) / layout.height)
        )
      );
      setIsFitAnimated(animated);
      setView({
        scale,
        x: (clientWidth - layout.width * scale) / 2,
        y: (clientHeight - layout.height * scale) / 2,
      });
    },
    [layout.width, layout.height]
  );

  // fit one time when the first work items show, and again when the node variant changes.
  // a later change of the graph (a work item added, deleted or closed) must not move the view of the user
  const fittedVariantRef = useRef<TGraphNodeVariant | null>(null);
  const hasNodes = issueIds.length > 0;
  useEffect(() => {
    if (!hasNodes || fittedVariantRef.current === variant) return;
    fittedVariantRef.current = variant;
    fitToView();
  }, [fitToView, hasNodes, variant]);

  // scroll moves the view in all directions; ctrl or cmd + scroll (and a trackpad pinch, which the browser sends
  // as ctrl + wheel) zooms on the pointer position.
  // a React onWheel listener is passive and cannot stop the page scroll or the browser zoom
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setIsFitAnimated(false);
      // deltaMode 1 is lines (a mouse wheel in some browsers): convert to pixels
      const unit = event.deltaMode === 1 ? 16 : 1;
      if (!event.ctrlKey && !event.metaKey) {
        // shift + a vertical wheel moves sideways, for a mouse without a horizontal wheel
        const sideways = event.shiftKey && event.deltaX === 0;
        const deltaX = (sideways ? event.deltaY : event.deltaX) * unit;
        const deltaY = (sideways ? 0 : event.deltaY) * unit;
        setView((current) => ({ ...current, x: current.x - deltaX, y: current.y - deltaY }));
        return;
      }
      const rect = container.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      setView((current) => {
        // a pinch sends small deltas: use a larger factor so that it does not feel slow
        const scale = clampScale(current.scale * Math.exp(-event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.0015)));
        const ratio = scale / current.scale;
        return {
          scale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio,
        };
      });
    };
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // one pointer only: a second finger must not move the origin of the pan
    if (event.button !== 0 || dragRef.current) return;
    dragRef.current = { startX: event.clientX, startY: event.clientY, originX: view.x, originY: view.y };
    draggedRef.current = false;
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!draggedRef.current && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return;
    if (!draggedRef.current) {
      draggedRef.current = true;
      setIsPanning(true);
      setIsFitAnimated(false);
      setFocusedId(null);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setView((current) => ({ ...current, x: drag.originX + deltaX, y: drag.originY + deltaY }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
  };

  // a pan that starts on a node must not open the work item
  const handleNodeClick = useCallback(
    (issueId: string) => {
      if (draggedRef.current) return;
      onNodeClick(issueId);
    },
    [onNodeClick]
  );

  const handleFocusChange = useCallback((issueId: string | null) => {
    if (dragRef.current) return;
    setFocusedId(issueId);
  }, []);

  const handleVariantChange = (key: TGraphNodeVariant) => {
    setVariant(key);
    try {
      localStorage.setItem(VARIANT_STORAGE_KEY, key);
    } catch {
      // storage is not available: the selection stays for this page only
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative h-full w-full touch-none overflow-hidden bg-surface-1 select-none",
        isPanning ? "cursor-grabbing" : "cursor-grab"
      )}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        className="absolute top-0 left-0 origin-top-left motion-reduce:!transition-none"
        style={{
          width: layout.width,
          height: layout.height,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          // pan and zoom follow the pointer directly; only "Fit" has a transition
          transition: isFitAnimated ? FIT_TRANSITION : undefined,
        }}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) setIsFitAnimated(false);
        }}
      >
        {/* a top-level parent is a frame around its sub-work items, below the edges and the nodes */}
        {layout.groups.map((group) => (
          <GraphGroup key={group.id} issueId={group.id} {...group} onClick={handleNodeClick} />
        ))}
        <svg
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={layout.width}
          height={layout.height}
        >
          <defs>
            <marker
              id="graph-arrow-parent"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0,0 L10,5 L0,10 z" fill={PARENT_COLOR} />
            </marker>
            <marker
              id="graph-arrow-blocks"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0,0 L10,5 L0,10 z" fill={BLOCKS_COLOR} />
            </marker>
          </defs>
          {layout.edges.map((edge) => {
            const isBlocks = edge.type === "blocks";
            const isConnected = !focusedId || edge.source === focusedId || edge.target === focusedId;
            return (
              <path
                key={edge.key}
                data-graph-edge={edge.type}
                d={edge.d}
                fill="none"
                stroke={isBlocks ? BLOCKS_COLOR : PARENT_COLOR}
                strokeWidth={focusedNeighbours && isConnected ? 2 : 1.5}
                strokeDasharray={isBlocks ? "6 4" : undefined}
                markerEnd={`url(#graph-arrow-${edge.type})`}
                className="transition-opacity duration-150 ease-out"
                opacity={focusedNeighbours && !isConnected ? 0.2 : 1}
              />
            );
          })}
        </svg>
        {issueIds.map((issueId) => {
          const position = layout.positions[issueId];
          if (!position) return null;
          return (
            <GraphNode
              key={issueId}
              issueId={issueId}
              variant={variant}
              size={nodeSize}
              x={position.x}
              y={position.y}
              isDimmed={!!focusedNeighbours && !focusedNeighbours.has(issueId)}
              onClick={handleNodeClick}
              onFocusChange={handleFocusChange}
            />
          );
        })}
      </div>

      {issueIds.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-body-sm-regular text-tertiary">
          All work items are completed or cancelled.
        </div>
      )}

      {/* legend and controls */}
      <div
        className="absolute bottom-3 left-3 flex cursor-default items-center gap-4 rounded-lg border border-subtle-1 bg-layer-2 px-3 py-1.5 text-caption-md-regular text-secondary shadow-raised-100"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span className="flex items-center gap-1.5">
          <svg width="24" height="8">
            <line x1="0" y1="4" x2="24" y2="4" stroke={PARENT_COLOR} strokeWidth="1.5" />
          </svg>
          Parent
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="24" height="8">
            <line x1="0" y1="4" x2="24" y2="4" stroke={BLOCKS_COLOR} strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>
          Blocks
        </span>
        <span className="h-4 border-l border-subtle-1" />
        {/* prototype: node variants to compare; remove when one variant is selected */}
        <span className="flex items-center gap-0.5">
          {GRAPH_NODE_VARIANTS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={variant === key}
              onClick={() => handleVariantChange(key)}
              className={cn(
                "cursor-pointer rounded-sm px-1.5 py-0.5 transition-[background-color,transform] duration-150 ease-out active:scale-[0.97]",
                variant === key ? "bg-layer-3 text-primary" : "hover:bg-layer-2-hover hover:text-primary"
              )}
            >
              {label}
            </button>
          ))}
        </span>
        <span className="h-4 border-l border-subtle-1" />
        <button
          type="button"
          aria-pressed={showClosed}
          onClick={() => onShowClosedChange(!showClosed)}
          className={cn(
            "cursor-pointer rounded-sm px-1.5 py-0.5 transition-[background-color,transform] duration-150 ease-out active:scale-[0.97]",
            showClosed ? "bg-layer-3 text-primary" : "hover:bg-layer-2-hover hover:text-primary"
          )}
        >
          Closed{!showClosed && hiddenCount > 0 ? ` (${hiddenCount})` : ""}
        </button>
        <button
          type="button"
          className="cursor-pointer rounded-sm px-1.5 py-0.5 text-primary transition-[background-color,transform] duration-150 ease-out hover:bg-layer-2-hover active:scale-[0.97]"
          onClick={() => fitToView(true)}
        >
          Fit
        </button>
      </div>
    </div>
  );
}
