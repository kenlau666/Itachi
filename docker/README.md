# Container Isolation (Phase 4)

The `container` isolation level runs each clone inside `docker`/`podman` with its
own filesystem, **no host secrets in its env**, resource caps, and a
controllable network. This is the real security boundary (worktree is only
reversibility). Design rationale: [../docs/safety.md](../docs/safety.md).

## 1. Build the image

```bash
docker build -f docker/clone.Dockerfile -t itachi-clone:latest .
```

## 2. Give the clone model auth (the one credential it legitimately needs)

A clone must reach the model to think at all — so the model credential is
allowed; *task* credentials (GitHub, AWS, deploy keys) are what the broker
withholds. Two ways:

- **Mount your CLI auth** read-only: set `authMount` to your Claude config dir
  (e.g. `~/.claude`). It lands at `/root/.claude:ro` in the container.
- **Pass a token** via env: `passEnv: ["ANTHROPIC_API_KEY"]` (or a long-lived
  token from `claude setup-token`). Only the named vars cross the boundary.

## 3. Control egress (the anti-exfiltration control)

A clone needs to reach the Anthropic API but nothing else. Docker can't express
"allow only api.anthropic.com" with a flag — you need a network whose egress is
restricted to that endpoint:

1. Create a user-defined network fronted by an egress proxy/firewall (e.g. a
   tinyproxy/squid allowlisting the model host, or your cloud's egress rules).
2. Pass its name as `network: "itachi-egress"`.

Trade-offs you must pick explicitly:

| `network` value | Egress | Use when |
|-----------------|--------|----------|
| *(omitted)* | open (runtime default) | dev only — FS/secret/process isolation still applies |
| `"itachi-egress"` (your proxy net) | allow-listed | **recommended** — clone reaches only the model |
| `"none"` | fully blocked | sealed compute that does NOT call the model |

## 4. Wire it into a job

```ts
await runJob({
  goal, pattern, merge,
  isolation: "container",
  container: {
    image: "itachi-clone:latest",
    network: "itachi-egress",          // your egress-restricted network
    authMount: `${process.env.HOME}/.claude`,
    memory: "512m", cpus: "1", pidsLimit: 256,
    workMount: { hostPath: "/abs/work", containerPath: "/work" },
  },
  safety: { /* policy, approval, broker, audit — see docs/safety.md */ },
});
```

## Local → cloud

The same container backend runs on local Docker and on a cloud orchestrator
(ECS/k8s/Fly/etc.) — only the network/secret wiring changes. That portability is
why container is the cloud on-ramp; the `vm` tier (Phase 5) is the cloud-native
add-on.
