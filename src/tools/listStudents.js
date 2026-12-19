import { z } from "zod";

import { getAccessibleStudents } from "../services/accessControl.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
  })
  .strict();

export function listStudents({ caller, args }) {
  // 1. Validate optional search argument.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "Name must be a non-empty string when provided.",
    );
  }

  // 2. Retrieve only students the caller can access.
  const students = getAccessibleStudents(caller);

  // 3. optional case-insensitive name filtering.
  const query = parsed.data.name?.toLowerCase().replace(/\s+/g, " ");

  const filteredStudents = query
    ? students.filter((student) =>
        student.name.trim().toLowerCase().replace(/\s+/g, " ").includes(query),
      )
    : students;

  // 4. Return explicitly approved fields.
  return {
    students: filteredStudents.map((student) => ({
      student_id: student.student_id,
      name: student.name.trim(),
      grade: student.grade,
      coach_id: student.coach_id,
      status: student.status,
    })),
  };
}
