import { Account, contract, Keypair, nativeToScVal, Operation, rpc, scValToNative, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { contracts, NETWORK_PASSPHRASE, RPC_URL, server } from "./network";
import { VALUE_TYPES, type ValueType } from "./values";

export interface ContractFunction {
  name: string;
  doc: string;
  inputs: { name: string; type: ValueType | null }[];
}

export interface Token {
  id: string;
  symbol: string;
  decimals: number;
}

function valueType(definition: { type: string }): ValueType | null {
  const name = definition.type.replace("scSpecType", "").toLowerCase();
  return VALUE_TYPES.find((type) => type === name) ?? null;
}

/** Reads the public functions from the interface stored inside the contract. */
export async function readFunctions(contractId: string): Promise<ContractFunction[]> {
  const client = await contract.Client.from({
    contractId,
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
  });
  return client.spec
    .funcs()
    .map((fn) => ({
      name: fn.name.toString(),
      doc: fn.doc.toString(),
      inputs: fn.inputs.map((input) => ({
        name: input.name.toString(),
        type: valueType(input.type),
      })),
    }))
    .filter((fn) => !fn.name.startsWith("__"));
}

/** Runs a read-only function without an account or a signature. */
export async function read(contractId: string, fn: string, args: xdr.ScVal[] = []): Promise<unknown> {
  const nobody = new Account(Keypair.random().publicKey(), "0");
  const transaction = new TransactionBuilder(nobody, { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.invokeContractFunction({ contract: contractId, function: fn, args }))
    .setTimeout(60)
    .build();
  const result = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
  return result.result && scValToNative(result.result.retval);
}

const tokenCache = new Map<string, Promise<Token>>();

export function readToken(id: string): Promise<Token> {
  const cached = tokenCache.get(id);
  if (cached) return cached;
  const token = Promise.all([read(id, "symbol"), read(id, "decimals")]).then(([symbol, decimals]) => ({
    id,
    symbol: id === contracts.xlm ? "XLM" : String(symbol),
    decimals: Number(decimals),
  }));
  tokenCache.set(id, token);
  token.catch(() => tokenCache.delete(id));
  return token;
}

/** Tickets and other countable things expose `balance` without token details. */
export async function readAsset(id: string): Promise<Token> {
  return readToken(id).catch(() => ({ id, symbol: "", decimals: 0 }));
}

export async function readBalance(token: string, owner: string): Promise<bigint> {
  return BigInt((await read(token, "balance", [nativeToScVal(owner, { type: "address" })])) as bigint);
}
