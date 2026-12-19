import { getStore } from "../data/store.js";
import { ToolError } from "../utils/ToolError.js";

const normalizeId = (id) => String(id).trim().toUpperCase();

// This fucntion Verifies the caller's identity against the claimed role.
export function resolveCaller(callerId, role) {
  const store = getStore();

  const id = normalizeId(callerId);

  if (!["teen", "parent", "coach"].includes(role)) {
    throw new ToolError("invalid_request", "Invalid caller role.");
  }

  let record;

  switch (role) {
    case "teen":
      record = store.students.find(
        (student) => normalizeId(student.student_id) === id,
      );
      break;

    case "parent":
      record = store.parents.find(
        (parent) => normalizeId(parent.parent_id) === id,
      );
      break;

    case "coach":
      record = store.coaches.find(
        (coach) => normalizeId(coach.coach_id) === id,
      );
      break;
  }

  if (!record) {
    throw new ToolError("forbidden", "Caller identity could not be verified.");
  }

  return {
    callerId: id,
    role,
    record,
  };
}

// This fucntion Find's all students the caller is allowed to access.
export function getAccessibleStudents(caller) {
  const store = getStore();

  switch (caller.role) {
    case "teen":
      return store.students.filter(
        (student) => normalizeId(student.student_id) === caller.callerId,
      );

    case "parent":
      return store.students.filter(
        (student) =>
          caller.record.student_ids.some(
            (id) => normalizeId(id) === normalizeId(student.student_id),
          ) &&
          student.parent_ids.some((id) => normalizeId(id) === caller.callerId),
      );

    case "coach":
      return store.students.filter(
        (student) =>
          caller.record.student_ids.some(
            (id) => normalizeId(id) === normalizeId(student.student_id),
          ) && normalizeId(student.coach_id) === caller.callerId,
      );

    default:
      throw new ToolError("forbidden", "Invalid caller.");
  }
}

// This fucntion Verifies the  access to a particular student.
export function authorizeStudent(caller, studentId) {
  const store = getStore();

  const id = normalizeId(studentId);

  const student = store.students.find(
    (student) => normalizeId(student.student_id) === id,
  );

  if (!student) {
    throw new ToolError("not_found", "Student not found.");
  }

  const accessibleStudents = getAccessibleStudents(caller);

  const authorized = accessibleStudents.some(
    (item) => normalizeId(item.student_id) === id,
  );

  if (!authorized) {
    throw new ToolError(
      "forbidden",
      "You are not authorized to access this student.",
    );
  }

  return student;
}
