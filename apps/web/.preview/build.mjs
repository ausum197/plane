// Builds the Graph canvas with mock stores into one file: node build.mjs <outfile>
import fs from "node:fs";
import path from "node:path";
const here = import.meta.dirname;
// esbuild is not a direct dependency of apps/web: take the copy that pnpm installed for the repo
const store = path.join(here, "../../../node_modules/.pnpm");
const esbuildDir = fs
  .readdirSync(store)
  .filter((d) => d.startsWith("esbuild@"))
  .toSorted()
  .at(-1);
const { build } = await import(path.join(store, esbuildDir, "node_modules/esbuild/lib/main.js"));
const mocks = {
  "@/hooks/store/use-issue-detail": "issue-detail.ts",
  "@/hooks/store/use-project": "project.ts",
  "@/hooks/store/use-project-state": "project-state.ts",
  "@/hooks/store/use-member": "member.ts",
};
await build({
  entryPoints: [path.join(here, "main.tsx")],
  bundle: true,
  outfile: process.argv[2],
  format: "esm",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" },
  loader: { ".svg": "dataurl", ".png": "dataurl", ".css": "empty" },
  logLevel: "error",
  plugins: [
    {
      name: "mocks",
      setup(b) {
        b.onResolve({ filter: /^@\/hooks\/store\// }, (a) =>
          mocks[a.path] ? { path: path.join(here, "mocks", mocks[a.path]) } : undefined
        );
      },
    },
  ],
});
