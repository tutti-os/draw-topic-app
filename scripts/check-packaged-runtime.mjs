import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageDir = path.join(root, "build", "tutti-app", "package");
const runtimeRoot = mkdtempSync(path.join(tmpdir(), "draw topic runtime "));
const argsPath = path.join(runtimeRoot, "tutti-args.txt");
const cliPath = createCliFixture(runtimeRoot);
const port = await availablePort();
const payload = JSON.stringify({
  schemaVersion: 1,
  defaultAgentTargetId: "fixture:codex",
  agents: [
    {
      id: "fixture:codex",
      name: "Fixture Codex",
      provider: "codex",
      availability: { status: "available", reasonCode: "", detail: "" },
    },
  ],
});
const child = spawn(process.execPath, [path.join(packageDir, "server.mjs")], {
  cwd: packageDir,
  env: {
    ...process.env,
    TUTTI_APP_HOST: "127.0.0.1",
    TUTTI_APP_PORT: String(port),
    TUTTI_APP_PACKAGE_DIR: packageDir,
    TUTTI_APP_RUNTIME_DIR: path.join(runtimeRoot, "app-runtime"),
    TUTTI_CLI: cliPath,
    TUTTI_TEST_ARGS_PATH: argsPath,
    TUTTI_TEST_PAYLOAD: payload,
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

try {
  const health = await waitForResponse(`http://127.0.0.1:${port}/healthz`, child);
  assert.deepEqual(await health.json(), { ok: true });
  const agentsResponse = await waitForResponse(
    `http://127.0.0.1:${port}/api/agents?refresh=1`,
    child,
  );
  const agents = await agentsResponse.json();
  assert.equal(agents.defaultAgentTargetId, "fixture:codex");
  assert.equal(agents.agents[0]?.agentTargetId, "fixture:codex");
  const cliArgs = readFileSync(argsPath, "utf8").split("\n");
  assert.ok(cliArgs.includes("agent"));
  assert.ok(cliArgs.includes("list"));
  assert.ok(cliArgs.includes("--json"));
  if (process.platform === "win32") {
    assert.equal(path.basename(cliPath).toLowerCase(), "tutti.exe");
    assert.ok(path.dirname(cliPath).includes(" "));
  }
  console.log("packaged Draw Topic runtime and TUTTI_CLI check passed");
} finally {
  child.kill();
  if (child.exitCode === null) {
    await new Promise((resolve) => child.once("close", resolve));
  }
  rmSync(runtimeRoot, { recursive: true, force: true });
}

function createCliFixture(dir) {
  if (process.platform !== "win32") {
    const command = path.join(dir, "tutti cli");
    writeFileSync(
      command,
      `#!${process.execPath}\nconst fs = require("node:fs");\nfs.writeFileSync(process.env.TUTTI_TEST_ARGS_PATH, process.argv.slice(2).join("\\n"));\nprocess.stdout.write(process.env.TUTTI_TEST_PAYLOAD || "{}");\n`,
    );
    chmodSync(command, 0o755);
    return command;
  }

  const sourcePath = path.join(dir, "fixture.cs");
  const scriptPath = path.join(dir, "compile.ps1");
  const command = path.join(dir, "tutti.exe");
  writeFileSync(
    sourcePath,
    'using System; using System.IO; public class Program { public static void Main(string[] args) { File.WriteAllText(Environment.GetEnvironmentVariable("TUTTI_TEST_ARGS_PATH"), String.Join("\\n", args)); Console.Write(Environment.GetEnvironmentVariable("TUTTI_TEST_PAYLOAD") ?? "{}"); } }',
  );
  writeFileSync(
    scriptPath,
    'param([string]$Source, [string]$Output)\nAdd-Type -TypeDefinition (Get-Content -Raw -LiteralPath $Source) -Language CSharp -OutputAssembly $Output -OutputType ConsoleApplication\n',
  );
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", scriptPath, sourcePath, command]);
  return command;
}

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForResponse(url, processHandle) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (processHandle.exitCode !== null) {
      throw new Error(`packaged server exited with code ${processHandle.exitCode}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`packaged server did not respond: ${url}`);
}
