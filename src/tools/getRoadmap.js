import { z } from "zod";

import { getStore } from "../data/store.js";
import { authorizeStudent } from "../services/accessControl.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    student_id: z.string().trim().min(1),
  })
  .strict();

export function getRoadmap({ caller, args }) {
  // 1. Validate arguments.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError("invalid_request", "A valid student_id is required.");
  }

  const { student_id } = parsed.data;

  // 2. Verify access before retrieving the roadmap.
  const student = authorizeStudent(caller, student_id);

  // 3. Get the current roadmap data.
  const { roadmaps } = getStore();

  const roadmap = roadmaps.find(
    (item) =>
      item.student_id.trim().toUpperCase() ===
      student.student_id.trim().toUpperCase(),
  );

  if (!roadmap) {
    throw new ToolError("not_found", "No roadmap was found for this student.");
  }

  return {
    student_id: roadmap.student_id,
    updated_at: roadmap.updated_at,
    goals: roadmap.goals.map((goal) => ({
      goal_id: goal.goal_id,
      title: goal.title,
      milestones: goal.milestones.map((milestone) => ({
        milestone_id: milestone.milestone_id,
        title: milestone.title,
        status: milestone.status,
        due_date: milestone.due_date,
      })),
    })),
  };
}
