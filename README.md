# graft-notes

Notes for [Agent-For-Everyone](https://github.com/plantaeart/agent-for-everyone) (AFE): take, group, tag and search notes in a sidebar page, from the home screen, or by asking the agent. It is a **Graft**: a repository you add to AFE.

## What it does

- **Notes page** (two titled columns, the notes listed as foldable rows per group) and a **New note** Quick tool: Markdown notes with groups, tags, search, sort, duplicate, and a **trash**. A group is made from Manage groups, the New group button, or the "+ New group" line of a note's group field; saved tags are picked from a list and new ones typed (a delete is undone with Restore; removing for good asks first).
- **Places**: a note lives in the **private place** (AFE's own folder for this Graft, nothing to set up) or in a **folder you grant** (Grafts page, this Graft's menu, Folders…, read and write). A switcher appears once you grant one. Copy or move a note from one place to another.
- **Your notes are always plain files**: every private note also has a Markdown copy (`notes/`, and `trash/` for the trashed ones) you can fetch from the Graft's menu, Files…. In a granted folder the Markdown files *are* the notes: edit them in any other tool and the page follows.
- **Agent skills**: `notes-manage` (capture, find, edit, trash, restore), `notes-organize` (propose groups and tags through the Draft agent, nothing is written until you approve) and `notes-visualize` (counts and recent notes as a table or chart).

## Install

In AFE, open the Grafts page, Add Graft, and paste this repository's address, or run `afe add https://github.com/plantaeart/graft-notes.git`. Requires the AFE version in `afe.yaml` or newer.

## Where things are

- `afe.yaml`: the Graft's settings and its module; `ui/components/`: the page and the Quick tool; `ui/locales/`: English and French texts.
- `core/`: the note model and every rule, with no AFE or browser import. `.agents/skills/notes-*`: the agent's skills.
- `specs/`: what Notes promises, one spec per capability; `tests/` and `core/*.test.ts` prove it.

## Develop

`just install` once, then `just verify` (afe check, spec check, typecheck, unit, component and end-to-end tests). The end-to-end tests start a real AFE from a checkout (`AFE_DIR`, default `../../agent-for-everyone`, built there). See `AGENTS.md`.
