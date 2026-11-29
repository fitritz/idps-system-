"""Safe, local SOAR-lite decisions for the evaluation demo.

This module only produces audit records. It never changes firewall or host state.
"""

from __future__ import annotations

from typing import Any


def decide_response(alert: dict[str, Any], block_confidence: float = 0.65) -> dict[str, Any]:
    """Map an alert to a simulated policy action suitable for the demo timeline."""
    confidence = float(alert.get("confidence") or 0.0)
    if alert.get("severity") in {"critical", "high"} and confidence >= block_confidence:
        return {
            "policy_id": "high_confidence_attack_simulated_block",
            "action_type": "block_ip",
            "status": "simulated",
            "executed": False,
            "reason": (
                f"Simulated SOAR policy: {alert['attack_type']} detected at "
                f"{confidence:.1%} ensemble confidence; no firewall rule was applied."
            ),
        }
    return {
        "policy_id": "default_attack_log_only",
        "action_type": "log_only",
        "status": "simulated",
        "executed": False,
        "reason": (
            f"SOAR logged {alert['attack_type']} for analyst review; "
            "the simulated block threshold was not met."
        ),
    }
