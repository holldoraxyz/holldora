// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Arbitrum Nitro precompile at 0x64. On Robinhood Chain `block.number` is the parent chain's (Ethereum's) block number;
///      arbBlockNumber() is the Robinhood Chain block number, the one every snapshot and listing here refers to.
interface IArbSysLike {
    function arbBlockNumber() external view returns (uint256);
}

interface IStockFactory {
    function tokenAddress(bytes32 uid) external view returns (address);
}

/**
 * @title HolldoraLedger
 * @notice Daily holder census of the official stock tokens on Robinhood Chain.
 *
 * Every day the publisher posts one Merkle root over the sorted list of (token, holder, balance) leaves at the day's
 * snapshot block. The list is sorted by token, then holder, and framed by sentinel leaves:
 *   - index 0 is the head (token 0, holder 0, value 0) and the last index is the tail (token max, holder max, value 0);
 *   - each token's run starts with (token, holder 0, value = holder count) and ends with (token, holder max,
 *     value = total supply at the snapshot), so the board's holder count and supply are inside the root.
 *
 * Anyone can then
 *   - list an official stock token (checked on chain against Robinhood's token factory; only a pass is recorded),
 *   - prove a structural fault in a published root, judged entirely on chain (two adjacent leaves out of order, a holder
 *     leaf with balance 0, a holder count that does not match the run between the token's two sentinels): the version is
 *     marked faulty for good;
 *   - record a balance claim (a leaf whose balance the challenger says is wrong at the snapshot block), a missing holder
 *     claim (proved absent by two adjacent leaves around it) or a missing token claim. The contract cannot read balances at
 *     a past block, so it records these claims and their proofs; the site checks each one from Transfer events.
 *
 * Powers: the publisher (fixed at deploy, no way to change it) can publish a day once and revise it for REVISION_WINDOW
 * seconds after the first publication; every version stays readable and challenges always name the version. Nobody can
 * delete, pause, upgrade or take funds: the contract holds none.
 */
contract HolldoraLedger {
    // ---------------------------------------------------------------- constants
    uint256 public constant DAY = 86_400;
    /// Corrections to a day are accepted for 7 days after its first publication.
    uint256 public constant REVISION_WINDOW = 7 days;
    /// Gas handed to each read of a token during listing; the call is judged only if enough gas was left to make it fair.
    uint256 public constant READ_GAS = 50_000;
    /// Largest tree accepted: 2^24 leaves (far above all holders of all stock tokens today).
    uint256 public constant MAX_DEPTH = 24;
    address internal constant MAX_ADDR = address(type(uint160).max);
    /// Arbitrum Nitro ArbSys precompile.
    address public constant ARBSYS = 0x0000000000000000000000000000000000000064;

    // ---------------------------------------------------------------- immutables
    address public immutable publisher;
    IStockFactory public immutable factory;
    bytes32 public immutable proxyCodehash;

    // ---------------------------------------------------------------- storage
    struct Version {
        bytes32 root;
        bytes32 fileHash; // sha256 of the day file the root was built from
        uint64 snapshotBlock;
        uint64 publishedAt;
        uint32 leafCount;
        uint32 tokenCount;
        uint64 holderTotal;
    }

    struct DayInfo {
        uint32 versions; // 0 = not published
        uint64 firstPublishedAt;
        uint8 fault; // fault of the latest version (mirror of faultOf for the latest)
    }

    struct Leaf {
        address token;
        address holder;
        uint256 value;
    }

    struct Proved {
        Leaf leaf;
        uint256 index;
        bytes32[] proof;
    }

    mapping(uint32 day => DayInfo) public dayInfo;
    mapping(uint32 day => mapping(uint32 version => Version)) internal _versions;
    /// 0 = no fault proven; otherwise the Fault code.
    mapping(uint32 day => mapping(uint32 version => uint8)) public faultOf;
    uint32 public latestDay;
    uint32 public publishedDays;

    /// Official stock tokens, in listing order; listedAt is the Robinhood Chain block of listing (monotonic).
    address[] public stocks;
    mapping(address token => uint64 blockNumber) public listedAt;
    uint64[] internal _listedBlocks;

    /// One record per distinct claim: keccak(kind, day, version, subject, observed).
    mapping(bytes32 => bool) public claimed;
    uint256 public claimCount;

    // ---------------------------------------------------------------- events
    event StockListed(address indexed token, bytes32 uid, uint256 index);
    event DayPublished(
        uint32 indexed day,
        uint32 indexed version,
        bytes32 root,
        bytes32 fileHash,
        uint64 snapshotBlock,
        uint32 leafCount,
        uint32 tokenCount,
        uint64 holderTotal
    );
    event FaultProven(uint32 indexed day, uint32 indexed version, uint8 fault, address indexed prover, uint256 index);
    event BalanceClaim(
        uint32 indexed day,
        uint32 indexed version,
        address indexed token,
        address holder,
        uint256 published,
        uint256 observed,
        address claimant
    );
    event MissingHolderClaim(
        uint32 indexed day, uint32 indexed version, address indexed token, address holder, uint256 observed, address claimant
    );
    event MissingTokenClaim(uint32 indexed day, uint32 indexed version, address indexed token, address claimant);

    // ---------------------------------------------------------------- errors
    error NotPublisher();
    error DayNotOver();
    error BadSnapshot();
    error DayOrder();
    error BadCounts();
    error TooFewTokens(uint256 listedBeforeSnapshot, uint256 given);
    error RevisionClosed();
    error NotPublished();
    error StaleVersion(uint32 latest);
    error BadProof();
    error NotAdjacent();
    error NotAFault();
    error AlreadyFaulty();
    error AlreadyClaimed();
    error SameValue();
    error NotOfficial();
    error AlreadyListed();
    error StarvedCall();
    error NotListedAtSnapshot();
    error NotAHolderLeaf();
    error NotBetween();

    // Fault codes
    uint8 public constant FAULT_ORDER = 1; // two adjacent leaves not strictly increasing by (token, holder)
    uint8 public constant FAULT_ZERO_BALANCE = 2; // a holder leaf with balance 0
    uint8 public constant FAULT_COUNT = 3; // sentinel holder count differs from the run length
    uint8 public constant FAULT_FRAME = 4; // first/last leaf is not the head/tail sentinel

    constructor(address publisher_, IStockFactory factory_, bytes32 proxyCodehash_) {
        require(publisher_ != address(0) && address(factory_).code.length > 0 && proxyCodehash_ != bytes32(0));
        publisher = publisher_;
        factory = factory_;
        proxyCodehash = proxyCodehash_;
    }

    // ================================================================ listing

    /**
     * @notice Lists an official stock token. Passes only when the token runs the official proxy code and Robinhood's
     * factory names it for its own uid. A failure is never recorded, so nobody can block a token by listing it badly;
     * a read that ran out of gas reverts the whole call instead of counting as "not official".
     */
    function listStock(address token) external {
        if (listedAt[token] != 0) revert AlreadyListed();
        if (token.code.length == 0 || token.codehash != proxyCodehash) revert NotOfficial();
        (bool okUid, bytes32 uid) = _readWord(token, abi.encodeWithSignature("uid()"));
        if (!okUid) revert NotOfficial();
        (bool okAddr, bytes32 named) =
            _readWord(address(factory), abi.encodeCall(IStockFactory.tokenAddress, (uid)));
        if (!okAddr || address(uint160(uint256(named))) != token || uint256(named) >> 160 != 0) revert NotOfficial();
        uint64 at = uint64(chainBlock());
        listedAt[token] = at;
        _listedBlocks.push(at);
        stocks.push(token);
        emit StockListed(token, uid, stocks.length - 1);
    }

    /// Bounded staticcall returning one word. If the call failed while the caller kept too little gas, revert: a starved
    /// call must never be read as an answer.
    function _readWord(address target, bytes memory data) internal view returns (bool ok, bytes32 word) {
        if (gasleft() < READ_GAS + 5_000) revert StarvedCall();
        bool success;
        uint256 size;
        assembly ("memory-safe") {
            success := staticcall(READ_GAS, target, add(data, 0x20), mload(data), 0, 0x20)
            size := returndatasize()
            word := mload(0)
        }
        if (!success) {
            // EIP-150: the callee got READ_GAS only if we had at least READ_GAS * 64 / 63 before the call.
            if (gasleft() < READ_GAS / 63 + 1_000) revert StarvedCall();
            return (false, bytes32(0));
        }
        if (size != 32) return (false, bytes32(0));
        return (true, word);
    }

    /// The current Robinhood Chain block. A plain call: if it fails, the whole transaction reverts and nothing is written.
    function chainBlock() public view returns (uint256) {
        return IArbSysLike(ARBSYS).arbBlockNumber();
    }

    function stockCount() external view returns (uint256) {
        return stocks.length;
    }

    /// Number of stocks listed in a block at or before `blockNumber` (listing blocks are monotonic: binary search).
    function listedBefore(uint64 blockNumber) public view returns (uint256) {
        uint256 lo = 0;
        uint256 hi = _listedBlocks.length;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            if (_listedBlocks[mid] <= blockNumber) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    // ================================================================ publishing

    /**
     * @notice Publishes (version 1) or revises (version n+1) the census of `day` (UTC day number = timestamp / 86400).
     * @param tokenCount must cover every stock listed at or before the snapshot block (a listing made after the snapshot
     *        never blocks a publication).
     */
    function publishDay(
        uint32 day,
        uint64 snapshotBlock,
        bytes32 root,
        uint32 leafCount,
        uint32 tokenCount,
        uint64 holderTotal,
        bytes32 fileHash
    ) external {
        if (msg.sender != publisher) revert NotPublisher();
        if (block.timestamp < (uint256(day) + 1) * DAY) revert DayNotOver();
        if (snapshotBlock == 0 || snapshotBlock >= chainBlock()) revert BadSnapshot();
        if (root == bytes32(0) || fileHash == bytes32(0)) revert BadCounts();
        // head + tail + two sentinels per token + holders
        if (uint256(leafCount) != 2 + 2 * uint256(tokenCount) + uint256(holderTotal)) revert BadCounts();
        if (leafCount > (1 << MAX_DEPTH)) revert BadCounts();
        uint256 needed = listedBefore(snapshotBlock);
        if (tokenCount < needed) revert TooFewTokens(needed, tokenCount);

        DayInfo storage d = dayInfo[day];
        uint32 version;
        if (d.versions == 0) {
            if (publishedDays != 0) {
                if (day <= latestDay) revert DayOrder();
                Version storage prev = _versions[latestDay][dayInfo[latestDay].versions];
                if (snapshotBlock <= prev.snapshotBlock) revert DayOrder();
            }
            latestDay = day;
            publishedDays += 1;
            d.firstPublishedAt = uint64(block.timestamp);
            version = 1;
        } else {
            if (block.timestamp > uint256(d.firstPublishedAt) + REVISION_WINDOW) revert RevisionClosed();
            // A revision corrects the list of the same snapshot block; it never moves the day between its neighbours.
            if (snapshotBlock != _versions[day][d.versions].snapshotBlock) revert BadSnapshot();
            version = d.versions + 1;
        }
        d.versions = version;
        d.fault = 0;
        _versions[day][version] = Version({
            root: root,
            fileHash: fileHash,
            snapshotBlock: snapshotBlock,
            publishedAt: uint64(block.timestamp),
            leafCount: leafCount,
            tokenCount: tokenCount,
            holderTotal: holderTotal
        });
        emit DayPublished(day, version, root, fileHash, snapshotBlock, leafCount, tokenCount, holderTotal);
    }

    function getVersion(uint32 day, uint32 version) external view returns (Version memory) {
        return _versions[day][version];
    }

    function latest(uint32 day) public view returns (uint32 version, Version memory v) {
        version = dayInfo[day].versions;
        v = _versions[day][version];
    }

    // ================================================================ proofs

    function leafHash(Leaf memory l) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(l.token, l.holder, l.value))));
    }

    /// Depth of the padded tree for `leafCount` leaves: proofs must have exactly this length.
    function depthOf(uint256 leafCount) public pure returns (uint256 depth) {
        while ((uint256(1) << depth) < leafCount) depth++;
    }

    /// Positional Merkle check: the leaf sits at `index` (< leafCount) of the version's tree, with a full-length proof.
    function _check(Version storage v, Proved calldata p) internal view {
        if (p.index >= v.leafCount) revert BadProof();
        if (p.proof.length != depthOf(v.leafCount)) revert BadProof();
        bytes32 h = leafHash(p.leaf);
        uint256 idx = p.index;
        for (uint256 i = 0; i < p.proof.length; i++) {
            h = (idx & 1) == 0 ? _pair(h, p.proof[i]) : _pair(p.proof[i], h);
            idx >>= 1;
        }
        if (h != v.root) revert BadProof();
    }

    function _pair(bytes32 a, bytes32 b) private pure returns (bytes32 r) {
        assembly ("memory-safe") {
            mstore(0, a)
            mstore(0x20, b)
            r := keccak256(0, 0x40)
        }
    }

    /// The latest version of a published day; proofs against an older version are stale (it was replaced).
    function _current(uint32 day, uint32 version) internal view returns (Version storage v) {
        uint32 last = dayInfo[day].versions;
        if (last == 0) revert NotPublished();
        if (version != last) revert StaleVersion(last);
        v = _versions[day][version];
    }

    function _less(Leaf calldata a, Leaf calldata b) private pure returns (bool) {
        return a.token < b.token || (a.token == b.token && a.holder < b.holder);
    }

    function _isHolderLeaf(Leaf calldata l) private pure returns (bool) {
        return l.token != address(0) && l.token != MAX_ADDR && l.holder != address(0) && l.holder != MAX_ADDR;
    }

    // ================================================================ faults (judged on chain)

    /// Two adjacent leaves not in strictly increasing (token, holder) order.
    function proveOrderFault(uint32 day, uint32 version, Proved calldata left, Proved calldata right) external {
        Version storage v = _current(day, version);
        _check(v, left);
        _check(v, right);
        if (right.index != left.index + 1) revert NotAdjacent();
        if (_less(left.leaf, right.leaf)) revert NotAFault();
        _fault(day, version, FAULT_ORDER, left.index);
    }

    /// A holder leaf (not a sentinel) whose balance is 0: holders are addresses with a positive balance.
    function proveZeroBalance(uint32 day, uint32 version, Proved calldata p) external {
        Version storage v = _current(day, version);
        _check(v, p);
        if (!_isHolderLeaf(p.leaf) || p.leaf.value != 0) revert NotAFault();
        _fault(day, version, FAULT_ZERO_BALANCE, p.index);
    }

    /**
     * A token's start sentinel (token, 0, n) and end sentinel (token, max, supply) whose distance does not match n.
     * The leaves between two sentinels of one token are that token's holders, so the count must be end - start - 1.
     */
    function proveCountFault(uint32 day, uint32 version, Proved calldata start, Proved calldata end_) external {
        Version storage v = _current(day, version);
        _check(v, start);
        _check(v, end_);
        if (start.leaf.holder != address(0) || end_.leaf.holder != MAX_ADDR) revert NotAFault();
        if (start.leaf.token != end_.leaf.token || start.leaf.token == address(0) || start.leaf.token == MAX_ADDR) {
            revert NotAFault();
        }
        if (end_.index <= start.index) revert NotAFault();
        if (end_.index - start.index - 1 == start.leaf.value) revert NotAFault();
        _fault(day, version, FAULT_COUNT, start.index);
    }

    /// The first leaf is not the head sentinel or the last leaf is not the tail sentinel.
    function proveFrameFault(uint32 day, uint32 version, Proved calldata p) external {
        Version storage v = _current(day, version);
        _check(v, p);
        bool isFirst = p.index == 0;
        bool isLast = p.index == uint256(v.leafCount) - 1;
        if (!isFirst && !isLast) revert NotAFault();
        bool ok = isFirst
            ? (p.leaf.token == address(0) && p.leaf.holder == address(0) && p.leaf.value == 0)
            : (p.leaf.token == MAX_ADDR && p.leaf.holder == MAX_ADDR && p.leaf.value == 0);
        if (ok) revert NotAFault();
        _fault(day, version, FAULT_FRAME, p.index);
    }

    function _fault(uint32 day, uint32 version, uint8 code, uint256 index) internal {
        if (faultOf[day][version] != 0) revert AlreadyFaulty();
        faultOf[day][version] = code;
        dayInfo[day].fault = code;
        emit FaultProven(day, version, code, msg.sender, index);
    }

    // ================================================================ claims (recorded, checked off chain)

    /**
     * Claims that `p.leaf`'s balance was not `p.leaf.value` at the snapshot block but `observed`. One record per distinct
     * (leaf, observed): a wrong claim never blocks the right one, and repeating a claim adds nothing.
     */
    function claimBalance(uint32 day, uint32 version, Proved calldata p, uint256 observed) external {
        Version storage v = _current(day, version);
        _check(v, p);
        if (!_isHolderLeaf(p.leaf)) revert NotAHolderLeaf();
        if (observed == p.leaf.value) revert SameValue();
        _claim(keccak256(abi.encode(uint8(1), day, version, leafHash(p.leaf), observed)));
        emit BalanceClaim(day, version, p.leaf.token, p.leaf.holder, p.leaf.value, observed, msg.sender);
    }

    /**
     * Claims that `holder` held `observed` > 0 of `left.leaf.token` at the snapshot block but is absent from the list: the
     * two adjacent leaves prove nothing sits between them.
     */
    function claimMissingHolder(
        uint32 day,
        uint32 version,
        address holder,
        uint256 observed,
        Proved calldata left,
        Proved calldata right
    ) external {
        Version storage v = _current(day, version);
        _check(v, left);
        _check(v, right);
        if (right.index != left.index + 1) revert NotAdjacent();
        address token = left.leaf.token;
        if (right.leaf.token != token || token == address(0) || token == MAX_ADDR) revert NotBetween();
        if (!(left.leaf.holder < holder && holder < right.leaf.holder)) revert NotBetween();
        if (observed == 0) revert SameValue();
        _claim(keccak256(abi.encode(uint8(2), day, version, token, holder, observed)));
        emit MissingHolderClaim(day, version, token, holder, observed, msg.sender);
    }

    /**
     * Claims that a stock listed at or before the snapshot block has no run in the list: two adjacent leaves around it.
     */
    function claimMissingToken(uint32 day, uint32 version, address token, Proved calldata left, Proved calldata right)
        external
    {
        Version storage v = _current(day, version);
        uint64 at = listedAt[token];
        if (at == 0 || at > v.snapshotBlock) revert NotListedAtSnapshot();
        _check(v, left);
        _check(v, right);
        if (right.index != left.index + 1) revert NotAdjacent();
        if (!(left.leaf.token < token && token < right.leaf.token)) revert NotBetween();
        _claim(keccak256(abi.encode(uint8(3), day, version, token)));
        emit MissingTokenClaim(day, version, token, msg.sender);
    }

    function _claim(bytes32 key) internal {
        if (claimed[key]) revert AlreadyClaimed();
        claimed[key] = true;
        claimCount += 1;
    }
}
