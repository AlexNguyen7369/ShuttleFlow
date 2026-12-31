import { MockEmbeddingModelV4, MockLanguageModelV4 } from "ai/test";

// Offline stand-ins for Gemini. A test file activates them with:
//   vi.mock("@/server/ai/models", () => import("./mock-models"));

type Generate = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doGenerate"];
type Step = string | { tool: string; input: object } | Error;

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** What the chat model does next: reply with text, call a tool, or fail. One entry per model call. */
export const script: Step[] = [];
/** Every prompt the chat model received, newest last. */
export const prompts: unknown[] = [];

/** Set above 0 to make each model call take that long, so requests overlap. */
export const timing = { delayMs: 0 };

const generate = (async (options: { prompt: unknown }) => {
  prompts.push(options.prompt);
  if (timing.delayMs) await new Promise((resolve) => setTimeout(resolve, timing.delayMs));
  const step = script.shift() ?? "OK";
  if (step instanceof Error) throw step;
  if (typeof step === "string") {
    return { content: [{ type: "text", text: step }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
  }
  return {
    content: [{ type: "tool-call", toolCallId: `call-${prompts.length}`, toolName: step.tool, input: JSON.stringify(step.input) }],
    finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [],
  };
}) as unknown as Generate;

export const chatModel = () => new MockLanguageModelV4({ doGenerate: generate });

/** A bag-of-words vector, so similar wording ranks higher. */
export function vector(text: string): number[] {
  const out = new Array<number>(512).fill(0);
  for (const word of text.toLowerCase().split(/[^a-z]+/)) {
    if (word.length <= 3) continue;
    // Crude stemming so "cancel", "cancelled" and "cancellation" share a dimension.
    let hash = 0;
    for (const char of word.slice(0, 6)) hash = (hash * 31 + char.charCodeAt(0)) % 512;
    out[hash]++;
  }
  return out;
}

export const embedding = { fail: false, calls: 0 };

export const embeddingModel = () => new MockEmbeddingModelV4({
  maxEmbeddingsPerCall: 100,
  doEmbed: async ({ values }) => {
    embedding.calls++;
    if (embedding.fail) throw new Error("embedding service down");
    return { embeddings: values.map(vector), warnings: [] };
  },
});
