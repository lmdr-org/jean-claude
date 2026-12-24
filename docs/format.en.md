# The tracking format

([En français](format.md))

A git folder, separate from the projects: one registry, `projets.yaml`, and one Markdown file per project,
`<id>.md`. Only the hub writes in it, one commit per write, but everything can be read and corrected by hand.
Without Jean-Claude, it is still a set of checklists.

## A tracking file

```markdown
---
project: vegetable-patch
status: in-progress
summary: The sowing notebook, on the phone
---

# Vegetable patch

## In progress

- [ ] Sort the sowings by date @agent ~feat/sort ^k3f9

## For Alice

- [ ] Publish 1.2 on the store @alice !blocking → runbooks/publish.md#publish ^p2a1

## Next

- [ ] Export to PDF ^w7b3

## Done

- [x] Watering reminders (2026-11-22, `04e7f73`) ^m8c0

## Log

- 2026-11-22: Watering reminders written, and tried on the phone
```

**The header**: `project` (the id), `status` (`idea`, `in-progress`, `paused`, `live`, `archived`) and `summary`
(one sentence).

**The checkbox** says where the action stands:

| Checkbox | Meaning                                                                           |
| -------- | --------------------------------------------------------------------------------- |
| `- [ ]`  | to do                                                                             |
| `- [x]`  | done, and seen working                                                            |
| `- [~]`  | written, **not seen working** (compiled, not run on the device; not deployed yet) |

**The marks**, in the text, which the interface does not show as such:

| Mark        | Meaning                                                                              |
| ----------- | ------------------------------------------------------------------------------------ |
| `@alice`    | who has to act: the registry's mark for a human step, `@agent` for a session         |
| `!blocking` | blocks the rest of the project: goes to the top of Now                               |
| `~branch`   | the branch or the worktree where the work is done                                    |
| `→ path.md` | the details, relative to the project's folder, with a section (`#publish`), or a URL |
| `^k3f9`     | the id, at the end of the line; the hub sets it                                      |

A mark inside code (`` `@types/node` ``) is not one.

**The sections** `##` are free. Four are known: "In progress", "Next", "Done", and the one for the human steps,
whose title comes from the registry. A checkbox under a title that contains the name of someone in the registry
is a human step, even without a mark.

Both languages are always understood, even mixed in one file: `status` or `etat`, "Next" or "Ensuite". The
registry's `language` only says which one the hub writes. The [French page](format.md#en-anglais) has the
equivalences.

## The registry

```yaml
# The language of the tracking files, and of what the sessions read (en, fr).
language: en

# Who does the human steps: the marks of an action (`@alice`); the first one is the one that gets written.
humans: [alice]
name: Alice # the name shown; by default, the mark with a capital letter
steps: For Alice # the title of the section; by default, "For …"

# Where to look for projects: every folder in a root is one. For the same name, the first root wins.
roots:
  - path: ~/projects
    group: personal

# The folders of ~/.claude/projects not to report as having no project (prefixes).
claude_ignores: [-tmp-]

# What the discovery cannot guess, by project id (`pnpm discover` lists them).
projects:
  vegetable-patch:
    name: Vegetable patch
    group: home
    archived: false # true: hidden from the boards
    former_paths: [~/tests/vegetable-patch] # their agent memory and sessions come back to it
```

Changing `steps` does not rename the section in the files already written: rename it in each one, or keep the old
title.
