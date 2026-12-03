/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { memo } from "react";
// plane imports
import { PriorityIcon, StateGroupIcon } from "@plane/blocks/icons";
import type { TIssue, IState } from "@plane/types";
import { cn } from "@plane/utils";
// components
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { IdentifierText } from "@/components/issues/issue-detail/identifier-text";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
// local imports
import { GRAPH_GROUP_HEADER_HEIGHT } from "./layout";
import type { TGraphNodeSize } from "./layout";

export type TGraphNodeVariant = "card" | "compact" | "title";

export const GRAPH_NODE_VARIANTS: { key: TGraphNodeVariant; label: string; size: TGraphNodeSize }[] = [
  // the look of a board card: ID and priority, title, state and assignees
  { key: "card", label: "Card", size: { width: 256, height: 104 } },
  // the look of a list row: state, ID and title on one line
  { key: "compact", label: "Compact", size: { width: 280, height: 36 } },
  // the title first, with the state icon as the only colour
  { key: "title", label: "Title", size: { width: 240, height: 64 } },
];

type TVariantProps = {
  issue: TIssue;
  identifier: string;
  state: IState | undefined;
};

function StateIcon({ state }: { state: IState | undefined }) {
  if (!state) return null;
  return <StateGroupIcon stateGroup={state.group} color={state.color} percentage={state.order} />;
}

function CardNode({ issue, identifier, state }: TVariantProps) {
  return (
    <span className="flex h-full w-full flex-col justify-between p-3">
      <span className="flex h-5 items-center justify-between gap-2">
        <IdentifierText identifier={identifier} size="xs" variant="tertiary" />
        <PriorityIcon priority={issue.priority} />
      </span>
      <span className="truncate text-body-sm-medium text-primary">{issue.name}</span>
      <span className="flex h-5 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <StateIcon state={state} />
          <span className="truncate text-caption-md-regular text-secondary">{state?.name}</span>
        </span>
        {issue.assignee_ids?.length > 0 && <ButtonAvatars showTooltip={false} userIds={issue.assignee_ids} />}
      </span>
    </span>
  );
}

function CompactNode({ issue, identifier, state }: TVariantProps) {
  return (
    <span className="flex h-full w-full items-center gap-2 px-2.5">
      <StateIcon state={state} />
      <IdentifierText identifier={identifier} size="xs" variant="tertiary" />
      <span className="min-w-0 flex-1 truncate text-body-xs-medium text-primary">{issue.name}</span>
    </span>
  );
}

function TitleNode({ issue, identifier, state }: TVariantProps) {
  return (
    <span className="flex h-full w-full items-start gap-2 px-3 py-2.5">
      <span className="flex h-5 items-center">
        <StateIcon state={state} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-body-sm-medium text-primary">{issue.name}</span>
        <IdentifierText identifier={identifier} size="xs" variant="tertiary" />
      </span>
    </span>
  );
}

const VARIANT_COMPONENTS: Record<TGraphNodeVariant, (props: TVariantProps) => React.ReactNode> = {
  card: CardNode,
  compact: CompactNode,
  title: TitleNode,
};

type Props = {
  issueId: string;
  variant: TGraphNodeVariant;
  size: TGraphNodeSize;
  x: number;
  y: number;
  // true when another node is in focus and this one is not connected to it
  isDimmed: boolean;
  onClick: (issueId: string) => void;
  onFocusChange: (issueId: string | null) => void;
};

export const GraphNode = memo(
  observer(function GraphNode(props: Props) {
    const { issueId, variant, size, x, y, isDimmed, onClick, onFocusChange } = props;
    // store hooks
    const {
      issue: { getIssueById },
      getIsIssuePeeked,
    } = useIssueDetail();
    const { getProjectIdentifierById } = useProject();
    const { getStateById } = useProjectState();
    // derived values
    const issue = getIssueById(issueId);
    if (!issue) return null;
    const identifier = `${getProjectIdentifierById(issue.project_id) ?? ""}-${issue.sequence_id}`;
    const Variant = VARIANT_COMPONENTS[variant];

    return (
      <button
        type="button"
        data-graph-node={issueId}
        title={issue.name}
        onClick={() => onClick(issueId)}
        onPointerEnter={() => onFocusChange(issueId)}
        onPointerLeave={() => onFocusChange(null)}
        onFocus={() => onFocusChange(issueId)}
        onBlur={() => onFocusChange(null)}
        className={cn(
          // the surface of a board card; only the properties that change get a transition
          "absolute cursor-pointer rounded-lg border border-subtle-1 bg-layer-2 text-left",
          "transition-[border-color,box-shadow,opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          "hover:border-strong hover:shadow-raised-200 focus-visible:border-accent-strong focus-visible:outline-none",
          // press feedback
          "active:scale-[0.97] motion-reduce:active:scale-100",
          {
            "border-accent-strong hover:border-accent-strong": getIsIssuePeeked(issueId),
            "opacity-40": isDimmed,
          }
        )}
        style={{ left: x, top: y, width: size.width, height: size.height }}
      >
        <Variant issue={issue} identifier={identifier} state={getStateById(issue.state_id)} />
      </button>
    );
  })
);

type TGroupProps = {
  issueId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  onClick: (issueId: string) => void;
};

/**
 * A top-level parent work item: a frame around its sub-work items, with the parent in the header.
 * The surfaces are those of a board: the frame is a column (layer 1), the nodes are cards (layer 2).
 */
export const GraphGroup = memo(
  observer(function GraphGroup(props: TGroupProps) {
    const { issueId, x, y, width, height, onClick } = props;
    // store hooks
    const {
      issue: { getIssueById },
      getIsIssuePeeked,
    } = useIssueDetail();
    const { getProjectIdentifierById } = useProject();
    const { getStateById } = useProjectState();
    // derived values
    const issue = getIssueById(issueId);
    if (!issue) return null;
    const identifier = `${getProjectIdentifierById(issue.project_id) ?? ""}-${issue.sequence_id}`;

    return (
      <div
        data-graph-group={issueId}
        className={cn("absolute rounded-xl border bg-layer-1", {
          "border-subtle": !getIsIssuePeeked(issueId),
          "border-accent-strong": getIsIssuePeeked(issueId),
        })}
        style={{ left: x, top: y, width, height }}
      >
        <button
          type="button"
          title={issue.name}
          onClick={() => onClick(issueId)}
          className="flex w-full cursor-pointer items-center gap-2 rounded-t-xl px-4 text-left transition-colors duration-150 ease-out hover:bg-layer-1-hover focus-visible:bg-layer-1-hover focus-visible:outline-none"
          style={{ height: GRAPH_GROUP_HEADER_HEIGHT }}
        >
          <StateIcon state={getStateById(issue.state_id)} />
          <IdentifierText identifier={identifier} size="xs" variant="tertiary" />
          <span className="min-w-0 flex-1 truncate text-body-sm-medium text-primary">{issue.name}</span>
        </button>
      </div>
    );
  })
);
