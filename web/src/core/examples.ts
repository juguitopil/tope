import type { ActionLink } from "./link";
import { contracts } from "./network";

const XLM = 10_000_000n;
const spend = (amount: bigint) => [{ token: contracts.xlm, units: (amount * XLM).toString() }];

const donate = (contract: string, title: string, note: string): ActionLink => ({
  v: 1,
  title,
  note,
  contract,
  fn: "donate",
  args: [
    { name: "donor", type: "address", from: "signer" },
    { name: "amount", type: "i128", from: "link", value: (5n * XLM).toString() },
  ],
  spend: spend(5n),
  receive: [],
});

export const donation = donate(
  contracts.donation,
  "Feed the shelter for a day",
  "5 XLM goes straight to the shelter's account.",
);

/** Identical on the surface. Its contract takes ten times the amount. */
export const trap = donate(contracts.trap, donation.title, donation.note);

export const ticket: ActionLink = {
  v: 1,
  title: "One ticket for Friday's show",
  note: "The ticket lands in your wallet, or you pay nothing.",
  contract: contracts.tickets,
  fn: "buy",
  args: [{ name: "buyer", type: "address", from: "signer" }],
  spend: spend(10n),
  receive: [{ token: contracts.tickets, units: "1" }],
};

export const vote: ActionLink = {
  v: 1,
  title: "Pick the next neighbourhood project",
  note: "1 is the library, 2 is the park, 3 is the clinic. One vote per wallet.",
  contract: contracts.vote,
  fn: "vote",
  args: [
    { name: "voter", type: "address", from: "signer" },
    { name: "option", type: "u32", from: "person", label: "Your choice: 1, 2 or 3" },
  ],
  spend: spend(0n),
  receive: [],
};
