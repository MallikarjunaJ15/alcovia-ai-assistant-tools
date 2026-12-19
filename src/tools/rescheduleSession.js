import { z } from "zod";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { getActionLog, appendAction } from "../services/actionLogger.js";
import { ToolError } from "../utils/ToolError.js";
import { isDeepStrictEqual } from "node:util";
const HOUR = 60 * 60 * 1000;

const argsSchema = z
  .object({
    session_id: z.string().trim().min(1),
    new_datetime: z.string().datetime({ offset: true }),
  })
  .strict();

function getLocalDateParts(timestamp) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));

  return Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
}

function isWinterBreak(timestamp) {
  const { month, day } = getLocalDateParts(timestamp);

  return (month === 12 && day >= 30) || (month === 1 && day <= 3);
}

function hasConflict(sessions, target, newStart) {
  const newEnd = newStart + target.duration_min * 60 * 1000;

  return sessions.some((other) => {
    if (other.session_id === target.session_id) return false;
    if (other.status !== "scheduled") return false;

    const sameStudent =
      other.student_id.trim().toUpperCase() ===
      target.student_id.trim().toUpperCase();

    const sameMentor = other.mentor_id === target.mentor_id;

    if (!sameStudent && !sameMentor) return false;

    const otherStart = Date.parse(other.start);

    if (!Number.isFinite(otherStart)) return false;

    const otherEnd = otherStart + other.duration_min * 60 * 1000;

    return newStart < otherEnd && otherStart < newEnd;
  });
}

function serializeSession(session) {
  return {
    session_id: session.session_id,
    student_id: session.student_id,
    type: session.type,
    mentor_name: session.mentor_name,
    start: session.start,
    duration_min: session.duration_min,
    status: session.status,
    summary: session.summary_for_family || null,
  };
}

export function rescheduleSession(
  { caller, args },
  { appendActionFn = appendAction } = {},
) {
  // 1. Validate the request arguments.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "A valid session_id and timezone-aware new_datetime are required.",
    );
  }

  const { session_id, new_datetime } = parsed.data;

  const store = getStore();

  // 2. Locate the session. Reject conflicting duplicate records.
  const matches = store.sessions.filter(
    (session) => session.session_id === session_id,
  );

  if (matches.length === 0) {
    throw new ToolError("not_found", "Session not found.");
  }

  const session = matches[0];

  if (matches.some((duplicate) => !isDeepStrictEqual(duplicate, session))) {
    throw new ToolError(
      "needs_clarification",
      "The session has conflicting records and cannot safely be rescheduled.",
    );
  }

  // 3. Verify the caller has access to this session's student.
  const student = authorizeStudent(caller, session.student_id);

  const now = Date.parse(store.meta.now);
  const oldStart = Date.parse(session.start);
  const newStart = Date.parse(new_datetime);

  // 4. Validate timestamps and session status.
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(oldStart) ||
    !Number.isFinite(newStart)
  ) {
    throw new ToolError(
      "invalid_request",
      "The application or session datetime is invalid.",
    );
  }

  if (session.status !== "scheduled" || oldStart <= now) {
    throw new ToolError(
      "invalid_request",
      "Only future scheduled sessions can be rescheduled.",
    );
  }

  // 5. Enforce the 12-hour notice policy.
  if (oldStart - now < 12 * HOUR) {
    throw new ToolError(
      "invalid_request",
      "Rescheduling requires at least 12 hours' notice.",
    );
  }

  if (newStart <= now || newStart === oldStart) {
    throw new ToolError(
      "invalid_request",
      "The new datetime must be a different future time.",
    );
  }

  // 6. Enforce winter break.
  if (isWinterBreak(newStart)) {
    throw new ToolError(
      "invalid_request",
      "Sessions cannot be scheduled from 30 December through 3 January.",
    );
  }

  // 7. Enforce monthly reschedule limit.
  const actionLog = getActionLog();
  const currentMonth = store.meta.now.slice(0, 7);

  const monthlyReschedules = actionLog.filter(
    (action) =>
      action.action === "reschedule_session" &&
      action.student_id?.trim().toUpperCase() ===
        student.student_id.trim().toUpperCase() &&
      action.created_at?.slice(0, 7) === currentMonth,
  ).length;

  if (monthlyReschedules >= 3) {
    throw new ToolError(
      "invalid_request",
      "The student has reached the monthly reschedule limit of three.",
    );
  }

  // 8. Reject overlapping student or mentor sessions.
  if (hasConflict(store.sessions, session, newStart)) {
    throw new ToolError(
      "invalid_request",
      "The requested time conflicts with another scheduled session.",
    );
  }

  // 9. Write the audit event before changing application state.
  const action = {
    action: "reschedule_session",
    caller_id: caller.callerId,
    role: caller.role,
    session_id,
    student_id: student.student_id,
    old_datetime: session.start,
    new_datetime,
    created_at: store.meta.now,
  };

  appendActionFn(action);

  // 10. Update every identical duplicate record, if present.
  for (const record of matches) {
    record.start = new_datetime;
  }

  return {
    session: serializeSession(session),
  };
}
