import pytest

from app.simulation import Simulator


def test_simulation_generates_finite_csi_like_sample():
    simulator = Simulator()
    simulator.start("walking")
    sample = simulator.sample()
    assert sample["synthetic"] is True
    assert sample["condition"] == "walking"
    assert len(sample["amplitude"]) == 64
    assert all(value == value for value in sample["amplitude"])
    assert sample["presence"] in {"empty", "occupied"}
    assert sample["motion"] in {"stationary", "moving", "walking"}


def test_simulation_classifies_empty_room():
    simulator = Simulator()
    simulator.start("empty")
    sample = simulator.sample()
    assert sample["presence"] == "empty"


@pytest.mark.parametrize(
    ("condition", "expected_presence", "expected_motion"),
    [
        ("empty", "empty", "stationary"),
        ("stationary", "occupied", "stationary"),
        ("moving", "occupied", "moving"),
        ("walking", "occupied", "walking"),
    ],
)
def test_scenario_estimators_follow_synthetic_conditions(condition, expected_presence, expected_motion):
    simulator = Simulator()
    simulator.start(condition)
    sample = simulator.sample()
    assert sample["presence"] == expected_presence
    assert sample["motion"] == expected_motion


def test_stopped_simulation_does_not_generate_samples():
    simulator = Simulator()
    with pytest.raises(RuntimeError, match="Simulation is stopped"):
        simulator.sample()
