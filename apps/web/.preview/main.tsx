import { createRoot } from "react-dom/client";
import { GraphCanvas } from "../components/issues/issue-layouts/graph/canvas";
import { issues } from "./mocks/data";
const q = new URLSearchParams(location.search);
if (q.get("variant")) localStorage.setItem("plane.graph.node_variant", q.get("variant")!);
document.documentElement.setAttribute("data-theme", q.get("theme") ?? "dark");
const e = (s: number, t: number, type: "parent" | "blocks") => ({ source: "i" + s, target: "i" + t, type });
const P = (p: number, cs: number[]) => cs.map((c) => e(p, c, "parent"));
const B = (t: number, ss: number[]) => ss.map((x) => e(x, t, "blocks"));
const edges = [
  ...P(8, [9, 10, 11, 12, 13, 14, 15]),
  ...P(16, [17, 18, 19, 20, 21, 22]),
  ...B(12, [11]),
  ...B(13, [12]),
  ...B(14, [13]),
  ...B(15, [11]),
  ...B(9, [14]),
  ...B(10, [14]),
  ...B(18, [17, 12]),
  ...B(19, [18]),
  ...B(20, [18, 14]),
  ...B(21, [20]),
  ...B(22, [17]),
];
import { useState } from "react";
import { getState } from "./mocks/data";
function App() {
  const [showClosed, setShowClosed] = useState(q.has("closed"));
  const all = Object.keys(issues);
  const ids = showClosed
    ? all
    : all.filter((id) => !["completed", "cancelled"].includes(getState(issues[id].state_id).group));
  const set = new Set(ids);
  return (
    <div className="h-screen w-screen bg-surface-1">
      <GraphCanvas
        issueIds={ids}
        edges={edges.filter((x) => set.has(x.source) && set.has(x.target))}
        hiddenCount={all.length - ids.length}
        showClosed={showClosed}
        onShowClosedChange={setShowClosed}
        onNodeClick={(id) => console.log(id)}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
