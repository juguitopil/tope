import { StrKey } from "@stellar/stellar-sdk";
import { VALUE_TYPES, type ValueType } from "./values";

/** Where the value of one argument comes from. */
export type LinkArg = { name: string; type: ValueType } & (
  | { from: "signer" }
  | { from: "link"; value: string }
  | { from: "person"; label: string }
);

export interface TokenAmount {
  token: string;
  /** Integer units, as text because JSON has no bigint. */
  units: string;
}

export interface ActionLink {
  v: 1;
  title: string;
  note: string;
  contract: string;
  fn: string;
  args: LinkArg[];
  /** The most that may leave the signer's wallet. Never empty. */
  spend: TokenAmount[];
  /** The least that must arrive in the signer's wallet. */
  receive: TokenAmount[];
}

const PREFIX = "#/a/";
const MAX_ENCODED_LENGTH = 6000;

export function encodeLink(link: ActionLink): string {
  const bytes = new TextEncoder().encode(JSON.stringify(parseLink(link)));
  const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  return PREFIX + base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Returns null when the hash is not an action link, and throws when it is a broken one. */
export function decodeLink(hash: string): ActionLink | null {
  if (!hash.startsWith(PREFIX)) return null;
  if (hash.length > MAX_ENCODED_LENGTH) throw new Error("This link is too long");
  try {
    const base64 = hash.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return parseLink(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch (cause) {
    throw new Error("This link is damaged or incomplete", { cause });
  }
}

type Fields = Record<string, unknown>;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function text(fields: Fields, key: string, max: number, min = 0): string {
  const value = fields[key];
  check(typeof value === "string", `${key} must be text`);
  check(value.length >= min && value.length <= max, `${key} has the wrong length`);
  return value;
}

function list<T>(value: unknown, max: number, parse: (item: Fields) => T): T[] {
  check(Array.isArray(value) && value.length <= max, "expected a short list");
  return value.map((item) => {
    check(item && typeof item === "object", "expected an object");
    return parse(item as Fields);
  });
}

function contractId(fields: Fields, key: string): string {
  const id = text(fields, key, 56);
  check(StrKey.isValidContract(id), `${key} is not a contract`);
  return id;
}

function parseAmount(fields: Fields): TokenAmount {
  const units = text(fields, "units", 38, 1);
  check(/^\d+$/.test(units), "units must be a whole number");
  return { token: contractId(fields, "token"), units };
}

function parseArg(fields: Fields): LinkArg {
  const name = text(fields, "name", 64, 1);
  const type = fields.type as ValueType;
  check(VALUE_TYPES.includes(type), "unsupported argument type");
  switch (fields.from) {
    case "signer":
      check(type === "address", "only an address can be the signer");
      return { name, type, from: "signer" };
    case "link":
      return { name, type, from: "link", value: text(fields, "value", 500) };
    case "person":
      return { name, type, from: "person", label: text(fields, "label", 80, 1) };
    default:
      throw new Error("unknown argument source");
  }
}

/** Links come from strangers, so every field is checked and unknown ones are dropped. */
export function parseLink(input: unknown): ActionLink {
  check(input && typeof input === "object", "expected an object");
  const fields = input as Fields;
  check(fields.v === 1, "unsupported link version");
  const spend = list(fields.spend, 8, parseAmount);
  check(spend.length > 0, "a link needs a spending limit");
  return {
    v: 1,
    title: text(fields, "title", 80, 1),
    note: text(fields, "note", 240),
    contract: contractId(fields, "contract"),
    fn: text(fields, "fn", 32, 1),
    args: list(fields.args, 10, parseArg),
    spend,
    receive: list(fields.receive, 8, parseAmount),
  };
}
