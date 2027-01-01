import {
  buildInvocationTree,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  type Transaction,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { type AuthorizedCall, type Concern, findConcerns, flatten, totalSent } from "./inspect";
import type { ActionLink, TokenAmount } from "./link";
import { contracts, NETWORK_PASSPHRASE, server } from "./network";
import { toScVal } from "./values";

export const GUARD_ERRORS = {
  1: "spend-limit",
  2: "received-too-little",
  3: "approval-left",
  4: "expired",
  5: "invalid-rules",
} as const;
export type GuardError = (typeof GUARD_ERRORS)[keyof typeof GUARD_ERRORS];

export type Preview =
  | { status: "ready"; sends: TokenAmount[]; transaction: Transaction }
  | { status: "blocked"; reason: GuardError; sends: TokenAmount[] }
  | { status: "refused"; concerns: Concern[] }
  | { status: "failed"; detail: string };

export type Sign = (transactionXdr: string) => Promise<string>;

export interface Receipt {
  hash: string;
  result: unknown;
}

const SIGNATURE_LIFETIME_SECONDS = 300;
const MAX_INCLUSION_FEE = "100000";

const address = (id: string) => nativeToScVal(id, { type: "address" });
const symbol = (name: string) => nativeToScVal(name, { type: "symbol" });

/** Soroban structs travel as maps whose keys are sorted alphabetically. */
function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  const entries = Object.keys(fields)
    .sort()
    .map((key) => new xdr.ScMapEntry({ key: symbol(key), val: fields[key] }));
  return xdr.ScVal.scvMap(entries);
}

export function buildArguments(
  link: ActionLink,
  signer: string,
  answers: Record<string, string>,
): xdr.ScVal[] {
  return link.args.map((arg) => {
    if (arg.from === "signer") return address(signer);
    return toScVal(arg.type, arg.from === "link" ? arg.value : (answers[arg.name] ?? "").trim());
  });
}

export function guardArguments(
  link: ActionLink,
  signer: string,
  args: xdr.ScVal[],
  deadline: bigint,
): xdr.ScVal[] {
  const units = (amount: TokenAmount) => nativeToScVal(BigInt(amount.units), { type: "i128" });
  const caps = link.spend.map((cap) => struct({ token: address(cap.token), max: units(cap) }));
  const floors = link.receive.map((floor) => struct({ asset: address(floor.token), min: units(floor) }));
  return [
    address(signer),
    address(link.contract),
    symbol(link.fn),
    xdr.ScVal.scvVec(args),
    xdr.ScVal.scvVec(caps),
    xdr.ScVal.scvVec(floors),
    nativeToScVal(deadline, { type: "u64" }),
  ];
}

async function simulate(signer: string, contract: string, fn: string, args: xdr.ScVal[]) {
  const account = await server.getAccount(signer);
  const transaction = new TransactionBuilder(account, {
    fee: MAX_INCLUSION_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(SIGNATURE_LIFETIME_SECONDS)
    .build();
  return { transaction, simulation: await server.simulateTransaction(transaction) };
}

function authorizedCalls(simulation: rpc.Api.SimulateTransactionSuccessResponse): AuthorizedCall[] {
  const entries = simulation.result?.auth ?? [];
  return entries.flatMap((entry) => flatten(buildInvocationTree(entry.rootInvocation)));
}

function guardError(message: string): GuardError | null {
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
  return GUARD_ERRORS[Number(code) as keyof typeof GUARD_ERRORS] ?? null;
}

/**
 * Works out what the link would do before anything is signed. The bare call
 * runs first: it shows what the contract asks for, and tells an error of the
 * contract itself apart from a rejection by the guard.
 */
export async function previewLink(
  link: ActionLink,
  signer: string,
  answers: Record<string, string> = {},
): Promise<Preview> {
  const args = buildArguments(link, signer, answers);
  const bare = await simulate(signer, link.contract, link.fn, args);
  if (rpc.Api.isSimulationError(bare.simulation)) {
    return { status: "failed", detail: bare.simulation.error };
  }
  const bareCalls = authorizedCalls(bare.simulation);
  const sends = link.spend.map(({ token }) => ({
    token,
    units: totalSent(bareCalls, token, signer).toString(),
  }));

  const deadline = BigInt(Math.floor(Date.now() / 1000) + SIGNATURE_LIFETIME_SECONDS);
  const guarded = guardArguments(link, signer, args, deadline);
  const { transaction, simulation } = await simulate(signer, contracts.guard, "execute", guarded);
  if (rpc.Api.isSimulationError(simulation)) {
    const reason = guardError(simulation.error);
    return reason
      ? { status: "blocked", reason, sends }
      : { status: "failed", detail: simulation.error };
  }
  if (rpc.Api.isSimulationRestore(simulation)) {
    return { status: "failed", detail: "The contract data is archived and must be restored first" };
  }

  const concerns = findConcerns(authorizedCalls(simulation), {
    guard: contracts.guard,
    target: link.contract,
    fn: link.fn,
    tokens: link.spend.map((cap) => cap.token),
  });
  if (concerns.length > 0) return { status: "refused", concerns };
  return {
    status: "ready",
    sends,
    transaction: rpc.assembleTransaction(transaction, simulation).build(),
  };
}

export async function submit(transaction: Transaction, sign: Sign): Promise<Receipt> {
  const signed = TransactionBuilder.fromXDR(await sign(transaction.toXDR()), NETWORK_PASSPHRASE);
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") throw new Error("The network did not accept the transaction");
  const outcome = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (outcome.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`The transaction did not complete (${outcome.status}). Hash: ${sent.hash}`);
  }
  return { hash: sent.hash, result: outcome.returnValue && scValToNative(outcome.returnValue) };
}
