---
code: S-NOTES-001
title: Notes can be created, edited, grouped, tagged, searched and deleted
type: NOTES
status: implemented
summary: A store-agnostic note model and sidebar module provide the complete note-taking workflow in AFE.
risk: high
refs:
  - afe.yaml
  - ui/locales/en.json
  - ui/locales/fr.json
related:
  - S-NOTES-002
  - S-NOTES-003
tests:
  - T-NOTES-UNIT-001
  - T-NOTES-UNIT-002
  - T-NOTES-UNIT-003
  - T-NOTES-UNIT-004
  - T-NOTES-CMP-001
  - T-NOTES-CMP-002
  - T-NOTES-E2E-001
---

## Intent

Notes is a standalone Graft: it owns note-taking, and does not depend on another Graft. The module and the agent use one note model, so a note created in either place is shown and edited the same way.

## Rules

- R1 A note shall have a stable id, a title, a Markdown body, `createdAt`, `updatedAt`, at most one group id and any number of unique tags.
- R2 The Notes sidebar shall list notes by updated time, newest first, and provide Create, Open, Save, Duplicate and Delete; a delete asks for confirmation and the list shall not change before it is confirmed.
- R3 When a note is saved, a blank title shall become the first non-empty line of the body, shortened to 80 characters, or `Untitled note` when the body is blank.
- R4 A group can be created, renamed or deleted; deleting a group with notes shall require one of “move to Ungrouped” or “delete notes”, and the chosen action applies to every note of that group.
- R5 A tag can be added, removed, renamed or merged into another tag; merge shall replace the source tag on every note without duplicates.
- R6 Search shall match title, body, group name and tags case-insensitively; the module shall filter by group or tag and sort by title, created time or updated time.
- R7 A note opened in the editor shall keep unsaved text when the user changes filters, changes the selected store, or receives a background list refresh; navigation away shall ask before losing it.

## Invariants

- I1 A note operation shall never create two notes with the same id in one store, duplicate a tag on one note, or leave a note referring to a deleted group.

## Acceptance

- A1 (R1, R3) Given a blank title and a multiline body, When the note is saved, Then its id and timestamps exist, and the title is the first non-empty line cut at 80 characters. [T-NOTES-UNIT-001]
- A2 (R4, I1) Given a group with three notes, When it is deleted with “move to Ungrouped”, Then all three have no group; Given “delete notes”, Then all three are gone; Given deletion cancelled, Then nothing changes. [T-NOTES-UNIT-002]
- A3 (R5, I1) Given tag `work` on two notes and `Work` on one, When `work` is merged into `work-notes`, Then all three have exactly one `work-notes` tag. [T-NOTES-UNIT-003]
- A4 (R6) Given notes in different groups and with different tags, When searching and sorting, Then matching is case-insensitive and the selected order is observable in the result ids. [T-NOTES-UNIT-004]
- A5 (R2, R3, R7) When the user creates, edits, duplicates and deletes a note in the module, Then the list reflects each confirmed action; Given unsaved text, changing a filter or store shall keep it, and navigation away shall ask first. [T-NOTES-CMP-001]
- A6 (R4, R5) When the user manages a group and merges a tag through the module, Then the list and note editor show the new values. [T-NOTES-CMP-002]
- A7 (R2, R6) On the shared AFE test server, When the user creates a tagged note, reloads, searches for it and deletes it, Then the same note appears, filters and is removed only after confirmation. [T-NOTES-E2E-001]

## Decisions

- D1 One `Note` value is parsed before either store sees it. Why: the module and agent must not get different rules for groups, tags and timestamps.
- D2 `groupId: null` means Ungrouped. Why: no special group row is needed, and deleting a group can preserve notes by clearing one field.

## Out of scope

- Rich-text WYSIWYG editing; shared notes between users; simultaneous editing of one note; file attachments inside notes.
