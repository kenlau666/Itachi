import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { CommandVmProvider } from "../src/runners/vm.ts";
import { SandboxRunner } from "../src/runners/sandbox.ts";
import type { CloneRunner } from "../src/core/runner-types.ts";
import type { CloneSpec } from "../src/core/clone.ts";

const spec: CloneSpec = {
  key: "job/exec/0",
  role: "exec",
  model: "haiku",
  prompt: "do it",
  addDirs: ["/host/work"],
};

test("CommandVmProvider.wrap substitutes {name} and appends the clone command", () => {
  const provider = new CommandVmProvider({
    launcher: ["flyctl", "machine", "run", "--rm", "--name", "{name}", "img"],
  });
  const [cmd, args] = provider.wrap("claude", ["-p", "go"], { name: "itachi-x-0", spec });
  assert.equal(cmd, "flyctl");
  assert.deepEqual(args, ["machine", "run", "--rm", "--name", "itachi-x-0", "img", "claude", "-p", "go"]);
});

test("CommandVmProvider.teardown shells out with the substituted name", () => {
  const calls: { cmd: string; args: string[] }[] = [];
  const provider = new CommandVmProvider(
    { launcher: ["vm", "run"], teardown: ["vm", "stop", "{name}"] },
    (cmd, args) => calls.push({ cmd, args }),
  );
  provider.teardown("itachi-x-0");
  assert.deepEqual(calls, [{ cmd: "vm", args: ["stop", "itachi-x-0"] }]);
});

test("CommandVmProvider.teardown is a no-op when no teardown command is set", () => {
  const calls: unknown[] = [];
  const provider = new CommandVmProvider({ launcher: ["vm", "run"] }, () => calls.push(1));
  provider.teardown("itachi-x-0");
  assert.equal(calls.length, 0);
});

test("CommandVmProvider rejects an empty launcher", () => {
  assert.throws(() => new CommandVmProvider({ launcher: [] }), /non-empty launcher/);
});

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
      child.stdout.emit("data", Buffer.from(JSON.stringify({ subtype: "success", is_error: false, result: { ok: 1 } })));
      child.emit("close", 0);
    });
    return child;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

test("SandboxRunner(vm) launches via the provider and drops host addDirs", async () => {
  const captured: { cmd?: string; args?: string[] } = {};
  const provider = new CommandVmProvider({ launcher: ["myvm", "exec", "--name", "{name}"] });
  const runner = new SandboxRunner({
    inner: { run: async () => { throw new Error("inner must not run for vm"); } } as CloneRunner,
    defaultLevel: "vm",
    vm: provider,
    runnerOptions: { spawnImpl: fakeSpawn(captured) },
  });

  const res = await runner.run(spec, 0);
  assert.equal(res.status, "ok");
  assert.equal(captured.cmd, "myvm");
  // provider launcher prefix, with substituted name, then the clone command
  assert.deepEqual(captured.args?.slice(0, 4), ["exec", "--name", "itachi-job_exec_0-0", "claude"]);
  // host addDirs must NOT be forwarded to a remote sandbox
  assert.equal(captured.args?.includes("/host/work"), false);
  assert.equal(captured.args?.includes("--add-dir"), false);
});
