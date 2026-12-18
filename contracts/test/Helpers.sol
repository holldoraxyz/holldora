// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {HolldoraLedger, IStockFactory} from "../src/HolldoraLedger.sol";

/// Stands in for the ArbSys precompile at 0x64. Answers the value set with setHead, or block.number when none is set.
contract MockArbSys {
    uint256 public head;

    function setHead(uint256 h) external {
        head = h;
    }

    function arbBlockNumber() external view returns (uint256) {
        return head == 0 ? block.number : head;
    }
}

/// Stands in for a stock token: answers uid() like the beacon proxy does. All instances share one code hash.
contract MockStock {
    bytes32 public uid;

    constructor(bytes32 u) {
        uid = u;
    }
}

/// A token whose uid() burns all gas it gets: used to show a starved or hostile read never lists or blocks a token.
contract GasBurnerStock {
    function uid() external pure returns (bytes32) {
        uint256 x;
        while (true) {
            x++;
        }
        return bytes32(x);
    }
}

contract MockFactory is IStockFactory {
    mapping(bytes32 => address) public named;

    function set(bytes32 uid, address token) external {
        named[uid] = token;
    }

    function tokenAddress(bytes32 uid) external view returns (address) {
        return named[uid];
    }
}

/// Factory that spends gas before answering: an honest answer that needs more than a starved caller can give.
contract SlowFactory is IStockFactory {
    mapping(bytes32 => address) public named;

    function set(bytes32 uid, address token) external {
        named[uid] = token;
    }

    function tokenAddress(bytes32 uid) external view returns (address) {
        uint256 acc;
        for (uint256 i = 0; i < 60; i++) {
            unchecked { acc += uint256(keccak256(abi.encode(i, uid))); }
        }
        if (acc == 1) return address(0);
        return named[uid];
    }
}

/// Builds the same padded positional tree as keeper/census.mjs and src/lib/merkle.ts.
library Tree {
    function leafHash(HolldoraLedger.Leaf memory l) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(l.token, l.holder, l.value))));
    }

    function depthOf(uint256 n) internal pure returns (uint256 d) {
        while ((uint256(1) << d) < n) d++;
    }

    function layers(HolldoraLedger.Leaf[] memory leaves) internal pure returns (bytes32[][] memory out) {
        uint256 depth = depthOf(leaves.length);
        out = new bytes32[][](depth + 1);
        uint256 width = uint256(1) << depth;
        out[0] = new bytes32[](width);
        for (uint256 i = 0; i < leaves.length; i++) {
            out[0][i] = leafHash(leaves[i]);
        }
        for (uint256 k = 1; k <= depth; k++) {
            width >>= 1;
            out[k] = new bytes32[](width);
            for (uint256 i = 0; i < width; i++) {
                out[k][i] = keccak256(abi.encodePacked(out[k - 1][2 * i], out[k - 1][2 * i + 1]));
            }
        }
    }

    function root(bytes32[][] memory ls) internal pure returns (bytes32) {
        return ls[ls.length - 1][0];
    }

    function proof(bytes32[][] memory ls, uint256 index) internal pure returns (bytes32[] memory p) {
        p = new bytes32[](ls.length - 1);
        for (uint256 k = 0; k + 1 < ls.length; k++) {
            p[k] = ls[k][index ^ 1];
            index >>= 1;
        }
    }

    function proved(HolldoraLedger.Leaf[] memory leaves, bytes32[][] memory ls, uint256 index)
        internal
        pure
        returns (HolldoraLedger.Proved memory)
    {
        return HolldoraLedger.Proved({leaf: leaves[index], index: index, proof: proof(ls, index)});
    }
}
