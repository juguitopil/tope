import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { beforeAll, expect, it } from "vitest";
import { donation, ticket, trap, vote } from "../../src/core/examples";
import { previewLink, submit } from "../../src/core/guard";
import { type ActionLink, decodeLink, encodeLink } from "../../src/core/link";
import { contracts, NETWORK_PASSPHRASE, server, transactionUrl } from "../../src/core/network";
import { readBalance, readFunctions } from "../../src/core/reader";

const key = Keypair.random();
const signer = key.publicKey();

const sign = async (transactionXdr: string) => {
  const transaction = TransactionBuilder.fromXDR(transactionXdr, NETWORK_PASSPHRASE);
  transaction.sign(key);
  return transaction.toXDR();
};

async function open(link: ActionLink, answers = {}) {
  const preview = await previewLink(decodeLink(encodeLink(link))!, signer, answers);
  if (preview.status !== "ready") throw new Error(JSON.stringify(preview));
  const receipt = await submit(preview.transaction, sign);
  console.log(`${link.fn}: ${transactionUrl(receipt.hash)}`);
}

beforeAll(async () => {
  await server.fundAddress(signer);
});

it("reads the functions of a deployed contract", async () => {
  const buy = (await readFunctions(contracts.tickets)).find((fn) => fn.name === "buy");
  expect(buy?.inputs).toEqual([{ name: "buyer", type: "address" }]);
});

it("donates, buys a ticket and votes", async () => {
  await open(donation);
  await open(ticket);
  expect(await readBalance(contracts.tickets, signer)).toBe(1n);
  await open(vote, { option: "2" });
});

it("blocks the contract that takes ten times more, and nothing moves", async () => {
  const before = await readBalance(contracts.xlm, signer);
  expect(await previewLink(trap, signer)).toEqual({
    status: "blocked",
    reason: "spend-limit",
    sends: [{ token: contracts.xlm, units: "500000000" }],
  });
  expect(await readBalance(contracts.xlm, signer)).toBe(before);
});

it("tells a contract's own error apart from a guard rejection", async () => {
  expect((await previewLink(vote, signer, { option: "9" })).status).toBe("failed");
});
