import express from "express";
import toolRoutes from "./routes/toolRoutes.js";
import { resetStore } from "./data/store.js";
import { clearActionLog } from "./services/actionLogger.js";
const app = express();

app.use(express.json());

app.use("/tools", toolRoutes);
app.post("/reset", (req, res) => {
  try {
    // Clear the audit log first.
    clearActionLog();

    // Restore the original working dataset.
    resetStore();

    return res.json({
      ok: true,
      data: {
        message: "Application data and action log reset successfully.",
      },
    });
  } catch (error) {
    console.error("Reset failed:", error);

    return res.status(500).json({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Unable to reset application data.",
      },
    });
  }
});
app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Request body contains malformed JSON.",
      },
    });
  }

  next(err);
});
export default app;
