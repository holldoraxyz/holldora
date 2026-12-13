// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Read-only helper the keeper runs with eth_call and a state override (never deployed): for each address, its
/// code size and the answer of factory() (Uniswap v2 pairs and v3 pools answer their factory). Each read is capped.
contract HolderKinds {
    function kinds(address[] calldata list) external view returns (uint256[] memory sizes, address[] memory factories) {
        sizes = new uint256[](list.length);
        factories = new address[](list.length);
        for (uint256 i = 0; i < list.length; i++) {
            address a = list[i];
            uint256 size = a.code.length;
            sizes[i] = size;
            if (size == 0) continue;
            (bool ok, bytes memory ret) = a.staticcall{gas: 30_000}(abi.encodeWithSignature("factory()"));
            if (ok && ret.length == 32) {
                uint256 w = abi.decode(ret, (uint256));
                if (w >> 160 == 0) factories[i] = address(uint160(w));
            }
        }
    }
}
