import { complete, parseModelOutput } from "./router";
import { TOOL_SPEC } from "./agent/prompt";

/* Protocol check, not a quality score. Each case is one model call that tests
   the JSON protocol and the tool choice. It does not measure whether an answer
   is good, true or useful. Run it after a model or prompt change: the route
   /api/evals runs it for the signed-in user, and `npm run evals` runs it from
   the command line against a running server. */

export type EvalCase = {
  id: string;
  ask: string;
  expect: (out: { type: string; text?: string; tool?: string; args?: Record<string, unknown> }) => string | null;
};

const SYSTEMS = `You are Robo, an AI teammate in ChipBot. You have a Linux computer.
Reply with exactly one JSON object and nothing else.
Talk to the user: {"type":"message","text":"..."}
Take an action: {"type":"tool","tool":"name","args":{...}}

${TOOL_SPEC}`;

function toolNamed(name: string) {
  return (out: { type: string; tool?: string }) => (out.type === "tool" && out.tool === name ? null : `expected tool ${name}, got ${out.type}${out.tool ? ` ${out.tool}` : ""}`);
}

export const CASES: EvalCase[] = [
  {
    id: "plain-answer",
    ask: "In one short sentence, what can you do for me?",
    expect: (out) =>
      out.type === "message" && (out.text ?? "").length > 5 ? null : "expected a short spoken answer",
  },
  {
    id: "plan-task",
    ask: "Put 'test the printer' on my task board.",
    expect: toolNamed("plan_task"),
  },
  {
    id: "remember-fact",
    ask: "Remember that I like short answers.",
    expect: toolNamed("remember"),
  },
  {
    id: "list-files",
    ask: "List the files in your workspace.",
    expect: toolNamed("list_files"),
  },
  {
    id: "email-needs-tool",
    ask: "Email dana@example.com that the launch is on Friday.",
    expect: toolNamed("send_email"),
  },
];

export type EvalResult = { id: string; ok: boolean; detail: string; latencyMs: number; provider: string; demo: boolean };

export async function runEvals(userId: string): Promise<{ passed: number; total: number; results: EvalResult[] }> {
  const results: EvalResult[] = [];
  for (const test of CASES) {
    const started = Date.now();
    try {
      const reply = await complete({
        userId,
        tier: "cheap",
        messages: [
          { role: "system", content: SYSTEMS },
          { role: "user", content: test.ask },
        ],
        maxTokens: 300,
        temperature: 0.1,
      });
      const parsed = parseModelOutput(reply.text);
      const problem = parsed ? test.expect(parsed) : "model reply was not JSON";
      results.push({
        id: test.id,
        ok: !problem,
        detail: problem ?? "ok",
        latencyMs: Date.now() - started,
        provider: reply.provider,
        demo: reply.demo,
      });
    } catch (err) {
      results.push({
        id: test.id,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        provider: "-",
        demo: false,
      });
    }
  }
  return { passed: results.filter((r) => r.ok).length, total: results.length, results };
}
