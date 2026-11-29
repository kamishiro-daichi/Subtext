"""Print the Python reference posterior for the app's numeric golden fixture."""

import json
from pathlib import Path

from listener_model_sim import D, I, Twin, sig


def posterior(fixture):
    twin = Twin()
    for dimension in set(fixture["setup"]):
        twin.mu[I[dimension]] += 0.4
    successes = dict.fromkeys(D, 0.0)
    direct_misses = dict.fromkeys(D, 0)
    last_conversation = None

    for observation in fixture["steps"]:
        kind = observation["type"]
        if kind == "conversation":
            at = observation["at"]
            if last_conversation is not None:
                twin.q = 1 / (1 / twin.q + 0.02 * (at - last_conversation) / 86_400_000)
            last_conversation = at
        elif kind in ("rewind", "silence"):
            slots = [(s["dimension"], s["load"], s["backlog"]) for s in observation["slots"]]
            if kind == "silence":
                for slot in slots:
                    twin.no_press(*slot)
                continue
            probabilities = [sig(twin.z(*slot)) for slot in slots]
            for slot, probability in zip(slots, probabilities):
                twin.missed(*slot, 1, 0.6 * probability / sum(probabilities))
        else:
            s = observation["slot"]
            weight = 1 if kind == "diagnostic" else 0.8
            twin.missed(s["dimension"], s["load"], s["backlog"], int(observation["missed"]), weight)
            if observation["missed"]:
                direct_misses[s["dimension"]] += 1
            else:
                successes[s["dimension"]] += weight

    names = D + ["m"]
    return {
        "means": dict(zip(names, twin.mu.tolist())),
        "precision": dict(zip(names, twin.q.tolist())),
        "evidence": {
            d: {
                "misses": float(twin.miss[I[d]]),
                "directMisses": direct_misses[d],
                "successes": successes[d],
                "seen": float(twin.seen[I[d]]),
            }
            for d in D
        },
        "lastConversationAt": last_conversation,
    }


if __name__ == "__main__":
    path = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "model-sequence.json"
    print(json.dumps(posterior(json.loads(path.read_text())), indent=2))
