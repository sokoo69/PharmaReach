import { useFormatter } from "next-intl";

/** A number in the reader's numerals. Never render one directly (npm run check:ui-text). */
export function Num({ value, empty = "—" }: { value: number | null | undefined; empty?: string }) {
  const format = useFormatter();
  return value === null || value === undefined ? empty : format.number(value);
}
