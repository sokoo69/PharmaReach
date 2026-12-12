import { AnthropicProvider } from "./anthropic";
import type { AiProvider } from "./types";

export type { AiProvider } from "./types";

let provider: AiProvider | undefined;

/** Sending data to an AI service is opt-in: AI_PROVIDER is "off" unless set. */
export const aiEnabled = (): boolean => (process.env.AI_PROVIDER || "off") !== "off";

/** Selected by AI_PROVIDER; null = off (scores and suggestions work without it). */
export function getAiProvider(): AiProvider | null {
  if (!aiEnabled()) return null;
  if (process.env.AI_PROVIDER !== "anthropic")
    throw new Error(`Unknown AI_PROVIDER: ${process.env.AI_PROVIDER}`);
  provider ??= new AnthropicProvider();
  return provider;
}
