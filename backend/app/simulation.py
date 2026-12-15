import math
import threading
import time
from datetime import datetime, timezone

import numpy as np
from scipy.signal import butter, sosfiltfilt

ACTIVITIES = ("empty", "stationary", "moving", "walking")


class Simulator:
    """Generates synthetic CSI-like amplitude windows and heuristic estimates."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._running = False
        self._condition = "walking"
        self._sequence = 0
        self._started = time.monotonic()
        self._latest: dict = {}

    def start(self, condition: str | None = None) -> None:
        with self._lock:
            if condition:
                self._condition = condition
            self._running = True
            self._started = time.monotonic()

    def stop(self) -> None:
        with self._lock:
            self._running = False

    def status(self) -> dict:
        with self._lock:
            return {
                "running": self._running,
                "condition": self._condition,
                "mode": "simulation",
                "sensor_connected": True,
            }

    def sample(self) -> dict:
        with self._lock:
            if not self._running:
                raise RuntimeError("Simulation is stopped.")
            condition = self._condition
            sequence = self._sequence
            self._sequence += 1

        rng = np.random.default_rng(sequence + int(time.time() // 3))
        sample_count = 64
        t = np.linspace(0, 1, sample_count, endpoint=False)
        amplitude = 1.0 + 0.035 * np.sin(2 * np.pi * 3 * t + sequence * 0.22)
        noise_level = 0.012
        if condition == "stationary":
            amplitude += 0.05 * np.sin(2 * np.pi * 1.3 * t + sequence * 0.16)
            noise_level = 0.035
        elif condition == "moving":
            amplitude += 0.14 * np.sin(2 * np.pi * (2.1 + (sequence % 4) * 0.12) * t + sequence * 0.28)
            noise_level = 0.065
        elif condition == "walking":
            amplitude += 0.23 * np.sin(2 * np.pi * 2.8 * t + sequence * 0.34)
            amplitude += 0.06 * np.sin(2 * np.pi * 5.6 * t + sequence * 0.19)
            noise_level = 0.08
        amplitude += rng.normal(0, noise_level, sample_count)

        filtered = sosfiltfilt(butter(3, 0.18, output="sos"), amplitude)
        variation = float(np.std(filtered))
        presence_threshold = 0.032
        presence_confidence = float(
            np.clip(0.5 + (variation - presence_threshold) / 0.12, 0.05, 0.95)
        )
        if variation < presence_threshold:
            presence, motion = "empty", "stationary"
        elif variation < 0.07:
            presence, motion = "occupied", "stationary"
        elif variation < 0.14:
            presence, motion = "occupied", "moving"
        else:
            presence, motion = "occupied", "walking"

        result = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "sequence": sequence,
            "mode": "simulation",
            "synthetic": True,
            "condition": condition,
            "sample_count": sample_count,
            "amplitude": np.round(amplitude, 4).tolist(),
            "filtered": np.round(filtered, 4).tolist(),
            "variation": round(variation, 4),
            "presence": presence,
            "presence_confidence": round(presence_confidence, 3),
            "motion": motion,
            "processing": "heuristic baseline",
            "uptime_seconds": int(time.monotonic() - self._started),
        }
        with self._lock:
            self._latest = result
        return result

    def latest(self) -> dict:
        with self._lock:
            return dict(self._latest)


simulator = Simulator()
