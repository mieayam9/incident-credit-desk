# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
"""Record an advisory incident credit against a fixed GitHub Actions policy."""
import json
import re
from datetime import datetime
import genlayer as gl
from genlayer import u256
from genlayer.storage import TreeMap

FEED = "https://www.githubstatus.com/api/v2/incidents.json"
ACTIONS = "br0l2tvcx85d"
# UTC offset is checked explicitly; fractions are retained at the threshold.
TIME = r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|\+00:00)"
IMPACTS = ("none", "minor", "major", "critical")


def dump(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def unique(pairs):
    out = {}
    for key, val in pairs:
        if key in out:
            raise ValueError("Duplicate key in official feed")
        out[key] = val
    return out


def parse_utc(value):
    if not isinstance(value, str) or not re.fullmatch(TIME, value):
        raise ValueError("Missing or non-UTC incident time")
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def decide(doc, incident_id, threshold, credit_bps):
    matches = [x for x in doc["incidents"] if x["id"] == incident_id]
    if len(matches) != 1:
        raise ValueError("Incident missing or ambiguous in official feed")
    row = matches[0]
    if row["status"] != "resolved":
        raise ValueError("Only resolved incidents can be recorded")
    impact = row["impact"]
    if impact not in IMPACTS:
        raise ValueError("Unknown incident impact")
    start = parse_utc(row["started_at"])
    end = parse_utc(row["resolved_at"])
    delta = end - start
    micros = (delta.days * 86400 + delta.seconds) * 1000000 + delta.microseconds
    if micros <= 0 or micros > 30 * 86400 * 1000000:
        raise ValueError("Invalid official time window")
    components = row["components"]
    if not isinstance(components, list):
        raise ValueError("Invalid component evidence")
    actions = any(c["id"] == ACTIONS for c in components)
    if not actions:
        reason = "actions_not_listed"
    elif impact not in ("major", "critical"):
        reason = "impact_below_major"
    elif micros < threshold * 60 * 1000000:
        reason = "duration_below_threshold"
    else:
        reason = "eligible"
    return dump({
        "incident_id": incident_id, "source": FEED, "component": "GitHub Actions",
        "started_at": start.isoformat(), "resolved_at": end.isoformat(),
        "duration_ms": micros // 1000, "actions_listed": actions,
        "incident_impact": impact, "threshold_minutes": threshold,
        "policy_credit_bps": credit_bps, "credit_bps": credit_bps if reason == "eligible" else 0,
        "reason": reason,
    })


def observe(incident_id, threshold, credit_bps):
    packet = gl.nondet.web.get(FEED)
    if packet.status != 200 or len(packet.body) > 750000:
        raise ValueError("Official feed unavailable or too large")
    return decide(json.loads(packet.body.decode("utf-8"), object_pairs_hook=unique),
                  incident_id, threshold, credit_bps)


class IncidentCreditDesk(gl.contract.Contract):
    threshold_minutes: u256
    credit_bps: u256
    receipts: TreeMap[str, str]

    def __init__(self, threshold_minutes: u256, credit_bps: u256):
        if not 1 <= int(threshold_minutes) <= 1440 or not 1 <= int(credit_bps) <= 10000:
            raise ValueError("Policy out of range")
        self.threshold_minutes = threshold_minutes
        self.credit_bps = credit_bps

    @gl.public.view
    def policy(self) -> str:
        return dump({"threshold_minutes": int(self.threshold_minutes),
                     "credit_bps": int(self.credit_bps), "source": FEED})

    @gl.public.view
    def receipt(self, incident_id: str) -> str:
        return self.receipts.get(incident_id, "")

    @gl.public.write
    def assess(self, incident_id: str) -> str:
        if not re.fullmatch(r"[a-z0-9]{12}", incident_id):
            raise ValueError("Use the 12-character GitHub Status incident ID")
        cached = self.receipts.get(incident_id, "")
        if cached:
            return cached
        threshold = int(self.threshold_minutes)
        rate = int(self.credit_bps)

        def fetch():
            return observe(incident_id, threshold, rate)

        def verify(proposed: gl.vm.Result) -> bool:
            if not isinstance(proposed, gl.vm.Return) or type(proposed.calldata) is not str:
                return False
            try:
                return fetch() == proposed.calldata
            except Exception:
                return False

        result = gl.vm.run_nondet(fetch, verify)
        self.receipts[incident_id] = result
        return result
