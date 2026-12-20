---
code: S-NOTES-003
title: The agent manages and visualizes notes through the same rules as the module
type: NOTES
status: implemented
summary: Notes skills support CRUD, proposed organization and visual summaries, and Draft agent changes only after user approval.
risk: high
refs:
  - afe.yaml
related:
  - S-NOTES-001
  - S-NOTES-002
tests:
  - T-NOTES-UNIT-009
  - T-NOTES-CMP-004
  - T-NOTES-UNIT-017
  - T-NOTES-E2E-003
---

## Intent

The user can ask the agent to capture, find, organize and visualize notes. The agent reads the same database and uses the same note model as the module, and asks where a note goes when the user has more than one place. A destructive or broad organization suggestion remains a proposal until the user approves it.

## Rules

- R1 The `notes-manage` skill shall list, read, create, update and delete through the database (`graft_data_*`) for the private place, a delete setting `trashedAt` (never removing a row); when the user has granted a folder it shall ask, with the question tool, which place a new note goes to; for a granted place it shall work in that folder with its own file tools only when the user has picked the folder in the chat (`#`), and say so when not; it shall never guess a folder path.
- R2 The `notes-organize` skill shall propose groups and tags as Draft agent changes: it shall use a JSON Schema for each note change and the module shall apply changes only after the user approves the selected rows.
- R3 The `notes-visualize` skill shall emit a valid AFE table or chart block only: counts by group/tag or recently updated notes; it shall not return note bodies in a chart or table unless the user asks for them.
- R4 The Notes page shall have one Draft agent button for the targets `note`, `group` and `tag`; a rejected proposal, a closed dialog and a removed unchecked row shall not write anything.
- R5 A **New note** Quick tool shall open a small note form and save in the selected place with the same validation as the sidebar module.
- R6 The Draft agent's description of the Notes, Note groups and Note tags kinds shall name the groups and tags that exist (at most 100 of each, the most used first) and say to reuse them before making a new one; a note proposal that names an existing group or tag in another case or with spaces uses that one.

## Invariants

- I1 A prompt-injected or unconfirmed organization proposal cannot change or delete a note.

## Acceptance

- A1 (R1, R3) Given notes in the database, When `notes-manage` trashes one and `notes-visualize` requests group counts, Then the row is kept with `trashedAt`, the counts leave the trashed note out and the block holds no bodies not asked for. [T-NOTES-UNIT-009]
- A2 (R2, R4, R5, I1) Given proposed creates, updates and deletes, Then no store call is made until Approve; removals start unchecked; Approve applies only ticked rows (a removal goes to the trash); the Quick tool saves through the same form validator. [T-NOTES-CMP-004]
- A3 (R1, R2, R3, R4, I1) On AFE, When the user asks the agent to add a note, organize tags and show counts, Then the note appears in the module, the organization proposal needs approval, and the visual block matches the saved counts. [T-NOTES-E2E-003]
- A4 (R6) Given groups `Work` and tags `idea`, `work`, When the Draft targets are built, Then each description names them and says to reuse them; Given a proposal naming `WORK` and `Idea `, Then the existing group and tag are used and none is made. [T-NOTES-UNIT-017]

## Decisions

- D1 Organization uses Draft agent rather than a silent agent write. Why: one request can change many notes, and the user must see and select every destructive change.
- D2 `notes-visualize` uses AFE's official table/chart blocks. Why: Notes does not need a second chart renderer.

## Out of scope

- An autonomous “organize every night” job; semantic search; summarising sensitive note contents without the user asking.
