---
name: tesser
description: Run Command Bar's tests on a tesser box. Use for any test run in this repo from a machine without Omarchy.
---

# tesser

For tesser itself, `tesser --help`.

## Tests

```sh
tesser exec -- bash .agents/skills/tesser/test.sh
```

This copies the worktree to its workbench box and runs all of `tests/run.js`.
The first run makes the box. `test.sh` gets the two things the tests need from
Omarchy: `emojis.json`, pinned to a commit, and `fd`.

There is no dev server. The bar's appearance and its hotkey need Hyprland and
the Omarchy shell, so check those on an Omarchy machine.

## Hand-off

Remove the box when the task is done: `tesser ls`, then `tesser rm <box_id>`.
