#!/usr/bin/env python3
"""
Pre-flight safety check for cloudflare/api-worker.ts monolith-split extractions.

Root cause this tool exists to prevent (occurred in Slice S11 and again in
Slice S13): a range of lines is judged "exclusive" to the slice being
extracted based on manually remembering which named functions were checked,
but a *shared* function's definition has physically shifted into the middle
of that range (because earlier slices removed surrounding lines), and it
gets deleted along with the exclusive code. `npm run typecheck` catches the
resulting TS2304 errors, but only *after* the deletion has already happened.

This script scans every top-level declaration (function/const/type) inside
one or more candidate deletion ranges and reports, for each one, whether it
is referenced ANYWHERE OUTSIDE those ranges in the same file. Any such
declaration is UNSAFE to delete outright — it must either be excluded from
the range or become an injected dependency.

Usage:
    python3 scripts/dev/verify-extraction-range.py cloudflare/api-worker.ts \
        37532-37626 39234-39355 39566-40228

Exit code is non-zero if any UNSAFE declaration is found, so this can also
be wired into a pre-delete checklist step.
"""
import re
import sys

DECL_PATTERN = re.compile(
    r"^(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*[(<]"
    r"|^(?:export\s+)?const\s+(\w+)\s*[:=]"
    r"|^(?:export\s+)?type\s+(\w+)\s*[<=]",
)


def parse_ranges(args):
    ranges = []
    for arg in args:
        start_s, end_s = arg.split("-")
        start, end = int(start_s), int(end_s)
        if start > end:
            raise ValueError(f"invalid range {arg}: start > end")
        ranges.append((start, end))
    ranges.sort()
    return ranges


def in_any_range(line_no, ranges):
    return any(start <= line_no <= end for start, end in ranges)


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)

    path = sys.argv[1]
    ranges = parse_ranges(sys.argv[2:])

    with open(path, "r", encoding="utf-8") as f:
        lines = f.readlines()

    total_lines = len(lines)
    for start, end in ranges:
        if end > total_lines:
            print(f"ERROR: range {start}-{end} exceeds file length {total_lines}")
            sys.exit(2)

    declarations = []  # (name, def_line, kind)
    for idx, line in enumerate(lines, start=1):
        if not in_any_range(idx, ranges):
            continue
        m = DECL_PATTERN.match(line)
        if not m:
            continue
        name = m.group(1) or m.group(2) or m.group(3)
        kind = "function" if m.group(1) else ("const" if m.group(2) else "type")
        declarations.append((name, idx, kind))

    if not declarations:
        print("No top-level declarations found in the given ranges. Nothing to check.")
        sys.exit(0)

    print(f"Found {len(declarations)} top-level declaration(s) in the given ranges:\n")

    unsafe = []
    for name, def_line, kind in declarations:
        pattern = re.compile(r"\b" + re.escape(name) + r"\b")
        usage_lines = [idx for idx, line in enumerate(lines, start=1) if pattern.search(line)]
        outside_lines = [idx for idx in usage_lines if not in_any_range(idx, ranges)]

        status = "UNSAFE (used outside range)" if outside_lines else "safe to delete"
        print(f"  [{kind}] {name} (defined at line {def_line}): {status}")

        if outside_lines:
            preview = outside_lines[:5]
            more = f" (+{len(outside_lines) - 5} more)" if len(outside_lines) > 5 else ""
            print(f"      referenced outside range at lines: {preview}{more}")
            unsafe.append(name)

    print()
    if unsafe:
        print(f"RESULT: {len(unsafe)} declaration(s) are UNSAFE to delete as-is:")
        for name in unsafe:
            print(f"  - {name}")
        print(
            "\nEither exclude these lines from the deletion range and keep them in the\n"
            "monolith as injected dependencies, or confirm the 'outside' references are\n"
            "themselves being deleted/moved in the same change."
        )
        sys.exit(1)

    print("RESULT: all declarations in range are safe to delete (no external references).")
    sys.exit(0)


if __name__ == "__main__":
    main()
