import type { Explanation } from "@/modules/ai/schema";
import type { ExplainItem } from "../explain";

export interface AiProvider {
  /** One explanation per item, in order; null where none is fit to show. Throws when unreachable. */
  explain(items: readonly ExplainItem[]): Promise<(Explanation | null)[]>;
}
