from pathlib import Path
import json
import pytest
from gltest.direct import VMContext, create_address, deploy_contract

SRC = Path(__file__).resolve().parents[1] / "contracts/incident_credit_desk.py"
FEED = r"^https://www\.githubstatus\.com/api/v2/incidents\.json$"
INC = "53t083fsgv4t"

def row(**override):
    return dict(dict(id=INC, status="resolved", impact="major",
                     started_at="2026-12-07T19:29:21.272Z",
                     resolved_at="2026-12-07T19:59:21.272Z",
                     components=[{"id":"br0l2tvcx85d"}]), **override)

@pytest.fixture
def env():
    vm = VMContext()
    vm.check_pickling = True
    with vm.activate(), vm.prank(create_address("desk-user")):
        yield vm, deploy_contract(SRC,vm,30,500)

def feed(vm, record, *, status=200):
    vm.clear_mocks()
    vm.mock_web(FEED, {"status":status, "body":json.dumps({"incidents":[record]})})

def test_boundary_and_immutable_receipt(env):
    vm,c=env
    feed(vm,row())
    first=c.assess(INC)
    assert json.loads(first)["credit_bps"] == 500
    assert json.loads(first)["duration_ms"] == 1800000
    feed(vm,row(impact="minor"),status=503)
    assert first == c.assess(INC) == c.receipt(INC)

@pytest.mark.parametrize("changes,reason",[
    (dict(resolved_at="2026-12-07T19:59:21.271999Z"),"duration_below_threshold"),
    (dict(components=[]),"actions_not_listed"),
    (dict(impact="minor"),"impact_below_major"),
])
def test_policy_rejection_is_recorded(env, changes, reason):
    vm,c=env
    feed(vm,row(**changes))
    r=json.loads(c.assess(INC))
    assert r["credit_bps"] == 0 and r["reason"]==reason
    assert json.loads(c.receipt(INC))==r

@pytest.mark.parametrize("change",[
    dict(status="monitoring"),
    dict(id="07jlls0lbzmr"),
    dict(resolved_at="2026-12-07T19:00:00Z"),
    dict(impact="unexpected"),
])
def test_missing_or_invalid_evidence_does_not_write(env,change):
    vm,c=env
    feed(vm,row(**change))
    with pytest.raises(Exception):
        c.assess(INC)
    assert c.receipt(INC)==""

def test_feed_error_not_rejection(env):
    vm,c=env
    feed(vm,row(),status=503)
    with pytest.raises(Exception):
        c.assess(INC)
    assert c.receipt(INC)==""

def test_live_feed_replay(env):
    import os
    path=os.environ.get("DESK_LIVE_FEED")
    if not path: pytest.skip("set DESK_LIVE_FEED to a captured official feed")
    vm,c=env
    vm.mock_web(FEED,{"status":200,"body":Path(path).read_text()})
    a=json.loads(c.assess(INC))
    b=json.loads(c.assess("07jlls0lbzmr"))
    assert a["credit_bps"]==500 and a["duration_ms"]==2400696
    assert b["credit_bps"]==0 and b["reason"]=="duration_below_threshold"

def test_validator_rejects_invented_credit_and_changed_evidence(env):
    vm,c=env
    feed(vm,row())
    out=json.loads(c.assess(INC))
    assert vm.run_validator() is True
    out["credit_bps"]=900
    assert vm.run_validator(leader_result=json.dumps(out,sort_keys=True,separators=(",",":"))) is False
    feed(vm,row(components=[]))
    assert vm.run_validator() is False

def test_validator_ignores_display_text_but_not_timestamps(env):
    vm,c=env
    feed(vm,row())
    c.assess(INC)
    feed(vm,row(name="Changed headline",updated_at="irrelevant"))
    assert vm.run_validator() is True
    feed(vm,row(resolved_at="2026-12-07T19:59:21.273Z"))
    assert vm.run_validator() is False
