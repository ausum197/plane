import { issues } from "./data";
export const useIssueDetail = () => ({
  issue: { getIssueById: (id: string) => issues[id] },
  getIsIssuePeeked: (id: string) => id === "i3" && location.search.includes("peek"),
});
