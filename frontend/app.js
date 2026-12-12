/**
 * Santa's Secret Slots — frontend (no build step, GitHub Pages ready)
 * Zama Developer Program Season 5 · Confidential Gaming
 *
 * ============================================================
 *  INTEGRATION POINT — after deploying SantasSecretSlots to
 *  Sepolia, paste the deployed address into CONFIG.contractAddress
 *  below. That is the ONLY change needed to go live on-chain.
 *  While it stays the zero address, the page runs in demo mode.
 * ============================================================
 */
const CONFIG = {
  // Deployed on Sepolia 2026-12-12.
  contractAddress: "0xE2ca8426D0E71C5b07Ed22946D7Bcb8B346b43d1",
  chainId: 11155111, // Ethereum Sepolia
  chainIdHex: "0xaa36a7",
  chainName: "Sepolia",
  rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
  explorerUrl: "https://sepolia.etherscan.io",
  // CDN builds (ESM). ethers v6 + Zama relayer SDK 0.4.x.
  ethersCdn: "https://cdn.jsdelivr.net/npm/ethers@6.16.0/+esm",
  relayerCdn: "https://cdn.jsdelivr.net/npm/@zama-fhe/relayer-sdk@0.4.1/web/+esm",
  relayerCdnFallback: "https://cdn.zama.org/relayer-sdk-js/0.4.1/relayer-sdk-js.umd.cjs",
};

// Minimal ABI — must match contracts/SantasSecretSlots.sol.
// Encrypted values (euint8 / euint32) are returned as bytes32 handles.
const ABI = [
  "function spin()",
  "function getLastSpin(address player) view returns (bytes32 reel1, bytes32 reel2, bytes32 reel3, bytes32 prize)",
  "function getScore(address player) view returns (bytes32)",
  "function totalSpins() view returns (uint256)",
  "event Spin(address indexed player, uint256 spinId)",
];

// Symbol ids stored (encrypted) on-chain: 0..5
const SYMBOLS = [
  { emoji: "🎅", name: "Santa" },
  { emoji: "🦌", name: "Reindeer" },
  { emoji: "🎄", name: "Christmas Tree" },
  { emoji: "🎁", name: "Gift" },
  { emoji: "⭐", name: "Star" },
  { emoji: "🔔", name: "Bell" },
];

// Demo-only prize points (the real prize is computed by the contract).
const DEMO_PRIZES = { santaJackpot: 1000, triple: 250, pair: 25, none: 0 };
const ZERO_HANDLE = "0x" + "0".repeat(64);

// ---------------------------------------------------------------- state
const state = {
  ethers: null, // lazily imported ethers v6 module
  provider: null,
  signer: null,
  account: null,
  contract: null, // ethers Contract bound to signer
  fheInstance: null, // Zama relayer SDK instance
  lastHandles: null, // { reels: [h,h,h], prize: h } from chain
  scoreHandle: null,
  demo: null, // { reels: [i,i,i], prize, revealed } local simulation
  demoScore: 0,
  busy: false,
};

const $ = (id) => document.getElementById(id);
const els = {
  connectBtn: $("connectBtn"),
  networkBadge: $("networkBadge"),
  totalSpins: $("totalSpins"),
  spinBtn: $("spinBtn"),
  demoBtn: $("demoBtn"),
  status: $("status"),
  resultBanner: $("resultBanner"),
  reels: [$("reel0"), $("reel1"), $("reel2")],
  handleReels: [$("handleReel0"), $("handleReel1"), $("handleReel2")],
  handlePrize: $("handlePrize"),
  revealBtn: $("revealBtn"),
  revealedResult: $("revealedResult"),
  scoreHandle: $("scoreHandle"),
  revealScoreBtn: $("revealScoreBtn"),
  revealedScore: $("revealedScore"),
  contractLine: $("contractLine"),
};

const contractDeployed = () =>
  /^0x[0-9a-fA-F]{40}$/.test(CONFIG.contractAddress) &&
  CONFIG.contractAddress.toLowerCase() !== ZERO_HANDLE.slice(0, 42);

const shortHandle = (h) =>
  !h || h === ZERO_HANDLE ? "— (none yet)" : `${h.slice(0, 18)}…${h.slice(-10)}`;

function setStatus(msg, isError = false) {
  els.status.textContent = msg;
  els.status.classList.toggle("error", isError);
}

function setBusy(busy) {
  state.busy = busy;
  refreshButtons();
}

function refreshButtons() {
  const onChainReady = Boolean(state.signer && contractDeployed());
  els.spinBtn.disabled = state.busy || !onChainReady;
  els.demoBtn.disabled = state.busy;
  els.connectBtn.disabled = state.busy;
  els.revealBtn.disabled =
    state.busy || !(state.lastHandles || (state.demo && !state.demo.revealed));
  els.revealScoreBtn.disabled =
    state.busy || !(state.scoreHandle || state.demoScore > 0 || state.demo);
}

// ------------------------------------------------------------ decoration
function decorate() {
  const lights = $("lights");
  const count = Math.max(12, Math.floor(window.innerWidth / 46));
  for (let i = 0; i < count; i++) {
    const b = document.createElement("span");
    b.className = `bulb c${i % 4}`;
    lights.appendChild(b);
  }
  const snow = $("snow");
  const glyphs = ["❄", "❅", "❆", "•"];
  for (let i = 0; i < 70; i++) {
    const f = document.createElement("span");
    f.className = "flake";
    f.textContent = glyphs[i % glyphs.length];
    f.style.left = `${Math.random() * 100}vw`;
    f.style.fontSize = `${8 + Math.random() * 16}px`;
    f.style.opacity = String(0.35 + Math.random() * 0.6);
    f.style.setProperty("--drift", `${(Math.random() * 10 - 5).toFixed(1)}vw`);
    f.style.animationDuration = `${7 + Math.random() * 9}s`;
    f.style.animationDelay = `${-Math.random() * 14}s`;
    snow.appendChild(f);
  }
}

// ------------------------------------------------------------ reel animation
const randSymbol = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % SYMBOLS.length;
};

function setReel(i, content, win = false) {
  const reel = els.reels[i];
  reel.querySelector(".symbol").textContent = content;
  reel.classList.toggle("win", win);
}

/**
 * Spin the reels visually, then land them on `final` contents
 * (emoji strings). Reels stop one by one, left to right.
 */
function animateReels(final, { duration = 1500 } = {}) {
  return new Promise((resolve) => {
    const timers = els.reels.map((reel, i) => {
      reel.classList.remove("win", "land");
      reel.classList.add("spinning");
      return setInterval(() => {
        reel.querySelector(".symbol").textContent = SYMBOLS[randSymbol()].emoji;
      }, 90);
    });
    els.reels.forEach((reel, i) => {
      setTimeout(() => {
        clearInterval(timers[i]);
        reel.classList.remove("spinning");
        reel.querySelector(".symbol").textContent = final[i];
        reel.classList.add("land");
        if (i === els.reels.length - 1) setTimeout(resolve, 350);
      }, duration + i * 450);
    });
  });
}

function prizeFor(reels) {
  const [a, b, c] = reels;
  if (a === b && b === c) return a === 0 ? DEMO_PRIZES.santaJackpot : DEMO_PRIZES.triple;
  if (a === b || b === c || a === c) return DEMO_PRIZES.pair;
  return DEMO_PRIZES.none;
}

function bannerFor(reels, prize, { demo = false } = {}) {
  const [a, b, c] = reels;
  const tag = demo ? " (demo)" : "";
  if (a === b && b === c && a === 0) return `🎅🎅🎅 SANTA JACKPOT! +${prize} points${tag} 🎉`;
  if (a === b && b === c) return `${SYMBOLS[a].emoji} Three of a kind! +${prize} points${tag} 🎉`;
  if (prize > 0) return `🎁 A pair! +${prize} points${tag}`;
  return `🦌 No match this time — the sleigh flies on!${tag}`;
}

function showHandles(handles, { simulated = false } = {}) {
  const suffix = simulated ? " (simulated)" : "";
  handles.reels.forEach((h, i) => (els.handleReels[i].textContent = shortHandle(h) + suffix));
  els.handlePrize.textContent = shortHandle(handles.prize) + suffix;
  els.handleReels.concat(els.handlePrize).forEach((el, i) => {
    el.title = [...handles.reels, handles.prize][i] || "";
  });
}

function fakeHandle() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ------------------------------------------------------------ demo mode
async function demoSpin() {
  if (state.busy) return;
  setBusy(true);
  els.resultBanner.textContent = "";
  els.revealedResult.textContent = "";
  setStatus("Demo simulation — real spins run encrypted on Sepolia. Spinning locally…");
  const reels = [randSymbol(), randSymbol(), randSymbol()];
  const prize = prizeFor(reels);
  state.demo = { reels, prize, revealed: false };
  state.lastHandles = null;
  // Mirror the real flow: result lands "encrypted" (locked), reveal to see it.
  await animateReels(["🔒", "🔒", "🔒"]);
  showHandles(
    { reels: [fakeHandle(), fakeHandle(), fakeHandle()], prize: fakeHandle() },
    { simulated: true },
  );
  els.scoreHandle.textContent = `${shortHandle(fakeHandle())} (simulated)`;
  els.resultBanner.textContent = "🔒 Your demo result is locked — reveal it below!";
  setStatus("Demo spin done. Click “Reveal my result” to decrypt (simulated locally).");
  setBusy(false);
}

async function demoReveal() {
  const { reels, prize } = state.demo;
  state.demo.revealed = true;
  state.demoScore += prize;
  await animateReels(reels.map((i) => SYMBOLS[i].emoji), { duration: 500 });
  const win = prize > 0;
  reels.forEach((_, i) => els.reels[i].classList.toggle("win", win));
  els.resultBanner.textContent = bannerFor(reels, prize, { demo: true });
  els.revealedResult.textContent =
    `Demo reveal: ${reels.map((i) => SYMBOLS[i].emoji).join(" ")} — prize ${prize} points. ` +
    "On Sepolia this decryption happens with your wallet signature via the Zama relayer.";
  setStatus("Demo result revealed. Connect a wallet for a real encrypted spin.");
  refreshButtons();
}

// ------------------------------------------------------------ wallet / chain
async function loadEthers() {
  if (!state.ethers) state.ethers = await import(CONFIG.ethersCdn);
  return state.ethers;
}

async function ensureSepolia() {
  const chainId = await window.ethereum.request({ method: "eth_chainId" });
  if (parseInt(chainId, 16) === CONFIG.chainId) return;
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CONFIG.chainIdHex }],
    });
  } catch (err) {
    if (err && err.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: CONFIG.chainIdHex,
          chainName: CONFIG.chainName,
          nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
          rpcUrls: [CONFIG.rpcUrl],
          blockExplorerUrls: [CONFIG.explorerUrl],
        }],
      });
    } else {
      throw err;
    }
  }
}

async function connectWallet() {
  if (state.busy) return;
  if (!window.ethereum) {
    setStatus("No wallet found. Install MetaMask to spin on-chain — or try the demo spin below. 🦊", true);
    return;
  }
  setBusy(true);
  try {
    setStatus("Connecting wallet…");
    const ethers = await loadEthers();
    await window.ethereum.request({ method: "eth_requestAccounts" });
    await ensureSepolia();
    state.provider = new ethers.BrowserProvider(window.ethereum);
    state.signer = await state.provider.getSigner();
    state.account = await state.signer.getAddress();
    const network = await state.provider.getNetwork();
    const onSepolia = Number(network.chainId) === CONFIG.chainId;
    els.networkBadge.textContent =
      `Network: ${onSepolia ? "Sepolia ✅" : `chain ${network.chainId} ⚠️ switch to Sepolia`} · ` +
      `${state.account.slice(0, 6)}…${state.account.slice(-4)}`;
    els.networkBadge.className = `net-badge ${onSepolia ? "ok" : "warn"}`;
    els.connectBtn.textContent = "🦊 Wallet connected";
    if (contractDeployed()) {
      state.contract = new ethers.Contract(CONFIG.contractAddress, ABI, state.signer);
      setStatus("Wallet connected on Sepolia. Hit SPIN — your result stays encrypted! 🎅");
      await refreshChainState();
    } else {
      setStatus("Wallet connected. The contract is not deployed yet (address placeholder in CONFIG) — demo spin is available. 🎄");
    }
  } catch (err) {
    setStatus(friendlyError(err, "connecting your wallet"), true);
  } finally {
    setBusy(false);
  }
}

async function refreshChainState() {
  if (!state.contract || !state.account) return;
  try {
    const [total, last, score] = await Promise.all([
      state.contract.totalSpins(),
      state.contract.getLastSpin(state.account),
      state.contract.getScore(state.account),
    ]);
    els.totalSpins.textContent = `Total spins: ${total.toString()}`;
    const handles = { reels: [last[0], last[1], last[2]], prize: last[3] };
    if (handles.reels.some((h) => h !== ZERO_HANDLE)) {
      state.lastHandles = handles;
      showHandles(handles);
    }
    if (score !== ZERO_HANDLE) {
      state.scoreHandle = score;
      els.scoreHandle.textContent = shortHandle(score);
      els.scoreHandle.title = score;
    }
  } catch (err) {
    console.warn("refreshChainState failed", err);
  }
  refreshButtons();
}

/** Read-only totalSpins before wallet connect (best effort). */
async function loadTotalSpins() {
  if (!contractDeployed()) {
    els.totalSpins.textContent = "Total spins: — (contract not deployed yet)";
    return;
  }
  try {
    const ethers = await loadEthers();
    const provider = new ethers.JsonRpcProvider(CONFIG.rpcUrl, CONFIG.chainId);
    const readOnly = new ethers.Contract(CONFIG.contractAddress, ABI, provider);
    els.totalSpins.textContent = `Total spins: ${(await readOnly.totalSpins()).toString()}`;
  } catch {
    els.totalSpins.textContent = "Total spins: —";
  }
}

// ------------------------------------------------------------ on-chain spin
async function onChainSpin() {
  if (state.busy) return;
  if (!contractDeployed()) {
    setStatus("Contract not deployed yet — set CONFIG.contractAddress in app.js. Try the demo spin meanwhile! 🎄", true);
    return;
  }
  if (!state.signer) {
    await connectWallet();
    if (!state.signer) return;
  }
  setBusy(true);
  els.resultBanner.textContent = "";
  els.revealedResult.textContent = "";
  try {
    await ensureSepolia();
    setStatus("Sending spin transaction — confirm in MetaMask… 🦊");
    const tx = await state.contract.spin();
    setStatus(`Spin sent (${tx.hash.slice(0, 10)}…). Waiting for confirmation… ⛓️`);
    const spinning = animateReels(["🔒", "🔒", "🔒"], { duration: 2200 });
    const receipt = await tx.wait();
    await spinning;
    state.demo = null;
    await refreshChainState();
    els.resultBanner.textContent = "🔒 Spin confirmed — your result is encrypted on-chain!";
    setStatus(
      `Confirmed in block ${receipt.blockNumber}. Only you can reveal it — click “Reveal my result”. 🎁`,
    );
  } catch (err) {
    els.reels.forEach((_, i) => setReel(i, SYMBOLS[i].emoji));
    setStatus(friendlyError(err, "sending the spin"), true);
  } finally {
    setBusy(false);
  }
}

// ------------------------------------------------------------ Zama user decryption
async function loadRelayerSdk() {
  try {
    return await import(CONFIG.relayerCdn);
  } catch (esmErr) {
    console.warn("Relayer SDK ESM import failed, trying UMD bundle", esmErr);
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CONFIG.relayerCdnFallback;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load the Zama relayer SDK from CDN."));
      document.head.appendChild(script);
    });
    const sdk = window.relayerSDK || window.RelayerSDK;
    if (!sdk) throw new Error("Zama relayer SDK loaded but its global was not found.");
    return sdk;
  }
}

async function getFheInstance() {
  if (state.fheInstance) return state.fheInstance;
  const sdk = await loadRelayerSdk();
  if (typeof sdk.initSDK === "function") await sdk.initSDK();
  state.fheInstance = await sdk.createInstance({
    ...sdk.SepoliaConfig,
    network: window.ethereum,
  });
  return state.fheInstance;
}

/**
 * User-decrypt a list of handles belonging to the connected account.
 * Returns a Map from lowercase handle -> BigInt clear value.
 * Official relayer SDK pattern: generateKeypair -> createEIP712 ->
 * signer.signTypedData -> userDecrypt.
 */
async function userDecryptHandles(handles) {
  const instance = await getFheInstance();
  const keypair = instance.generateKeypair();
  const contractAddresses = [CONFIG.contractAddress];
  const startTimeStamp = Math.floor(Date.now() / 1000);
  const durationDays = 10;
  const eip712 = instance.createEIP712(
    keypair.publicKey,
    contractAddresses,
    startTimeStamp,
    durationDays,
  );
  setStatus("Sign the decryption request in MetaMask (free, no gas)… ✍️");
  const signature = await state.signer.signTypedData(
    eip712.domain,
    { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
    eip712.message,
  );
  const pairs = handles.map((handle) => ({ handle, contractAddress: CONFIG.contractAddress }));
  const result = await instance.userDecrypt(
    pairs,
    keypair.privateKey,
    keypair.publicKey,
    signature.replace(/^0x/, ""),
    contractAddresses,
    state.account,
    startTimeStamp,
    durationDays,
  );
  const out = new Map();
  for (const [handle, value] of Object.entries(result)) {
    out.set(handle.toLowerCase(), BigInt(value));
  }
  return out;
}

async function revealResult() {
  if (state.busy) return;
  if (state.demo && !state.demo.revealed) {
    setBusy(true);
    try { await demoReveal(); } finally { setBusy(false); }
    return;
  }
  if (!state.lastHandles) {
    setStatus("No encrypted result yet — spin first! 🎰", true);
    return;
  }
  setBusy(true);
  try {
    setStatus("Preparing Zama user decryption… 🔐");
    const handles = [...state.lastHandles.reels, state.lastHandles.prize];
    const clear = await userDecryptHandles(handles);
    const reels = state.lastHandles.reels.map((h) => Number(clear.get(h.toLowerCase()) ?? -1));
    const prize = Number(clear.get(state.lastHandles.prize.toLowerCase()) ?? 0);
    if (reels.some((i) => i < 0 || i >= SYMBOLS.length)) {
      throw new Error("Decrypted reel value out of range — the contract may use a different symbol encoding.");
    }
    await animateReels(reels.map((i) => SYMBOLS[i].emoji), { duration: 500 });
    reels.forEach((_, i) => els.reels[i].classList.toggle("win", prize > 0));
    els.resultBanner.textContent = bannerFor(reels, prize);
    els.revealedResult.textContent =
      `Revealed only for you: ${reels.map((i) => `${SYMBOLS[i].emoji} ${SYMBOLS[i].name}`).join(" · ")} — prize ${prize} points.`;
    setStatus("Result decrypted locally in your browser. On-chain it stays encrypted. 🔐");
    await refreshChainState(); // score handle may have rotated
  } catch (err) {
    setStatus(friendlyError(err, "decrypting your result"), true);
  } finally {
    setBusy(false);
  }
}

async function revealScore() {
  if (state.busy) return;
  if (!state.scoreHandle && state.demo) {
    els.revealedScore.textContent = `Demo score: ${state.demoScore} points (local simulation only).`;
    return;
  }
  if (!state.scoreHandle) {
    setStatus("No encrypted score yet — spin on-chain first! 🎰", true);
    return;
  }
  setBusy(true);
  try {
    setStatus("Preparing Zama user decryption for your score… 🔐");
    const clear = await userDecryptHandles([state.scoreHandle]);
    const score = clear.get(state.scoreHandle.toLowerCase());
    els.revealedScore.textContent = `⭐ Your score: ${score?.toString() ?? "?"} points (decrypted locally, still encrypted on-chain).`;
    setStatus("Score revealed only to you. 🔐");
  } catch (err) {
    setStatus(friendlyError(err, "decrypting your score"), true);
  } finally {
    setBusy(false);
  }
}

// ------------------------------------------------------------ errors / init
function friendlyError(err, action) {
  console.error(`Error while ${action}:`, err);
  const code = err?.code;
  const msg = String(err?.shortMessage || err?.message || err || "");
  if (code === 4001 || code === "ACTION_REJECTED" || /user rejected/i.test(msg)) {
    return "Request rejected in MetaMask — nothing was sent. Santa understands. 🎅";
  }
  if (/insufficient funds/i.test(msg)) {
    return "Not enough Sepolia ETH for gas. Grab free test ETH from a Sepolia faucet, then spin again. ⛽";
  }
  if (/network|chain/i.test(msg) && code !== undefined) {
    return `Network problem while ${action}. Make sure MetaMask is on Sepolia (chainId ${CONFIG.chainId}) and try again.`;
  }
  return `Something went wrong while ${action}: ${msg.slice(0, 220)}`;
}

function init() {
  decorate();
  els.contractLine.textContent = contractDeployed()
    ? `Contract (Sepolia): ${CONFIG.contractAddress} · ${CONFIG.explorerUrl}/address/${CONFIG.contractAddress}`
    : "Contract: not deployed yet — demo mode. Set CONFIG.contractAddress in app.js after deploying to Sepolia.";
  if (!contractDeployed()) {
    setStatus("🎄 Demo mode: try a demo spin! Real encrypted spins unlock once the contract is deployed to Sepolia.");
  } else if (!window.ethereum) {
    setStatus("Install MetaMask for real encrypted spins on Sepolia — or try the demo spin. 🦊");
  } else {
    setStatus("Connect your wallet (Sepolia) for a real encrypted spin, or try the demo. 🎅");
  }
  els.connectBtn.addEventListener("click", connectWallet);
  els.spinBtn.addEventListener("click", onChainSpin);
  els.demoBtn.addEventListener("click", demoSpin);
  els.revealBtn.addEventListener("click", revealResult);
  els.revealScoreBtn.addEventListener("click", revealScore);
  if (window.ethereum?.on) {
    window.ethereum.on("accountsChanged", () => window.location.reload());
    window.ethereum.on("chainChanged", () => window.location.reload());
  }
  refreshButtons();
  loadTotalSpins();
}

init();
