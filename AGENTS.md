# Monosyth Labs project workspace

Use `/Users/scottwaite/monosythlabs` as the working folder for Monosyth Labs,
LLC. This is the folder attached to the saved Monosyth Labs project.

Scott's naming distinction is explicit: **monosyth is the person/personal
workspace; monosythlabs is the company and its business workspace**.
`/Users/scottwaite/monosyth` is for personal ChatGPT work, sewing, questions,
and unrelated projects. `/Users/scottwaite/monosythlabs` is for Monosyth Labs,
LLC website work and company business files. The company website is
`monosyth.com`; the owner also owns `monosythlabs.com`, which forwards there.

The Git repository contains the website and its supporting web services.
Company administration records also live in this workspace, as local files.

- Keep website code, website assets, deployment configuration, and directly
  related documentation in this repository.
- Save Monosyth Labs business records (formation documents, licenses,
  registration confirmations, and business administration notes) under
  `business-records/`. This directory is Git-ignored; do not commit or deploy
  its contents. Check its `README.md` first when looking for company records.
- Put unrelated personal projects, questions, sewing patterns, generated
  artifacts, and experiments in `/Users/scottwaite/monosyth` instead.
- Before staging changes, review the complete Git status and exclude anything
  unrelated to the website.
- The production site deploys from this repository's `main` branch through
  Firebase App Hosting.
- Never deploy this site or its child apps to ChatGPT Sites. ChatGPT and Codex
  tools may assist with building, but production must remain on Monosyth-owned
  hosting at `monosyth.com`.

For work inside `apps/web`, also follow `apps/web/AGENTS.md`.

## Monosyth Labs business tracker

Scott explicitly requested that this company project and meaningful future
business updates be included in his private tracker at
`https://monosyth.com/projects`. Use project ID `monosythlabs`, named
**Monosyth Labs, LLC**, for company administration, registration, licensing,
filing deadlines, renewals, payment-account readiness, business decisions,
blockers, and follow-ups needing Scott's attention. This is an explicit
extension of the personal journal workflow to Scott's own company business.

- Use the `monosyth-project-journal` skill at
  `/Users/scottwaite/.codex/skills/monosyth-project-journal/SKILL.md` and the
  existing `/Users/scottwaite/monosyth/tools/project-journal` helper.
- Read `get monosythlabs` when resuming substantive business work. Before
  handing off, record meaningful completed work, decisions, checks actually
  performed, unresolved items, and the next useful action. Use stable entry IDs
  and the current revision when changing status or next steps.
- Import dated source records as historical context, not new accomplishments
  or fresh verification. Keep filing, payment, renewal, and approval statuses
  unconfirmed unless evidence establishes completion.
- Keep original documents and sensitive details in the Git-ignored
  `business-records/` directory. The private tracker may hold concise business
  status summaries and local source links; omit tax/account identifiers,
  credentials, private financial details, and third-party business information.
- Continue recording website implementation and deployments under
  `monosyth-website`; record material company implications under `monosythlabs`.
- This standing request covers logging during future participating work
  sessions. It does not authorize background monitoring, scheduled reminders,
  filings, payments, deployments, or messaging other chats.

## Terra reviews changes

Scott asked that Terra (Codex, currently `gpt-6.1-terra`, high reasoning) review work before it ships. This is a standing
request: agents may start this review without asking again.

- When: after the change is built and its checks pass, and before pushing to `main`. Trivial edits, such as a typo or a
  documentation line, do not need one.
- How: one narrow, read-only task for each area. Name the exact files, or give it a diff and page images, and ask for
  reproducible findings with a fix. Keep it off journals, servers and live services. Broad briefs make Codex loop, so
  split them, and do not relaunch a task that loops.
- For anything drawn, printed or sewn, give Terra rendered images as well as code. Ask it to check that the words,
  drawings and measurements agree.
- After: verify each finding, fix the real ones, rerun the checks, then push. A large fix gets one fresh review. Say in
  the report what Terra found, what was fixed and what was not.
- If Terra is unavailable, say so and ask Scott. Do not quietly use another model or skip it.

## Standing design and copy preference

Scott does not want decorative terminal periods after standalone words, short
phrases, headings, labels, or slogans. Never use that treatment in new designs
or copy. Normal sentence punctuation in explanatory body text is appropriate.

Scott prefers stationary tiles across all of `monosyth.com`. Do not add hover
lifts, slides, scaling, rotation, image zoom, or icon nudges to tiles, cards,
or related controls. Use border, color, opacity, or shadow feedback instead.
