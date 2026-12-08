---
name: Design
about: One design task for one designer session, made with Claude Design (one Issue = one branch = one PR)
title: ''
labels: design
assignees: ''
---

## Goal

<!-- What this design achieves, in one or two sentences. -->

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
<!-- The text the designer pastes into a new Claude Code session. Say that changes are asked for in the chat, never by hand on the canvas. -->
```

## Required model

<!-- Optional. The AI model this task needs, one «- <model name>» per line (for example «- Opus 5.5»). Several lines mean any one of them is fine. Write «- None» when any model will do. Huddle shows each line as a read-only «model: <name>» label. When you name a model, also name at least one harness under «Required harness»: Huddle does not guess it from the model's name. -->

- None

## Required harness

<!-- Optional. The coding harness this task needs, one «- <harness name>» per line («- Claude Code» or «- Codex»). Several lines mean any one of them is fine. Write «- None» when any harness will do. Huddle shows each line as a read-only «harness: <name>» label. -->

- None

## Allowed files

<!-- Always design/<issue number>-<slug>/ and nothing else. A design Issue never changes code. -->

- design/<issue number>-<slug>/

## Contract or spec

<!-- The document or section that rules over this design (the brief, the guide, a user story). -->

## Screens

<!-- Which screens or states to design, one per line (for example «Empty list», «Error on save», «Phone: menu open»). -->

-

## For whom

<!-- The user and the moment they are in. -->

## Visual guide

<!-- The project's design system (set up once with /design-sync), or the guide or brand file to follow. -->

## Content

<!-- The real texts, names and numbers to show. Never lorem ipsum. -->

## Deliverable

<!-- What «done» means for this design, for example «desktop and phone for every screen, in the project's design system». -->

## Tests that must pass

<!-- There is no code. The Coach's review checks the screens, the content, the visual guide, contrast and phone width. -->

- None (no code)

## Notes

<!-- Anything else the designer needs. -->
