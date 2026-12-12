// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Santa's Secret Slots
/// @notice A confidential Christmas slot machine built on the Zama Protocol (FHEVM).
///
/// @dev Why this game needs confidentiality:
///      On a transparent blockchain the outcome of every spin would be public the
///      moment the transaction lands. Anyone watching the chain could see your
///      result before you do, copy winning strategies, or front-run prize claims.
///      Here the three reels are generated on-chain from encrypted randomness
///      (`FHE.randEuint32`), stored as ciphertext handles, and the prize is
///      computed homomorphically over those encrypted values. Only the player
///      who spun is granted decryption rights (`FHE.allow`), so only they can
///      reveal what Santa gave them.
///
///      Symbols: 0 = Santa, 1 = Reindeer, 2 = Tree, 3 = Gift, 4 = Star, 5 = Bell.
///      Paytable (points): three Santas = 1000 (jackpot), any other triple = 250,
///      any pair = 25, otherwise 0. Points accumulate in an encrypted score.
contract SantasSecretSlots is ZamaEthereumConfig {
    uint8 public constant SYMBOL_COUNT = 6;
    uint8 public constant SANTA = 0;
    uint32 public constant PRIZE_JACKPOT = 1000;
    uint32 public constant PRIZE_TRIPLE = 250;
    uint32 public constant PRIZE_PAIR = 25;

    struct SpinResult {
        euint8 reel1;
        euint8 reel2;
        euint8 reel3;
        euint32 prize;
    }

    mapping(address player => SpinResult) private _lastSpin;
    mapping(address player => euint32) private _score;
    mapping(address player => uint256) public spinsOf;

    uint256 public totalSpins;

    event Spin(address indexed player, uint256 spinId);

    /// @notice Spin the reels. The outcome is generated on-chain from encrypted
    ///         randomness and stays encrypted; only `msg.sender` can decrypt it.
    function spin() external {
        euint8 reel1 = _randomSymbol();
        euint8 reel2 = _randomSymbol();
        euint8 reel3 = _randomSymbol();

        ebool eq12 = FHE.eq(reel1, reel2);
        ebool eq23 = FHE.eq(reel2, reel3);
        ebool eq13 = FHE.eq(reel1, reel3);

        ebool triple = FHE.and(eq12, eq23);
        ebool pair = FHE.or(FHE.or(eq12, eq23), eq13);
        ebool isSanta = FHE.eq(reel1, FHE.asEuint8(SANTA));

        // Prize is decided entirely over encrypted values — nobody, not even
        // this contract's deployer, learns the result from the chain.
        euint32 triplePrize = FHE.select(
            isSanta,
            FHE.asEuint32(PRIZE_JACKPOT),
            FHE.asEuint32(PRIZE_TRIPLE)
        );
        euint32 prize = FHE.select(
            triple,
            triplePrize,
            FHE.select(pair, FHE.asEuint32(PRIZE_PAIR), FHE.asEuint32(0))
        );

        _lastSpin[msg.sender] = SpinResult(reel1, reel2, reel3, prize);

        if (spinsOf[msg.sender] == 0) {
            _score[msg.sender] = prize;
        } else {
            _score[msg.sender] = FHE.add(_score[msg.sender], prize);
        }

        // The contract keeps access for future computation; the player — and
        // only the player — may decrypt their own reels, prize, and score.
        FHE.allowThis(reel1);
        FHE.allowThis(reel2);
        FHE.allowThis(reel3);
        FHE.allowThis(prize);
        FHE.allowThis(_score[msg.sender]);

        FHE.allow(reel1, msg.sender);
        FHE.allow(reel2, msg.sender);
        FHE.allow(reel3, msg.sender);
        FHE.allow(prize, msg.sender);
        FHE.allow(_score[msg.sender], msg.sender);

        spinsOf[msg.sender] += 1;
        totalSpins += 1;

        emit Spin(msg.sender, totalSpins);
    }

    /// @notice Encrypted handles of a player's most recent spin.
    /// @dev Handles are public, values are not: only `player` can decrypt them.
    function getLastSpin(
        address player
    ) external view returns (euint8 reel1, euint8 reel2, euint8 reel3, euint32 prize) {
        SpinResult storage result = _lastSpin[player];
        return (result.reel1, result.reel2, result.reel3, result.prize);
    }

    /// @notice A player's accumulated encrypted score (points).
    function getScore(address player) external view returns (euint32) {
        return _score[player];
    }

    /// @dev Uniform symbol in [0, 6). `randEuint8(upperBound)` requires a
    ///      power-of-two bound, so we draw a full euint32 and reduce mod 6;
    ///      the modulo bias is below 2^-30 and irrelevant for a points game.
    function _randomSymbol() private returns (euint8) {
        return FHE.asEuint8(FHE.rem(FHE.randEuint32(), uint32(SYMBOL_COUNT)));
    }
}
