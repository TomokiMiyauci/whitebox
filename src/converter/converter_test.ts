import { describe, expect, it } from "bun:test";
import {
  booleanConverter,
  nullableNumberConverter,
  nullableStringConverter,
} from "./converter.ts";

describe("nullableStringConverter", () => {
  describe("toProperty", () => {
    it("should preserve string values", () => {
      expect(nullableStringConverter.toProperty("hello")).toBe("hello");
      expect(nullableStringConverter.toProperty("")).toBe("");
    });

    it("should return null for an absent attribute", () => {
      expect(nullableStringConverter.toProperty(null)).toBeNull();
    });
  });

  describe("toAttribute", () => {
    it("should preserve string values", () => {
      expect(nullableStringConverter.toAttribute("hello")).toBe("hello");
      expect(nullableStringConverter.toAttribute("")).toBe("");
    });

    it("should return null for null values", () => {
      expect(nullableStringConverter.toAttribute(null)).toBeNull();
    });
  });
});

describe("booleanConverter", () => {
  describe("toProperty", () => {
    it("should return false for an absent attribute", () => {
      expect(booleanConverter.toProperty(null)).toBe(false);
    });

    it("should return true for a present attribute", () => {
      expect(booleanConverter.toProperty("")).toBe(true);
      expect(booleanConverter.toProperty("true")).toBe(true);
      expect(booleanConverter.toProperty("false")).toBe(true);
      expect(booleanConverter.toProperty("anything")).toBe(true);
    });
  });

  describe("toAttribute", () => {
    it("should return an empty string for true", () => {
      expect(booleanConverter.toAttribute(true)).toBe("");
    });

    it("should return null for false", () => {
      expect(booleanConverter.toAttribute(false)).toBeNull();
    });
  });
});

describe("nullableNumberConverter", () => {
  describe("toProperty", () => {
    it("should convert numeric strings to numbers", () => {
      expect(nullableNumberConverter.toProperty("123")).toBe(123);
      expect(nullableNumberConverter.toProperty("-12.5")).toBe(-12.5);
      expect(nullableNumberConverter.toProperty("0")).toBe(0);
    });

    it("should return null for an absent attribute", () => {
      expect(nullableNumberConverter.toProperty(null)).toBeNull();
    });

    it("should return NaN for invalid numeric strings", () => {
      expect(Number.isNaN(nullableNumberConverter.toProperty("invalid"))).toBe(
        true,
      );
    });

    it("should convert an empty string to zero", () => {
      expect(nullableNumberConverter.toProperty("")).toBe(0);
    });
  });

  describe("toAttribute", () => {
    it("should convert numbers to strings", () => {
      expect(nullableNumberConverter.toAttribute(123)).toBe("123");
      expect(nullableNumberConverter.toAttribute(-12.5)).toBe("-12.5");
      expect(nullableNumberConverter.toAttribute(0)).toBe("0");
    });

    it("should return null for null values", () => {
      expect(nullableNumberConverter.toAttribute(null)).toBeNull();
    });

    it("should convert NaN to its string representation", () => {
      expect(nullableNumberConverter.toAttribute(NaN)).toBe("NaN");
    });

    it("should convert Infinity to its string representation", () => {
      expect(nullableNumberConverter.toAttribute(Infinity)).toBe("Infinity");
    });
  });
});
