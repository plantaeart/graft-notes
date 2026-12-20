# graft-notes

What this repo does: Notes: a sidebar module and agent skills to take, group, tag, search and visualise notes, kept in AFE's database with a Markdown copy in the Graft's private folder, or as files in a folder the user grants.

This folder is a **Graft**: its agent part (skills, tools, `justfile` recipes) is what a chat loads; its UI part is the `afe.yaml` that Agent-For-Everyone (AFE) shows to users.

- Start with `just context`: repo snapshot (environment, skills, recipes).
- Use `just` recipes (`just` lists them) instead of running scripts by hand when a recipe exists.
- When you ask the user to choose between options, use the question tool: one call per round, recommended option first. Never invent data, credentials or file contents the user has to provide.
- Third-party skills (skills.sh) are managed with `just skills-add`, `just skills-update` and `just skills-install`; never edit them by hand.

## UI part

- `afe.yaml`: the Graft settings: `title`, `logo`, `icon`, `version`, `description`, `builtins` (AFE's own modules on/off) and `modules` (this Graft's own modules). Optionally `approval`, `assisted` and prompt `cards` (AFE-level settings of the deployment) and `include`: Grafts this Graft makes available to its users (a chat loads them on demand); people can also add their own on the Grafts page.
- `ui/components/<name>.svelte`: Svelte 5 components of the modules; `ui/locales/<locale>.json`: their texts (`en.json`, `fr.json`).
- Build or change modules with the `afe-modules` skill; run `afe check` in this folder after every edit, until it prints PASS.
- Start AFE on this Graft with `afe --default-graft .`, or install it into your AFE with `afe add .` (an add-on keeps only its modules).

## Method (spec-driven)

This Graft is a standalone project. Behavior is specified first in `specs/` (skill `afe-spec`), the user accepts a spec, then tests (skill `afe-testing`), then code; verify with `afe-verify`. A spec is `status: draft` until the user accepts it; never write tests or code for a draft; every test code of an `implemented` spec is carried by exactly one test title.

## Verify

Run `just install` once (frozen `bun.lock`, scripts off), then:

- `just verify`: the whole gate, in order: `afe check` (`just afe-check`), the spec check (`just spec-check`: front matter, acceptance coverage, every test code of an `implemented` spec carried by exactly one test title), `tsc --noEmit` (`just typecheck`), unit (`just unit`), component (`just cmp`), end-to-end (`just e2e`).
- `just test`: the fast loop, unit + component tests.
- Everything runs offline. The e2e tests start a real AFE from a checkout (`AFE_DIR`, default `../../agent-for-everyone`, built there) with AFE's scripted fake agent, install this Graft as an add-on and grant it a temporary folder.

## Code

- `core/`: the note model and all rules, no AFE or DOM import, erasable TypeScript so `node --test` runs it. `Places` (the one store) sits on two small ports (`Data`, `Files`) that `afe.data` and a folder (`own` or a grant) fit; `FolderNotes` reads and writes one folder.
- `ui/components/`: the Notes page (`notes-page`) and the New note Quick tool (`notes-new`), built only from AFE's `$afe` components; every text is in `ui/locales/en.json` and `fr.json`.
- `.agents/skills/notes-*`: the agent's skills; they follow the same rules as `core/`.
