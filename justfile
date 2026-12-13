# List recipes
default:
    @just --list --unsorted

# Repo context for agents: environment, skills, recipes
context:
    bash .agents/skills/afe-get-context/scripts/context.sh

# Check the tools this repo needs (and whether the optional Nix shell is loaded)
setup:
    #!/bin/sh
    if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then ok=$(printf '\033[32m'); bad=$(printf '\033[31m'); off=$(printf '\033[0m'); else ok=; bad=; off=; fi
    for t in git just node npx; do
        if command -v "$t" >/dev/null; then echo "${ok}ok${off}      $t"; else echo "${bad}MISSING${off} $t"; fi
    done
    if [ -n "${IN_NIX_SHELL:-}${DIRENV_DIR:-}" ]; then echo "nix shell: loaded"; else echo "nix shell: not loaded (optional: direnv allow)"; fi

# Add skills from skills.sh, e.g. `just skills-add mattpocock/skills grill-me`
[positional-arguments]
skills-add source +names:
    sh .agents/scripts/skills.sh add "$@"

# Update the third-party skills
skills-update:
    sh .agents/scripts/skills.sh update

# Restore the third-party skills recorded in skills-lock.json
skills-install:
    sh .agents/scripts/skills.sh install

# The AFE checkout the e2e tests start (built there with `bun run build`); the component tests render its Base components.
export AFE_DIR := env('AFE_DIR', '../../agent-for-everyone')

# Install the test tools (frozen lockfile, install scripts off)
install:
    bun install --frozen-lockfile --ignore-scripts

# Validate afe.yaml and compile the components
afe-check:
    afe check

# Specs: frontmatter, acceptance coverage, test codes
spec-check:
    node scripts/spec-check.ts

# TypeScript over the core, scripts and tests
typecheck:
    bunx tsc --noEmit

# Unit tests of core/ (node, no dependency)
unit:
    node --test core/*.test.ts

# Component tests (vitest + jsdom)
cmp:
    bunx vitest --run

# End-to-end tests on a real AFE (needs AFE_DIR built); offline
e2e:
    #!/bin/sh
    [ -f "$AFE_DIR/build/index.js" ] || { echo "AFE is not built in $AFE_DIR: run 'bun run build' there (or set AFE_DIR)"; exit 1; }
    bunx playwright test

# Fast loop: unit + component tests
test: unit cmp

# The whole gate: afe check, specs, typecheck, unit, component, e2e
verify: afe-check spec-check typecheck unit cmp e2e
