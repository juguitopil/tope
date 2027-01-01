# Tope

**Turn any function of a Stellar contract into a link with a spending limit. If the contract takes more, the whole transaction is undone.**

*Tope* is Spanish for "limit". Built for Stellar Hacks: Full Orbit. Testnet only, not audited.

**[Try it live](https://juguitopil.github.io/tope/)**. No wallet or installation needed.

![Home page: a brass coin that does not fit through the opening of a gauge](docs/images/home.png)

## What it does

1. Someone pastes a contract ID, picks a function and sets the most it may take.
2. Tope makes a link and a QR code. The link holds everything, so there is no server or database.
3. Whoever opens it sees "Leaves your wallet, at most: 5 XLM", checks it against the live contract, and signs.
4. The guard contract runs the call and compares balances before and after. Over the limit, everything reverts.

It is for teams with a contract on Stellar who want people to donate, buy or vote from a chat, a post or a poster, without building a page for each action.

## How to run

The [live version](https://juguitopil.github.io/tope/) needs nothing. To run it yourself, you need Node 22 or later. No keys, wallet or environment variables.

```bash
npm run demo
```

It installs the web app and opens it at http://localhost:5173.

**Two-minute tour:**

1. On the home page, press **Open a dishonest one**, then **Try with a demo wallet**. The link says 5 XLM, its contract asks for 50, and the guard blocks it.
2. Go home and open **A donation**. Same words, honest contract. Press **Sign and run** and follow the transaction link.
3. Open **A ticket**. This one also promises that a ticket arrives.
4. Press **Make a link**, use the sample contract and make your own.

The demo wallet is a throwaway testnet account created in your browser with free test XLM.

![A link that says 5 XLM, blocked because its contract asked for 50](docs/images/blocked.png)

## Proof on testnet

| Contract | ID |
| --- | --- |
| Guard | [`CD2A2FKN…7347W`](https://stellar.expert/explorer/testnet/contract/CD2A2FKN47RGZBNQJWW6VHGECHBQ2LQAJEDEL56MUFUT525W4PQ7347W) |
| Donation (sample) | [`CCNR4AME…TOFBZ`](https://stellar.expert/explorer/testnet/contract/CCNR4AMEWV7JEE6JC3SCTIBH5CYMK6JIFH32CASDMVFFBODVMDQTOFBZ) |
| Tickets (sample) | [`CBQHH5WK…WKMDE`](https://stellar.expert/explorer/testnet/contract/CBQHH5WKNYD3TAQXDJN6IYAA55ZCZATIS2ROP5KROFTMYBN5URXWKMDE) |
| Vote (sample) | [`CCZHYISC…DODOL`](https://stellar.expert/explorer/testnet/contract/CCZHYISCZUECOQFR54CKPBI5WX7JLNOLNMTQ6T7D2RIDEYFDBLRDODOL) |
| Trap (sample attacker) | [`CB2NT6MS…4V6KD`](https://stellar.expert/explorer/testnet/contract/CB2NT6MSE5KF6JWULFTFIRROHTM6P5I7LDFC7DCXZH4J3SFMRSD4V6KD) |

| What happened | Transaction |
| --- | --- |
| Donation within the limit | [`afd5ec85…`](https://stellar.expert/explorer/testnet/tx/afd5ec85c89b92026d0d6912386a1d2a623793e44f003f1e2eaea5bc7266b1f2) |
| Ticket paid and received | [`8c160bd6…`](https://stellar.expert/explorer/testnet/tx/8c160bd63b46bc332239a785f97c7344ec8722c7c5fbdc04f975ff8f2e24f8ba) |
| Free vote | [`f60dc2fa…`](https://stellar.expert/explorer/testnet/tx/f60dc2fa903dd59ccfe87b99efcf47224a9a13d3dc4c29807481048a56da103f) |
| **Overcharge rejected by the ledger** | [`fd8335b0…`](https://stellar.expert/explorer/testnet/tx/fd8335b0bdcf2b11b645e6dac5bc3e146a0213d2217ae995cf4f59f213726f23) |

The last one bypasses the website on purpose. The trap moves 50 XLM, the guard returns error `#1` (`SpendLimitExceeded`), and the ledger undoes it. Only the network fee was charged.

## Who protects you from what

Stellar already ties a signature to specific contract calls. Tope adds a limit that people can read and a contract can enforce.

| Risk | Protection |
| --- | --- |
| The contract takes more than the link says | Guard contract |
| It takes the amount in several small transfers | Guard contract, which compares balances |
| You receive less than promised | Guard contract, when the link sets a minimum |
| The called contract leaves itself permission to spend later | Guard contract, for listed tokens |
| It touches a token the link does not mention, or calls another contract in your name | The website refuses to offer the signature |
| A fake website that imitates this one | **Not covered.** It can skip the guard |
| A false cause or a product that never ships | **Not covered.** A contract only sees tokens |

## Tests

```bash
cargo test       # 14 contract tests, 10 of them on the guard
npm run check    # type check and 11 unit tests
npm run e2e      # 5 tests against the live testnet contracts
```

Run `npm run demo` once before the last two, because it installs the dependencies. `cargo test` needs Rust 1.91 or later. To deploy your own copy, install the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) v30 and run `scripts/deploy.sh`.

## Limits of this version

- The shelter, the show, the vote and the trap are samples. There are no real users or partners yet.
- Links support simple argument types. Structs, lists and maps are refused.
- The link maker sets one spending limit and one minimum. The guard accepts up to eight of each.
- Actions that call other contracts on the signer's behalf, such as some swaps, are refused even if honest.
- Signing with the Varial extension is implemented but has not been tested with the real extension.
- Chat apps show a normal link. The action opens in the browser.

## Related work

[Solana Actions and Blinks](https://github.com/solana-developers/solana-actions) inspired the idea. On Stellar, [Swifli](https://github.com/hackers-boiz/swifli) explored links for actions, and OpenZeppelin's UI Builder makes forms from a contract. Tope's difference is that the limit travels inside the link and a contract enforces it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design. MIT license.
