"""Headroom model (docs/HEADROOM.md): a toy simulation of the owner's conversation loop.

Illustrative parameters, not measured ones. It shows the shape of the model:
two stable outcomes (a virtuous and a vicious loop) separated by a threshold of
starting headroom, and how lowering one load moves that threshold.
"""
import numpy as np

def run(R0, C0=0.1, u=0.20, s0=0.25, n_ch=1, kappa=0.08, turns=40,
        th1=0.12, th2=0.30, gain=0.04, slow=0.01, drop=0.04, k=0.03):
    """Return final headroom R and closeness C after `turns` exchanges.

    A = R - s(C) - u - switch cost: attention left for the other person.
    s(C) = s0 * (1 - C): self-monitoring shrinks as closeness grows.
    Switch cost = kappa * (n_ch - 1): extra cost of running n_ch
    non-automatic channels at once (smile, tone, gaze, content...).
    """
    R, C = R0, C0
    for _ in range(turns):
        A = R - s0 * (1 - C) - u - kappa * (n_ch - 1)
        if A >= th2:
            R += gain; C += k          # laugh, react, add own view: recovers
        elif A >= th1:
            R -= slow; C += 0.4 * k    # ask, remember: slowly drains
        else:
            R -= drop                  # backchannel only: drains fast
        R = min(max(R, 0.0), 1.0); C = min(max(C, 0.0), 1.0)
    return R, C

def threshold(**kw):
    """Smallest starting headroom that ends in the virtuous loop."""
    for R0 in np.linspace(0, 1, 1001):
        R, _ = run(R0, **kw)
        if R > 0.5:
            return round(float(R0), 3)
    return None

if __name__ == "__main__":
    base = threshold()
    print("threshold, one channel, no help:          ", base)
    print("threshold, topic load cut 0.20 -> 0.08:    ", threshold(u=0.08))
    print("threshold, three channels at once:         ", threshold(n_ch=3))
    print("threshold, three channels, topic load cut: ", threshold(n_ch=3, u=0.08))
    print("threshold, with a close friend (C0=0.6):   ", threshold(C0=0.6))
    for R0 in (0.55, 0.65, 0.75):
        print(f"R0={R0}: no help -> R={run(R0)[0]:.2f}, help -> R={run(R0, u=0.08)[0]:.2f}")
