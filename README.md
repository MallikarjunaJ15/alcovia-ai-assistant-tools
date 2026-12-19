# Alcovia Assistant Tools

An HTTP tool layer for the Alcovia AI assistant, built with Node.js, Express 5 and Zod. It exposes eight tools for students, parents and coaches, with authorization, data validation, privacy controls and audited actions.

## Setup

**Requirements:** Node.js 20+

```bash
npm ci
npm test
npm start
```

For development with automatic restarts:

```bash
npm run dev
```

The server starts through `src/server.js`.

## API

- `POST /tools/:tool_name` - Execute one of the eight tools.
- `GET /tools` - Discover tool names, descriptions and argument schemas.
- `POST /reset` - Restore the original dataset and clear the action log.

Tool requests contain `caller_id`, `role` (`teen`, `parent` or `coach`) and `args`. Responses use the specified `{ ok, data }` or `{ ok, error }` format.

## Implementation

Authorization is centralized and based on the relationships in the source data. Parents can access linked children, teens can access their own records, and coaches can access assigned students. Tool handlers validate inputs and return only explicitly approved fields.

Successful actions are appended to `actions_log.jsonl`. Rescheduling writes the audit event before modifying session state, so a failed log write does not change the session. Changes are visible to subsequent tool calls.

## Data findings and decisions

- The dataset contains 15 students, 15 parents, 3 coaches, 14 roadmaps, 69 session rows, 57 progress entries and 24 FAQs.
- Session `S057` appears twice with identical data. Identical duplicates are treated as one record; conflicting duplicates return `needs_clarification`. Unrelated students' conflicting records do not block another student's query.
- Student `ST011` has leading whitespace in the source name. Name searches normalize whitespace and case.
- Progress dates use both `YYYY-MM-DD` and `DD/MM/YYYY`; dates and student IDs are normalized for reliable retrieval.
- Student `ST015` has no roadmap. The tool returns `not_found` rather than inventing an empty roadmap.
- The application uses `meta.now` as its reference clock, not the machine clock. Scheduling decisions use `Asia/Kolkata`.
- Where rescheduling FAQs conflict, the newer policy in `F017` is followed: 12 hours' notice and a maximum of three reschedules per student per month.
- Parents and teens receive family-facing session summaries. Only the assigned coach can also receive internal notes. Mentor IDs are never exposed.
- Internal FAQs are restricted to coaches. FAQ search returns relevant matches rather than fabricating answers.

The reset endpoint is available for the assignment's test harness; a production deployment should restrict access to it.

## Tests

Run `npm test` to execute the unit, sample-call, integration and adversarial regression tests.
