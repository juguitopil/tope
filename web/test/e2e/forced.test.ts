import { Keypair, Operation, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { trap } from "../../src/core/examples";
import { buildArguments, guardArguments } from "../../src/core/guard";
import type { ActionLink } from "../../src/core/link";
import { contracts, NETWORK_PASSPHRASE, server, transactionUrl } from "../../src/core/network";
import { readBalance } from "../../src/core/reader";

/**
 * Skips every check of the website. The transaction is prepared with a loose
 * limit, so that simulation succeeds, and then sent with the real one.
 */
it("is rejected on the ledger even when the website is bypassed", async () => {
  const key = Keypair.random();
  const signer = key.publicKey();
  await server.fundAddress(signer);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
  const loose: ActionLink = { ...trap, spend: [{ token: contracts.xlm, units: "500000000" }] };
  const argsFor = (link: ActionLink) =>
    guardArguments(link, signer, buildArguments(link, signer, {}), deadline);
  const build = async (args: xdr.ScVal[], auth?: xdr.SorobanAuthorizationEntry[]) =>
    new TransactionBuilder(await server.getAccount(signer), {
      fee: "10000000",
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.invokeContractFunction({ contract: contracts.guard, function: "execute", args, auth }),
      )
      .setTimeout(120);

  const simulation = await server.simulateTransaction((await build(argsFor(loose))).build());
  if (!rpc.Api.isSimulationSuccess(simulation)) throw new Error("the loose limit should simulate");

  const [entry] = simulation.result!.auth;
  const signed = entry.rootInvocation.function;
  if (!("contractFn" in signed)) throw new Error("expected a contract call");
  const strictEntry = new xdr.SorobanAuthorizationEntry({
    credentials: entry.credentials,
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: signed.contractFn.contractAddress,
          functionName: signed.contractFn.functionName,
          args: argsFor(trap),
        }),
      ),
      subInvocations: entry.rootInvocation.subInvocations,
    }),
  });
  const transaction = (await build(argsFor(trap), [strictEntry]))
    .setSorobanData(simulation.transactionData.build())
    .build();
  transaction.sign(key);

  const sent = await server.sendTransaction(transaction);
  const outcome = await server.pollTransaction(sent.hash, { attempts: 30 });
  console.log(`rejected on the ledger: ${transactionUrl(sent.hash)}`);
  expect(outcome.status).toBe("FAILED");
  const { diagnosticEventsXdr = [] } = outcome as rpc.Api.GetFailedTransactionResponse;
  const topics = diagnosticEventsXdr.flatMap(({ event }) => event.body.v0.topics.map(scValToNative));
  expect(topics).toContainEqual({ type: "contract", code: 1 });

  const feesOnly = 10_000n * 10_000_000n - (await readBalance(contracts.xlm, signer));
  expect(feesOnly).toBeLessThan(10_000_000n);
});
