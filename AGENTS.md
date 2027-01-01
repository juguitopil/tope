# AGENTS.md

Tope: contract actions as links with an enforced spending limit. Read `docs/ARCHITECTURE.md` first.

## Run

- Demo: `npm run demo` (Node 22+, no environment variables)
- Contracts: `cargo test` (Rust 1.91+)
- Web: `npm run check`, then `npm run e2e` (uses live testnet)
- Deploy: `scripts/deploy.sh` (Stellar CLI v30+). It overwrites `web/src/deployment.json`, so update the README IDs too.

On the original Windows machine, run `. scripts/env.sh` in Git Bash first to find Rust and the CLI.

## Rules

- Testnet only. Keys live in `.secrets/`, which git ignores.
- `web/src/core` must not import from `ui` or `wallet`.
- Token amounts are `bigint` or text, never `number`.
- A new way to lose tokens needs a guard test before the fix.
- Interface: no emojis, no purple, text contrast of at least 4.5:1, and respect `prefers-reduced-motion`.
