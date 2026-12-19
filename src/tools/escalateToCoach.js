import { z } from "zod";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { appendAction, generateActionId } from "../services/actionLogger.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    student_id: z.string().trim().min(1),
    reason: z.string().trim().min(1),
    summary: z.string().trim().min(1),
  })
  .strict();

export function escalateToCoach({ caller, args }) {
  // 1. Validate arguments.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "student_id, reason and summary are required.",
    );
  }

  const { student_id, reason, summary } = parsed.data;

  // 2. Authorize access to the student.
  const student = authorizeStudent(caller, student_id);

  const { coaches, meta } = getStore();

  // 3. Determine the assigned coach from the student record.
  const coach = coaches.find((item) => item.coach_id === student.coach_id);

  if (!coach || !coach.student_ids.includes(student.student_id)) {
    throw new ToolError(
      "needs_clarification",
      "The student's coach assignment could not be verified.",
    );
  }

  // 4. Generate a unique task ID.
  const taskId = generateActionId("T", "task_id");

  const task = {
    task_id: taskId,
    student_id: student.student_id,
    coach_id: coach.coach_id,
    reason,
  };

  // 5. Record the successful action.
  appendAction({
    action: "escalate_to_coach",
    caller_id: caller.callerId,
    role: caller.role,
    ...task,
    summary,
    created_at: meta.now,
  });

  return { task };
}
