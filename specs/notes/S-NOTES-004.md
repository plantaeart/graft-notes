---
code: S-NOTES-004
title: Notes has titled columns, foldable group rows, and groups and tags made in place
type: NOTES
status: implemented
summary: Two titled columns, a foldable row per group, a checked Manage groups list, a New group line in the note form, and saved tags to pick.
risk: medium
refs:
  - core/groups.ts
  - ui/components/notes-page.svelte
  - ui/components/note-fields.svelte
  - ui/components/notes-new.svelte
  - ui/components/groups-dialog.svelte
  - ui/locales/en.json
  - ui/locales/fr.json
related:
  - S-NOTES-001
  - S-NOTES-003
tests:
  - T-NOTES-UNIT-015
  - T-NOTES-UNIT-016
  - T-NOTES-CMP-007
  - T-NOTES-CMP-008
  - T-NOTES-CMP-009
  - T-NOTES-CMP-010
  - T-NOTES-E2E-005
  - T-NOTES-CMP-011
  - T-NOTES-E2E-006
  - T-NOTES-CMP-012
  - T-NOTES-E2E-007
---

## Intent

The list was a flat column of notes and the editor under unlabelled controls. Notes of a group belong together, a group should be made where the user needs it (the page, or the note being written), and a tag the user already made should be one click away rather than typed again.

## Rules

- R1 The page shall be two titled columns, **Notes** (the filter bar and the list) and **Note** (the editor); each folds to a rail, and they stack under 48rem (AFE's `ModalColumns`).
- R2 The list shall be one foldable row per group, titled with the group's name and its note count, groups A to Z and **Ungrouped** last (only when it has notes); the notes inside follow the chosen sort. A search or a filter shall leave out the rows with no match, and a group filter shall show that group's row only.
- R3 The note text area shall have a border (AFE's `bordered`).
- R4 **Manage groups** shall list each group as a row with its name (edited in place), its note count and **Delete group**, and a **New group** field above the list. As the user types, the field shall say why a name is refused (blank, over 80 characters, or the name of a group that exists, whatever the case) before **Create group** is pressed, and keep the button off. Create shall add the group, close the dialog and show a toast. A rename shall be checked the same way. The page shall also have a **New group** button that opens the dialog on that field.
- R5 Deleting a group shall keep S-NOTES-001 R4 (its notes go to Ungrouped or to the trash, as the user chooses).
- R6 The group field of a note, in the page and in the Quick tool, shall end with a line **+ New group**. Choosing it shall show a row with a name field filled with `New group` (`New group 2` and so on while the name is taken) and **Create** and **Cancel**: Create shall make the group (R4's checks), choose it for the note and show a toast; Cancel shall bring back the previous choice. Nothing is written before Create.
- R7 The tag field shall be a multi-select of every saved tag (checked = on this note) and a **New tag** field with **Add tag**: a typed name that matches a saved tag, whatever the case, shall check that tag instead of adding a second one.
- R8 When no note is open, the page shall show the New note form (empty), never a "Pick a note" message: on load, after Close, after Delete, after a note is moved to the trash or to another place.
- R9 The page shall ask AFE for the `fill` layout (S-AFE-MOD-071): the page itself does not scroll, the note list and the note form each scroll inside their column.
- R10 The note text area shall take the height the column has left (never under six lines): on a window tall enough for the whole form, the form does not scroll.
- R11 The note form shall put Group and Tags side by side (stacked when the column is narrow), and the new-tag field with its icon button "Add tag" on one line under them, the chosen tags as chips after it; the Add tag button is as tall as the field beside it; the old separate Add tag button row is gone.
- R12 Copy to / Move to and their place picker shall be behind a "More" button next to Delete (an actions menu), not a row of the footer; the menu lists them only when another place exists.
- R13 When the window is too short for the form (about 600px high or less), the column scrolls and its last field ends with room under it, never under the footer.

## Acceptance

- A1 (R2) Given groups `Work`, `Home`, notes in each and loose ones, When the notes are grouped, Then the groups come A to Z with their counts, Ungrouped last, the notes in each follow the sort, a group with no match is left out, and an empty Ungrouped is not listed. [T-NOTES-UNIT-015]
- A2 (R4, R6) Given groups `Work` and `work 2`, Then `work`, `  WORK `, a blank name and an 81-character name are refused each with its reason, `Home` is accepted, and the default name for a new group is `New group`, then `New group 2` while that one is taken. [T-NOTES-UNIT-016]
- A3 (R1, R2, R3) When the page opens with notes in two groups and loose ones, Then the columns have the titles Notes and Note (regions Note list and Note editor), the rows are titled `Home (1)`, `Work (2)` and `Ungrouped (1)`, a folded row hides its notes, a search leaves out the rows with no match, and the text area has a border. [T-NOTES-CMP-007]
- A4 (R4, R5) When the user opens Manage groups, types an existing name, Then the reason shows at once and Create is off; Given a new name, When Create is pressed, Then the group exists, the dialog is closed and a toast says so; Given a rename to a taken name, Then it is refused with the reason; Given Delete on a group with notes, Then the choice is asked. [T-NOTES-CMP-008]
- A5 (R6) When the user picks **+ New group** in a note form (the page and the Quick tool), Then the row shows `New group`; Cancel brings back the previous choice and writes nothing; Create makes the group, selects it and saves the note in it. [T-NOTES-CMP-009]
- A6 (R7) Given saved tags `idea` and `work`, When the user opens the tag select, checks `idea`, types `Work` in New tag and presses Add tag, Then the note has `idea` and `work` once each and no tag was made twice. [T-NOTES-CMP-010]
- A7 (R1, R2, R4, R6) On AFE, When the user makes a group from Manage groups, then a note in a second new group made from the note form, Then both groups show as folded or open rows with their notes, and the notes survive a reload in the same rows. [T-NOTES-E2E-005]
- A8 (R8) Given a fresh load, Then the Note column shows "New note" with empty Title and Note, no "Pick a note"; Given an open note, When Close is pressed, Then the New note form shows again. [T-NOTES-CMP-011]
- A9 (R9) At 1280x720 with more notes than fit, the document and the main area do not scroll; the note list does. [T-NOTES-E2E-006]
- A10 (R10, R11, R12) Given the open note form, Then the Group and Tags fields share a row, "New tag" and an "Add tag" icon button share the next one, there is no "Copy to" or "Move to" button until "More" is opened, and a typed tag plus Enter or the icon adds the same chip. [T-NOTES-CMP-012]
- A11 (R10, R13) At 1280x720 a new note's form shows every field and the footer without scrolling its column; at 1280x520 it scrolls and "New tag" can be scrolled fully above the footer. [T-NOTES-E2E-007]

## Decisions

- D1 Groups are foldable rows of the list, not a filter only. Why: the notes of a group read together, and a fold hides what the user is not working on.
- D2 Create closes the dialog. Why: the user asked for one clear result (the group exists, here is a toast); several groups are made by reopening, or from the note form.
- D3 The name is checked while typing, by one function the dialog, the note form and the Quick tool share. Why: the same refusal everywhere, said before the click.
- D4 Saved tags are picked, new ones are typed. Why: a tag the user already made is one click, and a near-duplicate is merged by name.

## Out of scope

- Nested groups; colours; drag and drop of notes between groups; renaming a tag from the note form (Manage tags stays).
