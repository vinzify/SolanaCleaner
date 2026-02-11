# Solana Cleaner

TypeScript utilities for Solana RPC monitoring and token operations.

## What this repo includes

- `token_operations.ts`: inspect token permissions, balances, metadata, and account state.
- `rpc_manager.ts`: monitor RPC node health and collect basic node statistics.
- `wallet_generator.ts`: sample wallet generation/checking utility with rate limiting.
  - Saved wallet files include public metadata only (no private key export).

## Quick start

1. Install dependencies:
```bash
npm install
```

2. Create env file from template:
```bash
cp .env.example .env
# Windows PowerShell: Copy-Item .env.example .env
```

3. Set required values in `.env`:
- `TOKEN_ADDRESS` (required for `npm run start`)
- `SOLANA_NETWORK` (`mainnet-beta` or `devnet`)
- `SOLANA_RPC_URL` (optional override)
- `NUM_WALLETS` (optional for wallet script)

4. Run scripts:
```bash
npm run start
npm run rpc
npm run wallets
```

## Public repo safety notes

- Do not commit `.env`, `wallets/`, or `rpc_stats.json`.
- Never commit private keys, seed phrases, or exported wallet JSON files.
- `.gitignore` is configured to exclude common sensitive/runtime artifacts.
