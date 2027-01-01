import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Sign } from "../core/guard";
import { NETWORK_PASSPHRASE, server } from "../core/network";

export interface Wallet {
  kind: "demo" | "varial";
  address: string;
  sign: Sign;
}

const DEMO_KEY = "tope.demo-wallet";

/** A throwaway testnet account kept in this browser, so anyone can try a link. */
export async function openDemoWallet(): Promise<Wallet> {
  const saved = localStorage.getItem(DEMO_KEY);
  const key = saved ? Keypair.fromSecret(saved) : Keypair.random();
  // Testnet is reset from time to time, so a saved account may need funding again.
  await server.getAccount(key.publicKey()).catch(() => server.fundAddress(key.publicKey()));
  localStorage.setItem(DEMO_KEY, key.secret());
  return {
    kind: "demo",
    address: key.publicKey(),
    sign: async (transactionXdr) => {
      const transaction = TransactionBuilder.fromXDR(transactionXdr, NETWORK_PASSPHRASE);
      transaction.sign(key);
      return transaction.toXDR();
    },
  };
}

export const hasDemoWallet = () => localStorage.getItem(DEMO_KEY) !== null;

export async function openVarialWallet(): Promise<Wallet> {
  const varial = await import("@stellar/varial-sdk");
  const { isConnected } = await varial.isConnected();
  if (!isConnected) throw new Error("Varial is not installed in this browser. Try the demo wallet.");
  const access = await varial.requestAccess();
  if (access.error) throw new Error(access.error.message);
  const network = await varial.getNetwork();
  if (network.networkPassphrase !== NETWORK_PASSPHRASE) {
    throw new Error("Switch Varial to Testnet and connect again.");
  }
  return {
    kind: "varial",
    address: access.address,
    sign: async (transactionXdr) => {
      const signed = await varial.signTransaction(transactionXdr, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address: access.address,
      });
      if (signed.error) throw new Error(signed.error.message);
      return signed.signedTxXdr;
    },
  };
}
