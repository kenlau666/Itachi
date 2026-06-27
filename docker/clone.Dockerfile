# Reference image for container-isolated clones (Phase 4).
# Build:  docker build -f docker/clone.Dockerfile -t itachi-clone:latest .
#
# The image only needs Node + the `claude` CLI on PATH. Auth is NOT baked in —
# it is mounted read-only at runtime (see docker/README.md), so this image holds
# no secrets and is safe to rebuild/share.

FROM node:22-slim

# Verify the package name against the current Claude Code distribution before
# relying on this in production; the native installer is an alternative.
RUN npm install -g @anthropic-ai/claude-code

# A non-root user limits blast radius inside the container.
RUN useradd --create-home --uid 10001 clone
USER clone

WORKDIR /work

# No ENTRYPOINT: the SandboxRunner passes `claude -p …` as the container command.
