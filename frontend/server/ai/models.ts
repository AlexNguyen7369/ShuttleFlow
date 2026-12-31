import { createGoogle } from "@ai-sdk/google";

// The only place that knows which LLM provider is used. Tests replace this module with mock models.
const google = createGoogle({ apiKey: process.env.GEMINI_API_KEY });

export const chatModel = () => google(process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite");

export const embeddingModel = () =>
  google.embeddingModel(process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001");
