# Architecture

There is no backend. The link carries the action, the browser prepares it, and the guard contract enforces it.

```text
 link (#/a/…)          browser                                Stellar testnet
┌────────────┐   ┌───────────────────────┐   signature   ┌──────────────────────┐
│ contract   │   │ link.ts     validate  │ ────────────> │ guard.execute        │
│ function   │ > │ guard.ts    simulate  │               │  1 read balances     │
│ arguments  │   │ inspect.ts  look for  │               │  2 call the target   │
│ limits     │   │             surprises │ <──────────── │  3 compare or revert │
└────────────┘   └───────────────────────┘    receipt    └──────────────────────┘
```

## Modules

| Module | Responsibility | Tests |
| --- | --- | --- |
| `contracts/guard` | Enforces limits, minimums, leftover permissions and deadline | 10 unit tests |
| `contracts/donation`, `tickets`, `vote` | Honest sample targets | 1 each |
| `contracts/trap` | Sample attacker with the donation interface | 1 |
| `web/src/core` | Link format, values, contract reading, preview. No interface code | 11 unit tests |
| `web/src/wallet` | Demo wallet and Varial behind one `Wallet` type | Demo wallet checked by hand |
| `web/src/ui` | Pages and the 3D gate | Checked by hand at 1366 and 390 px |
| `web/test/e2e` | The whole path on testnet, including a forced overcharge | 5 tests |

## What happens when a link opens

1. `decodeLink` validates every field. Links come from strangers, so unknown fields are dropped.
2. `previewLink` simulates the **bare** call. This shows what the contract asks for, and separates its own errors from the guard's.
3. It simulates the **guarded** call. Over the limit, the guard's error comes back and nothing is offered for signing.
4. `findConcerns` walks the tree of calls that the signature would allow. Anything other than the announced call, or a transfer of a listed token, is refused.
5. The wallet signs and the network runs `guard.execute`.

## Decisions

**The guard compares balances.** It does not try to understand the target. Any way of taking tokens shows up as a lower balance.

**The signature covers the limits.** `user.require_auth()` includes every argument of `execute`. Nobody can reuse the signature with looser limits.

**The browser checks what the guard cannot see.** The guard only watches listed tokens, so a link could list a worthless one. Step 4 closes that gap on this website.

**The guard has no owner and no storage.** Nobody can change its rules or pause it, and it never holds funds.

**The data sits after `#`.** Browsers do not send that part to the server that hosts the page.
