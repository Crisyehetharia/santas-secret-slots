# Video pitch script — Santa's Secret Slots (3 minutes, read on camera)

> For Crisye to present in person. Speak slowly; show the game on screen
> while talking. Target ~2:30–3:00. Record in one take if possible:
> face intro → screen demo → face outro.

---

**[0:00 — face to camera]**

Hi everyone, I'm Crisye, and this is Santa's Secret Slots — a Christmas slot
machine that could not exist on a normal blockchain.

**[0:10 — show the game page]**

On a public chain, a slot machine is broken by design. The moment you spin,
everyone can see your result — before you do. There is no surprise, and
anyone watching can snipe your jackpot.

So we built the spin itself encrypted, using the Zama Protocol.

**[0:30 — click SPIN, show wallet confirm]**

Watch: I connect my wallet on Sepolia and press SPIN. Inside the contract,
the three reels are generated from encrypted randomness — FHE dot rand —
born encrypted, on-chain. No server decides my result. Not even the contract
knows what I rolled.

**[0:55 — reels land locked, show encrypted handles panel]**

The reels land locked. What the chain stores is ciphertext — these handles.
The prize is calculated homomorphically, over encrypted values: three Santas
is the thousand-point jackpot, any triple is two-fifty, any pair is
twenty-five. The contract computed my prize without ever seeing my symbols.

**[1:25 — click Reveal, sign, symbols appear]**

Now the best part. I press Reveal, sign once, and only my wallet can decrypt
the result — because the contract granted decryption rights to me, and nobody
else. There it is.

**[1:50 — show score panel, reveal score]**

My points accumulate in an encrypted score. My balance of Christmas luck is
mine alone — other players can't see it, can't copy it, can't grief it.

**[2:10 — face to camera or code on screen]**

Under the hood it's one clean FHEVM contract: encrypted randomness,
homomorphic win detection with FHE comparisons and select, and player-only
decryption through the Zama relayer SDK. The frontend is a single page —
Santa, snow, spinning reels — because confidentiality should feel simple.

**[2:40 — closing, face to camera]**

Santa's Secret Slots: the surprise is the game, and encryption is what makes
the surprise possible. Merry Christmas, and may your reels stay secret.
Thank you.

---

## X post draft

🎅 Santa's Secret Slots is live on Sepolia!

A Christmas slot machine where every spin is born encrypted on-chain with
@zama FHE — the contract computes your prize without ever seeing your
symbols, and only your wallet can reveal the result. 🔒🎄

Built for Zama Developer Program Season 5: Confidential Gaming.
Try it: <FRONTEND_URL>
Contract: <SEPOLIA_ADDRESS>

#Zama #FHE #ConfidentialGaming

## Submission checklist (deadline 14 Dec 2026 23:59 AOE = 15 Dec 18:59 WIB)

- [ ] Contract deployed to Sepolia, address in README + frontend CONFIG
- [ ] Frontend live (GitHub Pages), playable end-to-end
- [ ] Repo public on GitHub with README
- [ ] Video pitch 3 min, real person, uploaded (YouTube unlisted/public)
- [ ] X post published, link saved
- [ ] Form submitted: https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming
