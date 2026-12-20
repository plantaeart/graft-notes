---
code: S-NOTES-002
title: Notes live in places: the private folder and folders the user grants
type: NOTES
status: implemented
summary: The database holds every note; Private keeps Markdown copies and a trash, a granted folder is read as files; notes copy and move.
risk: high
refs:
  - afe.yaml
related:
  - S-NOTES-001
  - S-NOTES-003
tests:
  - T-NOTES-UNIT-005
  - T-NOTES-UNIT-006
  - T-NOTES-UNIT-008
  - T-NOTES-UNIT-010
  - T-NOTES-UNIT-011
  - T-NOTES-UNIT-012
  - T-NOTES-UNIT-013
  - T-NOTES-UNIT-014
  - T-NOTES-CMP-003
  - T-NOTES-CMP-005
  - T-NOTES-CMP-006
  - T-NOTES-E2E-002
  - T-NOTES-E2E-004
---

## Intent

Notes are kept where the user can reach them from every device, and also as plain Markdown files the user can read and take away. A **place** is where a note belongs: the **private place** (AFE's private folder of this Graft, always there) or a folder the user granted to Notes with read and write. The database is what the page and the agent read; the files are a copy in the private place and the truth in a granted folder.

## Rules

- R1 The places shall be the private place (root `own`, always first and the default) and one place per read-write root of `afe.files.roots()` other than `own` and `chat`. The page shall have a place switcher listing them; the selected place is a row of the Graft's data (a root id, never a path).
- R2 The database (`afe.data`) shall hold the notes of every place: collection `notes` with, for each note, its `place` (a root id) and `trashedAt` (an ISO time or null), plus the shared `groups` and `tags`. The page and the agent shall list a place from the database; no other Graft's collections are named or read.
- R3 In the private place, each save, trash, restore and permanent delete shall also be mirrored into the private folder: one UTF-8 file `<slug>-<id>.md` (YAML front matter `id`, `title`, `group`, `tags`, `createdAt`, `updatedAt`, then the body) per note, in `notes/` for a note and in `trash/` for a trashed note. The mirror is never read back. A failed mirror write shall not fail the save: it shall show a warning and leave the note marked as not mirrored.
- R4 When the page opens, and on **Rebuild copies**, the private place shall be caught up: every note written since its last mirror (for instance by the agent) or marked not mirrored shall be written again, and **Rebuild copies** shall write every note and trashed note again.
- R5 A granted place shall be read as files: when it opens and on refresh, every Markdown file found (to a depth of 4) shall be parsed and the database rows of that place shall be made to match, rows of files that are gone included. A write in that place shall go to the file first, then the database. A file with invalid front matter, no id or an id used twice shall be listed as a problem, left untouched, and not stop the others from loading.
- R6 When a granted folder cannot be read (the computer is offline, the grant is gone), the place shall show the database copy read-only with a notice naming the cause, and every write in it shall be disabled.
- R7 **Delete** shall move a note to the trash of its place: `trashedAt` is set and its file moves to `trash/` (a granted place: `.trash/` in the folder). **Restore** shall undo it. **Delete permanently** (one note, a selection, or **Empty trash**) shall remove the database row and the file after a confirmation. Nothing shall ever be removed because of age.
- R8 **Copy to** and **Move to** another place shall write the note in the destination (a copy with a new id; a move keeping its id), and a move shall remove it from the source only after the destination wrote. A failure shall leave the note in the source.
- R9 The files of a note shall be named from its title (ASCII letters, digits and `-`) and its id, never contain `..` or a path separator, and a note moved by the user into a subfolder of a granted place shall still be found by its id.

## Invariants

- I1 No note is lost: a permanent delete needs a confirmation, a failed copy or mirror never removes the database row, and a move removes the source only after the destination wrote.
- I2 The module never puts credentials or a server folder path in a note or in Graft data; a root is named by its id.

## Acceptance

- A1 (R3, R9) Given a note with Markdown punctuation, Unicode, a group and three tags and hostile titles and ids, Then serialise and parse give an equal note, and every file name holds only a safe slug plus the id. [T-NOTES-UNIT-005, T-NOTES-UNIT-006]
- A2 (R2, I2) Given the private place, When the module and the agent each create a note, Then each is visible to the other through the same collections, and no row or file holds a credential or a folder path. [T-NOTES-UNIT-008]
- A3 (R3, R4, I1) Given a save when the folder write fails, Then the database row exists, the note is marked not mirrored and a warning shows; Given notes changed by the agent since the last mirror, When the page opens, Then their files are written; Given Rebuild copies, Then every note and every trashed note has its file. [T-NOTES-UNIT-011]
- A4 (R5, R6, R9) Given a granted folder with valid notes, one invalid file, a duplicate id and a note moved into a subfolder, When the place opens, Then the valid notes (the moved one too) are in the database, the invalid and the duplicate are problems and untouched, and a file removed since is gone from the database; Given the folder unreadable, Then the database copy shows read-only with a notice. [T-NOTES-UNIT-012]
- A5 (R7, I1) Given a private note and a granted note, When each is deleted, restored and deleted again, Then the file moves to `trash/` and `.trash/` and back; When deleted permanently after the confirmation, Then the database row and the file are gone; Given the confirmation cancelled, Then nothing changes. [T-NOTES-UNIT-013]
- A6 (R8, I1) Given a note, When it is copied and moved to another place, Then the copy has a new id in both places and the move keeps its id and leaves the source; Given the destination write fails, Then the source stays untouched. [T-NOTES-UNIT-014]
- A7 (R1, R6) Given only the private place, Then there is no switcher; Given a granted folder, Then it appears after Private; Given it is offline, Then its notes show read-only with the notice. [T-NOTES-UNIT-010, T-NOTES-CMP-003]
- A8 (R7) When the user deletes, restores, deletes permanently one note and empties the trash in the page, Then the lists follow and only a permanent delete asks first. [T-NOTES-CMP-005]
- A9 (R4, R8) When the user copies and moves a note to another place and presses Rebuild copies, Then the destination lists the note and the status shows how many copies are missing. [T-NOTES-CMP-006]
- A10 (R3, R4, R7) On AFE, When the user saves a note, Then Files… of the Graft lists its file and downloads it; When the note is deleted, Then the file is in `trash/`; When it is deleted permanently, Then the file is gone. [T-NOTES-E2E-002]
- A11 (R1, R5, R8) On AFE with a granted read-write folder, When Notes opens it, Then a note file in it is listed; an edit in the page rewrites that file; a note copied to Private is in the private place. [T-NOTES-E2E-004]

## Decisions

- D1 The database is read by the page and the agent for every place. Why: one list works on every device and for the agent; the folder is a copy (private) or the truth (granted).
- D2 A granted folder wins over its database rows. Why: the user may edit those files in another tool; the page re-reads them and the database follows, never the other way round.
- D3 The mirror is one way and never read back. Why: no conflict can occur, and a file edited in Files… never silently changes a note.
- D4 A deleted note goes to a trash folder instead of being removed. Why: a mistaken delete is recoverable, and the user alone decides when to remove for good.
- D5 Groups and tags are shared by all places and live in the database; the files carry the group name. Why: one set of groups, and a note copied to another place keeps its group.

## Out of scope

- Two-way sync; encrypted notes; attachments; removing a folder; a place on a computer that is offline (read-only copy only); automatic deletion by age; converting any existing Markdown folder that is not a Notes file.
