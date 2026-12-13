// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Local end-to-end runs only (anvil): a minimal token with uid(), balances and Transfer events, so the census, the
/// holder check and the listing rule can run against a chain without the real stock factory. All instances share one
/// code hash (uid is storage), which the local ledger is deployed with.
contract LocalStock {
    event Transfer(address indexed from, address indexed to, uint256 value);

    bytes32 public uid;
    string public symbol;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    constructor(bytes32 u, string memory s) {
        uid = u;
        symbol = s;
    }

    function decimals() external pure returns (uint8) {
        return 18;
    }

    function mint(address to, uint256 v) external {
        totalSupply += v;
        balanceOf[to] += v;
        emit Transfer(address(0), to, v);
    }

    function transfer(address to, uint256 v) external returns (bool) {
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
        emit Transfer(msg.sender, to, v);
        return true;
    }
}
