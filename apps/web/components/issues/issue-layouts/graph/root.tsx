/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { ALL_ISSUES } from "@plane/constants";
import { EIssueLayoutTypes, EIssuesStoreType } from "@plane/types";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import useIssuePeekOverviewRedirection from "@/hooks/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { IssueLayoutHOC } from "../issue-layout-HOC";
import { GraphCanvas } from "./canvas";
import type { TGraphEdge } from "./layout";

const SHOW_CLOSED_STORAGE_KEY = "plane.graph.show_closed";
// state groups of work items that are closed: not shown in the graph by default
const CLOSED_STATE_GROUPS = new Set(["completed", "cancelled"]);

// time between two background refreshes of the graph, while the tab is visible
const SYNC_INTERVAL_MS = 5000;

const getStoredShowClosed = (): boolean => {
  try {
    return localStorage.getItem(SHOW_CLOSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

/**
 * Dependency graph of the work items of a project.
 * Edges: parent → sub-work item, and blocker → blocked work item.
 */
export const GraphLayout = observer(function GraphLayout() {
  // router
  const { workspaceSlug: routerWorkspaceSlug, projectId: routerProjectId } = useParams();
  const workspaceSlug = routerWorkspaceSlug?.toString();
  const projectId = routerProjectId?.toString();
  // store hooks
  const { issues } = useIssues(EIssuesStoreType.PROJECT);
  const { fetchIssues, fetchNextIssues } = useIssuesActions(EIssuesStoreType.PROJECT);
  const {
    issue: { getIssueById },
    relation: { getRelationsByIssueId },
  } = useIssueDetail();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();
  const { getStateById } = useProjectState();
  // states
  const [showClosed, setShowClosed] = useState(getStoredShowClosed);

  const handleShowClosedChange = useCallback((value: boolean) => {
    setShowClosed(value);
    try {
      localStorage.setItem(SHOW_CLOSED_STORAGE_KEY, String(value));
    } catch {
      // storage is not available: the selection stays for this page only
    }
  }, []);

  useEffect(() => {
    fetchIssues("init-loader", { canGroup: false, perPageCount: 100 });
  }, [fetchIssues]);

  // the graph needs all work items: load the next pages until there are no more
  const nextPageResults = issues.getPaginationData(undefined, undefined)?.nextPageResults;
  const loader = issues.getIssueLoader();
  useEffect(() => {
    if (nextPageResults && !loader) fetchNextIssues();
  }, [nextPageResults, loader, fetchNextIssues]);

  // changes made outside this tab (the API, another user) show without a reload
  useEffect(() => {
    if (!workspaceSlug || !projectId) return;
    const sync = () => {
      if (document.visibilityState === "visible") issues.syncIssues(workspaceSlug, projectId);
    };
    const interval = setInterval(sync, SYNC_INTERVAL_MS);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [issues, workspaceSlug, projectId]);

  const allIssueIds = (issues.groupedIssueIds?.[ALL_ISSUES] as string[] | undefined) ?? [];
  const isClosed = (issueId: string) => {
    const group = getStateById(getIssueById(issueId)?.state_id)?.group;
    return !!group && CLOSED_STATE_GROUPS.has(group);
  };
  const issueIds = showClosed ? allIssueIds : allIssueIds.filter((issueId) => !isClosed(issueId));

  // edges, computed in render so that MobX tracks the work items and relations that are read
  const visible = new Set(issueIds);
  const edgeMap = new Map<string, TGraphEdge>();
  const addEdge = (source: string, target: string, type: TGraphEdge["type"]) => {
    if (source === target || !visible.has(source) || !visible.has(target)) return;
    edgeMap.set(`${type}:${source}:${target}`, { source, target, type });
  };
  for (const issueId of issueIds) {
    const parentId = getIssueById(issueId)?.parent_id;
    if (parentId) addEdge(parentId, issueId, "parent");
    const relations = getRelationsByIssueId(issueId);
    for (const blockerId of relations?.blocked_by ?? []) addEdge(blockerId, issueId, "blocks");
    for (const blockedId of relations?.blocking ?? []) addEdge(issueId, blockedId, "blocks");
  }
  // oxlint-disable-next-line unicorn/no-array-sort
  const edgeKeys = [...edgeMap.keys()].sort().join("|");
  // the key describes the full content of edgeMap; a stable array avoids a new layout on each render
  // oxlint-disable-next-line eslint-plugin-react-hooks/exhaustive-deps
  const edges = useMemo(() => [...edgeMap.values()], [edgeKeys]);

  return (
    <IssueLayoutHOC layout={EIssueLayoutTypes.GRAPH}>
      <GraphCanvas
        issueIds={issueIds}
        edges={edges}
        hiddenCount={allIssueIds.length - issueIds.length}
        showClosed={showClosed}
        onShowClosedChange={handleShowClosedChange}
        onNodeClick={(issueId) => handleRedirection(workspaceSlug, getIssueById(issueId), isMobile)}
      />
    </IssueLayoutHOC>
  );
});
