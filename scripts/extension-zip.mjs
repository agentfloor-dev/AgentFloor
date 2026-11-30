// Packs the browser extension (extension/) into public/agentfloor-extension.zip for the download link.
import { execFileSync } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
const out = fileURLToPath(new URL("../public/agentfloor-extension.zip", import.meta.url));
if (existsSync(out)) unlinkSync(out);
execFileSync("zip", ["-qr", out, ".", "-x", ".*"], { cwd: fileURLToPath(new URL("../extension/", import.meta.url)), stdio: "inherit" });
console.log("extension zipped:", out);
