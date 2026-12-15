---
code: S-NOTES-002
title: Notes can be stored in the user database or as local Markdown files
type: NOTES
status: implemented
summary: One storage interface supports AFE's per-Graft JSON data and a user-granted Markdown folder, with lossless movement between them.
risk: high
refs:
  - afe.yaml
related:
  - S-NOTES-001
  - S-NOTES-003
tests:
  - T-NOTES-UNIT-005
  - T-NOTES-UNIT-006
  - T-NOTES-UNIT-007
  - T-NOTES-UNIT-008
  - T-NOTES-UNIT-010
  - T-NOTES-CMP-003
  - T-NOTES-E2E-002
---

## Intent

The user chooses where Notes keeps its data. The user database works on a hosted AFE. Local Markdown files are the Obsidian-style option for the user's own computer. The Graft may use only a folder the user granted to Notes.

## Rules

- R1 The selected store shall be `database` by default; selecting `files` shall be offered only when `afe.files.roots()` returns at least one read-write root (AFE's private folder of the Graft, `own`, always is one; a folder the user granted under Folders… is another).
- R2 The database store shall keep notes in collection `notes`, groups in `groups` and tags in `tags`, through `afe.data`; no other Graft's collections are named or read.
- R3 The files store shall keep one UTF-8 Markdown file per note, named `<slug>-<id>.md`; YAML frontmatter contains `id`, `title`, `group`, `tags`, `createdAt` and `updatedAt`, and the Markdown body follows it.
- R4 A group shall be represented in file mode by the frontmatter group name; the user may move a file inside the granted tree without changing the note id, and the store shall find it on the next list.
- R5 Switching store shall open a preview with counts, then copy every note, group and tag to the destination and make the destination active only after every write succeeds; a failure shall leave the old store active and empty the files created by the failed move, which then count as no note (a folder grant cannot delete a file).
- R6 The agent shall read or write the active store through the interface the module uses: `graft_data_*` in database mode; in files mode the skill asks the user for the folder and works there with the agent's own file tools. No agent skill chooses an inactive store.
- R7 A corrupt local note (invalid frontmatter, missing id or duplicate id) shall be listed as a recoverable problem and shall not stop valid notes from loading or overwrite the corrupt file.

## Invariants

- I1 A store move never silently loses a note, group or tag, and never writes outside the one folder grant selected by the user.
- I2 The module never puts credentials or a server folder path in a note or in Graft data.

## Acceptance

- A1 (R3, R4, R7) Given a note with Markdown punctuation, Unicode, a group and three tags, Then serialise/parse is equal; Given a valid file moved to a subfolder, it is still found; Given invalid frontmatter or a duplicate id, the valid notes still load and the bad file is reported once. [T-NOTES-UNIT-005]
- A2 (R3) Given hostile titles and ids, Then file names contain only a safe slug plus the id and never `..` or a path separator. [T-NOTES-UNIT-006]
- A3 (R5, I1) Given 10 notes and a failure on write 7, When stores are switched, Then the old store stays active, writes 1-6 are rolled back, and all 10 source notes still exist. [T-NOTES-UNIT-007]
- A4 (R2, R6) Given the active database store, When the module and the agent each create a note, Then each is visible to the other through the same collections. [T-NOTES-UNIT-008]
- A7 (R1) Given the roots `own`, a read-only one and a granted vault, Then the writable folders are the vault then `own`, so the vault is the default folder. [T-NOTES-UNIT-010]
- A5 (R1, R5) Given no read-write root, Then the files option is hidden; Given one, a move preview shows counts and keeps the old selection while the user has not confirmed. [T-NOTES-CMP-003]
- A6 (R1, R5, R6, R7) On AFE, When the user writes a note in database mode, moves to files, reloads, edits it in files mode and asks the agent to list it, Then the note is complete and the agent sees the active store. [T-NOTES-E2E-002]

## Decisions

- D1 Group names live in each file's frontmatter, not in the directory layout. Why: one file per note is portable; moving a file never changes its group.
- D2 The old store stays untouched after a successful move. Why: storage migration is reversible and a user may still inspect the old source; the next versions can offer deletion explicitly.
- D3 The database is the default. Why: it works on a hosted server and requires no local folder grant.

## Out of scope

- Encrypted notes; attachments; two-way sync between both stores; automatic conversion of arbitrary existing Markdown folders.
