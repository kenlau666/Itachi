import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { buildContainerArgs } from "../src/runners/container.ts";
import { SandboxRunner } from "../src/runners/sandbox.ts";
import type { CloneRunner } from "../src/core/runner-types.ts";
import type { CloneSpec } from "../src/core/clone.ts";

const cli = "claude";
const claudeArgs = ["-p", "do it", "--model", "haiku"];

test("buildContainerArgs: minimal config (no network, default pids cap)", () => {
  const { cmd, args } = buildContainerArgs({}, null, cli, claudeArgs);
  assert.equal(cmd, "docker");
  assert.deepEqual(args.slice(0, 2), ["run", "--rm"]);
  assert.equal(args.includes("--network"), false, "no --network by default");
  const pidsIdx = args.indexOf("--pids-limit");
  assert.equal(args[pidsIdx + 1], "256");
  // image immediately precedes the wrapped clone command
  const imgIdx = args.indexOf("itachi-clone:latest");
  assert.deepEqual(args.slice(imgIdx), ["itachi-clone:latest", "claude", "-p", "do it", "--model", "haiku"]);
});

test("buildContainerArgs: network, resources, mount, auth, env, podman", () => {
  const { cmd, args } = buildContainerArgs(
    {
      runtime: "podman",
      image: "my/clone:1",
      network: "itachi-egress",
      memory: "512m",
      cpus: "1",
      pidsLimit: 64,
      authMount: "/home/u/.claude",
      passEnv: ["ANTHROPIC_API_KEY", "FOO"],
      extraArgs: ["--read-only"],
    },
    { hostPath: "/host/work", containerPath: "/work" },
    cli,
    claudeArgs,
  );
  assert.equal(cmd, "podman");

  const net = args.indexOf("--network");
  assert.equal(args[net + 1], "itachi-egress");
  assert.equal(args[args.indexOf("--memory") + 1], "512m");
  assert.equal(args[args.indexOf("--cpus") + 1], "1");
  assert.equal(args[args.indexOf("--pids-limit") + 1], "64");

  // work mount + workdir
  const v = args.indexOf("-v");
  assert.equal(args[v + 1], "/host/work:/work");
  assert.equal(args[args.indexOf("-w") + 1], "/work");
  // auth mounted read-only
  assert.ok(args.includes("/home/u/.claude:/root/.claude:ro"));
  // env passed by name (value not embedded)
  const eIdxs = args.reduce<number[]>((a, x, i) => (x === "-e" ? [...a, i] : a), []);
  assert.deepEqual(eIdxs.map((i) => args[i + 1]), ["ANTHROPIC_API_KEY", "FOO"]);
  // extra args before the image
  assert.ok(args.indexOf("--read-only") < args.indexOf("my/clone:1"));
});

test("buildContainerArgs: read-only mount appends :ro", () => {
  const { args } = buildContainerArgs({}, { hostPath: "/h", containerPath: "/work", readOnly: true }, cli, claudeArgs);
  assert.ok(args.includes("/h:/work:ro"));
});

// --- Integration: SandboxRunner container path via a fake spawn (no docker) ---

function fakeSpawn(captured: { cmd?: string; args?: string[] }) {
  return ((cmd: string, args: string[]) => {
    captured.cmd = cmd;
    captured.args = args;
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
      kill: () => void;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    queueMicrotask(() => {
      child.stdout.emit(
        "data",
        Buffer.from(JSON.stringify({ subtype: "success", is_error: false, result: { done: true } })),
      );
      child.emit("close", 0);
    });
    return child;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

const spec: CloneSpec = {
  key: "job/exec/0",
  role: "exec",
  model: "haiku",
  prompt: "summarize",
  tools: ["Read"],
  addDirs: ["/host/work"],
};

test("SandboxRunner(container) spawns the runtime, not claude, and scopes the clone to /work", async () => {
  const captured: { cmd?: string; args?: string[] } = {};
  const runner = new SandboxRunner({
    inner: { run: async () => { throw new Error("inner must not be used for container"); } } as CloneRunner,
    defaultLevel: "container",
    container: { image: "img:1", authMount: "/h/.claude" },
    runnerOptions: { spawnImpl: fakeSpawn(captured) },
  });

  const res = await runner.run(spec, 0);
  assert.equal(res.status, "ok");
  assert.deepEqual(res.payload, { done: true });

  // It launched docker, not claude directly.
  assert.equal(captured.cmd, "docker");
  assert.ok(captured.args?.includes("img:1"));
  // Host work dir mounted to /work.
  assert.ok(captured.args?.includes("/host/work:/work"));
  // The clone's --add-dir was rewritten to the in-container path, not the host path.
  const addDirIdx = captured.args!.indexOf("--add-dir");
  assert.equal(captured.args![addDirIdx + 1], "/work");
});
