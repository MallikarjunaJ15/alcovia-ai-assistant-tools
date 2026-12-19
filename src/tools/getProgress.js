import { z } from "zod";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { ToolError } from "../utils/ToolError.js";

const progressArgsSchema = z
  .object({
    student_id: z.string().trim().min(1),
    from: z.string().optional(),
    to: z.string().optional(),
  })
  .strict();

// Parse dates from the dataset.
// Supported formats: YYYY-MM-DD and DD/MM/YYYY.
function normalizeDate(value) {
  if (typeof value !== "string") return null;

  let year;
  let month;
  let day;

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    [year, month, day] = value.split("-").map(Number);
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    [day, month, year] = value.split("/").map(Number);
  } else {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  // Reject impossible dates such as 31 February.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

// Validate optional request date boundaries.
function validateBoundary(value, fieldName) {
  if (value === undefined) return;

  if (normalizeDate(value) !== value) {
    throw new ToolError(
      "invalid_request",
      `${fieldName} must be a valid YYYY-MM-DD date.`,
    );
  }
}

export function getProgress({ caller, args }) {
  // 1. Validate tool-specific arguments.
  const parsed = progressArgsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "A valid student_id and optional date boundaries are required.",
    );
  }

  const { student_id, from, to } = parsed.data;

  // 2. Validate date boundaries.
  validateBoundary(from, "from");
  validateBoundary(to, "to");

  if (from && to && from > to) {
    throw new ToolError("invalid_request", "'from' cannot be later than 'to'.");
  }

  // 3. Verify access BEFORE retrieving progress.
  const student = authorizeStudent(caller, student_id);

  // 4. Retrieve current progress data.
  const { progressLogs } = getStore();

  // 5. Filter,sort and apply inclusive boundaries.
  const entries = progressLogs
    .filter(
      (log) =>
        String(log.student_id).trim().toUpperCase() === student.student_id,
    )
    .map((log) => ({
      log_id: log.log_id,
      student_id: student.student_id,
      date: normalizeDate(log.date),
      text: log.text,
    }))
    .filter((entry) => {
      if (!entry.date) return false;
      if (from && entry.date < from) return false;
      if (to && entry.date > to) return false;

      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return { entries };
}
