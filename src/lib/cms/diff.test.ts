import { describe, expect, it } from "vitest";

import { planListPublish, singletonChanged, withoutMeta } from "./diff";

describe("planListPublish", () => {
  const current = [
    { id: "a", question: "Q1", answer: "A1", order: 10, updatedAt: "2026-01-01T00:00:00.000Z" },
    { id: "b", question: "Q2", answer: "A2", order: 20 },
  ];

  it("adds, edits, reorders and deletes", () => {
    const draft = [
      { id: "b", question: "Q2", answer: "A2", order: 10 },
      { id: "a", question: "Q1", answer: "A1 edited", order: 20 },
      { id: "c", question: "Q3", answer: "A3", order: 30 },
    ];
    expect(planListPublish(draft, current)).toEqual({
      upserts: [
        { id: "b", data: { question: "Q2", answer: "A2", order: 10 } },
        { id: "a", data: { question: "Q1", answer: "A1 edited", order: 20 } },
        { id: "c", data: { question: "Q3", answer: "A3", order: 30 } },
      ],
      deletes: [],
    });
    expect(planListPublish([draft[0]], current).deletes).toEqual(["a"]);
  });

  it("skips unchanged items and ignores updatedAt", () => {
    const unchanged = current.map((item) => ({ ...withoutMeta(item), id: item.id }));
    expect(planListPublish(unchanged, current)).toEqual({
      upserts: [],
      deletes: [],
    });
  });

  it("detects singleton changes", () => {
    expect(singletonChanged({ a: 1 }, null)).toBe(true);
    expect(singletonChanged({ a: 1 }, { a: 1, updatedAt: "x" })).toBe(false);
    expect(singletonChanged({ a: 2 }, { a: 1 })).toBe(true);
  });
});
