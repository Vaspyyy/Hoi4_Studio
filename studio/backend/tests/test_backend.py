"""Automated tests for H4S 2.0 Studio Python backend (zero-code visual + agentic)."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from h4s_backend import launcher_service  # noqa: E402
from h4s_backend.effects_codec import parse_effect_pills, serialize_effect_pills  # noqa: E402
from h4s_backend.workspace import StudioWorkspace  # noqa: E402


def _make_test_mod(tmp_path: Path) -> Path:
    mod_root = tmp_path / "demo_mod"
    mod_root.mkdir()
    (mod_root / "descriptor.mod").write_text(
        'name="Demo Alpha Mod"\nsupported_version="1.15.*"\n',
        encoding="utf-8",
    )
    return mod_root


class TestEffectsCodec:
    def test_roundtrip_preserves_custom_logic_block_losslessly(self) -> None:
        raw_custom = (
            "if = {\n"
            "    limit = { has_war = yes }\n"
            "    every_owned_state = { add_extra_state_shared_building_slots = 1 }\n"
            "}"
        )
        script = f"add_political_power = 75\n{raw_custom}\nadd_stability = 0.05"
        pills = parse_effect_pills(script)
        assert len(pills) == 3
        assert pills[0]["kind"] == "scalar"
        assert pills[0]["params"]["value"] == 75
        assert pills[1]["kind"] == "custom_logic"
        assert pills[1]["raw_opaque"] == raw_custom
        assert pills[2]["kind"] == "scalar"

        # Mutate only the first visual pill; custom block must remain byte-for-byte intact.
        pills[0]["params"]["value"] = 150
        out = serialize_effect_pills(pills)
        assert "add_political_power = 150" in out
        assert raw_custom in out
        assert "add_stability = 0.05" in out

    def test_structured_block_pill_serialization(self) -> None:
        pills = [
            {"kind": "block", "token": "country_event", "params": {"id": "demo.1", "days": 7}},
            {"kind": "block", "token": "add_offsite_building", "params": {"type": "industrial_complex", "level": 2}},
            {"kind": "block", "token": "create_wargoal", "params": {"target": "FRA", "type": "annex_everything"}},
        ]
        script = serialize_effect_pills(pills)
        assert "demo.1" in script
        assert "days = 7" in script
        assert "industrial_complex" in script
        assert "create_wargoal" in script


class TestLauncherService:
    @staticmethod
    def _no_nvidia(monkeypatch, tmp_path: Path) -> None:
        # Keep results independent of the GPU driver on the machine running the tests.
        monkeypatch.setattr(launcher_service, "NVIDIA_MODULE_VERSION_FILE", tmp_path / "missing")

    def test_game_that_quits_at_once_reports_error_with_its_output(self, tmp_path: Path, monkeypatch) -> None:
        self._no_nvidia(monkeypatch, tmp_path)
        log_path = tmp_path / "logs" / "hoi4-launch.log"
        cmd = [sys.executable, "-c", "import sys; print('GLX: failed to create context', file=sys.stderr); sys.exit(1)"]
        res = launcher_service.spawn_game(cmd, tmp_path, log_path=log_path, wait_seconds=30)
        assert res["launched"] is False
        assert res["exit_code"] == 1
        assert "exit code 1" in res["error"]
        assert "GLX: failed to create context" in res["error"]
        assert str(log_path) in res["error"]
        assert "GLX: failed to create context" in log_path.read_text(encoding="utf-8")

    def test_game_still_running_after_wait_counts_as_launched(self, tmp_path: Path, monkeypatch) -> None:
        self._no_nvidia(monkeypatch, tmp_path)
        cmd = [sys.executable, "-c", "import time; time.sleep(30)"]
        res = launcher_service.spawn_game(cmd, tmp_path, log_path=tmp_path / "hoi4-launch.log", wait_seconds=0.5)
        try:
            assert res["launched"] is True
            assert res["method"] == "binary"
            assert isinstance(res["pid"], int)
        finally:
            if res.get("pid"):
                os.kill(res["pid"], signal.SIGTERM)

    def test_quick_clean_exit_counts_as_launched(self, tmp_path: Path, monkeypatch) -> None:
        self._no_nvidia(monkeypatch, tmp_path)
        res = launcher_service.spawn_game([sys.executable, "-c", "pass"], tmp_path, wait_seconds=30)
        assert res["launched"] is True

    def test_early_exit_explains_nvidia_driver_mismatch(self, tmp_path: Path, monkeypatch) -> None:
        module_file = tmp_path / "nvidia_version"
        module_file.write_text("620.73.04\n", encoding="utf-8")
        lib_dir = tmp_path / "lib"
        lib_dir.mkdir()
        (lib_dir / "libnvidia-glcore.so.620.85.02").write_bytes(b"")
        monkeypatch.setattr(launcher_service, "NVIDIA_MODULE_VERSION_FILE", module_file)
        monkeypatch.setattr(launcher_service, "NVIDIA_LIB_DIRS", (lib_dir,))
        res = launcher_service.spawn_game([sys.executable, "-c", "raise SystemExit(1)"], tmp_path, wait_seconds=30)
        assert res["launched"] is False
        assert "620.85.02" in res["error"]
        assert "620.73.04" in res["error"]
        assert "Restart your PC" in res["error"]

    def test_nvidia_mismatch_only_when_no_installed_version_matches(self, tmp_path: Path) -> None:
        module_file = tmp_path / "nvidia_version"
        lib_dir = tmp_path / "lib"
        lib_dir.mkdir()
        (lib_dir / "libnvidia-glcore.so.620.85.02").write_bytes(b"")
        (lib_dir / "libGLX_nvidia.so.0").write_bytes(b"")

        module_file.write_text("620.85.02\n", encoding="utf-8")
        assert launcher_service.nvidia_driver_mismatch(module_file, (lib_dir,)) is None

        module_file.write_text("620.73.04\n", encoding="utf-8")
        assert launcher_service.nvidia_driver_mismatch(module_file, (lib_dir,)) == ("620.85.02", "620.73.04")

        # A leftover library of the loaded version means the running driver still works.
        (lib_dir / "libnvidia-glcore.so.620.73.04").write_bytes(b"")
        assert launcher_service.nvidia_driver_mismatch(module_file, (lib_dir,)) is None

        # No NVIDIA kernel module loaded (AMD/Intel GPU): never a mismatch.
        assert launcher_service.nvidia_driver_mismatch(tmp_path / "missing", (lib_dir,)) is None

    def test_rpc_launch_writes_log_next_to_settings(self, tmp_path: Path, monkeypatch) -> None:
        calls: list[dict] = []

        def fake_launch(install, **kwargs):
            calls.append({"install": install, **kwargs})
            return {"launched": True, "method": "binary", "pid": 1, "command": "hoi4 -debug"}

        monkeypatch.setattr("h4s_backend.workspace.launch_hoi4", fake_launch)
        ws = StudioWorkspace(settings_path=tmp_path / "cfg" / "studio2.json")
        assert ws.rpc_launch_hoi4({"debug": True})["launched"] is True
        assert calls[0]["debug_mode"] is True
        assert calls[0]["log_path"] == tmp_path / "cfg" / "hoi4-launch.log"


class TestStudioWorkspaceCommands:
    def test_focus_lifecycle_undo_redo_and_atomic_save(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})

        ws.rpc_create_focus_tree({"tree_id": "dem_tree", "country_tag": "DEM"})
        r1 = ws.rpc_create_focus(
            {
                "tree_id": "dem_tree",
                "focus_id": "DEM_root",
                "title": "National Renewal",
                "description": "Kick off our focus tree.",
                "x": 4,
                "y": 0,
                "cost": 5,
                "icon": "GFX_goal_generic_national_unity",
            }
        )
        assert len(r1["tree"]["focuses"]) == 1
        assert r1["tree"]["focuses"][0]["title"] == "National Renewal"

        ws.rpc_create_focus(
            {
                "tree_id": "dem_tree",
                "focus_id": "DEM_industry",
                "title": "Build Factories",
                "x": 4,
                "y": 1,
                "cost": 10,
                "parent_focus_id": "DEM_root",
            }
        )
        ws.rpc_create_focus(
            {
                "tree_id": "dem_tree",
                "focus_id": "DEM_army",
                "title": "Build Army",
                "x": 6,
                "y": 1,
                "cost": 10,
                "parent_focus_id": "DEM_root",
            }
        )

        # Toggle mutual exclusion + move + visual effect pill edit
        ws.rpc_toggle_mutually_exclusive(
            {"tree_id": "dem_tree", "focus_a_id": "DEM_industry", "focus_b_id": "DEM_army"}
        )
        moved = ws.rpc_move_focus({"tree_id": "dem_tree", "focus_id": "DEM_army", "x": 7, "y": 2})
        army = next(f for f in moved["tree"]["focuses"] if f["id"] == "DEM_army")
        assert (army["x"], army["y"]) == (7, 2)
        assert "DEM_industry" in army["mutually_exclusive"]

        ws.rpc_update_focus(
            {
                "tree_id": "dem_tree",
                "focus_id": "DEM_industry",
                "reward_pills": [
                    {"kind": "scalar", "token": "add_political_power", "params": {"value": 120}}
                ],
            }
        )

        # Undo move -> back to (6, 1) after undoing pill edit then move
        ws.rpc_undo({"active_tree_id": "dem_tree"})
        u2 = ws.rpc_undo({"active_tree_id": "dem_tree"})
        army_after_undo = next(f for f in u2["tree"]["focuses"] if f["id"] == "DEM_army")
        assert (army_after_undo["x"], army_after_undo["y"]) == (6, 1)

        # Redo both
        ws.rpc_redo({"active_tree_id": "dem_tree"})
        r_pill = ws.rpc_redo({"active_tree_id": "dem_tree"})
        ind = next(f for f in r_pill["tree"]["focuses"] if f["id"] == "DEM_industry")
        assert ind["reward_pills"][0]["params"]["value"] == 120

        # Delete DEM_root cleans dangling prereqs and undo restores them cleanly
        after_del = ws.rpc_delete_focus({"tree_id": "dem_tree", "focus_id": "DEM_root"})
        assert all(f["id"] != "DEM_root" for f in after_del["tree"]["focuses"])
        ind_no_pre = next(f for f in after_del["tree"]["focuses"] if f["id"] == "DEM_industry")
        assert ind_no_pre["prerequisites"] == []

        after_restore = ws.rpc_undo({"active_tree_id": "dem_tree"})
        ind_restored = next(f for f in after_restore["tree"]["focuses"] if f["id"] == "DEM_industry")
        assert ind_restored["prerequisites"] == [["DEM_root"]]

        # Save to disk and verify reload into fresh StudioWorkspace
        save_res = ws.rpc_save_mod({})
        assert save_res["changed"] is True

        ws2 = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws2.hoi4_install = None
        ws2.rpc_open_mod({"mod_path": str(mod_root)})
        reloaded = ws2.rpc_get_focus_tree({"tree_id": "dem_tree", "resolve_icons": False})
        assert len(reloaded["tree"]["focuses"]) == 3
        ind2 = next(f for f in reloaded["tree"]["focuses"] if f["id"] == "DEM_industry")
        assert ind2["title"] == "Build Factories"
        assert ind2["reward_pills"][0]["params"]["value"] == 120

    def test_contextual_agent_ghost_proposal_accept_and_undo(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_focus_tree({"tree_id": "dem_tree", "country_tag": "DEM"})
        ws.rpc_create_focus(
            {"tree_id": "dem_tree", "focus_id": "DEM_start", "title": "Start", "x": 4, "y": 0}
        )

        # Propose a 3-focus industrial branch (dry-run only — live tree must stay at 1 focus!)
        proposal = ws.rpc_agent_propose(
            {
                "tree_id": "dem_tree",
                "selected_focus_id": "DEM_start",
                "prompt": "Add a 3-focus industrial branch",
            }
        )
        assert len(proposal["ghost_focuses"]) == 3
        live_before = ws.rpc_get_focus_tree({"tree_id": "dem_tree", "resolve_icons": False})
        assert len(live_before["tree"]["focuses"]) == 1

        # Accept commits all 3 focuses atomically
        accepted = ws.rpc_agent_accept({"proposal_id": proposal["proposal_id"]})
        assert len(accepted["tree"]["focuses"]) == 4

        # Single undo rolls back all 3 AI focuses cleanly!
        undone = ws.rpc_undo({"active_tree_id": "dem_tree"})
        assert len(undone["tree"]["focuses"]) == 1

    def test_active_tree_overlap_detection_flags_both_nodes(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_focus_tree({"tree_id": "dem_tree", "country_tag": "DEM"})
        ws.rpc_create_focus({"tree_id": "dem_tree", "focus_id": "DEM_a", "title": "A", "x": 2, "y": 1})
        res = ws.rpc_create_focus({"tree_id": "dem_tree", "focus_id": "DEM_b", "title": "B", "x": 2, "y": 1})
        overlap_focuses = {
            i["focus_id"] for i in res["issues"] if i["code"] == "focus_position_overlap"
        }
        assert overlap_focuses == {"DEM_a", "DEM_b"}

    def test_create_mod_with_starter_tree(self, tmp_path: Path) -> None:
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        mods_dir = tmp_path / "user_mods"
        opened = ws.rpc_create_mod(
            {
                "name": "Iron Horizon",
                "folder_name": "iron_horizon",
                "parent_dir": str(mods_dir),
                "tags": ["Alternative History", "National Focuses"],
                "starter_country_tag": "GER",
            }
        )
        mod_root = mods_dir / "iron_horizon"
        assert (mod_root / "descriptor.mod").is_file()
        assert (mods_dir / "iron_horizon.mod").is_file()
        assert opened["mod_name"] == "Iron Horizon"
        assert len(opened["trees"]) == 1
        assert opened["trees"][0]["id"] == "ger_focus"
        assert opened["trees"][0]["focus_count"] == 1

    def test_game_error_log_parser(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        fake_log = tmp_path / "error.log"
        fake_log.write_text(
            "[21:00:00][persistent.cpp:45]: Error: Unexpected token in common/national_focus/dem_tree.txt line: 12\n",
            encoding="utf-8",
        )
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        res = ws.rpc_read_game_log({"log_path": str(fake_log)})
        assert res["found"] is True

    def test_stdio_jsonrpc_server_ping(self) -> None:
        server_py = BACKEND_ROOT / "h4s_backend/server.py"
        proc = subprocess.Popen(
            [sys.executable, str(server_py)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            assert proc.stdin and proc.stdout
            proc.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"}) + "\n")
            proc.stdin.flush()
            resp = json.loads(proc.stdout.readline())
            assert resp["result"]["ok"] is True
            assert resp["result"]["sdk_version"]
        finally:
            if proc.stdin:
                proc.stdin.close()
            proc.wait(timeout=5)

    def test_multi_domain_visual_crud_and_reload(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        opened = ws.rpc_open_mod({"mod_path": str(mod_root)})
        assert "overview" in opened

        # Country create + update
        c_res = ws.rpc_create_country(
            {
                "tag": "BAV",
                "name": "Kingdom of Bavaria",
                "ruling_party": "neutrality",
                "color": [44, 128, 198],
                "capital": 52,
            }
        )
        assert c_res["country"]["tag"] == "BAV"
        assert c_res["country"]["color"] == [44, 128, 198]
        c_upd = ws.rpc_update_country(
            {"tag": "BAV", "research_slots": 4, "stability": 0.72}
        )
        assert c_upd["country"]["research_slots"] == 4

        # Event create + add option + edit option pills
        e_res = ws.rpc_create_event(
            {
                "event_id": "bavaria.1",
                "title": "The Munich Decree",
                "description": "A historic proclamation echoes across Bavaria.",
            }
        )
        assert e_res["event"]["title_text"] == "The Munich Decree"
        assert len(e_res["event"]["options"]) == 1
        e_opt = ws.rpc_add_event_option(
            {"event_id": "bavaria.1", "name_text": "Reject the Decree"}
        )
        assert len(e_opt["event"]["options"]) == 2
        e_upd = ws.rpc_update_event_option(
            {
                "event_id": "bavaria.1",
                "option_index": 1,
                "name_text": "Stand Defiant",
                "effect_pills": [
                    {"kind": "scalar", "token": "add_stability", "params": {"value": -0.05}}
                ],
            }
        )
        assert e_upd["event"]["options"][1]["name_text"] == "Stand Defiant"
        assert e_upd["event"]["options"][1]["effect_pills"][0]["params"]["value"] == -0.05

        # National Spirit / Idea create + update modifiers
        i_res = ws.rpc_create_idea(
            {
                "idea_id": "bavarian_craftsmanship",
                "name": "Bavarian Craftsmanship",
                "description": "Precision engineering traditions.",
            }
        )
        assert i_res["idea"]["name"] == "Bavarian Craftsmanship"
        i_upd = ws.rpc_update_idea(
            {
                "idea_id": "bavarian_craftsmanship",
                "modifiers": [
                    {"key": "production_speed_buildings_factor", "value": 0.15},
                    {"key": "stability_factor", "value": 0.05},
                ],
            }
        )
        assert len(i_upd["idea"]["modifiers"]) == 2

        # Decision create + update cost & effect pills
        d_res = ws.rpc_create_decision(
            {
                "category_id": "bavarian_reforms",
                "decision_id": "fund_alpine_railways",
                "name": "Fund Alpine Railways",
                "cost": 35,
            }
        )
        assert d_res["decision"]["cost"] == 35
        d_upd = ws.rpc_update_decision(
            {
                "decision_id": "fund_alpine_railways",
                "days_remove": 60,
                "complete_effect_pills": [
                    {"kind": "scalar", "token": "add_political_power", "params": {"value": 40}}
                ],
            }
        )
        assert d_upd["decision"]["days_remove"] == 60
        assert d_upd["decision"]["complete_effect_pills"][0]["params"]["value"] == 40

        # Character create + update name
        ch_res = ws.rpc_create_character(
            {
                "country_tag": "BAV",
                "character_id": "BAV_rupprecht",
                "name": "Rupprecht von Wittelsbach",
                "role_type": "country_leader",
            }
        )
        assert ch_res["character"]["country_tag"] == "BAV"

        # Atomic save + reload into fresh StudioWorkspace
        save_res = ws.rpc_save_mod({})
        assert save_res["changed"] is True

        ws2 = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws2.hoi4_install = None
        reopened = ws2.rpc_open_mod({"mod_path": str(mod_root)})
        ov = reopened["overview"]
        assert any(c["tag"] == "BAV" for c in ov["countries"])
        assert any(e["id"] == "bavaria.1" for e in ov["events"])
        assert any(i["id"] == "bavarian_craftsmanship" for i in ov["ideas"])
        assert any(d["id"] == "fund_alpine_railways" for d in ov["decisions"])
        assert any(ch["id"] == "BAV_rupprecht" for ch in ov["characters"])

    def test_world_map_state_id_encoding_and_owner_paint(self, tmp_path: Path) -> None:
        import base64
        import io
        from PIL import Image

        mod_root = _make_test_mod(tmp_path)
        (mod_root / "map").mkdir(parents=True)
        (mod_root / "history/states").mkdir(parents=True)

        # Create a 16x8 provinces.bmp: left half land province 1 (RGB 10,20,30), right half sea 2 (RGB 40,50,60)
        img = Image.new("RGB", (16, 8), (40, 50, 60))
        for y in range(8):
            for x in range(8):
                img.putpixel((x, y), (10, 20, 30))
        img.save(mod_root / "map/provinces.bmp", format="BMP")
        (mod_root / "map/definition.csv").write_text(
            "0;0;0;0;land;false;unknown;0\n"
            "1;10;20;30;land;false;plains;1\n"
            "2;40;50;60;sea;false;ocean;0\n",
            encoding="utf-8",
        )
        (mod_root / "history/states/1-Testland.txt").write_text(
            "state = {\n"
            "    id = 1\n"
            '    name = "STATE_1"\n'
            "    manpower = 250000\n"
            "    state_category = town\n"
            "    history = {\n"
            "        owner = AAA\n"
            "        add_core_of = AAA\n"
            "    }\n"
            "    provinces = { 1 }\n"
            "}\n",
            encoding="utf-8",
        )

        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_country({"tag": "BBB", "name": "Beta Republic", "color": [200, 80, 70]})

        wm = ws.rpc_get_world_map({})
        assert wm["available"] is True
        assert wm["width"] == 16 and wm["height"] == 8
        assert wm["states"]["1"]["owner"] == "AAA"

        # Decode emitted 16-bit State-ID PNG and assert exact land/sea pixels
        b64 = wm["state_id_png_data_uri"].split(",", 1)[1]
        decoded = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
        r_land, g_land, kind_land = decoded.getpixel((2, 2))
        assert (r_land + (g_land << 8)) == 1
        assert kind_land == 1
        r_sea, g_sea, kind_sea = decoded.getpixel((12, 2))
        assert (r_sea + (g_sea << 8)) == 0
        assert kind_sea == 0

        # Paint owner -> BBB and verify state + world map reflect live in-memory edit
        painted = ws.rpc_set_state_owner({"state_id": 1, "tag": "BBB", "add_core": True})
        assert painted["state"]["owner"] == "BBB"
        assert "BBB" in painted["state"]["cores"]
        wm2 = ws.rpc_get_world_map({})
        assert wm2["states"]["1"]["owner"] == "BBB"
        assert wm2["country_colors"]["BBB"] == [200, 80, 70]

    def test_cross_domain_ai_event_proposal_accept_and_single_undo(self, tmp_path: Path) -> None:
        from h4s_backend.agent_service import _extract_json_object, detect_cli_providers

        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_focus_tree({"tree_id": "lux_focus", "country_tag": "LUX"})
        ws.rpc_create_focus(
            {
                "tree_id": "lux_focus",
                "focus_id": "LUX_new_beginning",
                "title": "A New Direction",
                "x": 4,
                "y": 0,
            }
        )

        # Prompt matching the real user scenario: focus reward triggering a lore event
        prop = ws.rpc_agent_propose(
            {
                "tree_id": "lux_focus",
                "selected_focus_id": "LUX_new_beginning",
                "prompt": "the reward should be an event triggering that explains how the lux killer got his name",
            }
        )
        assert len(prop["proposed_events"]) == 1
        ev_id = prop["proposed_events"][0]["event_id"]
        assert ev_id == "lux.1"
        assert len(prop["proposed_events"][0]["options"]) >= 2
        assert prop["pill_additions"][0]["pills"][0]["token"] == "country_event"
        assert prop["pill_additions"][0]["pills"][0]["params"]["id"] == "lux.1"

        # Dry-run must NOT have created the event on the live mod yet
        assert ws.rpc_get_mod_overview({})["overview"]["events"] == []

        # Accept applies BOTH the focus reward AND creates the event + lore in one step
        accepted = ws.rpc_agent_accept({"proposal_id": prop["proposal_id"]})
        assert "lux.1" in accepted["created_events"]
        assert any(e["id"] == "lux.1" for e in accepted["overview"]["events"])
        ev_detail = ws.rpc_get_event({"event_id": "lux.1"})
        assert ev_detail["desc_text"]
        assert len(ev_detail["options"]) >= 2

        # Single Ctrl+Z undoes BOTH the created event AND the focus reward update
        undone = ws.rpc_undo({"active_tree_id": "lux_focus"})
        assert undone["overview"]["events"] == []
        focus_after = next(f for f in undone["tree"]["focuses"] if f["id"] == "LUX_new_beginning")
        assert focus_after["reward_pills"] == []

        # Verify robust CLI output JSON extraction & CLI provider discovery shape
        providers = detect_cli_providers()
        assert {p["id"] for p in providers} == {
            "t3_code",
            "claude_cli",
            "codex_cli",
            "gemini_cli",
            "opencode_cli",
        }
        assert _extract_json_object('{"response": "```json\\n{\\"explanation\\": \\"ok\\", \\"operations\\": []}\\n```"}') == {
            "explanation": "ok",
            "operations": [],
        }
        assert _extract_json_object('Thinking...\n{"explanation": "done", "operations": [{"op": "create_event"}]}') == {
            "explanation": "done",
            "operations": [{"op": "create_event"}],
        }

    def test_delete_mod_removes_folder_descriptor_and_blocks_unsafe_paths(self, tmp_path: Path) -> None:
        import pytest

        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        mods_dir = tmp_path / "user_mods"
        ws.rpc_create_mod(
            {
                "name": "Temp Test Mod",
                "folder_name": "temp_test_mod",
                "parent_dir": str(mods_dir),
            }
        )
        mod_root = mods_dir / "temp_test_mod"
        launcher_desc = mods_dir / "temp_test_mod.mod"
        assert mod_root.is_dir()
        assert launcher_desc.is_file()

        res = ws.rpc_delete_mod({"mod_path": str(mod_root)})
        assert res["deleted_name"] == "Temp Test Mod"
        assert res["closed_active"] is True
        assert not mod_root.exists()
        assert not launcher_desc.exists()
        assert ws.mod is None

        # Non-mod folder without descriptor.mod must be rejected
        plain_dir = tmp_path / "not_a_mod"
        plain_dir.mkdir()
        with pytest.raises(ValueError):
            ws.rpc_delete_mod({"mod_path": str(plain_dir)})

        # Unopened mod outside known local mod dirs must be rejected
        stray_mod = tmp_path / "stray_mod"
        stray_mod.mkdir()
        (stray_mod / "descriptor.mod").write_text('name="Stray"\n', encoding="utf-8")
        with pytest.raises(PermissionError):
            ws.rpc_delete_mod({"mod_path": str(stray_mod)})

    def test_creative_companion_chat_read_only_with_and_without_mod(self, tmp_path: Path) -> None:
        from h4s_backend.agent_service import _clean_cli_chat_output

        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None

        # Works even with no mod open (brainstorming a new mod concept)
        res_empty = ws.rpc_agent_chat(
            {"messages": [{"role": "user", "content": "Help me brainstorm a cold war mod"}]}
        )
        assert res_empty["reply"]
        assert "No mod open" in res_empty["context_summary"]

        # Works with an open mod and never mutates it
        mod_root = _make_test_mod(tmp_path)
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_focus_tree({"tree_id": "lux_focus", "country_tag": "LUX"})
        ws.rpc_create_event({"event_id": "lux.1", "title": "The Lux Killer"})
        ws.rpc_save_mod({})

        res_mod = ws.rpc_agent_chat(
            {
                "messages": [
                    {
                        "role": "user",
                        "content": "hey how can i add on to this story and make it feel realistic?",
                    }
                ],
                "active_domain": "events",
            }
        )
        assert "Demo Alpha Mod" in res_mod["context_summary"]
        assert "1 event" in res_mod["context_summary"]
        assert ws._workspace_meta()["has_unsaved_changes"] is False

        # Banner cleaner removes Claude sign-in warning / OpenCode banner cleanly
        assert (
            _clean_cli_chat_output(
                "claude_cli",
                "Warning: this sign-in can end at any time\n\nGreat idea for Luxembourg!",
            )
            == "Great idea for Luxembourg!"
        )
        assert (
            _clean_cli_chat_output(
                "opencode_cli",
                "\n> build · seaglass-alpha-free\nHere are 3 directions.",
            )
            == "Here are 3 directions."
        )

    def test_settings_preserve_blank_cli_default_model_and_discover_catalog(self, tmp_path: Path) -> None:
        settings_file = tmp_path / "studio2.json"
        ws = StudioWorkspace(settings_path=settings_file)
        ws.rpc_update_settings({"ai": {"provider": "codex_cli", "model": ""}})

        # Reload into fresh StudioWorkspace: blank CLI default must NOT snap back to gpt-4.1-mini
        ws2 = StudioWorkspace(settings_path=settings_file)
        loaded = ws2.rpc_get_settings({})
        assert loaded["ai"]["provider"] == "codex_cli"
        assert loaded["ai"]["model"] == ""
        assert "t3_code" in loaded["ai"]["available_models"]
        t3_ids = {m["id"] for m in loaded["ai"]["available_models"]["t3_code"]}
        assert "antigravity::gemini-4-neon" in t3_ids
        assert "antigravity::gemini-4-carbon" in t3_ids
        assert "antigravity::gemini-4-hydrogen" in t3_ids
        assert "claudeAgent::claude-opus-5-5" in t3_ids
        assert "codex_cli" in loaded["ai"]["available_models"]
        assert "claude_cli" in loaded["ai"]["available_models"]
        assert loaded["ai"]["available_models"]["codex_cli"][0]["id"] == ""

        # Stale legacy gpt-4.1-mini saved under a CLI provider auto-clears to ""
        settings_file.write_text(
            json.dumps({"ai": {"provider": "codex_cli", "model": "gpt-4.1-mini"}}),
            encoding="utf-8",
        )
        ws3 = StudioWorkspace(settings_path=settings_file)
        assert ws3.rpc_get_settings({})["ai"]["model"] == ""

    def test_mod_wide_builder_without_selected_focus_or_tree(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.agent.config.provider = "offline"
        ws.rpc_open_mod({"mod_path": str(mod_root)})

        # Empty mod: NO focus tree and NO selected focus
        assert ws.rpc_list_focus_trees({}) == []

        prop = ws.rpc_agent_propose(
            {
                "tree_id": None,
                "selected_focus_id": None,
                "prompt": "Create a new focus tree and opening focus for our mod",
            }
        )
        assert prop["tree_id"] == "mod_focus"
        assert len(prop["proposed_trees"]) == 1
        assert len(prop["ghost_focuses"]) == 1
        # Dry-run must NOT mutate live mod yet
        assert ws.rpc_list_focus_trees({}) == []

        accepted = ws.rpc_agent_accept({"proposal_id": prop["proposal_id"]})
        assert len(accepted["trees"]) == 1
        assert accepted["tree"] is not None
        assert len(accepted["tree"]["focuses"]) == 1

        # Single undo cleanly removes both the created focus tree and focus
        undone = ws.rpc_undo({"tree_id": None})
        assert undone["trees"] == []

    def test_mod_wide_multi_domain_proposal_accept_undo_redo(
        self, tmp_path: Path, monkeypatch: object
    ) -> None:
        import h4s_backend.agent_service as agent_mod

        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})

        # Simulate an LLM building a full cross-domain package from brainstorm text with NO focus selected
        operations = [
            {
                "op": "create_country",
                "tag": "LXR",
                "name": "Republic of Luxia",
                "ruling_party": "neutrality",
                "color": [95, 130, 175],
            },
            {
                "op": "create_focus_tree",
                "tree_id": "lxr_tree",
                "country_tag": "LXR",
            },
            {
                "op": "set_state_owner",
                "state_id": 8,
                "tag": "LXR",
            },
            {
                "op": "create_event",
                "event_id": "lxr.1",
                "title": "The Night of the Lanterns",
                "description": "Rumors sweep the capital as the mysterious Lux Killer leaves a signed manifesto on the palace steps.",
                "is_triggered_only": True,
                "options": [
                    {
                        "name": "Launch a quiet inquiry",
                        "effect_pills": [{"kind": "scalar", "token": "add_political_power", "params": {"value": 35}}],
                    },
                    {
                        "name": "Impose martial curfew",
                        "effect_pills": [{"kind": "scalar", "token": "add_stability", "params": {"value": 0.05}}],
                    },
                ],
            },
            {
                "op": "add_focus",
                "tree_id": "lxr_tree",
                "id": "LXR_investigate_manifesto",
                "title": "Investigate the Manifesto",
                "description": "Unravel how the Lux Killer earned his infamous name.",
                "x": 4,
                "y": 0,
                "cost": 5,
                "icon": "GFX_goal_generic_intelligence_exchange",
                "reward_pills": [
                    {"kind": "block", "token": "country_event", "params": {"id": "lxr.1", "days": 1}}
                ],
            },
            {
                "op": "create_idea",
                "idea_id": "lxr_uneasy_streets",
                "name": "Uneasy Streets",
                "description": "Citizens bar their doors after sunset.",
                "modifiers": {"stability_factor": -0.05, "political_power_gain": 0.1},
            },
            {
                "op": "create_decision",
                "category_id": "lxr_investigation_cat",
                "decision_id": "lxr_sweep_docks",
                "name": "Sweep the River Docks",
                "description": "Send detectives to question night watchmen.",
                "cost": 25,
                "days_remove": 14,
            },
            {
                "op": "create_character",
                "character_id": "LXR_inspector_voss",
                "name": "Henri Voss",
                "country_tag": "LXR",
                "role_type": "country_leader",
                "ideology": "despotism",
                "description": "Chief Magistrate determined to restore order.",
            },
        ]

        monkeypatch.setattr(  # type: ignore[attr-defined]
            agent_mod,
            "_call_cli_provider",
            lambda _cfg, _ctx, _prompt: (
                "Created Republic of Luxia with its focus tree, intro lore event, spirit, decision, and leader.",
                operations,
            ),
        )
        ws.agent.config.provider = "t3_code"

        prop = ws.rpc_agent_propose(
            {
                "tree_id": None,
                "selected_focus_id": None,
                "prompt": "Build the entire Luxia opening package from our brainstorm",
            }
        )
        assert prop["operation_count"] == 8
        assert prop["proposed_states"] == []
        assert any("state #8" in w.lower() for w in prop["validation_warnings"])
        assert [c["tag"] for c in prop["proposed_countries"]] == ["LXR"]
        assert [t["tree_id"] for t in prop["proposed_trees"]] == ["lxr_tree"]
        assert [f["id"] for f in prop["ghost_focuses"]] == ["LXR_investigate_manifesto"]
        assert [e["event_id"] for e in prop["proposed_events"]] == ["lxr.1"]
        assert [i["idea_id"] for i in prop["proposed_ideas"]] == ["lxr_uneasy_streets"]
        assert [d["decision_id"] for d in prop["proposed_decisions"]] == ["lxr_sweep_docks"]
        assert [c["character_id"] for c in prop["proposed_characters"]] == ["LXR_inspector_voss"]

        # Dry-run safety: live mod must still be completely untouched
        ov_before = ws.rpc_get_mod_overview({})["overview"]
        assert ov_before["countries"] == []
        assert ov_before["events"] == []
        assert ov_before["ideas"] == []
        assert ov_before["characters"] == []

        accepted = ws.rpc_agent_accept({"proposal_id": prop["proposal_id"]})
        assert "LXR" in accepted["created_countries"]
        assert "lxr_tree" in accepted["created_trees"]
        assert "lxr.1" in accepted["created_events"]
        assert "lxr_uneasy_streets" in accepted["created_ideas"]
        assert "lxr_sweep_docks" in accepted["created_decisions"]
        assert "LXR_inspector_voss" in accepted["created_characters"]

        ov = accepted["overview"]
        assert any(c["tag"] == "LXR" for c in ov["countries"])
        assert any(e["id"] == "lxr.1" for e in ov["events"])
        assert any(i["id"] == "lxr_uneasy_streets" for i in ov["ideas"])
        assert any(c["id"] == "LXR_inspector_voss" for c in ov["characters"])
        assert any(d["id"] == "lxr_sweep_docks" for d in ov["decisions"])

        # Single Ctrl+Z reverts the entire 7-op cross-domain batch
        undone = ws.rpc_undo({"tree_id": "lxr_tree"})
        assert undone["trees"] == []
        assert undone["overview"]["countries"] == []
        assert undone["overview"]["events"] == []
        assert undone["overview"]["ideas"] == []
        assert undone["overview"]["characters"] == []

        # Single Ctrl+Y restores the entire batch
        redone = ws.rpc_redo({"tree_id": "lxr_tree"})
        assert len(redone["trees"]) == 1
        assert any(c["tag"] == "LXR" for c in redone["overview"]["countries"])
        assert any(e["id"] == "lxr.1" for e in redone["overview"]["events"])
        assert any(c["id"] == "LXR_inspector_voss" for c in redone["overview"]["characters"])

    def test_lazy_icon_resolver_handles_nested_blocks_and_defers_disk_resolution(
        self, tmp_path: Path
    ) -> None:
        from PIL import Image
        from h4s_backend.focus_service import IconResolver

        mod_root = _make_test_mod(tmp_path)
        iface = mod_root / "interface"
        iface.mkdir()
        goals = mod_root / "gfx" / "interface" / "goals"
        goals.mkdir(parents=True)

        # Create one real PNG texture; leave 200 sprites pointing to uncreated files
        real_tex = goals / "goal_test_real.png"
        Image.new("RGBA", (16, 16), (180, 40, 40, 255)).save(real_tex)

        lines = ["spriteTypes = {"]
        lines.append(
            '  # spriteType = { name = "GFX_goal_commented" texturefile = "gfx/interface/goals/fake.png" }'
        )
        lines.append(
            '  frameAnimatedSpriteType = {\n'
            '    name = "GFX_goal_nested_anim"\n'
            '    texturefile = "gfx\\\\interface\\\\goals\\\\goal_test_real.png"\n'
            '    animation = { animationmaskfile = "gfx/mask.dds" animationtexturefile = "gfx/tex.dds" }\n'
            '  }'
        )
        lines.append(
            '  spriteType = { name = "GFX_goal_nested_anim_shine" texturefile = "gfx/interface/goals/goal_test_real.png" }'
        )
        for i in range(200):
            lines.append(
                f'  spriteType = {{ name = "GFX_goal_unused_{i}" texturefile = "gfx/interface/goals/missing_{i}.dds" }}'
            )
        lines.append("}")
        (iface / "goals.gfx").write_text("\n".join(lines), encoding="utf-8")

        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root), "include_overview": False})
        icons = IconResolver(ws._require_mod())

        # Building sprite index must NOT eagerly stat/resolve all 200+ sprite texture files
        idx = icons._build_sprite_index()
        assert "GFX_goal_nested_anim" in idx
        assert "GFX_goal_nested_anim_shine" not in idx
        assert "GFX_goal_commented" not in idx
        assert len(icons._path_cache) == 0

        # Resolving one sprite only touches that sprite's texture path
        uri = icons.resolve_data_uri("GFX_goal_nested_anim", max_size=32)
        assert uri is not None and uri.startswith("data:image/png;base64,")
        assert len(icons._path_cache) == 1

        # Searching icons skips missing files and returns valid ones
        hits = icons.search_goal_icons("nested_anim", limit=10)
        assert len(hits) == 1
        assert hits[0]["name"] == "GFX_goal_nested_anim"
        assert hits[0]["source"] == "mod"

    def test_deferred_open_mod_and_chunked_overview_hydration(self, tmp_path: Path) -> None:
        mod_root = _make_test_mod(tmp_path)
        ws = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws.hoi4_install = None
        ws.rpc_open_mod({"mod_path": str(mod_root)})
        ws.rpc_create_country({"tag": "ROM", "name": "Roman Republic", "ruling_party": "neutrality"})
        ws.rpc_create_event({"event_id": "rom.1", "title": "Senate Convenes"})
        ws.rpc_create_idea({"idea_id": "rom_legions", "name": "Roman Legions"})
        ws.rpc_save_mod({})

        # Re-open with include_overview=False for instant mod opening
        ws2 = StudioWorkspace(settings_path=tmp_path / "studio2.json")
        ws2.hoi4_install = None
        fast = ws2.rpc_open_mod({"mod_path": str(mod_root), "include_overview": False})
        assert fast["overview_loaded"] is False
        assert fast["overview"]["countries"] == []
        assert fast["overview"]["events"] == []
        assert fast["overview"]["ideas"] == []
        assert len(fast["overview"]["modifier_catalog"]) > 0

        # Hydrate domains in independent chunks
        chunk1 = ws2.rpc_get_mod_overview({"domains": ["events", "ideas"]})
        assert set(chunk1["overview"].keys()) == {"events", "ideas"}
        assert any(e["id"] == "rom.1" for e in chunk1["overview"]["events"])
        assert any(i["id"] == "rom_legions" for i in chunk1["overview"]["ideas"])

        chunk2 = ws2.rpc_get_mod_overview({"domains": ["countries"]})
        assert set(chunk2["overview"].keys()) == {"countries"}
        assert any(c["tag"] == "ROM" for c in chunk2["overview"]["countries"])
