import type { buildInvocationTree } from "@stellar/stellar-sdk";

type InvocationTree = ReturnType<typeof buildInvocationTree>;

/** One contract call the signer's authorization would allow. */
export interface ContractCall {
  contract: string;
  fn: string;
  args: unknown[];
}
export type AuthorizedCall = ContractCall | "deploy";

export type Concern =
  | { kind: "approval"; contract: string }
  | { kind: "unlisted-token"; contract: string }
  | { kind: "other-contract"; contract: string; fn: string }
  | { kind: "deploys-contract" };

const SPENDING = new Set(["transfer", "burn"]);

export function flatten(tree: InvocationTree): AuthorizedCall[] {
  const own: AuthorizedCall =
    "source" in tree.args
      ? { contract: tree.args.source, fn: tree.args.function, args: tree.args.args }
      : "deploy";
  return [own, ...tree.invocations.flatMap(flatten)];
}

/**
 * The guard only watches the tokens listed in the link. This closes the gap:
 * everything the signature allows must be the announced call or a transfer of
 * a listed token.
 */
export function findConcerns(
  calls: AuthorizedCall[],
  allowed: { guard: string; target: string; fn: string; tokens: string[] },
): Concern[] {
  return calls.flatMap((call): Concern[] => {
    if (call === "deploy") return [{ kind: "deploys-contract" }];
    const { contract, fn } = call;
    if (contract === allowed.guard && fn === "execute") return [];
    if (fn === "approve") return [{ kind: "approval", contract }];
    if (contract === allowed.target && fn === allowed.fn) return [];
    if (SPENDING.has(fn)) {
      return allowed.tokens.includes(contract) ? [] : [{ kind: "unlisted-token", contract }];
    }
    return [{ kind: "other-contract", contract, fn }];
  });
}

/** Adds up what the signer would send of one token. */
export function totalSent(calls: AuthorizedCall[], token: string, signer: string): bigint {
  return calls.reduce((total, call) => {
    if (call === "deploy" || call.contract !== token || !SPENDING.has(call.fn)) return total;
    const amount = call.args.at(-1);
    return call.args[0] === signer && typeof amount === "bigint" ? total + amount : total;
  }, 0n);
}
