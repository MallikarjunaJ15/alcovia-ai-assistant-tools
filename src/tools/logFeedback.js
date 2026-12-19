import { z } from "zod";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { appendAction, generateActionId } from "../services/actionLogger.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    student_id: z.string().trim().min(1),
    text: z.string().trim().min(1).max(5000),
  })
  .strict();

export function logFeedback({ caller, args }) {
  // 1. Validate arguments.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "A valid student_id and non-empty feedback text are required.",
    );
  }

  const { student_id, text } = parsed.data;

  // 2. Authorize access to the student.
  const student = authorizeStudent(caller, student_id);

  const { meta } = getStore();

  // 3. Generate unique feedback ID.
  const feedbackId = generateActionId("FB", "feedback_id");

  // 4. Create feedback record.
  const feedback = {
    feedback_id: feedbackId,
    student_id: student.student_id,
  };

  // 5. Persist the successful action.
  appendAction({
    action: "log_feedback",
    caller_id: caller.callerId,
    role: caller.role,
    ...feedback,
    text,
    created_at: meta.now,
  });

  // 6. Return the expected response.
  return { feedback };
}
