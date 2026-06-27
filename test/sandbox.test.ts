import test from "node:test";
import assert from "node:assert/strict";
import { SandboxRunner, type ExecFn } from "../src/runners/sandbox.ts";
import type { CloneRunner, RunContext } from "../src/core/runner-types.ts";
import type { CloneSpec } from "../src/core/clone.ts";
import type { CloneResult } from "../src/core/result.ts";

function okResult(spec: CloneSpec): CloneResult {
  return {
    key: spec.key,
    role: spec.role,
    status: "ok",
    payload: { addDirs: spec.addDirs },
    error: null,
    meta: { model: spec.model, costUsd: 0, durationMs: 1, numTurns: 1, sessionId: null, attempts: 1 },
  };
}

/** Records the spec it was handed so tests can assert scoping. */
class RecordingInner implements CloneRunner {
  lastSpec: CloneSpec | null = null;
  lastCtx: RunContext | undefined;
  async run(spec: CloneSpec, _i: number, ctx?: RunContext): Promise<CloneResult> {
    this.lastSpec = spec;
    this.lastCtx = ctx;
    return okResult(spec);
  }
}

const baseSpec = (over: Partial<CloneSpec> = {}): CloneSpec => ({
  key: "job/exec/0",
  role: "exec",
  model: "haiku",
  prompt: "p",
  addDirs: ["/original"],
  ...over,
});

test("inherit: passthrough to inner with the original spec, no git calls", async () => {
  const inner = new RecordingInner();
  let execCalls = 0;
  const exec: ExecFn = async () => {
    execCalls++;
    return { code: 0, stdout: "", stderr: "" };
  };
  const runner = new SandboxRunner({ inner, defaultLevel: "inherit", exec });
  await runner.run(baseSpec(), 0);
  assert.equal(execCalls, 0);
  assert.deepEqual(inner.lastSpec?.addDirs, ["/original"]);
});

test("worktree: provisions, scopes addDirs to the worktree, then disposes", async () => {
  const inner = new RecordingInner();
  const calls: string[][] = [];
  const exec: ExecFn = async (cmd, args) => {
    calls.push([cmd, ...args]);
    return { code: 0, stdout: "", stderr: "" };
  };
  const runner = new SandboxRunner({
    inner,
    defaultLevel: "worktree",
    repoRoot: "/repo",
    exec,
  });
  const res = await runner.run(baseSpec({ isolation: "worktree" }), 0);

  const expectedPath = "/repo/.itachi-worktrees/job_exec_0-0";
  // addDirs was rewritten to the worktree only — clone can't touch /original.
  assert.deepEqual(inner.lastSpec?.addDirs, [expectedPath]);
  assert.deepEqual(res.payload, { addDirs: [expectedPath] });
  // cwd (the real isolation boundary) was set to the worktree.
  assert.equal(inner.lastCtx?.cwd, expectedPath);

  // worktree add happens, and dispose removes it last.
  const addCall = calls.find((c) => c.includes("add"));
  assert.deepEqual(addCall, ["git", "-C", "/repo", "worktree", "add", "--detach", expectedPath, "HEAD"]);
  assert.deepEqual(calls.at(-1), ["git", "-C", "/repo", "worktree", "remove", "--force", expectedPath]);
});

test("worktree: disposes even when the inner runner throws", async () => {
  const calls: string[][] = [];
  const exec: ExecFn = async (cmd, args) => {
    calls.push([cmd, ...args]);
    return { code: 0, stdout: "", stderr: "" };
  };
  const throwingInner: CloneRunner = {
    run: async () => {
      throw new Error("inner boom");
    },
  };
  const runner = new SandboxRunner({ inner: throwingInner, defaultLevel: "worktree", repoRoot: "/repo", exec });
  await assert.rejects(runner.run(baseSpec({ isolation: "worktree" }), 0), /inner boom/);
  assert.equal(calls.at(-1)?.includes("remove"), true, "worktree must be removed on failure");
});

test("worktree: provisioning failure returns a failed envelope, not a throw", async () => {
  const inner = new RecordingInner();
  const exec: ExecFn = async () => ({ code: 1, stdout: "", stderr: "fatal: not a git repo" });
  const runner = new SandboxRunner({ inner, defaultLevel: "worktree", repoRoot: "/repo", exec });
  const res = await runner.run(baseSpec({ isolation: "worktree" }), 0);
  assert.equal(res.status, "failed");
  assert.match(res.error ?? "", /provisioning failed/);
  assert.equal(inner.lastSpec, null, "inner must not run when provisioning fails");
});

test("vm without a provider -> failed envelope (fail closed)", async () => {
  const inner = new RecordingInner();
  const runner = new SandboxRunner({ inner, defaultLevel: "vm" });
  const res = await runner.run(baseSpec({ isolation: "vm" }), 0);
  assert.equal(res.status, "failed");
  assert.match(res.error ?? "", /requires a VmProvider/);
});
