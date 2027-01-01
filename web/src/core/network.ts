import { Networks, rpc } from "@stellar/stellar-sdk";
import deployment from "../deployment.json";

export const contracts = deployment;
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const server = new rpc.Server(RPC_URL);

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const transactionUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const contractUrl = (id: string) => `${EXPLORER}/contract/${id}`;
