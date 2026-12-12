# 🎅 Santa's Secret Slots

A confidential Christmas slot machine built on the [Zama Protocol](https://www.zama.org)
(FHEVM), deployed on the Sepolia testnet. Built for the **Zama Developer Program
Mainnet Season 5: Confidential Gaming** — games that couldn't exist on a fully
transparent blockchain.

> On a public chain, your spin result is visible to everyone the moment the
> transaction lands. Santa's Secret Slots keeps every spin encrypted: the reels
> are born encrypted on-chain, the prize is computed over ciphertext, and only
> you can open your result.

- **Play:** https://crisyehetharia.github.io/santas-secret-slots/
- **Repository:** https://github.com/Crisyehetharia/santas-secret-slots

## How to play

1. Connect your wallet (Sepolia testnet).
2. Press **SPIN**. The contract generates three encrypted reels on-chain.
3. Your result lands as encrypted handles — the chain shows 🔒, not symbols.
4. Press **Reveal my result** and sign once: only your wallet can decrypt
   what Santa gave you.
5. Points accumulate in your encrypted score. Nobody else can see it.

Symbols: 🎅 Santa · 🦌 Reindeer · 🎄 Tree · 🎁 Gift · ⭐ Star · 🔔 Bell

| Result            | Points |
| ----------------- | ------ |
| 🎅 🎅 🎅 (jackpot) | 1000   |
| Any other triple  | 250    |
| Any pair          | 25     |

## Confidentiality design

- **Encrypted randomness:** each reel is `FHE.asEuint8(FHE.rem(FHE.randEuint32(), 6))`
  — randomness is generated inside the contract from the FHEVM coprocessor,
  never supplied by a server or by the player.
- **Encrypted state:** reels, prize, and score are stored as `euint8`/`euint32`
  ciphertext handles. The public chain only ever sees handles.
- **Homomorphic paytable:** win detection (`FHE.eq`, `FHE.and`, `FHE.or`) and
  prize selection (`FHE.select`) run entirely over encrypted values. The
  contract itself never learns whether you won.
- **Player-only decryption:** `FHE.allow(handle, player)` grants decryption
  rights to the spinner and nobody else. The frontend reveals results through
  the Zama relayer SDK user-decryption flow (EIP-712 signed request).
- **Why it breaks if public:** if reels were plaintext, anyone watching the
  chain could see results before the player reveals them, snipe jackpots,
  copy strategies, or grief winners. The surprise — the whole game — only
  exists because the state stays encrypted.

## Fairness

There is no house server and no trusted randomness oracle. Outcomes come from
on-chain encrypted randomness (`FHE.randEuint32`), the paytable is fixed in
immutable contract code, and every spin is a public transaction whose
encrypted result only the player can open. Anyone can audit the code and the
spin history; nobody can peek at or bias an outcome.

## Contract

- Network: Sepolia testnet (chainId 11155111)
- Address: [`0xE2ca8426D0E71C5b07Ed22946D7Bcb8B346b43d1`](https://sepolia.etherscan.io/address/0xE2ca8426D0E71C5b07Ed22946D7Bcb8B346b43d1)
- Source: [`contracts/SantasSecretSlots.sol`](contracts/SantasSecretSlots.sol)
- Interface: `spin()`, `getLastSpin(address)`, `getScore(address)`,
  `spinsOf(address)`, `totalSpins()`, event `Spin(address, uint256)`

## Run locally

```bash
npm install
npm run compile
npm test          # FHEVM mock tests: encrypted spin, player-only decryption,
                  # paytable correctness, encrypted score accumulation
```

Frontend (static, no build step):

```bash
cd frontend && python3 -m http.server 8000
# open http://localhost:8000 — CONFIG.contractAddress already points at the
# live Sepolia deployment; connect a Sepolia wallet to play on-chain
```

Deploy to Sepolia (needs a funded testnet deployer in `.env.local`):

```bash
npm run deploy:sepolia
```

## Tech stack

- Solidity 0.8.27, `@fhevm/solidity` 0.11.1, Hardhat FHEVM template 0.4.1
- `@zama-fhe/relayer-sdk` 0.4.1 for user decryption in the browser
- Vanilla HTML/CSS/JS frontend + ethers v6 (CDN), GitHub Pages ready

## License

MIT
