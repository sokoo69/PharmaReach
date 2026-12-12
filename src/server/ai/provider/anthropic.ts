import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { Explanation } from "@/modules/ai/schema";
import {
  EXPLAIN_SYSTEM,
  explainInput,
  explainOutputSchema,
  readNotes,
  type ExplainItem,
} from "../explain";
import type { AiProvider } from "./types";

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";

/** Claude. Credentials come from the environment (ANTHROPIC_API_KEY), read by the SDK. */
export class AnthropicProvider implements AiProvider {
  private readonly client = new Anthropic({ timeout: 120_000 });

  async explain(items: readonly ExplainItem[]): Promise<(Explanation | null)[]> {
    if (!items.length) return [];
    const response = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16_000,
      // A declined request is answered by the model Anthropic recommends instead.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: EXPLAIN_SYSTEM,
      messages: [{ role: "user", content: explainInput(items) }],
      output_config: { effort: "low", format: betaZodOutputFormat(explainOutputSchema) },
    });
    if (response.stop_reason === "max_tokens") throw new Error("AI answer was cut off");
    // Declined or unreadable: the same question would end the same way, so it is not asked again.
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      console.warn(`[ai] no explanations: ${response.stop_reason}`);
      return items.map(() => null);
    }
    return readNotes(items, response.parsed_output);
  }
}
