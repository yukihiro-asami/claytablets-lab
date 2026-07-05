#!/usr/bin/env python3
"""Reference implementation (Python) of src/sim/mizuta.js — cross-language validation.

Port rules:
  - mulberry32 emulated on unsigned 32-bit patterns (add/mul/xor/or/>>> are
    representation-independent mod 2^32; JS uses only unsigned shifts).
  - All float arithmetic mirrors the JS operation order exactly. Basic IEEE 754 ops are
    bit-identical across runtimes; in --portable mode the transcendentals are replaced by
    the same fixed-order polynomials as src/core/pmath.js, so results are expected to be
    BIT-EXACT against Node. In native mode (math.log/exp/cos) only statistical agreement
    is expected (libm ULP differences).
Usage: python3 py/mizuta_ref.py --dt 1 --te 200000 --seed 11 [--portable]
Prints canonical `key=value` lines (shortest round-trip float repr, same as JS String()).
"""
import argparse
import math

M32 = 0xFFFFFFFF


def mulberry32(seed):
    a = seed & M32

    def rand():
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = ((a ^ (a >> 15)) * (1 | a)) & M32
        t = (((t + (((t ^ (t >> 7)) * (61 | t)) & M32)) & M32) ^ t) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return rand


def rand_int(rand, lo, hi):
    return lo + math.floor(rand() * (hi - lo + 1))


def normal_native(rand):
    u = rand()
    if u == 0:
        u = 5e-324  # JS Number.MIN_VALUE
    v = rand()
    return math.sqrt(-2 * math.log(u)) * math.cos(2 * math.pi * v)


def pnormal(rand):
    s = 0.0
    for _ in range(12):
        s += rand()
    return s - 6


def plog(r):
    if not (0.25 <= r <= 4):
        raise ValueError(f"plog domain: {r}")
    u = (r - 1) / (r + 1)
    u2 = u * u
    s = 1 / 25
    for d in (23, 21, 19, 17, 15, 13, 11, 9, 7, 5, 3):
        s = 1 / d + u2 * s
    s = 1 + u2 * s
    return 2 * u * s


def pexp(x):
    if not (-2 <= x <= 2):
        raise ValueError(f"pexp domain: {x}")
    s = 1.0
    for k in range(22, 0, -1):
        s = 1 + (x / k) * s
    return s


PAPER = dict(n=1000, w1max=1, w2max=10, umax=1, tauMax=10000, sigmaEps=0.06,
             Psigma=30, tc=20000, deltaP=0.02, Pf=10000, k=5e-8,
             dayT=20000, dayTend=2000)


class Order:
    __slots__ = ("oid", "side", "price", "qty", "tSub", "owner", "dead")

    def __init__(self, oid, side, price, qty, tSub, owner):
        self.oid, self.side, self.price = oid, side, price
        self.qty, self.tSub, self.owner, self.dead = qty, tSub, owner, False


def run(seed, te, dt, spread_ratio, mm_type, portable):
    P = dict(PAPER)
    rand = mulberry32(seed)
    logf = plog if portable else math.log
    expf = pexp if portable else math.exp
    normf = pnormal if portable else normal_native
    Pspread = spread_ratio * P["Pf"]

    agents = []
    for _ in range(P["n"]):
        agents.append((rand() * P["w1max"], rand() * P["w2max"], rand() * P["umax"],
                       rand_int(rand, 1, P["tauMax"])))

    buys, sells, mm_live = [], [], []
    na_by_time, na_head = [], 0
    dead_count = 0
    next_id = 1
    price_hist = [0.0] * (te + 1)
    Pt = float(P["Pf"])

    mm_posted = mm_filled = mm_self = 0
    mm_cash = 0.0
    mm_s = 0
    s_abs = 0.0
    s_abs_day = 0.0
    day_ends = 0
    na_posted = na_filled = trades = 0

    def insert(o):
        arr = buys if o.side == "buy" else sells
        lo, hi = 0, len(arr)
        if o.side == "buy":
            while lo < hi:
                m = (lo + hi) >> 1
                if arr[m].price >= o.price:
                    lo = m + 1
                else:
                    hi = m
        else:
            while lo < hi:
                m = (lo + hi) >> 1
                if arr[m].price <= o.price:
                    lo = m + 1
                else:
                    hi = m
        arr.insert(lo, o)

    def alive(arr, i, t):
        nonlocal dead_count
        while i < len(arr):
            o = arr[i]
            if o.dead or (o.owner == "na" and t - o.tSub >= P["tc"]):
                o.dead = True
                dead_count += 1
                i += 1
                continue
            return i
        return -1

    def compact():
        nonlocal buys, sells, dead_count
        buys = [o for o in buys if not o.dead]
        sells = [o for o in sells if not o.dead]
        dead_count = 0

    def hypothetical_mid(t):
        bi, si = alive(buys, 0, t), alive(sells, 0, t)
        while bi >= 0 and si >= 0 and buys[bi].price >= sells[si].price:
            bi = alive(buys, bi + 1, t)
            si = alive(sells, si + 1, t)
        if bi < 0 or si < 0:
            return None
        return (buys[bi].price + sells[si].price) / 2

    def uncross(t):
        nonlocal Pt, trades, mm_filled, mm_s, mm_cash, na_filled, mm_self, dead_count
        mb, ms = [], []
        bi, si = alive(buys, 0, t), alive(sells, 0, t)
        while bi >= 0 and si >= 0 and buys[bi].price >= sells[si].price:
            mb.append(buys[bi])
            ms.append(sells[si])
            buys[bi].dead = True
            sells[si].dead = True
            dead_count += 2
            bi = alive(buys, bi + 1, t)
            si = alive(sells, si + 1, t)
        if not mb:
            return
        px = (buys[bi].price + sells[si].price) / 2 if (bi >= 0 and si >= 0) else Pt
        Pt = px
        for b, s in zip(mb, ms):
            trades += 1
            if b.owner == "mm" and s.owner == "mm":
                mm_self += 1
            if b.owner == "mm":
                mm_filled += 1
                mm_s += 1
                mm_cash -= px
            else:
                na_filled += 1
            if s.owner == "mm":
                mm_filled += 1
                mm_s -= 1
                mm_cash += px
            else:
                na_filled += 1

    def round_buy(p):
        return math.floor(p / P["deltaP"]) * P["deltaP"]

    def round_sell(p):
        return math.ceil(p / P["deltaP"]) * P["deltaP"]

    for t in range(1, te + 1):
        while na_head < len(na_by_time) and t - na_by_time[na_head].tSub >= P["tc"]:
            o = na_by_time[na_head]
            na_head += 1
            if not o.dead:
                o.dead = True
                dead_count += 1
        if dead_count > 8192:
            compact()
        if na_head > 65536:
            del na_by_time[:na_head]
            na_head = 0

        bootstrap = t < P["tc"]
        Pnow = float(P["Pf"]) if bootstrap else Pt

        t_day = t % P["dayT"]
        in_end = t_day >= P["dayT"] - P["dayTend"]
        pf = Pnow
        if mm_type != "SMM":
            pf = (1 - P["k"] * mm_s ** 3) * Pnow
        post_buy = post_sell = True
        buy_px, sell_px = round_buy(pf - Pspread), round_sell(pf + Pspread)
        if in_end and mm_type in ("PMM3", "PMM4"):
            live_reduce = 0
            for o in mm_live:
                if not o.dead and ((mm_s > 0 and o.side == "sell") or (mm_s < 0 and o.side == "buy")):
                    live_reduce += 1
            if mm_s > 0:
                post_buy = False
                post_sell = live_reduce < mm_s
                if mm_type == "PMM4":
                    sell_px = round_sell(pf - Pspread)
            if mm_s < 0:
                post_sell = False
                post_buy = live_reduce < -mm_s
                if mm_type == "PMM4":
                    buy_px = round_buy(pf + Pspread)
        if post_buy:
            o = Order(next_id, "buy", buy_px, 1, t, "mm")
            next_id += 1
            insert(o)
            mm_live.append(o)
            mm_posted += 1
        if post_sell:
            o = Order(next_id, "sell", sell_px, 1, t, "mm")
            next_id += 1
            insert(o)
            mm_live.append(o)
            mm_posted += 1

        w1, w2, u_, tau = agents[(t - 1) % P["n"]]
        rh = logf(Pt / price_hist[t - tau]) if (not bootstrap and t - tau >= 1 and price_hist[t - tau] > 0) else 0
        eps = normf(rand) * P["sigmaEps"]
        re = (w1 * logf(P["Pf"] / Pnow) + w2 * rh + u_ * eps) / (w1 + w2 + u_)
        Pe = Pnow * expf(re)
        Po = Pe + normf(rand) * P["Psigma"]
        ref = P["Pf"] if bootstrap else Pe
        if ref > Po:
            o = Order(next_id, "buy", round_buy(Po), 1, t, "na")
            next_id += 1
            insert(o)
            na_by_time.append(o)
            na_posted += 1
        elif ref < Po:
            o = Order(next_id, "sell", round_sell(Po), 1, t, "na")
            next_id += 1
            insert(o)
            na_by_time.append(o)
            na_posted += 1

        if t % dt == 0:
            uncross(t)
            for o in mm_live:
                if not o.dead:
                    o.dead = True
                    dead_count += 1
            mm_live = []
        else:
            mid = hypothetical_mid(t)
            if mid is not None:
                Pt = mid
        if bootstrap:
            Pt = float(P["Pf"])
        price_hist[t] = Pt

        s_abs += abs(mm_s)
        if t_day == P["dayT"] - 1:
            s_abs_day += abs(mm_s)
            day_ends += 1

    def js_num(x):
        # shortest round-trip repr; integers as JS String() (no trailing .0)
        if isinstance(x, float) and x == int(x) and abs(x) < 1e15:
            return str(int(x))
        return repr(x)

    out = {
        "portable": str(portable).lower(),
        "mmPosted": mm_posted, "mmFilled": mm_filled, "selfPairs": mm_self,
        "fillRate": js_num(mm_filled / mm_posted if mm_posted else 0),
        "meanAbsS": js_num(s_abs / te),
        "meanAbsSDayEnd": js_num(s_abs_day / day_ends) if day_ends else "null",
        "finalPnLOverPf": js_num((mm_cash + mm_s * Pt) / P["Pf"]),
        "naPosted": na_posted, "naFilled": na_filled, "trades": trades,
        "finalPrice": js_num(Pt),
    }
    for k, v in out.items():
        print(f"{k}={v}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--te", type=int, default=200000)
    ap.add_argument("--dt", type=int, default=1)
    ap.add_argument("--spread", type=float, default=0.0003)
    ap.add_argument("--mm", default="PMM4")
    ap.add_argument("--portable", action="store_true")
    a = ap.parse_args()
    run(a.seed, a.te, a.dt, a.spread, a.mm, a.portable)
