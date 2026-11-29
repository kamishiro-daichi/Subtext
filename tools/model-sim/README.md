# Listener model simulations

Research scripts behind `docs/MODEL.md` section 9. Python 3 with NumPy; not part of the app or its build.

- `listener_model_sim.py`: the model in `docs/MODEL.md` (overall tendency `m`, five relative tendencies `δ_d`, overflow backlog, exact likelihood for "nobody pressed", "which part?" taps), simulated over one practice and up to ten meeting-length sessions. Prints how often a true weak spot is shown as an early guess or a firm statement, and how often an average listener gets a false one.
- `press_bias_sim.py`: why "nobody pressed" needs its own likelihood. Compares FlexRead-style maximum likelihood (every miss pressed) with press-aware estimation when only 60% of misses are pressed (`docs/ALGORITHM.md`, Lineage). Runs in seconds.
- `practice_design_sim.py`: an earlier comparison of practice designs (questions only, with "which part?" taps, with pure probes) using a simpler model. It is kept because it shows the effect of the tap.

Run: `python3 listener_model_sim.py` (a few minutes). Results vary slightly with NumPy versions; the table in `docs/MODEL.md` was produced on 2026-11-22.
