"""Do listeners who clear load at different speeds get the right amount of help?

The listener model (docs/MODEL.md) uses one backlog clearing time, T = 20 s, for everyone. People
differ in how fast they process speech. This script simulates listeners whose true clearing time is
fast (8 s), average (20 s) or slow (45 s), in conversations that alternate calm stretches (8 s
between lines) with dense ones (3 s), and compares two estimators on the same presses:

  fixed T   the current model, T = 20 s
  learned T Bayesian model averaging over T in {8, 12, 20, 30, 45} s: one twin per T, each
            weighted by how well it predicted the presses and silences so far
  told T    the same, starting from the user's own setup pick ("Fast speech is hard"), simulated
            as right 70% of the time: the prior puts 0.6 on the speeds next to the picked one

Reported per true speed, on dense lines only:
  error       mean absolute error of the predicted miss probability of each slot
  under-help  share of slots the listener actually missed while the model put their miss
              probability below 0.24 (one minus the normal help target), so no help appeared

Run: python3 tools/persona-sim/speed_sim.py   (about a minute)
"""
import math, sys, os
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'model-sim'))
from listener_model_sim import Twin, D, n, I, sig, logit, PI, LAM, GAM  # noqa: E402

TS = [8, 12, 20, 30, 45]
TARGET_MISS = 1 - 0.76


def true_p(m, wt, d, x, B):
    return sig(m + wt[I[d]] + LAM * (x - 1) + GAM * B)


def conversation(rng, lines=30):
    out = []
    for i in range(lines):
        dense = (i // 6) % 2 == 1
        k = rng.integers(1, 3)
        dims = rng.choice(n, size=k, replace=False)
        out.append((3.0 if dense else 8.0, dense, [(D[d], float(rng.choice([.6, 1, 1.2]))) for d in dims]))
    return out


def run(T_true, N=150, S=6, seed=0):
    rng = np.random.default_rng(seed)
    stats = {'fixed': [[], []], 'learned': [[], []], 'told': [[], []]}
    mass = []
    for _ in range(N):
        m = logit(.2) + rng.normal(0, .5)
        wt = rng.normal(0, .5, n)
        twins = {T: Twin() for T in TS}
        logw = {T: 0.0 for T in TS}
        slow_pick = (T_true >= 30) if rng.random() < .7 else (T_true < 30)
        near = [30, 45] if slow_pick else [8, 12, 20]
        prior = {T: math.log(.6 / len(near) if T in near else .4 / (len(TS) - len(near))) for T in TS}
        B_true = 0.0
        B = {T: 0.0 for T in TS}
        for _ in range(S):
            for gap, dense, parts in conversation(rng):
                B_true *= math.exp(-gap / T_true)
                for T in TS: B[T] *= math.exp(-gap / T)
                res = {d: int(rng.random() < true_p(m, wt, d, x, B_true)) for d, x in parts}
                w = np.array([logw[T] for T in TS]); w = np.exp(w - w.max()); w /= w.sum()
                v = np.array([logw[T] + prior[T] for T in TS]); v = np.exp(v - v.max()); v /= v.sum()
                if dense:
                    for d, x in parts:
                        p_fixed = twins[20].p_miss(d, x, B[20])
                        p_learn = float(sum(wi * twins[T].p_miss(d, x, B[T]) for wi, T in zip(w, TS)))
                        p_told = float(sum(vi * twins[T].p_miss(d, x, B[T]) for vi, T in zip(v, TS)))
                        p_true = true_p(m, wt, d, x, B_true)
                        for key, p in (('fixed', p_fixed), ('learned', p_learn), ('told', p_told)):
                            stats[key][0].append(abs(p - p_true))
                            if res[d]: stats[key][1].append(p < TARGET_MISS)
                pressed = 1 in res.values() and rng.random() < PI
                if pressed:
                    lost = [d for d, o in res.items() if o]
                    d = lost[rng.integers(len(lost))]
                    x = dict(parts)[d]
                    for T in TS:
                        logw[T] += math.log(max(1e-9, PI * twins[T].p_miss(d, x, B[T])))
                        twins[T].missed(d, x, B[T], 1, .8)
                else:
                    for T in TS:
                        logw[T] += sum(math.log(max(1e-9, 1 - PI * twins[T].p_miss(d, x, B[T]))) for d, x in parts)
                        for d, x in parts: twins[T].no_press(d, x, B[T])
                add = sum(x for _, x in parts) * .5
                B_true += add
                for T in TS: B[T] += add
        w = np.array([logw[T] for T in TS]); w = np.exp(w - w.max()); w /= w.sum()
        mass.append(float(w[TS.index(T_true)]))
    out = {k: (float(np.mean(v[0])), float(np.mean(v[1])) if v[1] else float('nan')) for k, v in stats.items()}
    out['mass'] = float(np.mean(mass))
    return out


if __name__ == '__main__':
    print('true clearing time | fixed T error / under-help | learned T | told T | weight on the true T after six conversations')
    for T_true, name in ((8, 'fast (8 s)'), (20, 'average (20 s)'), (45, 'slow (45 s)')):
        r = run(T_true)
        print(f"{name} | {r['fixed'][0]:.3f} / {r['fixed'][1]:.0%} | {r['learned'][0]:.3f} / {r['learned'][1]:.0%}"
              f" | {r['told'][0]:.3f} / {r['told'][1]:.0%} | {r['mass']:.2f} (prior 0.20)")
