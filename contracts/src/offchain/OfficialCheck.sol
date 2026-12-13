// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Read-only helper the keeper runs with eth_call and a state override (never deployed): for each token from the
/// stock factory's events, its runtime code hash, the factory's tokenAddress(uid) answer and totalSupply(), in one request.
/// The keeper then applies the same rule HolldoraLedger.listStock applies (code hash + factory answer) plus supply > 0.
contract OfficialCheck {
    function check(address factory, address[] calldata tokens, bytes32[] calldata uids)
        external
        view
        returns (bytes32[] memory codehashes, address[] memory named, uint256[] memory supplies)
    {
        uint256 n = tokens.length;
        codehashes = new bytes32[](n);
        named = new address[](n);
        supplies = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            codehashes[i] = tokens[i].codehash;
            (bool ok, bytes memory ret) = factory.staticcall{gas: 100_000}(abi.encodeWithSignature("tokenAddress(bytes32)", uids[i]));
            if (ok && ret.length == 32) {
                uint256 w = abi.decode(ret, (uint256));
                if (w >> 160 == 0) named[i] = address(uint160(w));
            }
            (ok, ret) = tokens[i].staticcall{gas: 100_000}(abi.encodeWithSignature("totalSupply()"));
            if (ok && ret.length == 32) supplies[i] = abi.decode(ret, (uint256));
        }
    }
}
