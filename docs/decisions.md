# Decisions

Choices made while building that `docs/plan.md` didn't settle, newest last. Each one: the date, the choice, why, and how to change it. The owner can overrule any of them in a pull request review; then the entry is updated to match.

## Dec 20, 2026: defaults for the details the plan left open

- **Choice:** the "Defaults" lists in `docs/plan.md` (join codes, name rules, limits, expiry, clock sync numbers, offer rules), and the host handover rule (after 60 seconds away, the role passes to the earliest-joined connected player).
- **Why:** so the work can go on without stopping to ask; each is the simplest choice that fits the plan.
- **How to change:** edit the default in `docs/plan.md`; the next milestone that touches it follows the new value, and code already built gets a fix in its own pull request.
