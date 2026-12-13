---
name: notes-manage
description: Use when the user asks to list, read, find, capture, edit or delete a note in Notes (the user's notes in AFE or Markdown files in a folder). Works only through the store the user chose in the Notes page, with the same note rules as the page.
---

# Manage notes

The Notes page and you share one note model and one active store. Never pick a store yourself and never invent a folder path.

## 1. Find the active store (always first)

Read the row `active` of collection `settings` of the Graft `graft-notes` with `graft_data_get`.

- No row, or `{"store":"database"}`: the **database store**. Use step 2.
- `{"store":"files","root":"<id>"}`: the **files store**: Markdown files in a folder the user granted to Notes. You have no access to that grant (it names no path) and you must never guess one. Ask the user, with the question tool, for the folder Notes uses, use your own file tools on that folder only, and follow "Files format" below. If the user cannot say, offer to continue in the Notes page instead.

Before any write (create, update, delete) say which store you will write to and wait for the user's confirmation. Reading needs none.

## 2. Database store

Rows of the Graft `graft-notes`, through `graft_data_list`, `graft_data_get`, `graft_data_put`, `graft_data_delete` (page through `cursor`):

| Collection | Key | Value |
| --- | --- | --- |
| `notes` | the note id | `{ id, title, body, createdAt, updatedAt, groupId, tags }` |
| `groups` | the group id | `{ id, name }` |
| `tags` | any key | `{ name }` |

Rules every write follows (the page enforces the same):

- `id`: `a-z`, `0-9`, `-`, `_`, at most 64 characters, equal to the row key. New note: `n` + a base-36 timestamp + 4 random characters. Never reuse an id.
- `title`: at most 200 characters. If the user gives none, use the first non-empty line of the body cut at 80 characters, or `Untitled note` when the body is blank.
- `body`: Markdown, at most 200000 bytes. `createdAt` and `updatedAt`: ISO 8601 UTC; an edit keeps `createdAt` and sets `updatedAt` to now.
- `groupId`: the id of an existing group, or `null` (Ungrouped). Never name a group that does not exist; create it first (`groups` row, id like `g` + timestamp) after asking.
- `tags`: lower case, spaces as `-`, unique, at most 40 characters each. Add each new tag to `tags` too (key: any `a-z0-9` key, value `{ "name": "<tag>" }`).
- To delete a note delete its `notes` row. Deleting a group: ask whether its notes go to Ungrouped (set `groupId` to `null` on each) or are deleted, then apply the choice to every note of that group, then delete the group row.

## Files format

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

`group` is the group's name or `null`. The user may move a file into a subfolder: find a note by its `id`, not its path, and keep the file where it is when you edit it. A file with invalid front matter, no id, or an id used twice is a problem to report to the user: leave it untouched. Same rules for id, title, tags and timestamps as above. Only touch Markdown files of the folder the user named.

## Output

Reply with the notes' titles, groups and tags. Show a body only when the user asked for it.
