---
name: notes-manage
description: Use when the user asks to list, read, find, capture, edit, trash or restore a note in Notes. Private notes go through the Graft's database with the same rules as the Notes page; a folder the user granted is worked in as Markdown files, only when the user picked it in the chat.
---

# Manage notes

The Notes page and you share one note model. A note belongs to a **place**: the **private place** (id `own`, always there) or a **folder the user granted** to Notes. Never invent a place or a folder path.

## 1. Which place

- The row `place` of collection `settings` of the Graft `graft-notes` (`graft_data_get`) is the place the Notes page shows: `{"place":"own"}`; no row means `own`.
- The row `places` (same collection) lists every place as `{"places":[{"id":"own","label":"Private"},{"id":"<root>","label":"<folder name>"}]}`. More than one entry means the user granted a folder.
- **Reading and finding**: the database holds every note of every place, with its `place`; list them with `graft_data_list` and say which place each note is in when there is more than one.
- **A new note**: when there is more than one place, ask which one with the question tool (options: the labels of `places`, the private place first); with only the private place, do not ask.
- **Private place (`own`)**: use the database, step 2.
- **A granted place**: its files are the notes, and the database rows are only a copy the Notes page refreshes. You have no access to that grant by id. Work in it **only when the user picked the folder in the chat** (`#`, it shows in the chat's folders), with your own file tools and the "Files format" below; otherwise say the folder is not in this chat and offer to do it in the Notes page. Never write a granted place's rows with `graft_data_put`.

## 2. Database (private place)

Rows of the Graft `graft-notes`, through `graft_data_list`, `graft_data_get`, `graft_data_put` (page through `cursor`):

| Collection | Key | Value |
| --- | --- | --- |
| `notes` | the note id | `{ id, title, body, createdAt, updatedAt, groupId, tags, place, trashedAt }` |
| `groups` | the group id | `{ id, name }` |
| `tags` | any key | `{ name }` |

Rules every write follows (the page enforces the same):

- `id`: `a-z`, `0-9`, `_`, at most 64 characters, equal to the row key. New note: `n` + a base-36 timestamp + 4 random characters. Never reuse an id.
- `place`: `"own"`. `trashedAt`: `null` for a live note. Leave `mirroredAt` out: the page writes the Markdown copy of the note the next time it opens, because the note's `updatedAt` is newer than its copy.
- `title`: at most 200 characters. If the user gives none, use the first non-empty line of the body cut at 80 characters, or `Untitled note` when the body is blank.
- `body`: Markdown, at most 200000 bytes. `createdAt` and `updatedAt`: ISO 8601 UTC; every write (an edit, a trash, a restore) sets `updatedAt` to now and keeps `createdAt`.
- `groupId`: the id of an existing group, or `null` (Ungrouped). Never name a group that does not exist; create it first (`groups` row, id like `g` + timestamp) after asking.
- `tags`: lower case, spaces as `-`, unique, at most 40 characters each. Add each new tag to `tags` too (key: any `a-z0-9` key, value `{ "name": "<tag>" }`).
- **Delete = trash**: put the note with `trashedAt` set to now (and `updatedAt`). **Restore**: put it with `trashedAt: null`. **Never remove a `notes` row**: removing a note for good is the user's step in the Notes page, with its confirmation.
- Deleting a group: ask whether its notes go to Ungrouped (`groupId: null` on each) or to the trash (`trashedAt` set on each), apply the choice to every note of that group, then delete the group row.
- A note with `trashedAt` set is in the trash: leave it out of lists, counts and proposals unless the user asks about the trash.

## Files format (a granted place)

One file per note, `<slug>-<id>.md` (slug: ASCII letters, digits and `-` from the title), UTF-8:

```
---
id: "n1abc"
title: "Title"
group: "Group name"
tags: ["a", "b"]
createdAt: "2026-01-01T00:00:00.000Z"
updatedAt: "2026-01-01T00:00:00.000Z"
---

Markdown body
```

`group` is the group's name or `null`. The user may move a file into a subfolder: find a note by its `id`, not its path, and keep the file where it is when you edit it. **Delete = move the file into `.trash/`** at the root of the folder; restore = move it back; never remove a file. A file with invalid front matter, no id, or an id used twice is a problem to report to the user: leave it untouched. Same rules for id, title, tags and timestamps as above. Only touch Markdown files of the folder the user picked; the Notes page picks the change up the next time it opens that place.

## Output

Reply with the notes' titles, groups, tags and place. Show a body only when the user asked for it.
