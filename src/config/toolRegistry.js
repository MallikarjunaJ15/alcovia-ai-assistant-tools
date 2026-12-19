import { getProgress } from "../tools/getProgress.js";
import { listStudents } from "../tools/listStudents.js";
import { getRoadmap } from "../tools/getRoadmap.js";
import { listSessions } from "../tools/listSessions.js";
import { searchFaqs } from "../tools/searchFaqs.js";
import { rescheduleSession } from "../tools/rescheduleSession.js";
import { escalateToCoach } from "../tools/escalateToCoach.js";
import { logFeedback } from "../tools/logFeedback.js";
export const toolRegistry = {
  get_progress: getProgress,
  list_students: listStudents,
  get_roadmap: getRoadmap,
  list_sessions: listSessions,
  search_faqs: searchFaqs,
  reschedule_session: rescheduleSession,
  escalate_to_coach: escalateToCoach,
  log_feedback: logFeedback,
};
