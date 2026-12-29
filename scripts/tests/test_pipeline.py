"""scripts/pipeline/ のテスト。一時ディレクトリにリポの形を作り、実データには触れない。"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "pipeline"))

import apply_patch  # noqa: E402
import check_diff  # noqa: E402
import check_queue  # noqa: E402
import consume  # noqa: E402
import ledger as lg  # noqa: E402
import next_batch  # noqa: E402
import open_batches  # noqa: E402
import promote  # noqa: E402
import status  # noqa: E402

FREQ = {"water": 6.0, "book": 5.5, "zebra": 3.0, "bank": 5.0}.get


def put(root, en, senses, drafts=()):
    path = lg.word_path(root, en)
    path.parent.mkdir(parents=True, exist_ok=True)
    lg.write_json(path, {"en": en, "rep": 1, "next_id": 9, "draft_senses": list(drafts), "retired": [],
                         "senses": [{"id": i + 1, "gloss_en": g,
                                     "tr": {"fr": {"word": "eau", "gender": "f"}}} for i, g in enumerate(senses)]})
    return path


@pytest.fixture
def repo(tmp_path):
    for d in ("data/meanings", "data/pending", "data/words", "art"):
        (tmp_path / d).mkdir(parents=True)
    put(tmp_path, "bank", ["money"], ["river side", "a row"])
    put(tmp_path, "water", ["liquid"])
    put(tmp_path, "book", ["pages"])
    put(tmp_path, "zebra", ["animal"])
    return tmp_path


def make_batch(root, n, images=False):
    tasks, skeletons = next_batch.plan(root, n, images, FREQ)
    for m in skeletons:
        lg.write_json(lg.pending_dir(root) / f"{m['id']}.json", m)
    return tasks


def patch(mid):
    words = {l: [] for l in lg.LANGS}
    words["en"] = [["water", None, "—", "waters", None, "same"]]
    words["fr"] = [["eau", "l'", "f", "eaux", "les", "same"]]
    example = {l: "**x**" for l in lg.LANGS}
    example["en"] = "Drink **water**."
    example["fr"] = "De l'**eau**."
    return {"id": mid, "domain": "food", "broader": {"ja": "液体", "en": "liquid"},
            "gloss": {l: "g" for l in lg.LANGS}, "example": example, "words": words}


def mark_done(root, mid):
    """性の確定とレビューの印（finalize_evidence.py が付けるもの）。"""
    f = lg.pending_dir(root) / f"{mid}.json"
    m = lg.read_json(f)
    m["stage"] = ["gender", "review"]
    lg.write_json(f, m)


def write(root, patches):
    assert apply_patch.apply(root, patches) == []
    for p in patches:
        mark_done(root, p["id"])


def test_order_is_fewest_senses_then_frequency_and_deterministic(repo):
    keys = list(next_batch.candidates(repo, FREQ))
    assert keys == ["water#1", "book#1", "zebra#1", "bank#1", "bank#d1", "bank#d2"]
    assert list(next_batch.candidates(repo, FREQ)) == keys


def test_skeleton_is_valid_and_uses_old_data(repo):
    tasks = make_batch(repo, 1)
    assert tasks[0]["type"] == "new" and tasks[0]["id"] == "m001"
    f = lg.pending_dir(repo) / "m001.json"
    assert lg.vm.run([f], complete=False, out=lambda *_: None) == 0
    m = lg.read_json(f)
    assert m["words"]["fr"][0]["gender"] == "f" and m["words"]["fr"][0]["checked"] is False


def test_next_batch_does_not_reuse_pending_keys_or_ids(repo):
    make_batch(repo, 2)
    tasks = make_batch(repo, 3)
    assert [t["type"] for t in tasks] == ["text", "text", "new"]
    assert tasks[2]["id"] == "m003" and tasks[2]["key"] == "zebra#1"


def test_consume_keeps_skeleton_senses_then_removes_completed(repo):
    make_batch(repo, 1)
    assert consume.consume(repo)["removed"] == []
    write(repo, [patch("m001")])
    assert consume.consume(repo)["removed"] == ["water#1"]
    assert not lg.word_path(repo, "water").exists()
    assert consume.consume(repo)["removed"] == []
    assert check_queue.check(repo) == []


def test_removing_a_draft_keeps_later_numbers(repo):
    lg.remove_senses(repo, ["bank#d1", "bank#1"])
    assert lg.find_sense(repo, "bank#d2")[1]["gloss_en"] == "a row"
    assert lg.find_sense(repo, "bank#d1") is None
    lg.remove_senses(repo, ["bank#d2"])
    assert not lg.word_path(repo, "bank").exists()


def test_triage_logs_once_and_removes_skeleton(repo):
    make_batch(repo, 1)
    entry = [{"key": "water#1", "reason": "not_noun", "note": "test"}]
    r = consume.consume(repo, entry)
    assert r["removed"] == ["water#1"] and r["logged"] == 1 and r["skeletons"] == ["m001.json"]
    assert consume.consume(repo, entry)["logged"] == 0
    assert len(lg.read_discarded(repo)) == 1
    assert check_queue.check(repo) == []


@pytest.mark.parametrize("entry", [
    {"key": "water#1", "reason": "because"},
    {"key": "water#1", "reason": "duplicate", "of": "m999"},
    {"key": "water#1", "reason": "other"},
    {"key": "nothing#1", "reason": "other", "note": "x"},
])
def test_bad_triage_changes_nothing(repo, entry):
    with pytest.raises(ValueError):
        consume.consume(repo, [{"key": "book#1", "reason": "not_noun", "note": "n"}, entry])
    assert lg.word_path(repo, "book").exists() and lg.read_discarded(repo) == []


def test_pending_without_art_is_reported_returned_first_and_promoted(repo):
    make_batch(repo, 1)
    write(repo, [patch("m001")])
    consume.consume(repo)
    assert status.collect(repo)["pending_art"] == ["m001"]
    assert next_batch.plan(repo, 2, False, FREQ)[0][0]["type"] == "new"
    tasks = next_batch.plan(repo, 2, True, FREQ)[0]
    assert [(t["type"], t["id"]) for t in tasks] == [("art", "m001"), ("new", "m002")]
    assert promote.promote(repo)[0] == []
    (repo / "art" / "m001.webp").write_bytes(b"x")
    assert promote.promote(repo)[0] == ["m001"]
    assert (lg.meanings_dir(repo) / "m001.json").is_file() and check_queue.check(repo) == []


def test_check_queue_fails_on_used_key_and_skeleton(repo):
    make_batch(repo, 1)
    assert any("gloss" in e for e in check_queue.check(repo))  # 書きかけはコミットできない
    write(repo, [patch("m001")])
    assert any("在庫に残っている" in e for e in check_queue.check(repo))


def test_repository_data_is_consistent():
    assert check_queue.check(ROOT) == []


def test_apply_patch_rejects_and_writes_nothing(repo):
    make_batch(repo, 1)
    before = (lg.pending_dir(repo) / "m001.json").read_text(encoding="utf-8")
    bad = patch("m001")
    bad["words"]["fr"][0][1] = None
    assert any("冠詞" in e for e in apply_patch.apply(repo, [bad]))
    assert (lg.pending_dir(repo) / "m001.json").read_text(encoding="utf-8") == before


def test_ids_beyond_999_sort_numerically(tmp_path):
    for n in ("m999", "m1000"):
        (tmp_path / f"{n}.json").write_text(json.dumps({}), encoding="utf-8")
    assert [f.stem for f in lg.meaning_files(tmp_path)] == ["m999", "m1000"]


def finalize(root, *extra, ext=None):
    path = root / "ext.json"
    path.write_text(json.dumps(ext or {}), encoding="utf-8")
    subprocess.run([sys.executable, str(ROOT / "scripts" / "pipeline" / "finalize_evidence.py"), str(root), "m001",
                    "--ext", str(path), "--write", *extra], check=True, capture_output=True)
    return lg.read_json(lg.pending_dir(root) / "m001.json")


def test_interrupted_work_is_resumed_with_material(repo):
    make_batch(repo, 1)
    assert apply_patch.apply(repo, [patch("m001")]) == []
    assert consume.consume(repo)["removed"] == []  # 性の確定前は消さない
    task = next_batch.plan(repo, 1, True, FREQ)[0][0]
    assert task["type"] == "text" and task["todo"] == ["gender", "review"]
    assert task["tr"]["fr"]["word"] == "eau" and "other_senses" in task and "example_en" in task
    assert finalize(repo)["stage"] == ["gender"]
    assert next_batch.plan(repo, 1, True, FREQ)[0][0]["todo"] == ["review"]
    assert finalize(repo, "--mark-reviewed")["stage"] == ["gender", "review"]
    assert next_batch.plan(repo, 1, True, FREQ)[0][0]["type"] == "art"


def test_finalize_keeps_evidence_when_judgement_files_are_omitted(repo):
    make_batch(repo, 1)
    assert apply_patch.apply(repo, [patch("m001")]) == []
    judge = repo / "judge.json"
    judge.write_text(json.dumps([{"id": "m001:fr:eau", "gender": "f"}]), encoding="utf-8")
    assert finalize(repo, "--claude", str(judge), "--codex", str(judge))["words"]["fr"][0]["checked"] is True
    word = finalize(repo, "--mark-reviewed")["words"]["fr"][0]
    assert word["checked"] is True and word["evidence"] == ["claude", "codex"]


def test_finish_only_makes_no_skeleton(repo):
    make_batch(repo, 1)
    write(repo, [patch("m001")])
    tasks, skeletons = next_batch.plan(repo, 10, True, FREQ, finish_only=True)
    assert [t["type"] for t in tasks] == ["art"] and skeletons == []


def test_consume_finishes_a_discard_interrupted_after_logging(repo):
    lg.discarded_path(repo).write_text('{"key":"book#1","reason":"not_noun","note":"n"}\n', encoding="utf-8")
    assert consume.consume(repo)["removed"] == ["book#1"]


def test_two_batches_on_the_same_sense_or_id_are_rejected(repo):
    make_batch(repo, 1)
    write(repo, [patch("m001")])
    consume.consume(repo)
    a = lg.read_json(lg.pending_dir(repo) / "m001.json")
    lg.write_json(lg.meanings_dir(repo) / "m002.json", {**a, "id": "m002", "art": "m002.webp", "stage": []})
    assert any("source water#1" in e for e in check_queue.check(repo))


def commit(root):
    for args in (["init", "-q"], ["config", "user.email", "t@example.com"], ["config", "user.name", "t"],
                 ["add", "-A"], ["commit", "-qm", "base"]):
        subprocess.run(["git", *args], cwd=root, check=True, capture_output=True)


def test_check_diff_allows_the_normal_flow(repo):
    commit(repo)
    make_batch(repo, 2)
    write(repo, [patch("m001")])
    consume.consume(repo, [{"key": "book#1", "reason": "not_noun", "note": "n"}])
    assert check_diff.check(repo, "HEAD") == []


def test_check_diff_rejects_lost_or_overwritten_data(repo):
    make_batch(repo, 1)
    write(repo, [patch("m001")])
    (repo / "art" / "m001.webp").write_bytes(b"x")
    promote.promote(repo)
    consume.consume(repo)
    commit(repo)
    lg.word_path(repo, "book").unlink()
    (repo / "art" / "m001.webp").write_bytes(b"y")
    m = lg.read_json(lg.meanings_dir(repo) / "m001.json")
    lg.write_json(lg.meanings_dir(repo) / "m001.json", {**m, "domain": "body"})
    errors = "\n".join(check_diff.check(repo, "HEAD"))
    assert "book#1" in errors and "art/m001.webp" in errors and "data/meanings/m001.json" in errors
    assert check_diff.main(["--root", str(repo), "--base", "HEAD", "--force"]) == 1
    assert check_diff.main(["--root", str(repo), "--base", "HEAD", "--force", "--allow", "true"]) == 0


def test_batch_pr_is_detected_without_the_branch_prefix():
    def pr(number, title="x", head="auto/x", files=()):
        return {"number": number, "title": title, "headRefName": head, "files": [{"path": p} for p in files]}
    prs = [pr(1, "meanings: a"), pr(2, head="meanings/a"), pr(3, files=["data/pending/m001.json"]), pr(4, files=["README.md"])]
    assert [p["number"] for p in open_batches.blockers(prs)] == [1, 2, 3]
    assert [p["number"] for p in open_batches.blockers(prs, mine=2)] == [1]


def test_primary_decision_survives_later_runs_without_primary(repo):
    make_batch(repo, 1)
    assert apply_patch.apply(repo, [patch("m001")]) == []
    primary = repo / "primary.json"
    primary.write_text(json.dumps({"m001:fr:eau": "f"}), encoding="utf-8")
    assert finalize(repo, "--primary", str(primary))["words"]["fr"][0]["evidence"] == ["kaikki"]
    word = finalize(repo, "--mark-reviewed")["words"]["fr"][0]
    assert word["evidence"] == ["kaikki"] and word["checked"] is True


def test_no_gender_stamp_while_a_mismatch_remains(repo):
    make_batch(repo, 1)
    assert apply_patch.apply(repo, [patch("m001")]) == []
    ext = {"m001:fr:eau": {"status": "single", "external": "m"}}
    assert finalize(repo, "--mark-reviewed", ext=ext)["stage"] == ["review"]
    primary = repo / "primary.json"
    primary.write_text(json.dumps({"m001:fr:eau": "f"}), encoding="utf-8")
    assert finalize(repo, "--primary", str(primary), ext=ext)["stage"] == ["gender", "review"]
    assert finalize(repo, ext=ext)["stage"] == ["gender", "review"]


def test_check_diff_rejects_new_queue_files_and_changed_pending_source(repo):
    make_batch(repo, 1)
    write(repo, [patch("m001")])
    consume.consume(repo)
    commit(repo)
    put(repo, "added", ["new"])
    f = lg.pending_dir(repo) / "m001.json"
    lg.write_json(f, {**lg.read_json(f), "source": "book#1"})
    subprocess.run(["git", "add", "-A"], cwd=repo, check=True)
    errors = "\n".join(check_diff.check(repo, "HEAD"))
    assert "added.json" in errors and "source が water#1 から book#1" in errors
