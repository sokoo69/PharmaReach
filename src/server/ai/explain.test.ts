import { describe, expect, it } from "vitest";
import { accept, explainInput, explainKey, readNotes, type ExplainItem } from "./explain";

const item: ExplainItem = {
  specialty: "Cardiology",
  score: 72,
  factors: {
    class: { points: 35, value: "A" },
    orders: { points: 20, ahead: 67 },
    response: { points: 12, positive: 2, neutral: 1, negative: 1 },
    access: { points: 5, visits: 4, expected: 12 },
  },
};
const en = "Class A and good nearby orders lift the score to 72. Only 4 of 12 visits were done.";
const bn = "শ্রেণি A আর আশপাশের অর্ডার স্কোর ৭২-এ তুলেছে। ১২টির মধ্যে ৪টি ভিজিট হয়েছে।";

describe("accept", () => {
  it("takes a note that keeps to the facts", () => {
    expect(accept(item, { en: ` ${en} `, bn })).toEqual({ en, bn });
  });

  it("refuses numbers that were not given, in either script", () => {
    expect(accept(item, { en: `${en} Sales may rise by 25%.`, bn })).toBeNull();
    expect(accept(item, { en, bn: `${bn} বিক্রি ২৫% বাড়বে।` })).toBeNull();
  });

  it("refuses the wrong language, empty and overlong notes, and a missing one", () => {
    expect(accept(item, { en: bn, bn })).toBeNull();
    expect(accept(item, { en, bn: en })).toBeNull();
    expect(accept(item, { en: "", bn })).toBeNull();
    expect(accept(item, { en: en.repeat(10), bn })).toBeNull();
    expect(accept(item, undefined)).toBeNull();
  });
});

it("matches notes to doctors by ref, whatever their order", () => {
  const other = { ...item, score: 40 };
  const notes = [
    { ref: "D9", en, bn },
    { ref: "D1", en, bn },
  ];
  expect(readNotes([item, other], { notes })).toEqual([{ en, bn }, null]);
});

it("changes the key with the facts only", () => {
  expect(explainKey(item)).toBe(explainKey(structuredClone(item)));
  expect(explainKey({ ...item, score: 73 })).not.toBe(explainKey(item));
  // The doctor is a number to the model.
  expect(JSON.parse(explainInput([item]))[0]).toMatchObject({ ref: "D1", specialty: "Cardiology" });
});
