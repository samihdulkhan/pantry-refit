import { describe, expect, it } from "vitest";
import { addDays, expiryStatus, formatDate, today } from "@/lib/expiry";

describe("expiryStatus", () => {
  it.each([
    ["2026-12-26", "expired"],
    ["2026-12-27", "soon"],
    ["2027-01-03", "soon"],
    ["2027-01-04", null],
    [null, null],
  ])("marks %s as %s on 2026-12-27", (expiresOn, status) => {
    expect(expiryStatus(expiresOn, "2026-12-27")).toBe(status);
  });
});

it("changes day at midnight Eastern time, in winter and summer", () => {
  expect(today(new Date("2026-12-28T04:59:00Z"))).toBe("2026-12-27");
  expect(today(new Date("2026-12-28T05:00:00Z"))).toBe("2026-12-28");
  expect(today(new Date("2026-07-01T03:59:00Z"))).toBe("2026-06-30");
  expect(today(new Date("2026-07-01T04:00:00Z"))).toBe("2026-07-01");
});

it("adds days and shows dates without shifting them", () => {
  expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
  expect(formatDate("2026-12-30")).toBe("Dec 30, 2026");
});
