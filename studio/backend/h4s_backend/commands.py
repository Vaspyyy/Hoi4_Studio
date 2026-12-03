"""Command-pattern Undo/Redo journal over hoi4-agent-sdk (O(1), never deepcopy)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable

from hoi4 import Focus, Mod
from hoi4.focus_layout import resolve_focus_positions


@dataclass
class CommandEntry:
    label: str
    redo_fn: Callable[[Mod], None]
    undo_fn: Callable[[Mod], None]
    affected_tree_id: str | None = None
    affected_focus_id: str | None = None


def _normalize_prereqs(raw: Any) -> list[list[str]]:
    if not raw:
        return []
    out: list[list[str]] = []
    for entry in raw:
        if isinstance(entry, str):
            out.append([entry])
        else:
            grp = [str(x) for x in entry if x]
            if grp:
                out.append(grp)
    return out


def _normalize_mx(raw: Any) -> list[list[str]]:
    if not raw:
        return []
    out: list[list[str]] = []
    for entry in raw:
        if isinstance(entry, str):
            out.append([entry])
        else:
            grp = [str(x) for x in entry if x]
            if grp:
                out.append(grp)
    return out


@dataclass
class CommandJournal:
    """Lightweight undo/redo stack keeping interactive editing fast even on mega-mods."""

    undo_stack: list[CommandEntry] = field(default_factory=list)
    redo_stack: list[CommandEntry] = field(default_factory=list)
    saved_depth: int = 0

    def reset(self) -> None:
        self.undo_stack.clear()
        self.redo_stack.clear()
        self.saved_depth = 0

    def mark_saved(self) -> None:
        self.saved_depth = len(self.undo_stack)

    @property
    def is_dirty(self) -> bool:
        return len(self.undo_stack) != self.saved_depth

    def execute(self, mod: Mod, entry: CommandEntry) -> None:
        entry.redo_fn(mod)
        self.undo_stack.append(entry)
        self.redo_stack.clear()

    def undo(self, mod: Mod) -> CommandEntry | None:
        if not self.undo_stack:
            return None
        entry = self.undo_stack.pop()
        entry.undo_fn(mod)
        self.redo_stack.append(entry)
        return entry

    def redo(self, mod: Mod) -> CommandEntry | None:
        if not self.redo_stack:
            return None
        entry = self.redo_stack.pop()
        entry.redo_fn(mod)
        self.undo_stack.append(entry)
        return entry

    def state_dict(self) -> dict[str, Any]:
        return {
            "can_undo": bool(self.undo_stack),
            "can_redo": bool(self.redo_stack),
            "undo_label": self.undo_stack[-1].label if self.undo_stack else None,
            "redo_label": self.redo_stack[-1].label if self.redo_stack else None,
            "undo_count": len(self.undo_stack),
            "redo_count": len(self.redo_stack),
            "is_dirty": self.is_dirty,
            "history": [e.label for e in reversed(self.undo_stack[-25:])],
        }


def make_move_focus_command(
    mod: Mod,
    tree_id: str,
    focus_id: str,
    target_abs_x: int,
    target_abs_y: int,
) -> CommandEntry:
    """Move a focus to an absolute grid coordinate, respecting relative_position_id."""
    tree = mod.get_focus_tree(tree_id, include_vanilla=False)
    focus = mod.get_focus(tree_id, focus_id, include_vanilla=False)
    old_x, old_y = focus.x, focus.y

    if focus.relative_position_id:
        layout = resolve_focus_positions(tree)
        anchor_pos = layout.positions.get(focus.relative_position_id)
        if anchor_pos is not None:
            new_x = target_abs_x - anchor_pos[0]
            new_y = target_abs_y - anchor_pos[1]
        else:
            new_x, new_y = target_abs_x, target_abs_y
    else:
        new_x, new_y = target_abs_x, target_abs_y

    def redo(m: Mod) -> None:
        m.update_focus(tree_id, focus_id, x=new_x, y=new_y)

    def undo(m: Mod) -> None:
        m.update_focus(tree_id, focus_id, x=old_x, y=old_y)

    return CommandEntry(
        label=f"Move {focus_id} to ({target_abs_x}, {target_abs_y})",
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_id,
    )


def make_update_focus_fields_command(
    mod: Mod,
    tree_id: str,
    focus_id: str,
    updates: dict[str, Any],
    *,
    label: str | None = None,
) -> CommandEntry:
    focus = mod.get_focus(tree_id, focus_id, include_vanilla=False)
    allowed = {
        "x",
        "y",
        "cost",
        "icon",
        "relative_position_id",
        "prerequisites",
        "mutually_exclusive",
        "completion_reward",
    }
    clean_updates = {k: v for k, v in updates.items() if k in allowed}
    previous = {k: getattr(focus, k) for k in clean_updates}
    # Deep-copy list fields so subsequent edits don't alias undo snapshots.
    for k in ("prerequisites", "mutually_exclusive"):
        if k in previous and previous[k] is not None:
            previous[k] = [list(g) if isinstance(g, (list, tuple)) else g for g in previous[k]]

    def redo(m: Mod) -> None:
        m.update_focus(tree_id, focus_id, **clean_updates)

    def undo(m: Mod) -> None:
        m.update_focus(tree_id, focus_id, **previous)

    desc = label or f"Edit {focus_id} ({', '.join(sorted(clean_updates))})"
    return CommandEntry(
        label=desc,
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_id,
    )


def make_update_focus_loc_command(
    mod: Mod,
    tree_id: str,
    focus_id: str,
    title: str,
    description: str,
) -> CommandEntry:
    old_title = mod.get_loc(focus_id, include_vanilla=False, default=None)
    old_desc = mod.get_loc(f"{focus_id}_desc", include_vanilla=False, default=None)
    prev_title = old_title if isinstance(old_title, str) else ""
    prev_desc = old_desc if isinstance(old_desc, str) else ""

    def redo(m: Mod) -> None:
        m.set_focus_loc(focus_id, title, description)

    def undo(m: Mod) -> None:
        m.set_focus_loc(focus_id, prev_title, prev_desc)

    return CommandEntry(
        label=f"Rename {focus_id} -> '{title}'",
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_id,
    )


def make_create_focus_command(
    mod: Mod,
    tree_id: str,
    focus: Focus,
    title: str,
    description: str,
) -> CommandEntry:
    def redo(m: Mod) -> None:
        m.add_focus(tree_id, focus)
        if title or description:
            m.set_focus_loc(focus.id, title or focus.id, description)

    def undo(m: Mod) -> None:
        m.remove_focus(tree_id, focus.id)

    return CommandEntry(
        label=f"Add focus {focus.id} at ({focus.x}, {focus.y})",
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus.id,
    )


def make_delete_focus_command(mod: Mod, tree_id: str, focus_id: str) -> CommandEntry:
    tree = mod.get_focus_tree(tree_id, include_vanilla=False)
    target = mod.get_focus(tree_id, focus_id, include_vanilla=False)
    saved_focus = Focus(
        id=target.id,
        icon=target.icon,
        x=target.x,
        y=target.y,
        cost=target.cost,
        prerequisites=_normalize_prereqs(target.prerequisites),
        mutually_exclusive=_normalize_mx(target.mutually_exclusive),
        relative_position_id=target.relative_position_id,
        completion_reward=target.completion_reward,
        available=target.available,
        bypass=target.bypass,
        ai_will_do=target.ai_will_do,
        kind=target.kind,
    )

    # Record every sibling referencing this focus so we clean up dangling links and restore on undo.
    cleanup_map: list[tuple[str, list[list[str]], list[list[str]], list[list[str]], list[list[str]]]] = []
    for sib in tree.focuses:
        if sib.id == focus_id:
            continue
        old_pre = _normalize_prereqs(sib.prerequisites)
        new_pre = [[p for p in grp if p != focus_id] for grp in old_pre]
        new_pre = [grp for grp in new_pre if grp]
        old_mx = _normalize_mx(sib.mutually_exclusive)
        new_mx = [[p for p in grp if p != focus_id] for grp in old_mx]
        new_mx = [grp for grp in new_mx if grp]
        if new_pre != old_pre or new_mx != old_mx:
            cleanup_map.append((sib.id, old_pre, new_pre, old_mx, new_mx))

    def redo(m: Mod) -> None:
        for sib_id, _op, new_pre, _om, new_mx in cleanup_map:
            m.update_focus(tree_id, sib_id, prerequisites=new_pre, mutually_exclusive=new_mx)
        m.remove_focus(tree_id, focus_id)

    def undo(m: Mod) -> None:
        m.add_focus(tree_id, saved_focus)
        for sib_id, old_pre, _np, old_mx, _nm in cleanup_map:
            m.update_focus(tree_id, sib_id, prerequisites=old_pre, mutually_exclusive=old_mx)

    return CommandEntry(
        label=f"Delete focus {focus_id}",
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_id,
    )


def make_toggle_prerequisite_command(
    mod: Mod,
    tree_id: str,
    source_id: str,
    target_id: str,
    *,
    or_mode: bool = False,
) -> CommandEntry:
    if source_id == target_id:
        raise ValueError("A focus cannot be its own prerequisite.")
    target = mod.get_focus(tree_id, target_id, include_vanilla=False)
    old_pre = _normalize_prereqs(target.prerequisites)

    already_present = any(source_id in grp for grp in old_pre)
    if already_present:
        new_pre = [[p for p in grp if p != source_id] for grp in old_pre]
        new_pre = [grp for grp in new_pre if grp]
        action = f"Unlink prerequisite {source_id} -> {target_id}"
    else:
        new_pre = [list(g) for g in old_pre]
        if or_mode and new_pre:
            new_pre[-1].append(source_id)
        else:
            new_pre.append([source_id])
        action = f"Link prerequisite {source_id} -> {target_id}"

    def redo(m: Mod) -> None:
        m.update_focus(tree_id, target_id, prerequisites=new_pre)

    def undo(m: Mod) -> None:
        m.update_focus(tree_id, target_id, prerequisites=old_pre)

    return CommandEntry(
        label=action,
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=target_id,
    )


def make_toggle_mutually_exclusive_command(
    mod: Mod,
    tree_id: str,
    focus_a_id: str,
    focus_b_id: str,
) -> CommandEntry:
    if focus_a_id == focus_b_id:
        raise ValueError("Cannot mark a focus mutually exclusive with itself.")
    fa = mod.get_focus(tree_id, focus_a_id, include_vanilla=False)
    fb = mod.get_focus(tree_id, focus_b_id, include_vanilla=False)
    old_a = _normalize_mx(fa.mutually_exclusive)
    old_b = _normalize_mx(fb.mutually_exclusive)

    linked = any(focus_b_id in grp for grp in old_a) or any(focus_a_id in grp for grp in old_b)
    if linked:
        new_a = [g for g in ([x for x in grp if x != focus_b_id] for grp in old_a) if g]
        new_b = [g for g in ([x for x in grp if x != focus_a_id] for grp in old_b) if g]
        label = f"Remove mutual exclusion {focus_a_id} <-> {focus_b_id}"
    else:
        new_a = [list(g) for g in old_a] + [[focus_b_id]]
        new_b = [list(g) for g in old_b] + [[focus_a_id]]
        label = f"Set mutually exclusive {focus_a_id} <-> {focus_b_id}"

    def redo(m: Mod) -> None:
        m.update_focus(tree_id, focus_a_id, mutually_exclusive=new_a)
        m.update_focus(tree_id, focus_b_id, mutually_exclusive=new_b)

    def undo(m: Mod) -> None:
        m.update_focus(tree_id, focus_a_id, mutually_exclusive=old_a)
        m.update_focus(tree_id, focus_b_id, mutually_exclusive=old_b)

    return CommandEntry(
        label=label,
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_a_id,
    )


def make_compound_command(
    label: str,
    entries: list[CommandEntry],
    *,
    tree_id: str | None = None,
    focus_id: str | None = None,
) -> CommandEntry:
    def redo(m: Mod) -> None:
        for e in entries:
            e.redo_fn(m)

    def undo(m: Mod) -> None:
        for e in reversed(entries):
            e.undo_fn(m)

    return CommandEntry(
        label=label,
        redo_fn=redo,
        undo_fn=undo,
        affected_tree_id=tree_id,
        affected_focus_id=focus_id,
    )
