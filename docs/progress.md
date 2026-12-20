# Progress

Where the v1 work stands. Kept current by whoever works on the project (the agent updates it in every pull request). The plan is in `docs/plan.md`, the rules for working in `CLAUDE.md`, and the choices made along the way in `docs/decisions.md`.

**To continue the work:** read `CLAUDE.md`, then this file, and take the first milestone below that is neither done nor waiting on the owner.

## Milestones

| # | Milestone | State | Pull request | Notes |
| --- | --- | --- | --- | --- |
| 0 | Setup | Not started | | |
| 1 | Room core | Not started | | |
| 2 | Buzzer room | Not started | | |
| 3 | Clock sync | Not started | | Human check after the code |
| 4 | Lockout | Not started | | |
| 5 | Quiz night play-test | Not started | | Human only; 6 doesn't wait for it |
| 6 | Trading room | Not started | | |
| 7 | Catan play-test | Not started | | Human only |

States: Not started, In progress, In review (pull request open), Waiting on you (a human check, or a question below), Done (merged and its human check passed, if it has one).

## Waiting on you

Things only the owner can do or decide. Each says what unblocks it, and the default the agent uses until it's answered. When one is answered, record the answer in `docs/plan.md` or `docs/decisions.md` and remove it here.

**Decisions**

- **How phones on mobile data reach the app for the human checks** (needed before milestone 3's human check). Options: everyone on the laptop's Wi-Fi (no setup, but it doesn't test mobile data), a tunnel to the laptop, or a small hosted instance. Your choice, and any account it needs, is yours. Default: Wi-Fi only; the mobile data part of the check waits.
- **Language of the app.** Default: English only, with all text in one place so a translation can be added later.
- **Look and feel.** Default: simple and phone-first, following the phone's light or dark mode, with large buttons (the buzzer fills most of the screen).

**Defaults in `docs/plan.md` to confirm** (the agent goes ahead with them)

- Host leaving: after 60 seconds away, the role passes to the earliest-joined connected player (alternatives: close the room, or the host picks a successor).
- The host also plays in the buzzer room (controls and a buzzer), rather than only running the quiz.
- Limits: 4-character join codes, 20 players per room, expiry after 30 minutes with nobody connected or 4 hours with no activity.
- Counter-offers are public: a new offer everyone sees, linked to the original.

**How we work**

- Pull request size. Default: one per milestone (alternative: smaller ones within a milestone).
- Starting the next milestone before the previous pull request is merged. Default: yes, on a branch built on the unmerged one.
- Packages: whether the pre-approved list in `CLAUDE.md` is right, and whether "multiple contributors" should be a rule for any other package.

## Human checks

Checklists for the milestones that need people and phones. The agent writes each one when the code for it is done; the owner fills in the results (date, phones and browsers, what happened).

_None yet._

## Blocked

Problems the agent couldn't solve after several attempts: what failed, what was tried.

_None._

## Play-test findings

Findings from milestones 5 and 7, each one a task: fixed (with its pull request), or moved to "Later" in `docs/plan.md`.

_None yet._
