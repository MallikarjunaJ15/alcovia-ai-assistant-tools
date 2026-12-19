import { z } from "zod";

import { getStore } from "../data/store.js";
import { ToolError } from "../utils/ToolError.js";

const argsSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
  })
  .strict();

const stopWords = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "do",
  "does",
  "how",
  "what",
  "when",
  "where",
  "can",
  "i",
  "to",
  "of",
  "my",
  "me",
  "for",
  "and",
  "session",
]);

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !stopWords.has(word));
}

export function searchFaqs({ caller, args }) {
  // 1. Validate query.
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    throw new ToolError(
      "invalid_request",
      "A non-empty FAQ search query is required.",
    );
  }

  const queryTokens = [...new Set(tokenize(parsed.data.query))];

  if (queryTokens.length === 0) {
    throw new ToolError(
      "invalid_request",
      "Please provide meaningful search terms.",
    );
  }

  const { faqs } = getStore();

  // 2. Apply audience restrictions before searching.
  const visibleFaqs = faqs.filter(
    (faq) =>
      faq.audience === "all" ||
      (faq.audience === "internal" && caller.role === "coach"),
  );

  // 3. Calculate relevance.
  const rankedResults = visibleFaqs.map((faq) => {
    const questionTokens = new Set(tokenize(faq.question));
    const answerTokens = new Set(tokenize(faq.answer));

    let score = 0;

    for (const token of queryTokens) {
      if (questionTokens.has(token)) {
        score += 2;
      } else if (answerTokens.has(token)) {
        score += 1;
      }
    }

    return {
      faq,
      score: score / (queryTokens.length * 2),
    };
  });

  // 4. Reject results that do not sufficiently match.
  const relevantResults = rankedResults
    .filter((result) => result.score >= 0.35)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.faq.updated_at.localeCompare(a.faq.updated_at) ||
        a.faq.faq_id.localeCompare(b.faq.faq_id),
    );

  // 5. Return only the approved response fields.
  return {
    results: relevantResults.map(({ faq }) => ({
      faq_id: faq.faq_id,
      question: faq.question,
      answer: faq.answer,
      updated_at: faq.updated_at,
    })),
  };
}
