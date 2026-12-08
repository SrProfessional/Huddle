---
name: Task
about: One task for one Player session (one Issue = one branch = one PR)
title: ''
labels: ''
assignees: ''
---

## Goal

<!-- What this task achieves, in one or two sentences. -->

## Depends on

<!-- One Issue per line as «- #N». Write «None» when it waits for nobody. -->

- None

## Effort

<!-- 1 small, 2 medium, 3 large (huddle effort --suggest proposes one). Larger than 3: split the Issue. -->

2

## Branch

<!-- Name of the branch, created from an up-to-date default branch (or the staging branch when `huddle.json` has one). Never work on or push to the default branch. -->

## Prompt for Claude Code

```text
<!-- The text the Player pastes into a new Claude Code session. -->
```

## How to test in staging

<!-- Optional. Write one or two steps a person with no technical background can do in staging, and what they should see after each. -->

## Needs

<!-- Optional. Write «- Editor: <tool>» on a line of its own (the tool that must be open on the main checkout, for example: Unity Editor, Xcode) when this task must run in a tool the person has open there; plain «- Editor» also works. Huddle then runs it alone (the tool slot), switches the main checkout to its branch and returns it when the test steps are closed. Leave the section empty or delete it otherwise. -->

## Required model

<!-- Optional. The AI model this task needs, one «- <model name>» per line (for example «- Opus 5.5»). Several lines mean any one of them is fine. Write «- None» when any model will do. Huddle shows each line as a read-only «model: <name>» label. When you name a model, also name at least one harness under «Required harness»: Huddle does not guess it from the model's name. -->

- None

## Required harness

<!-- Optional. The coding harness this task needs, one «- <harness name>» per line («- Claude Code» or «- Codex»). Several lines mean any one of them is fine. Write «- None» when any harness will do. Huddle shows each line as a read-only «harness: <name>» label. -->

- None

## Allowed files

<!-- The only files this task may touch. -->

-

## Contract or spec

<!-- The document or section that rules over this task. -->

## Tests that must pass

-
