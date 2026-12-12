import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { SantasSecretSlots, SantasSecretSlots__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

const SANTA = 0n;

function expectedPrize(reels: bigint[]): bigint {
  const [a, b, c] = reels;
  if (a === b && b === c) return a === SANTA ? 1000n : 250n;
  if (a === b || b === c || a === c) return 25n;
  return 0n;
}

async function deployFixture() {
  const factory = (await ethers.getContractFactory(
    "SantasSecretSlots",
  )) as SantasSecretSlots__factory;
  const slots = (await factory.deploy()) as SantasSecretSlots;
  const slotsAddress = await slots.getAddress();
  return { slots, slotsAddress };
}

describe("SantasSecretSlots", function () {
  let signers: Signers;
  let slots: SantasSecretSlots;
  let slotsAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("This hardhat test suite cannot run on Sepolia Testnet");
      this.skip();
    }
    ({ slots, slotsAddress } = await deployFixture());
  });

  async function spinAndReveal(player: HardhatEthersSigner) {
    const tx = await slots.connect(player).spin();
    await tx.wait();
    const [r1, r2, r3, prize] = await slots.getLastSpin(player.address);
    const reels: bigint[] = [];
    for (const h of [r1, r2, r3]) {
      reels.push(
        await fhevm.userDecryptEuint(FhevmType.euint8, h, slotsAddress, player),
      );
    }
    const clearPrize = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      prize,
      slotsAddress,
      player,
    );
    return { reels, prize: clearPrize };
  }

  it("spin produces encrypted reels only the player can decrypt, prize matches paytable", async function () {
    const { reels, prize } = await spinAndReveal(signers.alice);

    for (const reel of reels) {
      expect(reel).to.be.gte(0n);
      expect(reel).to.be.lt(6n);
    }
    expect(prize).to.eq(expectedPrize(reels));
    expect(await slots.totalSpins()).to.eq(1n);
    expect(await slots.spinsOf(signers.alice.address)).to.eq(1n);
  });

  it("another player cannot decrypt someone else's spin result", async function () {
    await (await slots.connect(signers.alice).spin()).wait();
    const [r1] = await slots.getLastSpin(signers.alice.address);

    let bobFailed = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint8, r1, slotsAddress, signers.bob);
    } catch {
      bobFailed = true;
    }
    expect(bobFailed, "bob must not be able to decrypt alice's reel").to.eq(true);
  });

  it("encrypted score accumulates prizes across spins", async function () {
    const first = await spinAndReveal(signers.alice);
    const second = await spinAndReveal(signers.alice);

    const scoreHandle = await slots.getScore(signers.alice.address);
    const score = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      scoreHandle,
      slotsAddress,
      signers.alice,
    );
    expect(score).to.eq(first.prize + second.prize);
    expect(await slots.totalSpins()).to.eq(2n);
  });

  it("many spins stay in range and follow the paytable", async function () {
    let sawPairOrBetter = false;
    for (let i = 0; i < 12; i++) {
      const { reels, prize } = await spinAndReveal(signers.bob);
      for (const reel of reels) expect(reel).to.be.lt(6n);
      expect(prize).to.eq(expectedPrize(reels));
      if (prize > 0n) sawPairOrBetter = true;
    }
    // With 6 symbols a pair-or-better lands ~44% of spins; 12 spins with
    // zero wins has probability < 0.1%. Log-only to avoid flakiness.
    console.log(`    pair-or-better seen in 12 spins: ${sawPairOrBetter}`);
  });
});
