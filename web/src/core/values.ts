import { nativeToScVal, StrKey, type xdr } from "@stellar/stellar-sdk";

/** Argument types a link can carry. Anything else is refused, never guessed. */
export const VALUE_TYPES = [
  "address", "i128", "u128", "u64", "i64", "u32", "i32", "bool", "string", "symbol",
] as const;
export type ValueType = (typeof VALUE_TYPES)[number];

const INTEGER_BITS: Partial<Record<ValueType, number>> = {
  i128: 128, u128: 128, u64: 64, i64: 64, u32: 32, i32: 32,
};

export const isInteger = (type: ValueType) => type in INTEGER_BITS;

export function isAddress(text: string): boolean {
  return StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text);
}

function parseInteger(type: ValueType, text: string): bigint {
  if (!/^-?\d+$/.test(text)) throw new Error(`"${text}" is not a whole number`);
  const value = BigInt(text);
  const bits = BigInt(INTEGER_BITS[type]!);
  const signed = type.startsWith("i");
  const max = (1n << (signed ? bits - 1n : bits)) - 1n;
  const min = signed ? -max - 1n : 0n;
  if (value < min || value > max) throw new Error(`${text} does not fit in ${type}`);
  return value;
}

export function toScVal(type: ValueType, text: string): xdr.ScVal {
  if (isInteger(type)) {
    const value = parseInteger(type, text);
    const small = type === "u32" || type === "i32";
    return nativeToScVal(small ? Number(value) : value, { type });
  }
  switch (type) {
    case "address":
      if (!isAddress(text)) throw new Error("That is not a Stellar address");
      return nativeToScVal(text, { type });
    case "bool":
      if (text !== "true" && text !== "false") throw new Error("Choose yes or no");
      return nativeToScVal(text === "true");
    case "symbol":
      if (!/^\w{1,32}$/.test(text)) throw new Error("Use letters, numbers and _ only");
      return nativeToScVal(text, { type });
    default:
      return nativeToScVal(text, { type: "string" });
  }
}
