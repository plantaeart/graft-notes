---
name: notes-visualize
description: Use when the user asks for counts, an overview, statistics or a chart of their notes (by group or tag, or the recently updated ones). Replies with one AFE table or chart block built from the notes that are not in the trash.
---

# Visualize notes

Read the notes with the `notes-manage` skill (the database; count the notes of the place the Notes page shows unless the user asks for all, and leave out notes with `trashedAt`), then answer with **one** AFE block and at most two lines of text. The block is a fenced code block named `afe:afe/table` or `afe:afe/chart` holding one JSON object; AFE checks and draws it. Before using a block module, confirm it is on: `sh .agents/skills/afe-modules/scripts/modules.sh` lists `afe/table` and `afe/chart` as `enabled`; if one is off, say so and use the other.

## What a block may hold

Counts, group names, tag names and, for "recent notes", titles and update times. **Never** a note body, and no title unless the user asked for recent notes. If the user wants bodies, ask which notes first.

Limits: a table has at most 500 rows and 20 columns, a chart 8 series and 200 points: summarise (top N, "other") rather than overflow.

## Counts by group (table)

```afe:afe/table
{"title":"Notes by group","columns":[{"key":"group","label":"Group"},{"key":"notes","label":"Notes","align":"right"}],"rows":[{"group":"Kitchen","notes":2},{"group":"Ungrouped","notes":1}]}
```

Count notes with `groupId` equal to the group's id; the notes with `groupId: null` are **Ungrouped**.

## Counts by tag (chart)

```afe:afe/chart
{"type":"bar","title":"Notes by tag","series":[{"name":"Notes","values":[{"label":"urgent","value":4},{"label":"idea","value":2}]}]}
```

## Recently updated (table)

Columns `title` and `updated` (the ISO `updatedAt`), newest first, at most 20 rows.

The numbers must match what is saved: count from the rows you just read, not from memory, and write the labels in the user's language.
