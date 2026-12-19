import { readFileSync } from "node:fs";

// Read and parse a JSON file from the root data directory.
function readJson(filename) {
  const fileUrl = new URL(`../../data/${filename}`, import.meta.url);

  const content = readFileSync(fileUrl, "utf-8");

  return JSON.parse(content);
}

// Prevent accidental modifications to our original snapshot.
function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// Original dataset loaded once and keep unchanged.
const initialData = deepFreeze({
  students: readJson("students.json"),
  parents: readJson("parents.json"),
  coaches: readJson("coaches.json"),
  roadmaps: readJson("roadmaps.json"),
  sessions: readJson("sessions.json"),
  progressLogs: readJson("progress_logs.json"),
  faqs: readJson("faqs.json"),
  meta: readJson("meta.json"),
});

// Working dataset: safe to modify during application execution.
let currentData = structuredClone(initialData);

// Returns the current working dataset.
export function getStore() {
  return currentData;
}

// Restores the working dataset to its original state.
export function resetStore() {
  currentData = structuredClone(initialData);
}
