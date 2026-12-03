/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import { observable, runInAction } from "mobx";
import { useParams } from "next/navigation";
import useSWR from "swr";
// plane imports
import type { IState, TIssue } from "@plane/types";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
// services
import { IssueService } from "@/services/issue";

/**
 * Blocked work items of a project, computed from the "blocked by" relations.
 * A work item is blocked when it is open and one of its blockers is open.
 * The list is read apart from the layout's own list: a layout loads its work items page by page
 * and group by group, so it can not know the state of each blocker.
 */

const HIDE_BLOCKED_STORAGE_KEY = "plane.board.hide_blocked";
const REFRESH_INTERVAL_MS = 5000;
const PER_PAGE = 100;
// 50 pages is a safety limit, not an expected size
const MAX_PAGES = 50;
const CLOSED_STATE_GROUPS = new Set(["completed", "cancelled"]);
const EMPTY: string[] = [];

const issueService = new IssueService();

const getStoredHideBlocked = (): boolean => {
  try {
    return localStorage.getItem(HIDE_BLOCKED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

const hideBlocked = observable.box(getStoredHideBlocked());

/** Read it in an observer component. */
export const getHideBlocked = (): boolean => hideBlocked.get();

export const setHideBlocked = (value: boolean) => {
  runInAction(() => hideBlocked.set(value));
  try {
    localStorage.setItem(HIDE_BLOCKED_STORAGE_KEY, String(value));
  } catch {
    // storage is not available: the selection stays for this page only
  }
};

const getBlockerIds = (issue: TIssue): string[] => {
  const blockerIds: string[] = [];
  // "issue_relation" has the relations as this work item sees them, "issue_related" the opposite direction
  for (const relation of issue.issue_relation ?? [])
    if (relation.relation_type === "blocked_by") blockerIds.push(relation.id);
  for (const relation of issue.issue_related ?? [])
    if (relation.relation_type === "blocking") blockerIds.push(relation.id);
  return blockerIds;
};

const fetchBlockedIds = async (
  workspaceSlug: string,
  projectId: string,
  getStateById: (stateId: string | null | undefined) => IState | undefined
): Promise<string[]> => {
  const issues: TIssue[] = [];
  let cursor = `${PER_PAGE}:0:0`;
  for (let page = 0; page < MAX_PAGES; page++) {
    // each page needs the cursor of the page before it
    // oxlint-disable-next-line eslint/no-await-in-loop
    const response = await issueService.getIssues(workspaceSlug, projectId, {
      cursor,
      per_page: String(PER_PAGE),
      expand: "issue_relation,issue_related",
    });
    if (Array.isArray(response.results)) issues.push(...(response.results as TIssue[]));
    if (!response.next_page_results) break;
    cursor = response.next_cursor;
  }

  const isOpen = new Map<string, boolean>();
  for (const issue of issues) {
    const group = getStateById(issue.state_id)?.group;
    isOpen.set(issue.id, !group || !CLOSED_STATE_GROUPS.has(group));
  }
  // a blocker that is not in the list (another project, archived, deleted) does not block
  const blockedIds = issues
    .filter((issue) => isOpen.get(issue.id) && getBlockerIds(issue).some((blockerId) => isOpen.get(blockerId)))
    .map((issue) => issue.id);
  // a stable order, so that the same content gives an equal array
  // oxlint-disable-next-line unicorn/no-array-sort
  return blockedIds.sort();
};

/** Ids of the blocked work items of the project in the URL. Empty outside a project. */
export const useBlockedWorkItems = (): Set<string> => {
  const { workspaceSlug, projectId } = useParams();
  const { getStateById } = useProjectState();

  const { data } = useSWR(
    workspaceSlug && projectId
      ? `PROJECT_BLOCKED_WORK_ITEMS_${workspaceSlug.toString()}_${projectId.toString()}`
      : null,
    () => fetchBlockedIds(workspaceSlug!.toString(), projectId!.toString(), getStateById),
    { refreshInterval: REFRESH_INTERVAL_MS, revalidateOnFocus: true }
  );

  // SWR keeps the same array when the content is the same, so the set is stable between refreshes
  return useMemo(() => new Set(data ?? EMPTY), [data]);
};
