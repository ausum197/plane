const states: any = {
  s1: { id: "s1", name: "Backlog", group: "backlog", color: "#A3A3A3", order: 1 },
  s2: { id: "s2", name: "Todo", group: "unstarted", color: "#3A3A3A", order: 2 },
  s3: { id: "s3", name: "In Progress", group: "started", color: "#F59E0B", order: 3 },
  s4: { id: "s4", name: "Done", group: "completed", color: "#16A34A", order: 4 },
};
const mk = (n: number, name: string, state_id: string, priority: string, assignee_ids: string[] = []) => ({
  id: "i" + n,
  sequence_id: n,
  name,
  state_id,
  priority,
  assignee_ids,
  project_id: "p1",
});
export const issues: any = Object.fromEntries(
  [
    mk(8, "Feature A", "s3", "none"),
    mk(9, "Feature A: app, part 1", "s2", "none"),
    mk(10, "Feature A: app, part 2", "s2", "none"),
    mk(11, "Feature A: draft the spec", "s2", "none"),
    mk(12, "Feature A: core library", "s2", "none"),
    mk(13, "Feature A: wrapper library", "s2", "none"),
    mk(14, "Feature A: wallet library", "s2", "none"),
    mk(15, "Feature A: publish the spec", "s2", "none"),
    mk(16, "Feature B", "s2", "none"),
    mk(17, "Feature B: draft the spec", "s2", "none"),
    mk(18, "Feature B: core library", "s2", "none"),
    mk(19, "Feature B: command line tool", "s2", "none"),
    mk(20, "Feature B: wallet library", "s2", "none"),
    mk(21, "Feature B: app", "s2", "none"),
    mk(22, "Feature B: publish the spec", "s2", "none"),
    mk(2, "1. Create Projects", "s2", "none"),
    mk(6, "5. Use Cycles to time box tasks", "s1", "none"),
  ].map((i) => [i.id, i])
);
export const getState = (id: string) => states[id];
