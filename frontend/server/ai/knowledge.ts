import { readFileSync } from "node:fs";
import path from "node:path";
import { cosineSimilarity, embed, embedMany, generateText } from "ai";
import { requireAuthenticated, type Caller } from "../auth/session";
import { aiUnavailable, invalidRequest } from "../errors";
import { chatModel, embeddingModel } from "./models";

// RAG over the hand-written policy file. Each "## " section becomes one document, embedded with
// Gemini and kept in memory. Answers use only the retrieved sections.
// shortcut: embeddings are rebuilt once per server instance (a dozen short sections); store them in
// PostgreSQL with pgvector if the knowledge base grows or cold starts get slow.

const POLICY_FILE = path.join(process.cwd(), "server", "knowledge", "shuttleflow-policies.md");
const TOP_K = 3;
const MAX_QUESTION_LENGTH = 500;

const ANSWER_PROMPT = `You answer questions about ShuttleFlow and its partner gyms using ONLY the policy context provided.
If the context does not contain the answer, say you don't know and suggest emailing
support@shuttleflow.com. Never invent rules, prices or times. Keep the answer short.`;

export type Section = { title: string; text: string };

/** One document per "## " section, titled by its heading. */
export function sections(): Section[] {
  return readFileSync(POLICY_FILE, "utf8")
    .split("\n## ")
    .filter((part) => !part.startsWith("# ")) // the file title and intro
    .map((part) => ({ title: part.split("\n", 1)[0].trim(), text: `## ${part.trim()}` }));
}

type Store = { sections: Section[]; embeddings: number[][] };
let store: Promise<Store> | undefined;

function loadStore(): Promise<Store> {
  store ??= (async () => {
    const all = sections();
    const { embeddings } = await embedMany({ model: embeddingModel(), values: all.map((s) => s.text) });
    console.info("Policy knowledge loaded");
    return { sections: all, embeddings };
  })();
  // No key or Gemini down: forget the failure so the next question retries the load.
  store.catch(() => (store = undefined));
  return store;
}

/** The TOP_K sections most similar to the question, best first. */
export async function search(question: string): Promise<Section[]> {
  const { sections: all, embeddings } = await loadStore();
  const { embedding } = await embed({ model: embeddingModel(), value: question });
  return all
    .map((section, i) => ({ section, score: cosineSimilarity(embedding, embeddings[i]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)
    .map((ranked) => ranked.section);
}

const context = (found: Section[]) => found.map((section) => section.text).join("\n\n");

/** POST /api/ai/ask: a grounded answer plus the section titles it came from. */
export async function ask(question: string | null, caller: Caller) {
  requireAuthenticated(caller);
  if (!question?.trim()) throw invalidRequest("question must not be blank.");
  if (question.length > MAX_QUESTION_LENGTH) {
    throw invalidRequest(`question must be at most ${MAX_QUESTION_LENGTH} characters.`);
  }
  try {
    const found = await search(question);
    const { text } = await generateText({
      model: chatModel(),
      instructions: ANSWER_PROMPT,
      prompt: `Policy context:\n${context(found)}\n\nQuestion: ${question}`,
    });
    return { answer: text, sources: found.map((section) => section.title) };
  } catch (error) {
    // Name only: the message could echo the prompt or the key.
    console.warn(`Policy answer failed: ${(error as Error).name}`);
    throw aiUnavailable();
  }
}

/** Chat-agent tool: the most relevant policy sections as text; never throws. */
export async function lookupPolicy(question: string): Promise<string> {
  try {
    const found = await search(question);
    return found.length === 0 ? "No matching policy found." : context(found);
  } catch (error) {
    // A policy lookup failure must not fail the whole chat turn (and any booking step in it).
    console.warn(`Policy lookup failed: ${(error as Error).name}`);
    return "Policy lookup is unavailable right now.";
  }
}
