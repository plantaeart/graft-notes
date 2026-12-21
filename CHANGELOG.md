# Changelog

All notable changes to this Graft. Versions are git tags (`v1.2.3`), newest section first.

## [Unreleased]

## [0.3.0] - 2026-12-21

- The page uses AFE's `layout: fill`: it no longer scrolls as a whole, the note list and the note form scroll inside their columns. Needs an AFE that knows `layout: fill`.

## [0.2.2] - 2026-12-21

- The Note column always shows the New note form when no note is open (on load and after Close, Delete or a move), instead of "Pick a note".

## [0.2.1] - 2026-12-21

- The Draft agent button is as tall as the other buttons of the page header.

## [0.2.0] - 2026-12-20

- Notes can keep Markdown files in the Graft's own folder, and a folder the user granted stays the default
- Remove the compose file and the env example, AFE owns the deployment
- Notes live in places (the private folder and granted folders) with a trash, a Markdown copy, and copy and move between places
- The agent skills, README and AGENTS follow places and the trash; refresh the afe-modules skill
- Licence, code of conduct, contributing guide, PR template and a CI that checks the specs and runs the unit tests
- Titled columns, notes in foldable group rows, a checked Manage groups list, + New group and saved tags in the note form, and the Draft agent told what exists
- A version is now a git tag (`v0.2.0`): AFE installs and updates a Graft to a tag, and `afe graft release` creates the next one.
