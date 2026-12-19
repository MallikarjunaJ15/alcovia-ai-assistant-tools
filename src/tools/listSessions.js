import { z } from "zod";
import { isDeepStrictEqual } from "node:util";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    student_id: z.string().trim().min(1),
    status: z.enum(["upcoming", "past"]).optional(),
  })
  .strict();

export function listSessions({ caller, args }) {
  // 1. Validate arguments.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "A valid student_id and optional status are required.",
    );
  }

  const { student_id, status } = parsed.data;

  // 2. Authorize before accessing session records.
  const student = authorizeStudent(caller, student_id);

  const { sessions, meta } = getStore();

  const now = Date.parse(meta.now);

  if (!Number.isFinite(now)) {
    throw new Error("Invalid application clock in meta.json");
  }

  // 3. Identify the authorized student's sessions first.
  const normalizedStudentId = student.student_id.trim().toUpperCase();

  const studentSessions = sessions.filter(
    (session) =>
      String(session.student_id).trim().toUpperCase() === normalizedStudentId,
  );

  // 4. Collect only session IDs relevant to this student.
  const relevantSessionIds = new Set(
    studentSessions.map((session) => session.session_id),
  );

  // 5. Validate every record sharing those relevant IDs.
  // Identical duplicates are accepted; conflicting records are rejected.
  const sessionsById = new Map();

  for (const session of sessions) {
    if (!relevantSessionIds.has(session.session_id)) {
      continue;
    }

    const existing = sessionsById.get(session.session_id);

    if (existing && !isDeepStrictEqual(existing, session)) {
      throw new ToolError(
        "needs_clarification",
        `Conflicting records found for session ${session.session_id}.`,
      );
    }

    if (!existing) {
      sessionsById.set(session.session_id, session);
    }
  }

  const uniqueSessions = [...sessionsById.values()];

  // 6. Apply temporal filtering.
  const filteredSessions = uniqueSessions.filter((session) => {
    const start = Date.parse(session.start);

    if (!Number.isFinite(start)) return false;

    if (status === "upcoming") {
      return start > now && session.status === "scheduled";
    }

    if (status === "past") {
      return start <= now;
    }

    return true;
  });

  // 7. Sort chronologically.
  filteredSessions.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  // 8. Return only approved response fields.
  return {
    sessions: filteredSessions.map((session) => {
      const response = {
        session_id: session.session_id,
        student_id: student.student_id,
        type: session.type,
        mentor_name: session.mentor_name,
        start: session.start,
        duration_min: session.duration_min,
        status: session.status,
        summary: session.summary_for_family || null,
      };

      // Internal notes are visible only to an authorized coach.
      if (caller.role === "coach") {
        response.internal_note = session.internal_note || null;
      }

      return response;
    }),
  };
}
