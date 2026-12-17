import { runtimeExportNames, onlyServerFns } from "./preview-server-stubs";

/**
 * Explicit editor-only adapter for the imported Giftedhands project. Never used by public project compilation.
 * It swaps the account service, wallet connection, blockchain access and server requests for clearly labelled
 * sample stand-ins, so the wallet, swap, staking and game screens can be explored without the project's server.
 * No real account, wallet, contract or funds are ever touched; the project's saved files stay unchanged.
 */
export const GIFTEDHANDS_PREVIEW_PROJECT_ID = "d50523a3-f079-42ef-af9f-1121fd43bf90";
export const GIFTEDHANDS_PREVIEW_NOTE = "Giftedhands preview · Sample wallet, balances and game results · No real funds, contracts or accounts";

const CHAIN = "src/lib/__preview/chain.ts";
const SERVER = "src/lib/__preview/server.ts";
const WEB3_ORIGINAL = "src/lib/__preview/web3-original.ts";

/** Sample ledger: balances, bets, staking and swap quotes. */
export const GIFTEDHANDS_PREVIEW_CHAIN = String.raw`
import { encodeAbiParameters, encodeEventTopics } from "viem";

// Editor-preview stand-in for the blockchain. Every number here is made up.
const KEY = "giftedhands-preview-v1";
export const SAMPLE_NOTE = "Sample data · Preview only — balances, prices and game results are made up. No real funds move.";
export const SAMPLE_ADDRESS = "0x5a11e" + "0".repeat(30) + "5a11e";
export const E18 = 10n ** 18n;
export const GHD = "0x7399717d8c0a59732baf851a48685b284c0deb12";
const mk = (n) => "0x5a11e" + "0".repeat(31) + n;
export const CONTRACTS = { dice: mk("d1ce"), rocket: mk("0c4e"), prediction: mk("94ed"), flip: mk("f119"), spin: mk("5914"), blackjack: mk("b1ac"), staking: mk("57a4") };
const KIND = Object.fromEntries(Object.entries(CONTRACTS).map(([k, v]) => [v, k]));
const lc = (s) => String(s ?? "").toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = 200n;
const MIN_BET = 10n * E18;
const MAX_BET = 50000n * E18;
const WHEEL = [0n, 120n, 150n, 200n, 300n, 500n, 1000n];
const WHEEL_WEIGHTS = [30n, 25n, 18n, 12n, 8n, 5n, 2n];

const TOK = {
  [GHD]: { sym: "GHD", dec: 18, id: "ghd", seed: 250000 },
  "0x55d398326f99059ff775485246999027b3197955": { sym: "USDT", dec: 18, id: "tether", seed: 1500 },
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { sym: "USDC", dec: 18, id: "usd-coin", seed: 300 },
  "0x2170ed0880ac9a755fd29b2688956bd959f933f8": { sym: "ETH", dec: 18, id: "ethereum", seed: 0.4 },
  "0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c": { sym: "BTCB", dec: 18, id: "bitcoin", seed: 0.02 },
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": { sym: "WBNB", dec: 18, id: "binancecoin", wraps: true },
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { sym: "WETH", dec: 18, id: "ethereum", wraps: true },
  "0xdac17f958d2ee523a2206206994597c13d831ec7": { sym: "USDT", dec: 6, id: "tether" },
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { sym: "USDC", dec: 6, id: "usd-coin" },
};
const NATIVE_ID = { 56: "binancecoin", 1: "ethereum", 8453: "ethereum", 42161: "ethereum", 10: "ethereum" };
const BASE_PRICE = {
  ghd: 0.0042, bitcoin: 96500, ethereum: 3450, binancecoin: 612, solana: 182, ripple: 2.31, dogecoin: 0.31, cardano: 0.88,
  tron: 0.24, chainlink: 21.4, "avalanche-2": 38.2, tether: 1, "usd-coin": 1, "the-open-network": 5.2, "ocean-protocol": 0.55,
};
/** Made-up price that drifts a little so charts, alerts and predictions have something to react to. */
export function samplePrice(id) {
  const b = BASE_PRICE[id];
  if (!b) return 0;
  if (b === 1) return 1;
  let k = 0;
  for (const c of String(id)) k += c.charCodeAt(0);
  const t = Date.now() / 1000;
  return b * (1 + 0.012 * Math.sin(t / 23 + k) + 0.004 * Math.sin(t / 5 + k * 2));
}
const tokInfo = (a) => TOK[lc(a)] ?? { sym: "TOKEN", dec: 18, id: null };
const usdOf = (a) => { const i = tokInfo(a); return i.id ? samplePrice(i.id) : 1; };

let S = null;
function fresh() {
  return {
    v: 1, signedOut: false, connected: true, account: SAMPLE_ADDRESS, bal: {}, allow: {}, bets: {},
    stake: { 0: { amount: (50000n * E18).toString(), since: Date.now() - 3 * 86400000, carry: "0", unlockAt: 0 } },
    hand: null, swaps: [], notifRead: [], favs: ["ghd"], userTokens: [], tables: {},
  };
}
export function state() {
  if (S) return S;
  try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { S = null; }
  if (!S || S.v !== 1) S = fresh();
  return S;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage blocked: keeps working for this visit */ } }
export function resetSample() { S = fresh(); save(); }
export const currentAccount = () => (state().connected ? state().account || SAMPLE_ADDRESS : null);
export const blockNow = () => 45000000n + BigInt(Math.floor((Date.now() - 1767225600000) / 1500));

const bk = (t, o) => lc(t) + "|" + lc(o);
function seedFor(token, owner) {
  if (KIND[lc(owner)]) return token === GHD ? 5000000n * E18 : 0n;
  if (/^0x0{40}$/.test(lc(owner))) return 0n;
  if (token.startsWith("native:")) return token === "native:56" ? (25n * E18) / 10n : E18 / 2n;
  const info = TOK[token];
  if (!info || !info.seed) return 0n;
  return BigInt(Math.round(info.seed * 1e6)) * 10n ** BigInt(info.dec - 6);
}
export function balOf(token, owner) {
  const v = state().bal[bk(token, owner)];
  return v === undefined ? seedFor(lc(token), owner) : BigInt(v);
}
function setBal(token, owner, v) { state().bal[bk(token, owner)] = v.toString(); }
function take(token, owner, amount) {
  const b = balOf(token, owner);
  if (b < amount) throw new Error("Not enough balance in the sample wallet for that.");
  setBal(token, owner, b - amount);
}
function give(token, owner, amount) { setBal(token, owner, balOf(token, owner) + amount); }
function move(token, from, to, amount) { take(token, from, amount); give(token, to, amount); }

// ---- games -------------------------------------------------------------
function book(c) { const b = state().bets; return b[c] || (b[c] = { next: 1, list: {} }); }
export function betInfo(kind, id) { return book(CONTRACTS[kind]).list[String(id)] ?? null; }
const payoutMax = (kind, value, extra) =>
  kind === "dice" ? (value * (10000n - EDGE)) / (BigInt(extra || 50) * 100n)
    : kind === "rocket" ? (value * BigInt(extra || 200) * (10000n - EDGE)) / 1000000n
      : kind === "spin" ? (value * 1000n * (10000n - EDGE)) / 1000000n
        : kind === "blackjack" ? (value * 245n) / 100n
          : (value * 2n * (10000n - EDGE)) / 10000n;

function checkBet(kind, addr, value, extra, from) {
  if (value < MIN_BET || value > MAX_BET) throw new Error("bet size outside the sample limits");
  if (payoutMax(kind, value, extra) > balOf(GHD, addr)) throw new Error("bankroll too small");
  if (balOf(GHD, from) < value) throw new Error("Not enough sample GHD for that bet.");
}

/** Decides a pending round. Results are random and for show only. */
export function settleGame(kind, id) {
  const addr = CONTRACTS[kind];
  const rec = book(addr).list[String(id)];
  if (!rec) throw new Error("Unknown bet");
  if (rec.settled) return rec.outcome ?? { result: 0n, win: false, payout: 0n, already: true };
  if (blockNow() <= BigInt(rec.lock) + 1n) throw new Error("wait two blocks before settling");
  const amount = BigInt(rec.amount);
  let result = 0n, win = false, payout = 0n;
  if (kind === "flip") {
    result = BigInt(Math.random() < 0.5 ? 0 : 1); win = Number(result) === rec.a; payout = win ? payoutMax("flip", amount) : 0n;
  } else if (kind === "dice") {
    result = BigInt(1 + Math.floor(Math.random() * 100)); win = Number(result) < rec.a; payout = win ? payoutMax("dice", amount, rec.a) : 0n;
  } else if (kind === "rocket") {
    const r = Math.random();
    result = BigInt(Math.min(10000, Math.max(100, Math.floor(99 / (1 - r)))));
    win = result >= BigInt(rec.a); payout = win ? payoutMax("rocket", amount, rec.a) : 0n;
  } else if (kind === "spin") {
    let pick = BigInt(Math.floor(Math.random() * 100)), i = 0;
    while (i < WHEEL_WEIGHTS.length - 1 && pick >= WHEEL_WEIGHTS[i]) { pick -= WHEEL_WEIGHTS[i]; i++; }
    result = WHEEL[i]; win = result > 0n; payout = (amount * result * (10000n - EDGE)) / 1000000n;
  }
  rec.settled = true;
  rec.outcome = { result: result.toString(), win, payout: payout.toString() };
  if (payout > 0n) move(GHD, addr, rec.player, payout);
  save();
  return { result, win, payout };
}
export function payFromGame(kind, player, amount) { if (amount > 0n) move(GHD, CONTRACTS[kind], player, amount); save(); }
export function closeBet(kind, id) { const rec = betInfo(kind, id); if (rec) { rec.settled = true; save(); } }

function eventLog(address, abi, name, values) {
  try {
    const ev = (abi || []).find((x) => x.type === "event" && x.name === name);
    if (!ev) return null;
    const args = {};
    for (const i of ev.inputs) if (i.indexed) args[i.name] = values[i.name];
    const plain = ev.inputs.filter((i) => !i.indexed);
    return {
      address,
      topics: encodeEventTopics({ abi: [ev], eventName: name, args }),
      data: encodeAbiParameters(plain, plain.map((i) => values[i.name])),
    };
  } catch { return null; }
}

function gameWrite(kind, addr, req, from) {
  const fn = req.functionName, args = req.args || [], b = book(addr);
  if (fn === "placeBet") {
    const value = BigInt(args[0]);
    const extra = kind === "dice" || kind === "rocket" ? Number(args[1]) : undefined;
    checkBet(kind, addr, value, extra, from);
    move(GHD, from, addr, value);
    const id = b.next++;
    const rec = { player: lc(from), amount: value.toString(), lock: blockNow().toString(), at: Date.now(), settled: false, a: 0 };
    if (kind === "dice" || kind === "rocket" || kind === "flip") rec.a = Number(args[1]);
    if (kind === "prediction") { rec.a = Number(args[1]); rec.sym = args[2]; rec.open = BigInt(args[3]).toString(); rec.end = Number(args[4]); }
    if (kind === "blackjack") rec.doubled = false;
    b.list[String(id)] = rec;
    return [eventLog(addr, req.abi, "BetPlaced", { id: BigInt(id), player: from, amount: value, target: BigInt(rec.a), rollUnder: BigInt(rec.a) })];
  }
  if (fn === "settle") {
    const id = String(args[0]);
    const o = settleGame(kind, id);
    return [eventLog(addr, req.abi, "BetSettled", { id: BigInt(id), result: BigInt(o.result), roll: BigInt(o.result), win: o.win, payout: BigInt(o.payout) })];
  }
  if (fn === "expireRefund") {
    const rec = b.list[String(args[0])];
    if (rec && !rec.settled) { rec.settled = true; move(GHD, addr, rec.player, BigInt(rec.amount)); }
    return [];
  }
  if (fn === "doubleDown") {
    const rec = b.list[String(args[0])];
    if (!rec || rec.settled) throw new Error("That hand is already finished.");
    move(GHD, from, addr, BigInt(rec.amount));
    rec.doubled = true;
    return [];
  }
  return [];
}

function gameRead(kind, addr, fn, args) {
  const b = book(addr);
  switch (fn) {
    case "edgeBps": return EDGE;
    case "minBet": return MIN_BET;
    case "maxBet": return MAX_BET;
    case "paused": return false;
    case "bankroll": return balOf(GHD, addr);
    case "nextBetId": return BigInt(b.next);
    case "ghd": return GHD;
    case "owner": case "operator": return mk("0000");
    case "maxCashoutX": return 10000n;
    case "maxMultX100": return 1000n;
    case "maxPayoutX100": return 245n;
    case "wheel": return [WHEEL, WHEEL_WEIGHTS];
    case "multiplier": return ((10000n - EDGE) * 100n) / BigInt(args[0] || 50);
    case "payoutFor": return (BigInt(args[0]) * BigInt(args[1]) * (10000n - EDGE)) / 1000000n;
    case "potentialPayout": return payoutMax(kind, BigInt(args[0]), args[1] === undefined ? undefined : Number(args[1]));
    case "bets": {
      const r = b.list[String(args[0])];
      const player = r ? r.player : mk("0000"), amount = r ? BigInt(r.amount) : 0n, lock = r ? BigInt(r.lock) : 0n, done = r ? !!r.settled : true;
      if (kind === "spin") return [player, amount, lock, done];
      if (kind === "prediction") return [player, amount, BigInt(r ? r.a : 0), r ? r.sym : "0x" + "0".repeat(64), BigInt(r ? r.open : 0), BigInt(r ? r.end : 0), done];
      if (kind === "blackjack") return [player, amount, !!(r && r.doubled), BigInt(Math.floor((r ? r.at : 0) / 1000)), done];
      return [player, amount, BigInt(r ? r.a : 0), lock, done];
    }
    default: return 0n;
  }
}

// ---- staking -----------------------------------------------------------
export const POOLS = [
  { lockDays: 0, weight: 100, penaltyBps: 0, apr: 8, others: 12400000 },
  { lockDays: 30, weight: 150, penaltyBps: 500, apr: 12, others: 8100000 },
  { lockDays: 90, weight: 250, penaltyBps: 1000, apr: 20, others: 5600000 },
  { lockDays: 180, weight: 400, penaltyBps: 1500, apr: 32, others: 3200000 },
];
function mine(pid) {
  const s = state().stake;
  return s[pid] || (s[pid] = { amount: "0", since: Date.now(), carry: "0", unlockAt: 0 });
}
export function pendingReward(pid) {
  const p = POOLS[pid]; if (!p) return 0n;
  const m = mine(pid);
  const secs = BigInt(Math.max(0, Math.floor((Date.now() - m.since) / 1000)));
  return BigInt(m.carry || "0") + (BigInt(m.amount) * BigInt(p.apr) * secs) / (100n * 31536000n);
}
export const poolTotal = (pid) => BigInt(POOLS[pid].others) * E18 + BigInt(mine(pid).amount);
function roll(pid) { const m = mine(pid); m.carry = pendingReward(pid).toString(); m.since = Date.now(); return m; }
function stakeWrite(fn, args, from) {
  const addr = CONTRACTS.staking;
  const two = args.length >= 2;
  const pid = two ? Number(args[0]) : 0;
  const p = POOLS[pid];
  if (!p) throw new Error("Unknown pool");
  if (fn === "stake") {
    const amount = BigInt(two ? args[1] : args[0]);
    if (amount < 100n * E18) throw new Error("Minimum stake is 100 GHD.");
    const m = roll(pid);
    move(GHD, from, addr, amount);
    m.amount = (BigInt(m.amount) + amount).toString();
    m.unlockAt = p.lockDays ? Math.floor(Date.now() / 1000) + p.lockDays * 86400 : 0;
  } else if (fn === "unstake") {
    const amount = BigInt(two ? args[1] : args[0]);
    const m = roll(pid);
    if (amount > BigInt(m.amount)) throw new Error("You have less than that staked.");
    const early = m.unlockAt && Date.now() / 1000 < m.unlockAt;
    const penalty = early ? (amount * BigInt(p.penaltyBps)) / 10000n : 0n;
    m.amount = (BigInt(m.amount) - amount).toString();
    move(GHD, addr, from, amount - penalty);
  } else if (fn === "claim") {
    const pidC = args.length ? Number(args[0]) : 0;
    const m = roll(pidC);
    const reward = BigInt(m.carry);
    m.carry = "0";
    if (reward > 0n) move(GHD, addr, from, reward);
  }
  return [];
}
function stakeRead(fn, args) {
  switch (fn) {
    case "stakingToken": return GHD;
    case "poolCount": return BigInt(POOLS.length);
    case "paused": return false;
    case "minStake": return 100n * E18;
    case "owner": return mk("0000");
    case "rewardRatePerSecond": return E18 / 10n;
    case "totalStakedAll": return POOLS.reduce((a, _p, i) => a + poolTotal(i), 0n);
    case "pools": { const i = Number(args[0]), p = POOLS[i]; return [BigInt(p.lockDays), p.weight, p.penaltyBps, true, 100n * E18, poolTotal(i), 0n]; }
    case "userInfo": { const m = mine(Number(args[0])); return [BigInt(m.amount), 0n, BigInt(m.unlockAt || 0)]; }
    case "pendingReward": return pendingReward(args.length >= 2 ? Number(args[0]) : 0);
    case "staked": return BigInt(mine(0).amount);
    default: return 0n;
  }
}

// ---- swaps -------------------------------------------------------------
function quoteOut(amountIn, tIn, tOut, hops) {
  const a = tokInfo(tIn), b = tokInfo(tOut), pin = usdOf(tIn), pout = usdOf(tOut);
  if (!(pin > 0 && pout > 0)) return 0n;
  let out = (BigInt(amountIn) * BigInt(Math.round((pin / pout) * 1e12))) / 10n ** 12n;
  out = (out * 10n ** BigInt(b.dec)) / 10n ** BigInt(a.dec);
  for (let i = 0; i < hops; i++) out = (out * 9975n) / 10000n;
  return out;
}
function swapWrite(chainId, req, from) {
  const fn = req.functionName, args = req.args || [], native = "native:" + chainId;
  let tIn, tOut, amountIn, hops = 1;
  if (fn.startsWith("swapExactETHForTokens")) { const path = args[1]; tIn = path[0]; tOut = path[path.length - 1]; amountIn = BigInt(req.value || 0); hops = path.length - 1; take(native, from, amountIn); give(tOut, from, quoteOut(amountIn, tIn, tOut, hops)); return; }
  if (fn.startsWith("swapExactTokensForETH")) { const path = args[2]; tIn = path[0]; tOut = path[path.length - 1]; amountIn = BigInt(args[0]); hops = path.length - 1; take(tIn, from, amountIn); give(native, from, quoteOut(amountIn, tIn, tOut, hops)); return; }
  if (fn.startsWith("swapExactTokensForTokens")) { const path = args[2]; tIn = path[0]; tOut = path[path.length - 1]; amountIn = BigInt(args[0]); hops = path.length - 1; take(tIn, from, amountIn); give(tOut, from, quoteOut(amountIn, tIn, tOut, hops)); return; }
  if (fn === "exactInputSingle") {
    const p = args[0]; amountIn = BigInt(p.amountIn);
    if (BigInt(req.value || 0) > 0n) take(native, from, amountIn); else take(p.tokenIn, from, amountIn);
    give(p.tokenOut, from, quoteOut(amountIn, p.tokenIn, p.tokenOut, 1));
    return;
  }
  throw new Error("That route is not part of the sample preview.");
}

// ---- reads and writes --------------------------------------------------
export function chainRead(chainId, address, fn, args = []) {
  const a = lc(address), kind = KIND[a];
  if (fn === "balanceOf") return balOf(a, args[0]);
  if (fn === "allowance") return BigInt(state().allow[a + "|" + lc(args[0]) + "|" + lc(args[1])] ?? "0");
  if (fn === "decimals") return tokInfo(a).dec;
  if (fn === "symbol") return tokInfo(a).sym;
  if (fn === "name") return tokInfo(a).sym + " (sample)";
  if (fn === "getAmountsOut") { const path = args[1]; const out = quoteOut(args[0], path[0], path[path.length - 1], path.length - 1); return path.map((_x, i) => (i === 0 ? BigInt(args[0]) : out)); }
  if (kind === "staking") return stakeRead(fn, args);
  if (kind) return gameRead(kind, a, fn, args);
  return 0n;
}

const receipts = new Map();
function finish(logs, from) {
  let hash = "0x";
  while (hash.length < 66) hash += Math.floor(Math.random() * 16).toString(16);
  const bn = blockNow();
  receipts.set(hash, {
    status: "success", transactionHash: hash, blockHash: hash, blockNumber: bn, transactionIndex: 0, from,
    logs: (logs || []).filter(Boolean).map((l, i) => ({ ...l, blockNumber: bn, blockHash: hash, transactionHash: hash, transactionIndex: 0, logIndex: i, removed: false })),
  });
  save();
  return hash;
}
export async function chainWrite(chainId, req, from) {
  await sleep(350);
  const a = lc(req.address), fn = req.functionName, args = req.args || [], kind = KIND[a];
  if (!from) throw new Error("Connect the sample wallet first.");
  if (fn === "approve") { state().allow[a + "|" + lc(from) + "|" + lc(args[0])] = BigInt(args[1]).toString(); return finish([], from); }
  if (fn === "transfer") { move(a, from, args[0], BigInt(args[1])); return finish([], from); }
  if (fn === "withdraw" && tokInfo(a).wraps) { take(a, from, BigInt(args[0])); give("native:" + chainId, from, BigInt(args[0])); return finish([], from); }
  if (kind === "staking") return finish(stakeWrite(fn, args, from), from);
  if (kind) return finish(gameWrite(kind, a, req, from), from);
  if (/^swapExact|^exactInput/.test(fn)) { swapWrite(chainId, req, from); return finish([], from); }
  return finish([], from);
}
function simulate(chainId, req) {
  const fn = req.functionName, args = req.args || [], kind = KIND[lc(req.address)];
  if (fn === "quoteExactInputSingle") { const p = args[0]; return [quoteOut(p.amountIn, p.tokenIn, p.tokenOut, 1), 0n, 0, 0n]; }
  if (fn === "quoteExactInput") throw new Error("No sample route");
  if (fn === "placeBet" && kind) checkBet(kind, lc(req.address), BigInt(args[0]), kind === "dice" || kind === "rocket" ? Number(args[1]) : undefined, lc(req.account?.address ?? req.account ?? currentAccount()));
  return undefined;
}
const guard = (o) => new Proxy(o, { get: (t, k) => (k in t || typeof k !== "string" || k === "then" ? t[k] : async () => { throw new Error("This action is not part of the sample preview."); }) });
const clients = new Map();
export function previewPublicClient(chainId) {
  const id = Number(chainId);
  if (clients.has(id)) return clients.get(id);
  const c = guard({
    chain: { id },
    readContract: async (r) => chainRead(id, r.address, r.functionName, r.args || []),
    multicall: async (r) => Promise.all((r.contracts || []).map(async (x) => {
      try { return { status: "success", result: chainRead(id, x.address, x.functionName, x.args || []) }; } catch (error) { return { status: "failure", error }; }
    })),
    getBalance: async (r) => balOf("native:" + id, r.address),
    getBlockNumber: async () => blockNow(),
    getBlock: async () => ({ number: blockNow(), timestamp: BigInt(Math.floor(Date.now() / 1000)) }),
    getGasPrice: async () => 1000000000n,
    estimateGas: async () => 21000n,
    getChainId: async () => id,
    getLogs: async () => [],
    getCode: async () => "0x01",
    simulateContract: async (r) => ({ result: simulate(id, r), request: r }),
    waitForTransactionReceipt: async (r) => { await sleep(700); return receipts.get(r.hash) ?? { status: "success", transactionHash: r.hash, blockNumber: blockNow(), logs: [] }; },
    getTransactionReceipt: async (r) => receipts.get(r.hash) ?? { status: "success", transactionHash: r.hash, blockNumber: blockNow(), logs: [] },
  });
  clients.set(id, c);
  return c;
}
export function previewWalletClient(chainId) {
  const id = Number(chainId);
  const who = () => { const a = currentAccount(); if (!a) throw new Error("Connect the sample wallet first."); return a; };
  return guard({
    chain: { id },
    get account() { return { address: who() }; },
    getAddresses: async () => [who()],
    requestAddresses: async () => [who()],
    switchChain: async () => undefined,
    writeContract: async (r) => chainWrite(id, r, lc(r.account?.address ?? r.account ?? who())),
    sendTransaction: async (r) => { await sleep(350); const from = lc(r.account?.address ?? r.account ?? who()); take("native:" + id, from, BigInt(r.value || 0)); give("native:" + id, r.to, BigInt(r.value || 0)); return finish([], from); },
  });
}

// Market prices load from a public price service; in the preview they are sample figures too.
if (typeof window !== "undefined" && !window.__ghPreviewFetch) {
  const real = window.fetch.bind(window);
  window.__ghPreviewFetch = true;
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : (input && input.url) || String(input);
    if (url.startsWith("https://api.coingecko.com/api/v3/simple/price")) {
      const ids = (new URL(url).searchParams.get("ids") || "").split(",").filter(Boolean);
      const body = {};
      for (const id of ids) { const p = samplePrice(id); if (p > 0) body[id] = { usd: p, eur: p * 0.92, gbp: p * 0.79, usd_24h_change: 1.2 }; }
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
    }
    return real(input, init);
  };
}

// A strip above the app so nobody mistakes the sample figures for real ones.
if (typeof document !== "undefined" && !document.getElementById("gh-preview-note")) {
  const show = () => {
    if (document.getElementById("gh-preview-note") || !document.body) return;
    const bar = document.createElement("div");
    bar.id = "gh-preview-note";
    bar.setAttribute("role", "note");
    bar.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:6px 12px;background:#fde68a;color:#422006;font:600 12px/1.35 system-ui,sans-serif;text-align:center";
    const text = document.createElement("span");
    text.textContent = SAMPLE_NOTE;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Reset sample data";
    btn.style.cssText = "border:1px solid #92400e;border-radius:999px;padding:2px 10px;background:transparent;color:inherit;font:inherit;cursor:pointer";
    btn.addEventListener("click", () => { resetSample(); location.reload(); });
    bar.append(text, btn);
    document.body.insertBefore(bar, document.body.firstChild);
  };
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
}
`;

/** Sample answers for requests that need the project's own server. */
export const GIFTEDHANDS_PREVIEW_SERVER = String.raw`
import { state, save, CONTRACTS, GHD, E18, samplePrice, settleGame, betInfo, payFromGame, closeBet, blockNow, POOLS, poolTotal } from "@/lib/__preview/chain";

// Editor-preview stand-ins for requests that need the project's own server. All figures are samples.
const cfg = (k) => ({ address: CONTRACTS[k] ?? "", chain_id: 56, token: GHD, is_admin: false });
const uid = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12));
const ago = (mins) => new Date(Date.now() - mins * 60000).toISOString();
const PRED_TOKENS = [
  { coin_id: "ghd", symbol: "GHD", name: "Giftedhands" }, { coin_id: "bitcoin", symbol: "BTC", name: "Bitcoin" },
  { coin_id: "ethereum", symbol: "ETH", name: "Ethereum" }, { coin_id: "binancecoin", symbol: "BNB", name: "BNB" },
  { coin_id: "solana", symbol: "SOL", name: "Solana" }, { coin_id: "ripple", symbol: "XRP", name: "XRP" },
  { coin_id: "dogecoin", symbol: "DOGE", name: "Dogecoin" }, { coin_id: "cardano", symbol: "ADA", name: "Cardano" },
  { coin_id: "tron", symbol: "TRX", name: "TRON" }, { coin_id: "chainlink", symbol: "LINK", name: "Chainlink" },
  { coin_id: "avalanche-2", symbol: "AVAX", name: "Avalanche" },
];
const bySymbol = (s) => PRED_TOKENS.find((t) => t.symbol === String(s).toUpperCase());
const hexText = (h) => { let out = ""; const s = String(h || "").replace(/^0x/, ""); for (let i = 0; i + 1 < s.length; i += 2) { const c = parseInt(s.slice(i, i + 2), 16); if (c) out += String.fromCharCode(c); } return out; };

// ---- blackjack ---------------------------------------------------------
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
function total(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { if (c.r === "A") { aces++; t += 11; } else if (c.r === "10" || c.r === "J" || c.r === "Q" || c.r === "K") t += 10; else t += Number(c.r); }
  while (t > 21 && aces > 0) { t -= 10; aces--; }
  return t;
}
function newDeck() {
  const d = [];
  for (const s of ["S", "H", "D", "C"]) for (const r of RANKS) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = d[i]; d[i] = d[j]; d[j] = x; }
  return d;
}
function handView(h) {
  if (!h) return null;
  const playing = h.status === "playing";
  return {
    hand_id: h.id, bet_id: h.bet_id, status: playing ? "playing" : "finished", player: h.player,
    dealer: playing ? [h.dealer[0] ?? null, null] : h.dealer, player_total: total(h.player),
    dealer_total: playing ? null : total(h.dealer), doubled: !!h.doubled, can_double: playing && h.player.length === 2 && !h.doubled,
    result: playing ? null : h.result, payout_x100: playing ? null : h.payout_x100, amount: h.amount,
  };
}
function finishHand(h, doubled) {
  if (doubled && !h.doubled) { h.doubled = true; h.amount = h.amount * 2; h.player.push(h.deck.shift()); }
  const p = total(h.player);
  let x = 0, result = "lose";
  if (p > 21) result = "bust";
  else {
    const playerBJ = p === 21 && h.player.length === 2 && !h.doubled;
    const dealerBJ = total(h.dealer) === 21 && h.dealer.length === 2;
    if (playerBJ || dealerBJ) { if (playerBJ && dealerBJ) { result = "push"; x = 100; } else if (playerBJ) { result = "blackjack"; x = 245; } }
    else {
      while (total(h.dealer) < 17) h.dealer.push(h.deck.shift());
      const d = total(h.dealer);
      if (d > 21 || p > d) { result = "win"; x = 196; } else if (p === d) { result = "push"; x = 100; }
    }
  }
  h.status = "finished"; h.result = result; h.payout_x100 = x;
  closeBet("blackjack", h.bet_id);
  if (x > 0) payFromGame("blackjack", h.player_address, (BigInt(Math.round(h.amount * 1e6)) * 10n ** 12n * BigInt(x)) / 100n);
  save();
  return handView(h);
}
function currentHand(id) {
  const h = state().hand;
  if (!h || (id && h.id !== id)) throw new Error("Hand not found.");
  if (h.status !== "playing") throw new Error("That hand is already finished.");
  return h;
}

// ---- prediction --------------------------------------------------------
function settlePredictions() {
  const list = state().bets[CONTRACTS.prediction]?.list ?? {};
  let settled = 0;
  for (const id of Object.keys(list)) {
    const b = list[id];
    if (b.settled || b.end * 1000 > Date.now()) continue;
    const tok = bySymbol(hexText(b.sym));
    const close = tok ? samplePrice(tok.coin_id) : 0;
    const open = Number(b.open) / 1e8;
    const win = close > 0 && (b.a === 1 ? close > open : close < open);
    b.settled = true;
    if (win) payFromGame("prediction", b.player, (BigInt(b.amount) * 2n * 9800n) / 10000n);
    settled++;
  }
  save();
  return { settled };
}

const NOTES = [
  { id: "sample-1", title: "Sample notice: welcome bonus", body: "This is a sample notification shown in the preview.", amountGhd: 250, createdAt: ago(42) },
  { id: "sample-2", title: "Sample notice: staking reward", body: "Sample reward — nothing was paid.", amountGhd: 12.5, createdAt: ago(600) },
];
const MARKET = [
  ["ghd", "GHD", "Giftedhands (sample)"], ["bitcoin", "BTC", "Bitcoin"], ["ethereum", "ETH", "Ethereum"], ["binancecoin", "BNB", "BNB"],
  ["solana", "SOL", "Solana"], ["ripple", "XRP", "XRP"], ["dogecoin", "DOGE", "Dogecoin"], ["cardano", "ADA", "Cardano"],
];

const H = {
  getGameContract: (d) => cfg(String(d?.key ?? "").replace("_contract", "")),
  getDiceContract: () => cfg("dice"),
  getGameContracts: () => ({ dice: cfg("dice"), rocket: cfg("rocket"), prediction: cfg("prediction"), flip: cfg("flip"), spin: cfg("spin"), blackjack: cfg("blackjack") }),
  getStakingContract: () => ({ address: CONTRACTS.staking, chain_id: 56, token: GHD, version: "pools", legacy_address: "" }),
  getPublicStakingStats: () => {
    const rate = E18 / 10n;
    const all = POOLS.reduce((a, _p, i) => a + poolTotal(i), 0n);
    return {
      address: CONTRACTS.staking, token: GHD, rewardRatePerSecond: rate.toString(), rewardPerDay: (rate * 86400n).toString(),
      totalStakedAll: all.toString(), rewardPot: (2500000n * E18).toString(), potDaysLeft: 289, paused: false,
      pools: POOLS.map((p, i) => ({ pid: i, label: p.lockDays ? p.lockDays + " days" : "Flexible", lockDays: p.lockDays, weight: p.weight, active: true, totalStaked: poolTotal(i).toString(), ratePerSecond: (rate / 4n).toString(), apr: p.apr })),
    };
  },
  getGhdPrice: () => ({ price: samplePrice("ghd"), change24h: 2.4, source: "sample", label: "Sample price (preview)" }),
  getTokenQuotes: (d) => {
    const quotes = {};
    for (const s of d?.symbols ?? []) { const t = bySymbol(s); const price = t ? samplePrice(t.coin_id) : 0; if (price > 0) quotes[String(s).toUpperCase()] = { symbol: String(s).toUpperCase(), price, change24h: 1.2, source: "sample" }; }
    return { quotes };
  },
  listTokenFeed: () => ({ admin: [], user: state().userTokens, error: null }),
  importUserToken: (d) => { const row = { id: uid(), symbol: String(d?.symbol ?? "TOKEN").toUpperCase(), name: d?.name ?? d?.symbol ?? "Token", address: d?.address ?? null, chain: d?.chain ?? "bsc", decimals: Number(d?.decimals ?? 18), logo_url: d?.logo_url ?? null }; state().userTokens.push(row); save(); return { success: true, token: row }; },
  deleteUserToken: (d) => { state().userTokens = state().userTokens.filter((t) => t.id !== d?.id); save(); return { success: true }; },
  getNonEvmVaults: () => ({ vaults: {} }),
  getPublicSwapConfig: () => ({ config: { swap_contract: null, ghd_token: GHD, swap_abi: null, swap_enabled: true, reserve_ratio: null, pancake_config: {}, dex_config: null }, error: null }),
  recordSwap: (d) => { state().swaps.unshift({ id: uid(), created_at: new Date().toISOString(), metadata: d ?? {} }); state().swaps = state().swaps.slice(0, 30); save(); return { success: true }; },
  listMySwaps: () => ({ swaps: state().swaps }),
  listMyGameDeposits: () => ({ deposits: [] }),
  listMyWithdrawals: () => ({ withdrawals: [] }),
  listMyRounds: () => ({ rounds: [] }),
  listMyPredictions: () => ({ bets: [], balance: 0 }),
  getPredictionConfig: () => ({ tokens: PRED_TOKENS, durations: [1, 5, 10, 30, 60], enabled: true, min_bet: 10, max_bet: 50000, fee_pct: 2 }),
  getPredictionPrices: () => ({ prices: Object.fromEntries(PRED_TOKENS.map((t) => [t.coin_id, samplePrice(t.coin_id)])) }),
  getGameWalletInfo: () => ({ hot_wallet: "", chain: "bsc", ghd_token: GHD }),
  getPotInfo: () => ({ pot: 5000000 }),
  settleOnchainPredictions: () => settlePredictions(),
  settleOnchainDice: (d) => (d?.ids ?? []).map((id) => {
    const rec = betInfo("dice", id);
    if (!rec) return { id, status: "missing" };
    if (rec.settled) { const o = rec.outcome; return o ? { id, status: "already-settled", roll: Number(o.result), win: !!o.win, payout: String(o.payout) } : { id, status: "already-settled" }; }
    if (blockNow() <= BigInt(rec.lock) + 1n) return { id, status: "waiting" };
    const o = settleGame("dice", id);
    return { id, status: "settled", roll: Number(o.result), win: o.win, payout: String(o.payout) };
  }),
  creditOnchainGamePlay: () => ({ credited: false }),
  getBlackjackHand: () => handView(state().hand),
  dealBlackjack: (d) => {
    const bet = betInfo("blackjack", d?.bet_id);
    if (!bet) throw new Error("Could not find that bet in the sample table.");
    const existing = state().hand;
    if (existing && existing.bet_id === Number(d.bet_id)) return handView(existing);
    const deck = newDeck();
    const h = { id: uid(), bet_id: Number(d.bet_id), status: "playing", player_address: bet.player, amount: Number(BigInt(bet.amount) / 10n ** 12n) / 1e6, deck, player: [deck.shift(), deck.shift()], dealer: [deck.shift(), deck.shift()], doubled: false, result: null, payout_x100: null };
    state().hand = h;
    if (total(h.player) === 21 || total(h.dealer) === 21) return finishHand(h, false);
    save();
    return handView(h);
  },
  hitBlackjack: (d) => { const h = currentHand(d?.hand_id); h.player.push(h.deck.shift()); if (total(h.player) > 21) return finishHand(h, false); save(); return handView(h); },
  standBlackjack: (d) => finishHand(currentHand(d?.hand_id), !!d?.doubled),
  getLeaderboard: () => ({
    totals: { plays: 1284, wagered: 2450000, payout: 2381000, points: 96400, players: 37, active7d: 14, invites_created: 52, invites_verified: 31 },
    rows: [["Sample player A", 412000, 398500, 96000], ["Sample player B", 301500, 288000, 54000], ["Preview member (you)", 98000, 104200, 19600], ["Sample player C", 76000, 61000, 12000]]
      .map((r, i) => ({ rank: i + 1, display_name: r[0], address: null, plays: 240 - i * 45, wagered: r[1], won: r[2], biggest_win: r[3], points: 9000 - i * 1800 })),
  }),
  listNotifications: () => NOTES.map((n) => ({ ...n, readAt: state().notifRead.includes(n.id) ? ago(1) : null })),
  markNotificationRead: (d) => { if (d?.id && !state().notifRead.includes(d.id)) state().notifRead.push(d.id); save(); return { success: true }; },
  markAllNotificationsRead: () => { state().notifRead = NOTES.map((n) => n.id); save(); return { success: true }; },
  maybeSendWelcomeEmail: () => ({ sent: false }),
  listActiveBanners: () => [],
  getPointsDashboard: () => ({ balance: 1250, earned: 1600, pending: 0, spent: 350, rate: 0.01, bySource: { swaps: 300, quests: 500, invites: 400, streak: 150, social: 50, games: 200 }, history: [] }),
  getMarkets: (d) => {
    const favs = state().favs;
    const coins = MARKET.map(([id, symbol, name], i) => ({ id, symbol, name, image: null, price: samplePrice(id), change24h: [2.4, 1.1, -0.6, 0.9, 3.2, -1.4, 4.1, -0.3][i], isFavourite: favs.includes(id), source: "sample data" }));
    return { ok: true, cached: false, cachedAt: null, coins: d?.tab === "favourites" ? coins.filter((c) => c.isFavourite) : d?.tab === "gainers" ? coins.filter((c) => c.change24h > 0) : d?.tab === "losers" ? coins.filter((c) => c.change24h < 0) : coins };
  },
  toggleFavouriteToken: (d) => { const s = state(); const id = d?.coinId; s.favs = s.favs.includes(id) ? s.favs.filter((x) => x !== id) : [...s.favs, id]; save(); return { ok: true, isFavourite: s.favs.includes(id) }; },
};

const MSG = "This part needs the project's own server and is not available in the Pellux preview.";
const wrap = (h) => async (a) => { await new Promise((r) => setTimeout(r, 120)); return h(a && typeof a === "object" && "data" in a ? a.data : undefined); };
/** Sample handler for a server request, or null when the preview has none for it. */
export const previewServerFnOr = (name) => (H[name] ? wrap(H[name]) : null);
export const previewServerFn = (name) => previewServerFnOr(name) ?? (async () => { throw new Error(MSG); });
`;

/** Sample account service with one preview member. */
export const GIFTEDHANDS_PREVIEW_CLIENT = String.raw`
import { state, save, SAMPLE_ADDRESS } from "@/lib/__preview/chain";

// Editor-preview stand-in for the account service: one sample member, no real sign-in and no real data.
const ME = "11111111-1111-4111-8111-111111111111";
const SAMPLE_EMAIL = "preview.member@example.invalid";
const now = () => new Date().toISOString();
const result = (data, error = null) => ({ data, error });
const unavailable = (what) => result(null, { message: (what || "This action") + " needs Giftedhands' own server and is not available in the preview." });
const SEED = {
  user_roles: [],
  user_wallets: [{ id: "sample-wallet", user_id: ME, address: SAMPLE_ADDRESS, wallet_id: "preview", wallet_name: "Sample wallet (preview)", updated_at: now() }],
  profiles: [{ id: ME, user_id: ME, display_name: "Preview member (sample)", username: "preview_member", avatar_url: null, bio: "Sample profile shown in the preview.", referral_code: "PREVIEW", created_at: now() }],
};
function rowsOf(table) { const t = state().tables; return t[table] || (t[table] = JSON.parse(JSON.stringify(SEED[table] ?? []))); }
function user() { const s = state(); return s.signedOut ? null : { id: ME, email: s.email || SAMPLE_EMAIL, user_metadata: { display_name: "Preview member (sample)" }, app_metadata: {}, aud: "authenticated", created_at: "2026-01-01T00:00:00.000Z" }; }
function session() { const u = user(); return u ? { user: u, access_token: "preview-only-not-a-real-token", refresh_token: "preview-only", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 } : null; }
const listeners = new Set();
function announce(event) { const s = session(); listeners.forEach((cb) => { try { cb(event, s); } catch { /* listener errors must not break sign-in */ } }); }
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

function from(table) {
  let filters = [], op = "read", values = [], single = false, strict = false, limit = Infinity, sort = null;
  const q = {
    select() { return q; },
    eq(k, v) { filters.push((r) => r[k] === v); return q; }, neq(k, v) { filters.push((r) => r[k] !== v); return q; },
    in(k, v) { filters.push((r) => (v || []).includes(r[k])); return q; }, is(k, v) { filters.push((r) => (r[k] ?? null) === v); return q; },
    ilike(k, v) { filters.push((r) => same(r[k], String(v).replace(/%/g, ""))); return q; }, like(k, v) { filters.push((r) => String(r[k] ?? "").includes(String(v).replace(/%/g, ""))); return q; },
    gt(k, v) { filters.push((r) => r[k] > v); return q; }, gte(k, v) { filters.push((r) => r[k] >= v); return q; },
    lt(k, v) { filters.push((r) => r[k] < v); return q; }, lte(k, v) { filters.push((r) => r[k] <= v); return q; },
    match(o) { for (const k of Object.keys(o || {})) filters.push((r) => r[k] === o[k]); return q; },
    not() { return q; }, or() { return q; }, contains() { return q; }, filter() { return q; }, returns() { return q; }, abortSignal() { return q; },
    order(k, o) { sort = [k, !o || o.ascending !== false]; return q; }, limit(n) { limit = n; return q; }, range(a, b) { limit = b - a + 1; return q; },
    single() { single = true; strict = true; return q; }, maybeSingle() { single = true; return q; },
    insert(v) { op = "insert"; values = Array.isArray(v) ? v : [v]; return q; }, upsert(v) { op = "upsert"; values = Array.isArray(v) ? v : [v]; return q; },
    update(v) { op = "update"; values = [v]; return q; }, delete() { op = "delete"; return q; },
    then(resolve, reject) {
      return Promise.resolve().then(() => {
        const rows = rowsOf(table), hit = (r) => filters.every((f) => f(r));
        let data;
        if (op === "read") data = rows.filter(hit);
        else {
          if (op === "delete") { data = rows.filter(hit); state().tables[table] = rows.filter((r) => !hit(r)); }
          else if (op === "update") { data = rows.filter(hit); data.forEach((r) => Object.assign(r, values[0])); }
          else data = values.map((v) => {
            const old = op === "upsert" ? rows.find((r) => (v.id && r.id === v.id) || (v.user_id && v.address && r.user_id === v.user_id && same(r.address, v.address))) : null;
            if (old) { Object.assign(old, v); return old; }
            const row = { id: "sample-" + Date.now() + "-" + rows.length, created_at: now(), ...v };
            rows.push(row);
            return row;
          });
          save();
        }
        if (sort) data = [...data].sort((a, b) => String(a[sort[0]] ?? "").localeCompare(String(b[sort[0]] ?? "")) * (sort[1] ? 1 : -1));
        data = data.slice(0, limit);
        if (!single) return { data, error: null, count: data.length };
        if (!data.length && strict) return { data: null, error: { code: "PGRST116", message: "No rows found" } };
        return { data: data[0] ?? null, error: null };
      }).then(resolve, reject);
    },
  };
  return q;
}
async function rpc(name) {
  if (name === "points_balance") return result(1250);
  if (name === "has_role") return result(false);
  return result(null);
}
const channel = () => { const c = { on() { return c; }, subscribe(cb) { queueMicrotask(() => { if (cb) cb("SUBSCRIBED"); }); return c; }, async unsubscribe() { return "ok"; }, async send() { return "ok"; }, async track() { return "ok"; }, async untrack() { return "ok"; }, presenceState() { return {}; } }; return c; };
const storage = { from() { return { async upload() { return unavailable("Uploading files"); }, async createSignedUrl() { return result({ signedUrl: "" }); }, getPublicUrl() { return { data: { publicUrl: "" } }; }, async remove() { return result([]); }, async list() { return result([]); } }; } };
function signIn(email) { const s = state(); s.signedOut = false; s.email = String(email || SAMPLE_EMAIL).trim().toLowerCase() || SAMPLE_EMAIL; save(); announce("SIGNED_IN"); return result({ user: user(), session: session() }); }

export const supabase = {
  from, rpc, storage, channel, removeChannel: async () => "ok", removeAllChannels: async () => [], getChannels: () => [],
  functions: { invoke: async () => unavailable("This request") },
  auth: {
    getUser: async () => result({ user: user() }), getSession: async () => result({ session: session() }), refreshSession: async () => result({ session: session(), user: user() }),
    getClaims: async () => { const u = user(); return result(u ? { claims: { sub: u.id, email: u.email, role: "authenticated" } } : null); },
    onAuthStateChange(cb) { listeners.add(cb); queueMicrotask(() => cb("INITIAL_SESSION", session())); return { data: { subscription: { unsubscribe() { listeners.delete(cb); } } } }; },
    async signOut() { state().signedOut = true; save(); announce("SIGNED_OUT"); return { error: null }; },
    // The preview has no real accounts: any email opens the sample member and the password is never kept.
    async signInWithPassword(c) { return signIn(c && c.email); },
    async signUp(c) { return signIn(c && c.email); },
    async signInWithOAuth() { return unavailable("Signing in with another service"); },
    async signInWithOtp() { return unavailable("Email codes"); },
    async verifyOtp() { return unavailable("Email codes"); },
    async resetPasswordForEmail() { return unavailable("Password reset emails"); },
    async updateUser() { announce("USER_UPDATED"); return result({ user: user() }); },
    async setSession() { return result({ session: session(), user: user() }); },
  },
};
`;

const WALLET_CONTEXT = String.raw`
import { createContext, createElement, useCallback, useContext, useState } from "react";
import { toast } from "sonner";
import { getActiveProvider } from "@/lib/web3";
import { state, save, SAMPLE_ADDRESS } from "@/lib/__preview/chain";

// Editor-preview stand-in for wallet connection: one sample wallet, nothing is signed or sent.
const WalletCtx = createContext(null);
const NAME = "Sample wallet (preview)";

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(() => (state().connected ? state().account || SAMPLE_ADDRESS : null));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingTx, setPendingTx] = useState(false);
  const use = useCallback((address) => {
    const s = state(); s.connected = !!address; if (address) s.account = address; save();
    setAccount(address); setPickerOpen(false);
  }, []);
  const connect = useCallback(async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 400));
    use(SAMPLE_ADDRESS); setBusy(false);
    toast.success("Sample wallet connected", { description: "Preview only — no real wallet was opened." });
  }, [use]);
  const disconnect = useCallback(() => { use(null); setPendingTx(false); toast.success("Sample wallet disconnected"); }, [use]);
  const adoptLocalWallet = useCallback((_provider, address) => use(address), [use]);
  const value = {
    account, walletId: account ? "preview" : null, walletName: account ? NAME : null, locked: false, busy,
    pickerOpen, openPicker: () => setPickerOpen(true), closePicker: () => setPickerOpen(false),
    connect, adoptLocalWallet, disconnect, lastError: null, lastAttempt: null, chainId: account ? "0x38" : null, clearError: () => {},
    linkStatus: account ? "linked" : "idle", relink: async () => { toast.success("Sample wallet is already linked"); }, pendingTx, setPendingTx,
  };
  return createElement(WalletCtx.Provider, { value }, children);
}
export function useWallet() {
  const ctx = useContext(WalletCtx);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
export { getActiveProvider };
`;

const WEB3 = String.raw`
export * from "@/lib/__preview/web3-original";
import { previewPublicClient, previewWalletClient, currentAccount } from "@/lib/__preview/chain";

// Editor preview: every read and "transaction" goes to the sample ledger instead of a real network.
export const publicClient = previewPublicClient(56);
export function publicClientForChain(chainId) { return previewPublicClient(chainId); }
export async function getWalletClient() { return previewWalletClient(56); }
export async function getWalletClientForChain(chainId) { return previewWalletClient(chainId); }
export async function getAccount() { const a = currentAccount(); if (!a) throw new Error("Connect the sample wallet first."); return a; }
export function hasInjectedProvider() { return true; }
`;

type File = { path: string; content: string };

/** Replacement modules for the Giftedhands editor preview, keyed by project path. */
export function giftedhandsPreviewModules(files: File[]): Record<string, string> {
  const web3 = files.find((f) => f.path === "src/lib/web3.ts")?.content;
  return {
    [CHAIN]: GIFTEDHANDS_PREVIEW_CHAIN,
    [SERVER]: GIFTEDHANDS_PREVIEW_SERVER,
    "src/integrations/supabase/client.ts": GIFTEDHANDS_PREVIEW_CLIENT,
    "src/contexts/WalletContext.tsx": WALLET_CONTEXT,
    ...(web3 === undefined ? {} : { [WEB3_ORIGINAL]: web3, "src/lib/web3.ts": WEB3 }),
  };
}

/**
 * Source for a server-functions file in the Giftedhands preview, or null for any other file.
 * Each server function answers from the sample handlers when one exists and otherwise fails with the usual
 * "needs the project's own server" message; other exports of the file are kept.
 */
export function giftedhandsServerFnSource(path: string, src: string): string | null {
  if (!/\.functions\.(?:ts|tsx)$/.test(path)) return null;
  const head = `import { previewServerFn as __pv, previewServerFnOr as __pvOr } from "@/lib/__preview/server";\n`;
  if (onlyServerFns(src)) {
    return head + runtimeExportNames(src).names.map((n) => `export const ${n} = __pv(${JSON.stringify(n)});`).join("\n") + "\n";
  }
  return head + src.replace(
    /^(\s*export\s+const\s+)([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*createServerFn\b/gm,
    (_m, lead: string, name: string) => `${lead}${name} = __pvOr(${JSON.stringify(name)}) ?? createServerFn`,
  );
}
