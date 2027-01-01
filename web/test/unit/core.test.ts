import { describe, expect, it } from "vitest";
import { fromUnits, toUnits } from "../../src/core/amounts";
import { donation, vote } from "../../src/core/examples";
import { findConcerns, totalSent } from "../../src/core/inspect";
import { decodeLink, encodeLink, parseLink } from "../../src/core/link";
import { toScVal } from "../../src/core/values";

describe("amounts", () => {
  it("convert without losing precision", () => {
    expect(toUnits("5.25", 7)).toBe(52_500_000n);
    expect(fromUnits(52_500_000n, 7)).toBe("5.25");
    expect(fromUnits(1n, 7)).toBe("0.0000001");
    expect(fromUnits(3n, 0)).toBe("3");
  });
  it("reject text that is not a plain amount", () => {
    for (const bad of ["", "-1", "1e5", "1,5", "0.00000001"]) {
      expect(() => toUnits(bad, 7)).toThrow();
    }
  });
});

describe("links", () => {
  it("survive the round trip, accents included", () => {
    const link = { ...vote, title: "Elección del barrio Ñuñoa" };
    expect(decodeLink(encodeLink(link))).toEqual(link);
  });
  it("ignore other pages and reject damaged data", () => {
    expect(decodeLink("#create")).toBeNull();
    expect(() => decodeLink("#/a/not-json")).toThrow(/damaged/);
    expect(() => decodeLink(encodeLink(donation).slice(0, -9))).toThrow(/damaged/);
  });
  it("must carry a spending limit and a real contract", () => {
    expect(() => parseLink({ ...donation, spend: [] })).toThrow(/limit/);
    expect(() => parseLink({ ...donation, contract: "C123" })).toThrow(/contract/);
  });
  it("drop fields they do not know", () => {
    expect(parseLink({ ...donation, trusted: true })).not.toHaveProperty("trusted");
  });
});

describe("values", () => {
  it("check the range of each integer type", () => {
    expect(() => toScVal("u32", "4294967296")).toThrow(/fit/);
    expect(() => toScVal("u32", "-1")).toThrow(/fit/);
    expect(toScVal("i32", "-1")).toBeDefined();
  });
  it("reject invalid addresses", () => {
    expect(() => toScVal("address", "GABC")).toThrow();
  });
});

describe("inspection of what a signature allows", () => {
  const allowed = { guard: "GUARD", target: "SHOP", fn: "buy", tokens: ["XLM"] };
  const call = (contract: string, fn: string, args: unknown[] = []) => ({ contract, fn, args });

  it("accepts the announced call and listed tokens", () => {
    const calls = [call("GUARD", "execute"), call("SHOP", "buy"), call("XLM", "transfer")];
    expect(findConcerns(calls, allowed)).toEqual([]);
  });
  it("flags everything else", () => {
    const calls = [
      call("USDC", "transfer"),
      call("XLM", "approve"),
      call("BANK", "withdraw"),
      call("SHOP", "sell_everything"),
      "deploy" as const,
    ];
    expect(findConcerns(calls, allowed).map((concern) => concern.kind)).toEqual([
      "unlisted-token",
      "approval",
      "other-contract",
      "other-contract",
      "deploys-contract",
    ]);
  });
  it("adds up only what the signer sends", () => {
    const calls = [
      call("XLM", "transfer", ["ME", "A", 5n]),
      call("XLM", "transfer", ["ME", "B", 7n]),
      call("XLM", "transfer", ["SHOP", "ME", 100n]),
    ];
    expect(totalSent(calls, "XLM", "ME")).toBe(12n);
  });
});
