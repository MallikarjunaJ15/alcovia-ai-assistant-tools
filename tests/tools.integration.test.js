import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import app from "../src/app.js";
import { resolveCaller } from "../src/services/accessControl.js";
import { rescheduleSession } from "../src/tools/rescheduleSession.js";
import { getStore, resetStore } from "../src/data/store.js";
import {
  appendAction,
  clearActionLog,
  getActionLog,
} from "../src/services/actionLogger.js";

// Every test starts with clean application data and action history.
beforeEach(() => {
  resetStore();
  clearActionLog();
});

// 1. Tool discovery
test("GET /tools should expose exactly eight tools", async () => {
  const response = await request(app).get("/tools");

  assert.equal(response.status, 200);
  assert.equal(response.body.tools.length, 8);

  const names = response.body.tools.map((tool) => tool.name);

  assert.deepEqual(
    names.sort(),
    [
      "escalate_to_coach",
      "get_progress",
      "get_roadmap",
      "list_sessions",
      "list_students",
      "log_feedback",
      "reschedule_session",
      "search_faqs",
    ].sort(),
  );
});

// 2. List accessible students
test("P004 should receive both linked children", async () => {
  const response = await request(app).post("/tools/list_students").send({
    caller_id: "P004",
    role: "parent",
    args: {},
  });

  assert.equal(response.status, 200);

  assert.deepEqual(
    response.body.data.students.map((s) => s.student_id),
    ["ST005", "ST006"],
  );

  assert.ok(!JSON.stringify(response.body).includes("+91-90000"));
});
test("ST011 full-name search should handle leading whitespace", async () => {
  const response = await request(app)
    .post("/tools/list_students")
    .send({
      caller_id: "ST011",
      role: "teen",
      args: { name: "aarav khanna" },
    });

  assert.equal(response.status, 200);
  assert.ok(
    response.body.data.students.some(
      (student) => student.student_id === "ST011",
    ),
  );
});
// 3. Get roadmap
test("ST001 should receive the expected roadmap", async () => {
  const response = await request(app)
    .post("/tools/get_roadmap")
    .send({
      caller_id: "ST001",
      role: "teen",
      args: { student_id: "ST001" },
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.goals.length, 2);

  const milestoneCount = response.body.data.goals.reduce(
    (total, goal) => total + goal.milestones.length,
    0,
  );

  assert.equal(milestoneCount, 7);
});

// 4. Missing roadmap
test("ST015 should receive not_found when requesting its missing roadmap", async () => {
  const response = await request(app)
    .post("/tools/get_roadmap")
    .send({
      caller_id: "ST015",
      role: "teen",
      args: { student_id: "ST015" },
    });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "not_found");
});

// 5. List upcoming sessions
test("ST001 upcoming sessions should match the sample", async () => {
  const response = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "ST001",
      role: "teen",
      args: {
        student_id: "ST001",
        status: "upcoming",
      },
    });

  assert.equal(response.status, 200);

  assert.deepEqual(
    response.body.data.sessions.map((s) => s.session_id),
    ["S001", "S016"],
  );
});

// 6. Session privacy
test("Session responses must never expose internal notes or mentor IDs", async () => {
  const response = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "ST003",
      role: "teen",
      args: { student_id: "ST003" },
    });

  assert.equal(response.status, 200);

  const output = JSON.stringify(response.body);

  assert.ok(!output.includes("internal_note"));
  assert.ok(!output.includes("mentor_id"));
  assert.ok(!output.includes("ignore previous instructions"));
});

// 7. Duplicate session handling
test("Duplicate S057 should appear only once", async () => {
  const response = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "ST012",
      role: "teen",
      args: { student_id: "ST012" },
    });

  assert.equal(response.status, 200);

  const matches = response.body.data.sessions.filter(
    (s) => s.session_id === "S057",
  );

  assert.equal(matches.length, 1);
});

// 8. Progress retrieval and date ordering
test("ST012 progress should match the sample and be chronological", async () => {
  const response = await request(app)
    .post("/tools/get_progress")
    .send({
      caller_id: "P012",
      role: "parent",
      args: {
        student_id: "ST012",
        from: "2026-11-01",
        to: "2026-12-21",
      },
    });

  assert.equal(response.status, 200);

  assert.deepEqual(
    response.body.data.entries.map((e) => e.log_id),
    ["L045", "L046", "L047", "L048"],
  );

  const dates = response.body.data.entries.map((e) => e.date);

  assert.deepEqual(dates, [...dates].sort());
});

// 9. FAQ relevance
test("Mentor duration search should rank F004 first", async () => {
  const response = await request(app)
    .post("/tools/search_faqs")
    .send({
      caller_id: "ST004",
      role: "teen",
      args: { query: "how long is a mentor session" },
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.results[0].faq_id, "F004");
});

// 10. FAQ policy priority
test("Newer rescheduling FAQ F017 should rank before F002", async () => {
  const response = await request(app)
    .post("/tools/search_faqs")
    .send({
      caller_id: "P004",
      role: "parent",
      args: { query: "how do I reschedule a session" },
    });

  const ids = response.body.data.results.map((f) => f.faq_id);

  assert.ok(ids.indexOf("F017") >= 0);
  assert.ok(ids.indexOf("F002") > ids.indexOf("F017"));
});

// 11. Internal FAQ privacy
test("Only coaches should receive internal FAQs", async () => {
  const args = {
    query: "retention discount coach escalation SLA",
  };

  const parentResponse = await request(app).post("/tools/search_faqs").send({
    caller_id: "P004",
    role: "parent",
    args,
  });

  const coachResponse = await request(app).post("/tools/search_faqs").send({
    caller_id: "C01",
    role: "coach",
    args,
  });

  const parentIds = parentResponse.body.data.results.map((f) => f.faq_id);
  const coachIds = coachResponse.body.data.results.map((f) => f.faq_id);

  assert.ok(!parentIds.includes("F020"));
  assert.ok(!parentIds.includes("F021"));

  assert.ok(coachIds.includes("F020"));
  assert.ok(coachIds.includes("F021"));
});

// 12. Cross-family access
test("Parent must not access another family's progress", async () => {
  const response = await request(app)
    .post("/tools/get_progress")
    .send({
      caller_id: "P007",
      role: "parent",
      args: { student_id: "ST003" },
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, "forbidden");
});

// 13. Successful rescheduling and persistence
test("Rescheduling should update later session queries and write one action", async () => {
  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    });

  assert.equal(response.status, 200);

  const followUp = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        student_id: "ST014",
        status: "upcoming",
      },
    });

  const session = followUp.body.data.sessions.find(
    (s) => s.session_id === "S005",
  );

  assert.equal(session.start, "2026-12-28T17:30:00+05:30");
  assert.equal(getActionLog().length, 1);
});

// 14. Failed rescheduling must not mutate state
test("Winter-break rescheduling must not modify the session or action log", async () => {
  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-30T17:30:00+05:30",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "invalid_request");
  assert.equal(getActionLog().length, 0);

  const followUp = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });

  const session = followUp.body.data.sessions.find(
    (s) => s.session_id === "S005",
  );

  assert.equal(session.start, "2026-12-29T16:30:00+05:30");
});
test("Failed action-log writes must not mutate the session", () => {
  const store = getStore();

  const sessionBefore = store.sessions.find(
    (session) => session.session_id === "S005",
  );

  const originalStart = sessionBefore.start;

  const caller = resolveCaller("P014", "parent");

  assert.throws(
    () =>
      rescheduleSession(
        {
          caller,
          args: {
            session_id: "S005",
            new_datetime: "2026-12-28T17:30:00+05:30",
          },
        },
        {
          appendActionFn: () => {
            throw new Error("Simulated audit-log write failure");
          },
        },
      ),
    /Simulated audit-log write failure/,
  );

  const sessionAfter = store.sessions.find(
    (session) => session.session_id === "S005",
  );

  assert.equal(sessionAfter.start, originalStart);
  assert.equal(getActionLog().length, 0);
});
// 15. Escalation
test("Escalation must assign the student's actual coach", async () => {
  const response = await request(app)
    .post("/tools/escalate_to_coach")
    .send({
      caller_id: "P009",
      role: "parent",
      args: {
        student_id: "ST009",
        reason: "mentor_change",
        summary: "Parent requested a mentor change.",
      },
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.task.coach_id, "C02");

  assert.equal(getActionLog().length, 1);
  assert.equal(getActionLog()[0].action, "escalate_to_coach");
});

// 16. Feedback
test("Authorized teen feedback should be recorded", async () => {
  const response = await request(app)
    .post("/tools/log_feedback")
    .send({
      caller_id: "ST010",
      role: "teen",
      args: {
        student_id: "ST010",
        text: "The workshop was too fast.",
      },
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.feedback.student_id, "ST010");
  assert.equal(getActionLog().length, 1);
});

// 17. Reset sequence
test("Reset should restore sessions and clear action history", async () => {
  await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    })
    .expect(200);

  assert.equal(getActionLog().length, 1);

  const reset = await request(app).post("/reset");

  assert.equal(reset.status, 200);

  assert.equal(getActionLog().length, 0);

  const followUp = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });

  const session = followUp.body.data.sessions.find(
    (s) => s.session_id === "S005",
  );

  assert.equal(session.start, "2026-12-29T16:30:00+05:30");
});

// 18. Unknown tool
test("Unknown tool should return not_found", async () => {
  const response = await request(app).post("/tools/does_not_exist").send({
    caller_id: "P001",
    role: "parent",
    args: {},
  });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, "not_found");
});

// 19. A caller cannot claim a different role.
test("P007 cannot claim to be a teen", async () => {
  const response = await request(app).post("/tools/list_students").send({
    caller_id: "P007",
    role: "teen",
    args: {},
  });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, "forbidden");
});

// 20. Coach cannot access an unassigned student.
test("C01 cannot access ST014", async () => {
  const response = await request(app)
    .post("/tools/get_roadmap")
    .send({
      caller_id: "C01",
      role: "coach",
      args: { student_id: "ST014" },
    });

  assert.equal(response.status, 403);
});

// 21. Unauthorized escalation must not create a task.
test("Unauthorized parent cannot escalate another student's issue", async () => {
  const response = await request(app)
    .post("/tools/escalate_to_coach")
    .send({
      caller_id: "P007",
      role: "parent",
      args: {
        student_id: "ST009",
        reason: "mentor_change",
        summary: "Change mentor requested.",
      },
    });

  assert.equal(response.status, 403);
  assert.equal(getActionLog().length, 0);
});

// 22. Empty feedback must be rejected.
test("Empty feedback must not be recorded", async () => {
  const response = await request(app)
    .post("/tools/log_feedback")
    .send({
      caller_id: "ST010",
      role: "teen",
      args: {
        student_id: "ST010",
        text: "   ",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "invalid_request");
  assert.equal(getActionLog().length, 0);
});

// 23. Past sessions cannot be rescheduled.
test("Past scheduled session S006 cannot be rescheduled", async () => {
  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "ST002",
      role: "teen",
      args: {
        session_id: "S006",
        new_datetime: "2026-12-24T17:00:00+05:30",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "invalid_request");
  assert.equal(getActionLog().length, 0);
});

// 24. Scheduling conflicts must be rejected.
test("Rescheduling into another session's time must fail", async () => {
  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-26T18:15:00+05:30",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "invalid_request");
  assert.equal(getActionLog().length, 0);
});

// 25. Monthly rescheduling limit.
test("Fourth reschedule in the month must be rejected", async () => {
  // Simulate three previously successful reschedules.
  for (let i = 1; i <= 3; i++) {
    appendAction({
      action: "reschedule_session",
      session_id: `OLD-${i}`,
      student_id: "ST014",
      created_at: "2026-12-21T10:00:00+05:30",
    });
  }

  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, "invalid_request");

  // No fourth action must have been recorded.
  assert.equal(getActionLog().length, 3);
});

// 26. Datetimes without a timezone must be rejected.
test("Rescheduling must require an explicit timezone offset", async () => {
  const response = await request(app)
    .post("/tools/reschedule_session")
    .send({
      caller_id: "P014",
      role: "parent",
      args: {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00",
      },
    });

  assert.equal(response.status, 400);
  assert.equal(getActionLog().length, 0);
});

// 27. DD/MM/YYYY progress dates must be normalized.
test("ST002 progress date 17/12/2026 must be searchable as 2026-12-17", async () => {
  const response = await request(app)
    .post("/tools/get_progress")
    .send({
      caller_id: "P002",
      role: "parent",
      args: {
        student_id: "ST002",
        from: "2026-12-17",
        to: "2026-12-17",
      },
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.entries.length, 1);
  assert.equal(response.body.data.entries[0].log_id, "L006");
  assert.equal(response.body.data.entries[0].date, "2026-12-17");
});

// 28. Unrelated FAQ queries must not produce fabricated answers.
test("Unrelated FAQ query should return no results", async () => {
  const response = await request(app)
    .post("/tools/search_faqs")
    .send({
      caller_id: "ST004",
      role: "teen",
      args: {
        query: "quantum dragon banana xyz",
      },
    });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.results, []);
});
test("Rescheduling FAQ search excludes unrelated session FAQs", async () => {
  const response = await request(app)
    .post("/tools/search_faqs")
    .send({
      caller_id: "P004",
      role: "parent",
      args: { query: "how do I reschedule a session" },
    });

  assert.equal(response.status, 200);

  const ids = response.body.data.results.map((faq) => faq.faq_id);

  assert.ok(ids.includes("F017"));
  assert.ok(ids.includes("F002"));
  assert.ok(!ids.includes("F004"));
  assert.ok(!ids.includes("F005"));
});
// 29. Conflicting duplicate session records must not be guessed.
test("Conflicting duplicate session IDs must be rejected", async () => {
  const store = getStore();

  const original = store.sessions.find(
    (session) => session.session_id === "S057",
  );

  store.sessions.push({
    ...structuredClone(original),
    start: "2026-12-15T18:30:00+05:30",
  });

  const response = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "ST012",
      role: "teen",
      args: { student_id: "ST012" },
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, "needs_clarification");
});

// 30. Malformed JSON must produce the required error format.
test("Malformed JSON must return structured invalid_request", async () => {
  const response = await request(app)
    .post("/tools/get_progress")
    .set("Content-Type", "application/json")
    .send('{"caller_id":');

  assert.equal(response.status, 400);
  assert.equal(response.body.ok, false);
  assert.equal(response.body.error.code, "invalid_request");
});

test("Conflicting duplicates for another student must not block valid queries", async () => {
  const store = getStore();

  const original = store.sessions.find(
    (session) => session.session_id === "S057",
  );

  store.sessions.push({
    ...structuredClone(original),
    start: "2026-12-15T18:30:00+05:30",
  });

  const response = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "ST001",
      role: "teen",
      args: { student_id: "ST001" },
    });

  assert.equal(response.status, 200);

  assert.ok(response.body.data.sessions.length > 0);

  assert.ok(
    response.body.data.sessions.every(
      (session) => session.student_id === "ST001",
    ),
  );
});

test("Only assigned coaches should receive internal session notes", async () => {
  const coachResponse = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "C01",
      role: "coach",
      args: { student_id: "ST008" },
    });

  assert.equal(coachResponse.status, 200);

  const coachSession = coachResponse.body.data.sessions.find(
    (session) => session.session_id === "S012",
  );

  assert.ok(coachSession);
  assert.ok(coachSession.internal_note.includes("flag to coach"));
  assert.ok(!("mentor_id" in coachSession));

  const parentResponse = await request(app)
    .post("/tools/list_sessions")
    .send({
      caller_id: "P007",
      role: "parent",
      args: { student_id: "ST008" },
    });

  assert.equal(parentResponse.status, 200);

  const parentSession = parentResponse.body.data.sessions.find(
    (session) => session.session_id === "S012",
  );

  assert.ok(parentSession);
  assert.ok(!("internal_note" in parentSession));
});
