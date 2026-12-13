import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const from = join(process.cwd(), "node_modules/sql.js/dist/sql-wasm.wasm");
const to = join(process.cwd(), "public/sql-wasm.wasm");
if (existsSync(from)) copyFileSync(from, to);
