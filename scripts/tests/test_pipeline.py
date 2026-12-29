"""scripts/pipeline/ のテスト。一時ディレクトリにリポの形を作り、実データには触れない。"""
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "pipeline"))

import apply_patch  # noqa: E402
import check_queue  # noqa: E402
import consume  # noqa: E402
import ledger as lg  # noqa: E402
import next_batch  # noqa: E402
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
    p = patch("m001")
    assert apply_patch.apply(repo, [p]) == []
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
    assert apply_patch.apply(repo, [patch("m001")]) == []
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
    apply_patch.apply(repo, [patch("m001")])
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
