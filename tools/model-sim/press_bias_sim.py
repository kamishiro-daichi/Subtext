"""Why the listener model counts unpressed misses.

FlexRead (EGH Hackathon, team Korewata) estimated a reader's level by maximum
likelihood from taps on unknown words, assuming every unknown word is tapped.
That holds while reading. In a live conversation people press for only part of
what they lose (MODEL.md uses pi = 0.6). This script compares three estimators
of the same ability on simulated conversations:

  tap-all MLE      every miss is pressed, MLE (reading-like conditions)
  naive MLE        60% of misses pressed, model still assumes 100%
  press-aware MAP  60% pressed, model knows pi = 0.6 and has a N(0.5, 1) prior

Run: python3 tools/model-sim/press_bias_sim.py
"""
import numpy as np

rng = np.random.default_rng(0)
sig = lambda z: 1 / (1 + np.exp(-z))
X = np.array([-2.0, -0.7, 0.5, 1.8])  # cue difficulty: plain, common idiom, vague, regional or fast
GRID = np.linspace(-4, 4, 801)


def estimate(n, k, press=1.0, prior_mu=None, prior_sd=1.0):
    ll = np.zeros_like(GRID)
    for x, nn, kk in zip(X, n, k):
        p = np.clip(press * sig(x - GRID), 1e-9, 1 - 1e-9)
        ll += kk * np.log(p) + (nn - kk) * np.log(1 - p)
    if prior_mu is not None:
        ll += -0.5 * ((GRID - prior_mu) / prior_sd) ** 2
    return GRID[ll.argmax()]


def run(convs, press_true, press_model=1.0, prior=None, true_r=0.0, per=24, trials=400):
    errs = []
    for _ in range(trials):
        n = np.zeros(4)
        k = np.zeros(4)
        for _ in range(convs):
            bins = rng.integers(0, 4, per)
            for i in range(4):
                m = (bins == i).sum()
                n[i] += m
                k[i] += rng.binomial(m, press_true * sig(X[i] - true_r))
        errs.append(estimate(n, k, press_model, prior) - true_r)
    e = np.array(errs)
    return e.mean(), np.sqrt((e ** 2).mean())


if __name__ == "__main__":
    print("conversations | tap-all MLE bias/rmse | naive MLE bias/rmse | press-aware MAP bias/rmse")
    for convs in (1, 2, 3, 5):
        a = run(convs, 1.0)
        b = run(convs, 0.6)
        c = run(convs, 0.6, 0.6, 0.5)
        print(f"{convs} | {a[0]:+.2f}/{a[1]:.2f} | {b[0]:+.2f}/{b[1]:.2f} | {c[0]:+.2f}/{c[1]:.2f}")
