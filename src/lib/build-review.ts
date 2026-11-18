/** Shapes the AI's pre-build review into a safe, small result the builder can show. */
export type BuildQuestion = { question: string; options: string[] };
export type BuildReview = { clear: boolean; approach: string; questions: BuildQuestion[] };

export function parseBuildReview(raw: string): BuildReview {
  const fallback: BuildReview = { clear: true, approach: "", questions: [] };
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return fallback;
  let obj: any;
  try { obj = JSON.parse(match[0]); } catch { return fallback; }
  const questions: BuildQuestion[] = Array.isArray(obj?.questions)
    ? obj.questions
        .filter((q: any) => typeof q?.question === "string" && Array.isArray(q?.options))
        .slice(0, 3)
        .map((q: any) => ({
          question: String(q.question).slice(0, 200),
          options: q.options.filter((o: any) => typeof o === "string" && o.trim()).slice(0, 4).map((o: string) => o.slice(0, 80)),
        }))
        .filter((q: BuildQuestion) => q.options.length >= 2)
    : [];
  const approach = typeof obj?.approach === "string" ? obj.approach.slice(0, 800) : "";
  return { clear: obj?.clear === false && questions.length > 0 ? false : true, approach, questions: obj?.clear === false ? questions : [] };
}

/** Folds the user's picked answers into the build instruction. */
export function withAnswers(instruction: string, answers: { question: string; answer: string }[]): string {
  if (!answers.length) return instruction;
  return `${instruction}\n\nThe user answered these questions before building:\n${answers.map((a) => `- ${a.question} → ${a.answer}`).join("\n")}`;
}
