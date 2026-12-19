import express from "express";
import { toolDefinitions } from "../config/toolDefinitions.js";
import { z } from "zod";

import { toolRegistry } from "../config/toolRegistry.js";
import { resolveCaller } from "../services/accessControl.js";
import { ToolError } from "../utils/ToolError.js";

const router = express.Router();

const requestSchema = z.object({
  caller_id: z.string().trim().min(1),
  role: z.enum(["teen", "parent", "coach"]),
  args: z.record(z.string(), z.unknown()).default({}),
});

const errorStatus = {
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  needs_clarification: 409,
};
router.get("/", (req, res) => {
  return res.json({
    tools: toolDefinitions,
  });
});
router.post("/:toolName", async (req, res) => {
  try {
    // 1. Validate common request structure.
    const parsed = requestSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new ToolError(
        "invalid_request",
        "Invalid request. Check caller_id, role and args.",
      );
    }

    const { caller_id, role, args } = parsed.data;

    // 2. Find the requested tool.
    const toolName = req.params.toolName;

    if (!Object.hasOwn(toolRegistry, toolName)) {
      throw new ToolError("not_found", "Tool not found.");
    }

    const handler = toolRegistry[toolName];

    if (!handler) {
      throw new ToolError("not_found", "Tool not found.");
    }

    // 3. Verify the caller against the dataset.
    const caller = resolveCaller(caller_id, role);

    // 4. Execute the corresponding tool.
    const data = await handler({ caller, args });

    return res.json({
      ok: true,
      data,
    });
  } catch (error) {
    if (error instanceof ToolError) {
      return res.status(errorStatus[error.code] || 400).json({
        ok: false,
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    console.error("Tool execution error:", error);

    return res.status(500).json({
      ok: false,
      error: {
        code: "invalid_request",
        message: "An unexpected error occurred while processing the request.",
      },
    });
  }
});

export default router;
