import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

import { fileURLToPath } from "node:url";

const logPath = fileURLToPath(
  new URL("../../actions_log.jsonl", import.meta.url),
);

export function getActionLog() {
  let content;

  try {
    content = readFileSync(logPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }

  return content
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

export function appendAction(action) {
  appendFileSync(logPath, JSON.stringify(action) + "\n", "utf8");
}

export function clearActionLog() {
  writeFileSync(logPath, "", "utf8");
}

export function generateActionId(prefix, field) {
  const actions = getActionLog();

  const expression = new RegExp(`^${prefix}-(\\d+)$`);

  const highest = actions.reduce((max, action) => {
    const match = String(action[field] || "").match(expression);

    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return `${prefix}-${String(highest + 1).padStart(4, "0")}`;
}
