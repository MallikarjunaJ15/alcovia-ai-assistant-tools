import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveCaller,
  authorizeStudent,
} from "../src/services/accessControl.js";

function expectToolError(callback, expectedCode) {
  assert.throws(callback, (error) => {
    return error.code === expectedCode;
  });
}

// TEST 1: Parent identity verification
test("P007 should be resolved as a valid parent", () => {
  const caller = resolveCaller("P007", "parent");

  assert.equal(caller.callerId, "P007");
  assert.equal(caller.role, "parent");
  assert.equal(caller.record.parent_id, "P007");
});

// TEST 2: Parent should access their linked child
test("P007 should access student ST008", () => {
  const caller = resolveCaller("P007", "parent");

  const student = authorizeStudent(caller, "ST008");

  assert.equal(student.student_id, "ST008");
});

// TEST 3: Parent must not access an unrelated child
test("P007 should not access student ST003", () => {
  const caller = resolveCaller("P007", "parent");
  expectToolError(() => authorizeStudent(caller, "ST003"), "forbidden");
});

// TEST 4: Teen must not access another student's data
test("ST001 should not access student ST002", () => {
  const caller = resolveCaller("ST001", "teen");
  expectToolError(() => authorizeStudent(caller, "ST002"), "forbidden");
});

// TEST 5: Coach should access an assigned student
test("C01 should access assigned student ST005", () => {
  const caller = resolveCaller("C01", "coach");

  const student = authorizeStudent(caller, "ST005");

  assert.equal(student.student_id, "ST005");
});

// TEST 6: Unknown caller must be rejected
test("Unknown parent P999 should be rejected", () => {
  expectToolError(() => resolveCaller("P999", "parent"), "forbidden");
});
