"""Schedule parsers and authenticated HTTP/CLI entry points.

Gmail ingestion delegates to python/schedule_sync.py: all recent matching UIDs
are processed with validated, transactional MongoDB writes and success receipts.
The --poll-showup entry point retains the independent Google Sheet poller.
Environment: MONGODB_URI, optional MONGODB_DB (compiler2), GMAIL_USER/GMAIL_PASS;
HTTP calls additionally require SYNC_SECRET.
"""

from __future__ import annotations

import base64
import email
import hmac
import imaplib
import json
import os
import re
import shutil
import ssl
import io
import sys
import subprocess
import tempfile
import pypdf
from datetime import datetime, timezone
from email.header import decode_header
from http.server import BaseHTTPRequestHandler
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import unquote
from urllib.request import Request, urlopen

# Keep imports working from both the CLI and the Vercel function.
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "python"))
from seating_rooms import TIME as SEATING_TIME, parse_pdf as parse_exam_rooms, time_range as seating_time_range
try:
    from db import store as _store
except ImportError:  # Pure parsing remains usable without storage dependencies
    _store = None

# ── Constants ────────────────────────────────────────────────────────────────

GMAIL_IMAP_HOST = "imap.gmail.com"
GMAIL_IMAP_PORT = 993
# Subject keyword -> (kind label, JSON output path). Matched case-insensitively
# against the email subject; kept broad so "Seating Plan", "seatingplan",
# "Schedule of Final Examination", etc. all match.
SUBJECT_ROUTES: dict[str, tuple[str, str]] = {
    "seating": ("seating", "db/seating/plan.json"),
    "schedule": ("exam_schedule", "db/exams/computing.json"),
    "showup": ("showup_schedule", "db/showup/computing.json"),
}

# For the multi-school xlsx routes, the per-school output path is
# db/{prefix}-{school}.json — this maps kind -> that filename prefix.
SCHEDULE_FILE_PREFIX: dict[str, str] = {
    "exam_schedule": "exam-schedule",
    "showup_schedule": "showup-schedule",
}

# Column header aliases → canonical JSON field names
FIELD_ALIASES: dict[str, str] = {
    "name": "name",
    "student name": "name",
    "student": "name",
    "nuid": "nuid",
    "nu id": "nuid",
    "nu-id": "nuid",
    "id": "nuid",
    "roll": "nuid",
    "roll no": "nuid",
    "roll number": "nuid",
    "paper": "paper",
    "subject": "paper",
    "course": "paper",
    "exam": "paper",
    "paper name": "paper",
    "time": "time",
    "exam time": "time",
    "slot": "time",
    "class": "class",
    "room": "class",
    "hall": "class",
    "venue": "class",
    "class room": "class",
    "classroom": "class",
    "seat": "seat",
    "seat no": "seat",
    "seat number": "seat",
    "seatno": "seat",
    "position": "seat",
}

KV_ALIASES: dict[str, str] = {
    "name": "name",
    "student name": "name",
    "nuid": "nuid",
    "nu id": "nuid",
    "nu-id": "nuid",
    "roll": "nuid",
    "paper": "paper",
    "subject": "paper",
    "course": "paper",
    "time": "time",
    "class": "class",
    "room": "class",
    "hall": "class",
    "seat": "seat",
    "seat no": "seat",
    "seat number": "seat",
}


# ── Response helpers ───────────────────────────────────────────────────────────

def json_response(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload, indent=2).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


# ── Gmail IMAP & PDF Extraction ─────────────────────────────────────────────────

def decode_mime_header(value: str) -> str:
    """Decode RFC 2047 encoded email headers into a plain string."""
    parts = decode_header(value or "")
    decoded: list[str] = []
    for fragment, charset in parts:
        if isinstance(fragment, bytes):
            decoded.append(fragment.decode(charset or "utf-8", errors="replace"))
        else:
            decoded.append(fragment)
    return "".join(decoded).strip()


def extract_pdf_text(payload: bytes) -> str:
    """Extract text from a PDF, preserving column layout.

    FAST seating sheets are two-column positional tables, so column layout must
    be kept. Prefer `pdftotext -layout` (poppler); fall back to pypdf's layout
    mode if the binary isn't present (e.g. on Vercel).
    """
    if shutil.which("pdftotext"):
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
                tmp.write(payload)
                tmp_path = tmp.name
            result = subprocess.run(
                ["pdftotext", "-layout", tmp_path, "-"],
                capture_output=True, timeout=60,
            )
            if result.returncode == 0 and result.stdout.strip():
                return result.stdout.decode("utf-8", errors="replace")
        except Exception:
            pass
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    text_content = []
    try:
        reader = pypdf.PdfReader(io.BytesIO(payload))
        for page in reader.pages:
            try:
                page_text = page.extract_text(extraction_mode="layout")
            except TypeError:
                page_text = page.extract_text()
            if page_text:
                text_content.append(page_text)
        return "\n".join(text_content)
    except Exception as e:
        raise RuntimeError(f"Failed to process and parse PDF attachment data: {str(e)}")


def extract_plain_text(msg: email.message.Message) -> str:
    """
    Walk the MIME tree and isolate PDF attachment blocks. If a PDF file is present,
    it maps out text from it. Otherwise, falls back to raw plain/html fallback trees.
    """
    # High Priority Pass: Intercept PDF attachment configurations
    for part in msg.walk():
        content_type = part.get_content_type()
        filename = part.get_filename() or ""
        
        if content_type == "application/pdf" or filename.lower().endswith(".pdf"):
            payload = part.get_payload(decode=True)
            if payload:
                pdf_text = extract_pdf_text(payload)
                if pdf_text.strip():
                    return pdf_text

    # Default Low Priority Pass: Parse standard text body components
    if msg.is_multipart():
        plain_parts: list[str] = []
        html_parts: list[str] = []
        for part in msg.walk():
            content_type = part.get_content_type()
            disposition = str(part.get("Content-Disposition", ""))
            if "attachment" in disposition.lower():
                continue
            payload = part.get_payload(decode=True)
            if payload is None:
                continue
            charset = part.get_content_charset() or "utf-8"
            text = payload.decode(charset, errors="replace")
            if content_type == "text/plain":
                plain_parts.append(text)
            elif content_type == "text/html":
                html_parts.append(text)
        if plain_parts:
            return "\n".join(plain_parts)
        if html_parts:
            return strip_html("\n".join(html_parts))
        return ""
        
    payload = msg.get_payload(decode=True)
    if payload is None:
        return str(msg.get_payload())
    charset = msg.get_content_charset() or "utf-8"
    text = payload.decode(charset, errors="replace")
    if msg.get_content_type() == "text/html":
        return strip_html(text)
    return text


def strip_html(html: str) -> str:
    """Minimal HTML → text conversion for seating-plan table emails."""
    text = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", html)
    # Preserve link targets inline (e.g. "View Sheet (https://docs.google.com/...)")
    # before the generic tag-stripper below discards them - a "click here"-style
    # link would otherwise silently lose the actual URL.
    text = re.sub(r'(?is)<a\s+[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', r"\2 (\1)", text)
    text = re.sub(r"(?i)<br\s*/?>", "\n", text)
    text = re.sub(r"(?i)</tr>", "\n", text)
    text = re.sub(r"(?i)</t[dh]>", "\t", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _build_subject_or_criteria(keywords: list[str]) -> str:
    """Build an IMAP SEARCH criteria string matching ANY of the given subject
    keywords, e.g. ["seating", "schedule"] -> '(OR (SUBJECT "seating") (SUBJECT "schedule"))'."""
    chain = f'SUBJECT "{keywords[0]}"'
    for kw in keywords[1:]:
        chain = f'OR ({chain}) (SUBJECT "{kw}")'
    return f"({chain})"


def normalize_header(label: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (label or "").lower()).strip()


def detect_delimiter(line: str) -> str | None:
    if "\t" in line:
        return "\t"
    if "|" in line:
        return "|"
    if "," in line and line.count(",") >= 3:
        return ","
    if ";" in line and line.count(";") >= 3:
        return ";"
    return None


def split_row(line: str, delimiter: str) -> list[str]:
    if delimiter == ",":
        return [cell.strip() for cell in line.split(",")]
    return [cell.strip() for cell in line.split(delimiter)]


def map_header_indices(headers: list[str]) -> dict[str, int]:
    mapping: dict[str, int] = {}
    for idx, header in enumerate(headers):
        canonical = FIELD_ALIASES.get(normalize_header(header))
        if canonical and canonical not in mapping:
            mapping[canonical] = idx
    return mapping


def row_to_entry(cells: list[str], col_map: dict[str, int]) -> dict[str, str] | None:
    entry: dict[str, str] = {}
    for field, idx in col_map.items():
        if idx < len(cells):
            value = cells[idx].strip()
            if value:
                entry[field] = value
    if entry.get("name") or entry.get("nuid"):
        return entry
    return None


def parse_tabular_body(text: str) -> list[dict[str, str]]:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        return []

    header_idx = -1
    delimiter: str | None = None
    col_map: dict[str, int] = {}

    for i, line in enumerate(lines):
        delim = detect_delimiter(line)
        if not delim:
            continue
        cells = split_row(line, delim)
        candidate = map_header_indices(cells)
        if ("name" in candidate or "nuid" in candidate) and (
            "paper" in candidate or "class" in candidate or "seat" in candidate
        ):
            header_idx = i
            delimiter = delim
            col_map = candidate
            break

    if header_idx < 0 or not delimiter:
        return []

    entries: list[dict[str, str]] = []
    for line in lines[header_idx + 1 :]:
        if re.match(r"^[-_=]{3,}$", line):
            continue
        cells = split_row(line, delimiter)
        if len(cells) < 2:
            continue
        entry = row_to_entry(cells, col_map)
        if entry:
            entries.append(entry)
    return entries


def parse_key_value_body(text: str) -> list[dict[str, str]]:
    blocks = re.split(r"\n\s*\n", text.strip())
    entries: list[dict[str, str]] = []

    for block in blocks:
        entry: dict[str, str] = {}
        for line in block.splitlines():
            match = re.match(r"^([^:]+):\s*(.+)$", line.strip())
            if not match:
                continue
            key = KV_ALIASES.get(normalize_header(match.group(1)))
            value = match.group(2).strip()
            if key and value:
                entry[key] = value
        if entry.get("name") or entry.get("nuid"):
            entries.append(entry)

    return entries


def normalize_seat(seat: str) -> str:
    """Normalize seat strings cleanly into standard row-col signatures."""
    raw = (seat or "").upper().strip()
    if not raw:
        return ""

    m = re.fullmatch(r"EXTRA\s*(\d+)", raw)
    if m:
        return f"Extra {m.group(1)}"

    m = re.fullmatch(r"CHAIR\s*(\d+)", raw)
    if m:
        return f"Chair{m.group(1)}"

    m = re.search(r"C\s*[-:]?\s*(\d+)\s*R\s*[-:]?\s*(\d+)", raw)
    if m:
        return f"C{m.group(1)}R{m.group(2)}"

    m = re.search(r"COL(?:UMN)?\s*(\d+).{0,6}ROW\s*(\d+)", raw)
    if m:
        return f"C{m.group(1)}R{m.group(2)}"

    m = re.search(r"(\d+)\s*C.*?(\d+)\s*R", raw)
    if m:
        return f"C{m.group(1)}R{m.group(2)}"

    return raw


def normalize_entry(entry: dict[str, str]) -> dict[str, str]:
    normalized = {
        "name": entry.get("name", "").strip(),
        "nuid": entry.get("nuid", "").strip().upper(),
        "paper": entry.get("paper", "").strip(),
        "time": entry.get("time", "").strip(),
        "class": entry.get("class", "").strip(),
        "seat": normalize_seat(entry.get("seat", "")),
        "date": entry.get("date", "").strip(),
        "room": entry.get("room", "").strip(),
    }
    return {k: v for k, v in normalized.items() if v}


# ── FAST exam seating-sheet parser (two-column positional layout) ──────────────
# Handles the jsPDF "SEATING PLAN" sheets: shared Date/Slot/Venue headers, a
# course/paper line, and two side-by-side "S# Roll No. Student Name Seat" tables.

# Seat may be a plain number (e.g. "21"), a column-row code (e.g. "C1R2"),
# or a special chair/extra assignment used by some seating sheets ("Chair1"
# or "Extra 2"). These assignments are valid seating records and must not
# cause the complete student row to be dropped or be split into the name.
FAST_REC = re.compile(
    r"^\s*(\d{1,3})\s+(\d{2}[A-Za-z]-\d{4})\s+(.+?)\s+"
    r"([Ee]xtra\s*\d+|[Cc]hair\s*\d+|[A-Z]\d+[A-Z]\d+|\d{1,3})\s*$"
)
FAST_PAPER = re.compile(r"^\s*([A-Z]{2,3}\d{3,4}\s*,\s*[A-Z0-9\-/]+)\s*-?\s*(.*)$")


def _clean_paper(code: str, rest: str) -> str:
    rest = re.sub(r"\s+", " ", rest or "").rstrip("- ").strip()
    code = re.sub(r"\s+", "", code)
    return f"{code} - {rest}" if rest else code


def find_pdf_attachment(msg: email.message.Message) -> bytes | None:
    """Return the raw bytes of the first PDF attachment, or None."""
    for part in msg.walk():
        content_type = part.get_content_type()
        filename = part.get_filename() or ""
        if content_type == "application/pdf" or filename.lower().endswith(".pdf"):
            payload = part.get_payload(decode=True)
            if payload:
                return payload
    return None


XLSX_CONTENT_TYPES = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
)


def find_xlsx_attachment(msg: email.message.Message) -> tuple[bytes, str] | None:
    """Return (raw_bytes, filename) of the first .xlsx/.xlsm attachment, or None."""
    for part in msg.walk():
        content_type = part.get_content_type()
        filename = part.get_filename() or ""
        if filename.lower().endswith((".xlsx", ".xlsm")) or content_type in XLSX_CONTENT_TYPES:
            payload = part.get_payload(decode=True)
            if payload:
                return payload, decode_mime_header(filename) or "exam-schedule.xlsx"
    return None


def _cluster_rows(words: list[dict], tol: float = 3.0) -> list[list[dict]]:
    """Group pdfplumber words into visual rows by their vertical position."""
    rows: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (w["top"], w["x0"])):
        for row in rows:
            if abs(row[0]["top"] - w["top"]) <= tol:
                row.append(w)
                break
        else:
            rows.append([w])
    for row in rows:
        row.sort(key=lambda w: w["x0"])
    rows.sort(key=lambda row: min(w["top"] for w in row))
    return rows


def parse_pdf_coordinates(payload: bytes) -> tuple[list[dict[str, str]], str]:
    """Coordinate-based parse of a FAST seating PDF using pdfplumber.

    Grouping words by their y-position keeps each student's seat on the same row
    even when a multi-line section header would otherwise drift the seat column
    (which breaks text-only extraction). Each page is one venue; within a page
    the two columns are read left-then-right so a section header at the bottom of
    the left column correctly applies to the right column.
    """
    import pdfplumber  # local import: text fallback still works if unavailable

    students: list[dict[str, str]] = []
    date = ""
    with pdfplumber.open(io.BytesIO(payload)) as pdf:
        for page in pdf.pages:
            words = page.extract_words(use_text_flow=False, keep_blank_chars=False)
            if not words:
                continue
            rows = _cluster_rows(words)

            slot = venue = ""
            for row in rows:
                text = " ".join(w["text"] for w in row)
                m = re.search(r"Date:\s*([A-Za-z0-9,/ ]+?)(?:\s{2,}|Slot|$)", text)
                if m:
                    date = m.group(1).strip()
                m = re.search(r"Slot:\s*([0-9:apmAPM.\- ]+?)(?:\s{2,}|Venue|$)", text)
                if m:
                    slot = m.group(1).strip()
                m = re.search(r"Venue:\s*(.+?)\s*$", text)
                if m:
                    venue = m.group(1).strip()

            split = None
            for row in rows:
                heads = [w for w in row if w["text"] == "S#"]
                if len(heads) >= 2:
                    split = heads[1]["x0"] - 5
                    break
            if split is None:
                split = float(page.width) / 2

            left_halves, right_halves = [], []
            for row in rows:
                left = " ".join(w["text"] for w in row if w["x0"] < split).strip()
                right = " ".join(w["text"] for w in row if w["x0"] >= split).strip()
                if left:
                    left_halves.append(left)
                if right:
                    right_halves.append(right)

            def parse_column(
                halves: list[str], paper: str = "", seen_student_since_paper: bool = False,
                allow_wrapped_title: bool = True,
            ) -> tuple[str, bool]:
                """Read one visual column without mistaking wrapped names for course text."""
                for half in halves:
                    rec = FAST_REC.match(half)
                    if rec:
                        students.append({
                            "name": re.sub(r"\s+", " ", rec.group(3).strip()),
                            "nuid": rec.group(2).upper(),
                            "seat": rec.group(4),
                            "paper": paper,
                            "time": slot,
                            "class": venue,
                        })
                        seen_student_since_paper = True
                        continue
                    stripped = half.strip()
                    paper_match = FAST_PAPER.match(half)
                    if paper_match and re.match(r"^[A-Z]{2,3}\d{3,4}", stripped):
                        paper = _clean_paper(paper_match.group(1), paper_match.group(2))
                        seen_student_since_paper = False
                        # A header in this column may itself wrap onto the next line.
                        allow_wrapped_title = True
                    elif (allow_wrapped_title and paper and not seen_student_since_paper
                          and re.fullmatch(r"[A-Za-z][A-Za-z \-]*", stripped)
                          and not re.search(r"\b(?:Generated|Exam|Venue|Allocation|System|Page|Seating|PLAN)\b", stripped, re.I)
                          and not re.search(r"(Lab|Development)$", paper)):
                        # A wrapped paper title is above its first student row.
                        paper = re.sub(r"\s+", " ", f"{paper} {stripped}")
                return paper, seen_student_since_paper

            paper, seen_student_since_paper = parse_column(left_halves)
            # The right column can begin with page-header fragments ("School of\n"
            # "Computing PLAN", etc.).  It shares the left column's active course,
            # but may only extend a title after finding its own course header.
            parse_column(right_halves, paper, seen_student_since_paper, allow_wrapped_title=False)

    return students, date


def parse_fast_seating(text: str) -> tuple[list[dict[str, str]], str]:
    """Parse a FAST seating sheet. Returns (students, exam_date).

    The page flows column-major: the whole LEFT column is read top-to-bottom,
    then the whole RIGHT column. A section header (e.g. "CL1002,BCS-2C") can sit
    at the bottom of the left column and apply to the right column, so each venue
    block is processed as left-column lines followed by right-column lines, with
    the current paper/section carried across that boundary.
    """
    date = slot = ""
    blocks: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    for raw in text.splitlines():
        line = raw.rstrip()

        m = re.search(r"Date:\s*([A-Za-z0-9,/ ]+?)(?:\s{2,}|Slot|$)", line)
        if m:
            date = m.group(1).strip()
        m = re.search(r"Slot:\s*([0-9:apmAPM.\- ]+?)(?:\s{2,}|Venue|$)", line)
        if m:
            slot = m.group(1).strip()
        m = re.search(r"Venue:\s*(.+?)\s*$", line)
        if m:
            current = {"venue": m.group(1).strip(), "slot": slot, "lines": [], "split": 43}
            blocks.append(current)
            continue
        if current is None:
            continue
        if re.search(r"S#\s+Roll", line):
            second = line.find("S#", line.find("S#") + 1)
            if second > 0:
                current["split"] = second
            continue
        current["lines"].append(line)

    students: list[dict[str, str]] = []
    for block in blocks:
        split = block["split"]
        left = [ln[:split] for ln in block["lines"]]
        right = [ln[split:] for ln in block["lines"]]
        paper = ""
        for half in left + right:  # column-major: full left column, then full right
            rec = FAST_REC.match(half)
            if rec:
                name = re.sub(r"\s+\d{1,3}$", "", rec.group(3).strip())
                name = re.sub(r"\s+", " ", name).strip()
                students.append({
                    "name": name,
                    "nuid": rec.group(2).upper(),
                    "seat": rec.group(4),
                    "paper": paper,
                    "time": block["slot"],
                    "class": block["venue"],
                })
                continue
            stripped = half.strip()
            paper_match = FAST_PAPER.match(half)
            if paper_match and re.match(r"^[A-Z]{2,3}\d{3,4}", stripped):
                paper = _clean_paper(paper_match.group(1), paper_match.group(2))
            elif paper and re.fullmatch(r"[A-Za-z][A-Za-z \-]*", stripped) and not paper.endswith("Lab"):
                paper = re.sub(r"\s+", " ", f"{paper} {stripped}")

    return students, date


def parse_seating_plan_email(body: str, subject: str, pdf_bytes: bytes | None = None) -> dict[str, Any]:
    students: list[dict[str, str]] = []
    exam_date = ""
    room_occupancy = None
    if pdf_bytes:
        try:
            room_occupancy, attendance_students = parse_exam_rooms(pdf_bytes)
        except Exception as exc:
            room_occupancy = {'version': 1, 'complete': False, 'dates': [], 'bookings': [], 'errors': [{'reason': str(exc)}]}
            attendance_students = []

        # The generated seating sheets place two student columns on the same
        # extracted text line. Use the coordinate parser for student rows so
        # the columns stay separate; the room parser remains the authority for
        # page/date/venue completeness validation.
        try:
            coordinate_students, coordinate_date = parse_pdf_coordinates(pdf_bytes)
        except Exception as exc:
            print(f"Coordinate parse failed ({exc}); using room-parser rows.")
            coordinate_students, coordinate_date = [], ""
        coordinate_ready = bool(coordinate_students) and all(
            row.get('nuid') and row.get('seat') and row.get('time')
            for row in coordinate_students
        )
        if coordinate_ready:
            students = coordinate_students
            exam_date = ((room_occupancy or {}).get('dates') or [""])[0] or coordinate_date
        elif attendance_students:
            students = attendance_students
            exam_date = ((room_occupancy or {}).get('dates') or [""])[0]

    # 1) Coordinate-based parse (most accurate: keeps seats aligned to rows).
    if pdf_bytes and not students:
        try:
            students, exam_date = parse_pdf_coordinates(pdf_bytes)
        except Exception as exc:
            print(f"Coordinate parse failed ({exc}); falling back to text parse.")
            students = []

    # 2) Text-layout FAST parser, then 3) generic table / key-value.
    if not students:
        students, exam_date = parse_fast_seating(body)
    if not students:
        students = parse_tabular_body(body) or parse_key_value_body(body)

    cleaned = [normalize_entry(s) for s in students]
    cleaned = [s for s in cleaned if s.get("name") or s.get("nuid")]

    # De-duplicate (same student can appear once per parse path / page).
    seen: set[tuple] = set()
    deduped = []
    for s in cleaned:
        key = (s.get("nuid", ""), s.get("seat", ""), s.get("class", ""), s.get("name", ""), s.get("date", ""), s.get("time", ""))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(s)
    cleaned = deduped

    if not cleaned:
        raise ValueError(
            "Could not parse any student records from the email PDF payload. "
            "Verify table alignment formats inside the source file."
        )

    # The page-level room parser establishes complete room coverage, while the
    # coordinate parser has the cleanest course title.  Join them here so Free
    # Rooms shows the current exam name (never a flattened student name).
    if room_occupancy is not None:
        course_counts: dict[tuple[str, str, int, int], dict[str, int]] = {}
        for row in cleaned:
            paper = row.get("paper", "").strip()
            venue = re.sub(r"\s+", " ", row.get("class", "")).strip().upper()
            time_match = SEATING_TIME.fullmatch(row.get("time", "").strip())
            if not (paper and venue and time_match):
                continue
            try:
                start, end = seating_time_range(time_match)
            except ValueError:
                continue
            key = (row.get("date") or exam_date, venue, start, end)
            titles = course_counts.setdefault(key, {})
            titles[paper] = titles.get(paper, 0) + 1
        for booking in room_occupancy.get("bookings", []):
            key = (booking.get("date", ""), re.sub(r"\s+", " ", booking.get("room", "")).strip().upper(),
                   booking.get("start"), booking.get("end"))
            titles = course_counts.get(key, {})
            if titles:
                booking["course"] = max(titles, key=titles.get)

    document: dict[str, Any] = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "source_subject": subject,
        "count": len(cleaned),
        "students": cleaned,
    }
    if exam_date:
        document["exam_date"] = exam_date
    if room_occupancy is not None:
        document['room_occupancy'] = room_occupancy
    return document


# ── FAST Final Exam Schedule parser (xlsx, matrix layout) ──────────────────────
# Each school sheet (FSC Final / FSM Final / FSE Final) is a matrix: column A
# holds the exam date (present once per date block, blank on subsequent rows of
# that block), and columns B/D/F hold the three time-slot cells (9-12, 1-4, 5-8),
# each stacked with one paper per non-blank row. A paper cell looks like:
#   "CS2005 Database Systems\nBS(CS) (A,B,C,D,E,F,G)\nBS(AI) (A,B,C)\n2024"
# with the batch year and any department/section group on their own lines.

# Time-slot columns are detected dynamically per sheet from the header row -
# the Final Exam Schedule has 3 slots (9-12, 1-4, 5-8) in columns B/D/F, but a
# Sessional schedule has 8 one-hour slots (B/D/F/H/J/L/N/P), so a hardcoded set
# silently dropped every paper past the third column.
EXAM_TIME_HEADER_RE = re.compile(r"\d{1,2}:\d{2}\s*(?:to|-)\s*\d{1,2}:\d{2}", re.I)
EXAM_SCHOOL_SHEETS = [(re.compile(r"FSC", re.I), "computing"),
                      (re.compile(r"FSM", re.I), "business"),
                      (re.compile(r"\bFSE\b|\bEE\b", re.I), "engineering")]

EXAM_CODE_RE = re.compile(r"^([A-Z]{2,3}\d{3,4})\s*(.*)$", re.S)
EXAM_YEAR_LINE_RE = re.compile(r"^(20\d{2})$")
EXAM_YEAR_ANY_RE = re.compile(r"(20\d{2})")
EXAM_DEPT_RE = re.compile(r"^BS\(([A-Z]+)\)\s*(.*)$", re.S)
EXAM_NOTE_RE = re.compile(r"\(in[^)]*\)", re.I)


def _excel_serial_to_iso_date(value: Any) -> str:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if hasattr(value, "isoformat") and not isinstance(value, str):
        return value.isoformat()
    if isinstance(value, str):
        for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %B %Y", "%d %b %Y"):
            try:
                return datetime.strptime(value.strip(), fmt).date().isoformat()
            except ValueError:
                pass
    try:
        n = float(value)
    except (TypeError, ValueError):
        return ""
    from datetime import date, timedelta
    return (date(1899, 12, 30) + timedelta(days=round(n))).isoformat()


def _iso_date_day_name(iso_date: str) -> str:
    if not iso_date:
        return ""
    from datetime import date as _date
    y, m, d = (int(x) for x in iso_date.split("-"))
    return _date(y, m, d).strftime("%A")


def parse_exam_paper_cell(text: str) -> dict[str, Any] | None:
    """Parse one matrix cell into {code, course, batch, sections, notes}."""
    # Normalize undergraduate program spellings before extracting scopes.
    text = re.sub(r"\bBS\s*\(\s*([A-Z]+)\s*\)", r"BS(\1)", text, flags=re.I)
    for alias, dept in {"BBA": "BBA", "BAF": "AF", "BEE": "EE", "BCE": "CE", "BSE": "SE"}.items():
        text = re.sub(rf"\b{alias}\s*(?=-|[A-Z]\b)", f"BS({dept})", text)
    text = re.sub(r"^([A-Z]{2,3})\s*-?\s*(\d{3,4})", r"\1\2", text.strip())
    lines = [ln.strip() for ln in re.split(r"\r\n|\r|\n", text) if ln.strip()]
    if not lines:
        return None

    m = EXAM_CODE_RE.match(lines[0])
    code = m.group(1) if m else None
    course = m.group(2).strip() if m else lines[0]
    metadata_lines = lines[1:]
    if code and not course and metadata_lines:
        course = metadata_lines.pop(0)
    course = course.lstrip("- ").rstrip("\\ ")
    # Some spreadsheet cells keep the department, sections and batch on the
    # same line as the course title (for example:
    # "AI3001 Knowledge Rep. and Reasoning BS(AI) A,B,C 2024"). Split that
    # inline metadata before parsing so the row remains filterable by its real
    # department and batch instead of being stranded with an empty scope.
    inline_dept = re.search(r"\b(?:BS\(|MS\s*\()[A-Z]+\)", course, re.I)
    if inline_dept:
        metadata_lines = [course[inline_dept.start():].strip(), *metadata_lines]
        course = course[:inline_dept.start()].strip()
    year: str | None = None
    notes: list[str] = []
    pending_sections: dict[str, list[str]] = {}
    scopes: list[dict[str, Any]] = []

    def finish_scope(scope_year: str | None) -> None:
        nonlocal pending_sections
        if not pending_sections:
            return
        existing = next((scope for scope in scopes if scope["batch"] == scope_year), None)
        if existing is None:
            scopes.append({
                "batch": scope_year,
                "sections": {dept: list(secs) for dept, secs in pending_sections.items()},
            })
        else:
            for dept, secs in pending_sections.items():
                existing["sections"][dept] = sorted(
                    set(existing["sections"].get(dept, [])) | set(secs)
                )
        pending_sections = {}

    for ln in metadata_lines:
        if EXAM_YEAR_LINE_RE.match(ln):
            year = ln
            finish_scope(year)
            continue
        if "BS(" in ln:
            for chunk in re.split(r"(?=BS\()", ln):
                chunk = chunk.strip()
                if not chunk:
                    continue
                dm = EXAM_DEPT_RE.match(chunk)
                if not dm:
                    continue
                dept = dm.group(1)
                remainder = dm.group(2).strip()
                year_m = EXAM_YEAR_ANY_RE.search(remainder)
                if year_m:
                    if not year:
                        year = year_m.group(1)
                    remainder = (remainder[:year_m.start()] + remainder[year_m.end():]).strip()
                note_m = EXAM_NOTE_RE.search(remainder)
                if note_m:
                    notes.append(note_m.group(0))
                    remainder = remainder.replace(note_m.group(0), "").strip()
                remainder = re.sub(r"^-", "", remainder).strip()
                remainder = re.sub(r"^\(|\)$", "", remainder).strip()
                remainder = re.sub(r"\s+", "", remainder)
                if "," in remainder:
                    secs = [s for s in remainder.split(",") if s]
                elif re.fullmatch(r"[A-Z]{2,}", remainder or ""):
                    secs = list(remainder)
                elif remainder:
                    secs = [remainder]
                else:
                    secs = []
                secs = sorted({s.strip().upper() for s in secs if s.strip()})
                pending_sections[dept] = sorted(set(pending_sections.get(dept, [])) | set(secs))
                if year_m:
                    finish_scope(year_m.group(1))
        else:
            ym = EXAM_YEAR_ANY_RE.search(ln)
            if ym:
                year = ym.group(1)
                finish_scope(year)
            else:
                notes.append(ln)

    finish_scope(year)
    if not scopes:
        scopes = [{"batch": year, "sections": {}}]
    primary_scope = scopes[0]

    return {
        "code": code,
        "course": course,
        "batch": primary_scope["batch"],
        "sections": primary_scope["sections"],
        "scopes": scopes,
        "notes": "; ".join(notes) if notes else None,
    }


def _detect_exam_slot_columns(rows: list) -> dict[int, str]:
    """Find the time-slot header row and return {0-based col index: time label}.
    Works for any number of slots (3 for Final, 8 for Sessional, ...)."""
    for row in rows:
        slots: dict[int, str] = {}
        for i, cell in enumerate(row):
            v = cell.value
            if v is not None and EXAM_TIME_HEADER_RE.search(str(v)):
                slots[i] = re.sub(r"\s+", " ", str(v)).strip()
        if len(slots) >= 2:  # a real header row has multiple time cells
            return slots
    return {}


def parse_exam_schedule_sheet(ws: Any) -> list[dict[str, Any]]:
    rows = list(ws.iter_rows())
    slot_columns = _detect_exam_slot_columns(rows)
    if not slot_columns:
        return []
    exams: list[dict[str, Any]] = []
    current_date = ""
    for row in rows:
        if len(row) > 0 and row[0].value is not None:
            iso = _excel_serial_to_iso_date(row[0].value)
            if iso:
                current_date = iso
        for col_idx, slot_label in slot_columns.items():
            if col_idx >= len(row):
                continue
            cell_value = row[col_idx].value
            if cell_value is None:
                continue
            parsed = parse_exam_paper_cell(str(cell_value))
            if not parsed or not parsed.get("code"):
                if current_date and re.match(r"^[A-Z]{2,3}\s*-?\s*\d{3,4}", str(cell_value)):
                    raise ValueError(f"Unrecognized exam cell {ws.title}!{row[col_idx].coordinate}")
                continue
            scopes = parsed.get("scopes") or [{
                "batch": parsed["batch"], "sections": parsed["sections"],
            }]
            for scope in scopes:
                entry: dict[str, Any] = {
                    "date": current_date or None,
                    "day": _iso_date_day_name(current_date) or None,
                    "time": slot_label,
                    "code": parsed["code"],
                    "course": parsed["course"],
                    "batch": scope["batch"],
                    "sections": scope["sections"],
                    "source_cell": f"{ws.title}!{row[col_idx].coordinate}",
                    "source_text": str(cell_value),
                }
                if parsed.get("notes"):
                    entry["notes"] = parsed["notes"]
                exams.append(entry)
    return exams


# ── FAST Midterm/Sessional Exam Schedule parser (room-grid layout) ─────────────
# Some "schedule" emails are a Midterm/Sessional schedule, not the Final Exam
# Schedule - a completely different layout: one row per ROOM (not per stacked
# paper), columns are Date (A) / Room (B) / one course per time-slot (C, E, G).
# Course cells have NO department/section info at all (e.g. just
# "MT-1003 Calculus and Analytical Geometry") - there's nothing to filter by
# dept/batch/section, so this is shown as a single flat table instead. A
# course spanning multiple rooms is a merged cell in the source (only the
# top-left cell of the merge carries the value), so merges must be forward-
# filled before reading the grid.

MIDTERM_HEADER_TIME_RE = re.compile(r"^\d{1,2}:\d{2}\s*(?:-|to)\s*\d{1,2}:\d{2}", re.I)
MIDTERM_CODE_RE = re.compile(r"^([A-Z]{2,3}-?\d{3,4})\s+(.*)$", re.S)
# A trailing full-row note (e.g. "Midterm Exams of ... will be held later.")
# is often a merge spanning ALL columns, which would otherwise forward-fill
# into the room/course columns too and look like fake data - require the
# room column to at least START with a room-code-like prefix (e.g. "C-301",
# "A-101  1st flr", "B-019") to guard against that.
MIDTERM_ROOM_RE = re.compile(r"^[A-Z]{1,3}-?\d{1,3}(?:\s+(?:\d+(?:st|nd|rd|th)\s+fl(?:oo)?r).*)?$", re.I)
MIDTERM_SLOT_COLS = (2, 4, 6)  # 0-indexed: C, E, G


def _fill_merged_values(ws: Any) -> list[list[Any]]:
    """Materialize a worksheet into a 2D value grid, forward-filling merged
    ranges so every cell in a merge carries the top-left anchor's value
    (openpyxl only stores the value on that anchor cell)."""
    rows = list(ws.iter_rows())
    grid: list[list[Any]] = [[c.value for c in row] for row in rows]
    try:
        merges = list(ws.merged_cells.ranges)
    except Exception:
        merges = []
    for rng in merges:
        if rng.min_row - 1 >= len(grid) or rng.min_col - 1 >= len(grid[rng.min_row - 1]):
            continue
        anchor_val = grid[rng.min_row - 1][rng.min_col - 1]
        for r in range(rng.min_row, rng.max_row + 1):
            if r - 1 >= len(grid):
                continue
            row_list = grid[r - 1]
            for c in range(rng.min_col, rng.max_col + 1):
                c0 = c - 1
                while len(row_list) <= c0:
                    row_list.append(None)
                if row_list[c0] is None:
                    row_list[c0] = anchor_val
    return grid


def parse_midterm_schedule_sheet(ws: Any) -> list[dict[str, Any]]:
    grid = _fill_merged_values(ws)

    header_idx = next((i for i, row in enumerate(grid)
                       if any(MIDTERM_HEADER_TIME_RE.match(str(v or "")) for v in row[2:])), None)
    if header_idx is None:
        return []
    slot_labels = {c: str(cell.value).strip() for c, cell in enumerate(list(ws.iter_rows())[header_idx])
                   if c >= 2 and MIDTERM_HEADER_TIME_RE.match(str(cell.value or ""))}

    exams: list[dict[str, Any]] = []
    current_date = ""
    for row in grid[header_idx + 1:]:
        date_val = row[0] if len(row) > 0 else None
        if date_val is not None:
            iso = _excel_serial_to_iso_date(date_val)
            if iso:
                current_date = iso
        room = str(row[1]).strip() if len(row) > 1 and row[1] else ""
        if not room or not MIDTERM_ROOM_RE.match(room):
            continue
        for col in slot_labels:
            if col >= len(row) or not row[col]:
                continue
            cell_text = str(row[col]).strip()
            m = MIDTERM_CODE_RE.match(cell_text)
            exams.append({
                "date": current_date or None,
                "day": _iso_date_day_name(current_date) or None,
                "time": slot_labels.get(col, ""),
                "room": room,
                "code": m.group(1) if m else None,
                "course": m.group(2).strip() if m else cell_text,
            })
    return exams


def parse_exam_schedule_workbook(xlsx_bytes: bytes, subject: str, filename: str = "") -> dict[str, dict[str, Any]]:
    """Parse an exam-schedule workbook. Returns {school: document}.

    Tries the Final Exam Schedule's dept/section matrix format first; if a
    sheet yields nothing there (e.g. a Midterm/Sessional schedule, which uses
    a different room-grid layout with no dept/section info at all), falls
    back to the flat room-grid parser for that same sheet. The resulting
    document always has both "exams" (dept/batch-filterable) and
    "flat_exams" (shown as one plain table, no filtering) - whichever format
    was actually found populates one of the two; the other stays empty.
    """
    import openpyxl  # local import: only needed for the exam-schedule route

    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes), data_only=True, read_only=False)
    documents: dict[str, dict[str, Any]] = {}
    try:
        for sheet_name in wb.sheetnames:
            school = next((key for pattern, key in EXAM_SCHOOL_SHEETS if pattern.search(sheet_name)), None)
            if not school:
                continue
            ws = wb[sheet_name]
            # Room grids also contain course codes; detect them before the matrix parser.
            flat_exams = parse_midterm_schedule_sheet(ws)
            exams = [] if flat_exams else parse_exam_schedule_sheet(ws)
            if not exams and not flat_exams:
                raise ValueError(f"Recognized school sheet {sheet_name!r} contains no parsed exams")
            previous = documents.get(school, {})
            exams = previous.get("exams", []) + exams
            flat_exams = previous.get("flat_exams", []) + flat_exams
            documents[school] = {
                "updated_at": datetime.now(timezone.utc).isoformat(),
                "source_subject": subject,
                "source_filename": filename,
                "count": len(exams) + len(flat_exams),
                "exams": exams,
                "flat_exams": flat_exams,
            }
    finally:
        wb.close()

    if not documents:
        raise ValueError(
            "Could not find a recognizable exam-schedule sheet (FSC/FSM/FSE) "
            "in the attached workbook, or no papers could be parsed from it."
        )
    return documents


# ── FAST Show Up Schedule parser (plain table layout) ───────────────────────────
# Unlike the Final Exam Schedule (a date/time-slot matrix), the Show Up Schedule
# workbook is a normal one-row-per-section table. Columns are found by header
# name, since they change between terms:
#   Fall-2025: Sr No. | Code | Course | Section | Teacher Name | Total Students |
#              Exam Date | Show-Up Date | Show-Up Time | Show-Up Venue
#   Fall-2026: Code | Course | Section | Teacher Name | Total Req. |
#              Show-Up Date | Show-Up Time | Show-Up Venue
# The same table saved as a PDF is accepted too (parse_showup_schedule_pdf).
# The "Section" cell encodes program+semester+section+subsection, e.g.:
#   "BCS-3B"   -> Bachelor's, CS, semester 3, section B
#   "BCS-1J1"  -> Bachelor's, CS, semester 1, section J, subsection 1 (paired
#                 with a "BCS-1J2" row on a different date/time/venue — these
#                 are kept as separate exam entries, not merged, since a show-up
#                 slot is genuinely per-subsection).
# Only "B" (Bachelor's) rows are kept — "M"/"P" (Masters/PhD) rows are outside
# this app's BS-only department scope, same as the Final Exam Schedule feature.

# Field -> header text, lowercased with everything but letters removed.
SHOWUP_COLUMNS = {
    "code": "code", "course": "course", "section": "section", "teacher": "teachername",
    "exam_date": "examdate", "showup_date": "showupdate", "time": "showuptime", "venue": "showupvenue",
}
SHOWUP_REQUIRED_COLUMNS = ("code", "course", "section", "showup_date", "time", "venue")
SHOWUP_SECTION_RE = re.compile(r"^-?([BMP]?)([A-Z]{2})-(\d+)([A-Z])(\d?)$")
SHOWUP_TERM_YEAR_RE = re.compile(r"(20\d{2})")


def _showup_semester_to_batch(semester: int, current_entry_year: int) -> str:
    """Map a semester number to an admission ("batch") year, e.g. for a
    Fall-2025 term: semester 1 -> 2025, semester 3 -> 2024, semester 5 -> 2023,
    semester 7 -> 2022 (each pair of semesters = one admission year)."""
    return str(current_entry_year - (semester - 1) // 2)


def _showup_columns(cells: list[Any]) -> dict[str, int] | None:
    """Map header names to column positions, or None if this isn't the header.

    Looked up by name because the layout moves between terms: Fall-2025 led with
    "Sr No." and had an "Exam Date" column, Fall-2026 has neither.
    """
    names = [re.sub(r"[^a-z]", "", str(cell or "").lower()) for cell in cells]
    columns = {
        field: names.index(name)
        for field, name in SHOWUP_COLUMNS.items() if name in names
    }
    return columns if all(field in columns for field in SHOWUP_REQUIRED_COLUMNS) else None


def _showup_date(value: Any) -> str:
    text = str(value).strip() if isinstance(value, str) else ""
    try:
        return datetime.strptime(text, "%A, %B %d, %Y").date().isoformat()
    except ValueError:
        return _excel_serial_to_iso_date(value) if value is not None else ""


def parse_showup_schedule_rows(rows: list[list[Any]], current_entry_year: int) -> list[dict[str, Any]]:
    """Rows of plain cell values (from a worksheet or a PDF table) -> entries."""
    header_row_idx, columns = next(
        ((i, found) for i, row in enumerate(rows) if (found := _showup_columns(row))),
        (None, None),
    )
    if header_row_idx is None:
        return []

    exams: list[dict[str, Any]] = []
    for row in rows[header_row_idx + 1:]:
        def get(field: str) -> Any:
            idx = columns.get(field)
            return row[idx] if idx is not None and idx < len(row) else None

        code, section_raw = get("code"), get("section")
        if not code or not section_raw:
            continue

        m = SHOWUP_SECTION_RE.match(str(section_raw).strip())
        if not m or m.group(1) != "B":
            continue  # skip Masters/PhD/unrecognized rows - BS-only scope
        dept, semester, section_letter, subsection = m.group(2), int(m.group(3)), m.group(4), m.group(5)

        def text(field: str) -> str:
            return re.sub(r"\s+", " ", str(get(field) or "")).strip()

        # Date, time and venue are each blank until the school announces them.
        showup_date_iso = _showup_date(get("showup_date"))
        exam_date_iso = _showup_date(get("exam_date"))
        entry: dict[str, Any] = {
            "date": showup_date_iso or None,
            "day": _iso_date_day_name(showup_date_iso) or None,
            "time": text("time"),
            "venue": text("venue"),
            "code": text("code"),
            "course": text("course"),
            "batch": _showup_semester_to_batch(semester, current_entry_year),
            "sections": {dept: [section_letter + subsection]},
        }
        if text("teacher"):
            entry["teacher"] = text("teacher")
        if exam_date_iso:
            entry["exam_date"] = exam_date_iso
        exams.append(entry)
    return exams


def parse_showup_schedule_sheet(ws: Any, current_entry_year: int) -> list[dict[str, Any]]:
    return parse_showup_schedule_rows(
        [[cell.value for cell in row] for row in ws.iter_rows()], current_entry_year)


def _apply_showup_cancellations(exams: list[dict[str, Any]]) -> None:
    """Flag slots listed in python/showup_cancellations.json as cancelled.

    Cancellations are often announced without the sheet being edited, so they
    are kept apart and reapplied on every import. Each one names an exact date
    and time: a rescheduled show-up no longer matches and appears as normal.
    """
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "python", "showup_cancellations.json")
    with open(path, encoding="utf-8") as handle:
        cancelled = {
            (c["code"], c["dept"], c["batch"], c["section"], c["date"], c["time"])
            for c in json.load(handle)
        }
    for exam in exams:
        if any((exam["code"], dept, exam["batch"], section, exam["date"], exam["time"]) in cancelled
               for dept, sections in exam["sections"].items() for section in sections):
            exam["cancelled"] = True


def _showup_documents(exams: list[dict[str, Any]], subject: str, filename: str) -> dict[str, dict[str, Any]]:
    _apply_showup_cancellations(exams)
    return {
        "computing": {
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "source_subject": subject,
            "source_filename": filename,
            "count": len(exams),
            "exams": exams,
        }
    }


def parse_showup_schedule_pdf(pdf_bytes: bytes, subject: str, filename: str = "") -> dict[str, dict[str, Any]]:
    """Parse the Show Up Schedule sheet saved as a PDF (one table over many
    pages, header on the first page only). Returns {"computing": document}."""
    import pdfplumber  # local import: only needed for PDF copies of the sheet

    rows: list[list[Any]] = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            tables = page.extract_tables()
            if not tables:
                raise ValueError(f"Show Up Schedule PDF: no table found on page {page.page_number}")
            for table in tables:
                rows.extend(table)

    title = " ".join(str(cell) for row in rows[:2] for cell in row if cell)
    year_match = SHOWUP_TERM_YEAR_RE.search(title) or SHOWUP_TERM_YEAR_RE.search(filename or subject)
    if not year_match:
        raise ValueError("Show Up Schedule PDF: no term year in the title or filename")
    exams = parse_showup_schedule_rows(rows, int(year_match.group(1)))
    if not exams:
        raise ValueError("Could not parse any Show Up Schedule rows from the PDF.")
    return _showup_documents(exams, subject, filename)


def parse_showup_schedule_workbook(xlsx_bytes: bytes, subject: str, filename: str = "") -> dict[str, dict[str, Any]]:
    """Parse the Show Up Schedule workbook. Returns {"computing": document}.

    Only the workbook's VISIBLE sheet(s) are parsed (the file typically keeps
    prior terms' sheets around, hidden) so this keeps working as the sheet
    name changes each term (e.g. "Final Examination, Fall-2025" next becomes
    "..., Spring-2026") without needing a name pattern to match against.
    """
    import openpyxl  # local import: only needed for the showup-schedule route

    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes), data_only=True, read_only=True)
    all_exams: list[dict[str, Any]] = []
    try:
        year_match = SHOWUP_TERM_YEAR_RE.search(filename) or SHOWUP_TERM_YEAR_RE.search(subject)
        current_entry_year = int(year_match.group(1)) if year_match else datetime.now(timezone.utc).year

        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            if getattr(ws, "sheet_state", "visible") != "visible":
                continue
            sheet_year_match = SHOWUP_TERM_YEAR_RE.search(sheet_name)
            entry_year = int(sheet_year_match.group(1)) if sheet_year_match else current_entry_year
            all_exams.extend(parse_showup_schedule_sheet(ws, entry_year))
    finally:
        wb.close()

    if not all_exams:
        raise ValueError(
            "Could not parse any Show Up Schedule rows from the attached "
            "workbook's visible sheet(s)."
        )

    return _showup_documents(all_exams, subject, filename)


# ── Show Up Schedule: live Google Sheet polling ─────────────────────────────────
# The school doesn't resend a new email when the schedule changes - they just
# edit the same Google Sheet that was linked in the one email they already
# sent. So instead of relying on new emails, we extract that sheet's link ONCE
# (from the existing email's body, scanned automatically) and from then on poll
# the live sheet directly on a tight schedule (see
# .github/workflows/poll-showup-sheet.yml), independent of email entirely.

SHOWUP_SHEET_SOURCE_PATH = "db/showup/source.json"
GOOGLE_SHEET_LINK_RE = re.compile(r"https://docs\.google\.com/spreadsheets/d/([a-zA-Z0-9_-]+)")


def extract_google_sheet_id(text: str) -> str | None:
    m = GOOGLE_SHEET_LINK_RE.search(text or "")
    return m.group(1) if m else None


def read_showup_sheet_id() -> str | None:
    # Stored in MongoDB now rather than on disk - see _write_json_file. Returns
    # None when the link has not been spotted yet, which is a normal state on a
    # fresh deployment and makes the poller sit idle instead of failing.
    if _store is None:
        return None
    doc = _store.load_document(SHOWUP_SHEET_SOURCE_PATH)
    return (doc or {}).get("sheet_id") or None


def maybe_bootstrap_showup_sheet_source(kind: str, subject: str, body: str) -> None:
    """If this is a showup-schedule email and its body contains a Google Sheets
    link we haven't recorded yet, store it so the poller can use it.
    Safe to call every run - a no-op once the link is already recorded (or if
    none is found at all)."""
    if kind != "showup_schedule":
        return
    sheet_id = extract_google_sheet_id(body)
    if not sheet_id or sheet_id == read_showup_sheet_id():
        return
    _write_json_file(SHOWUP_SHEET_SOURCE_PATH, {
        "sheet_id": sheet_id,
        "discovered_at": datetime.now(timezone.utc).isoformat(),
        "discovered_from_subject": subject,
    })
    print(f"Discovered/updated showup schedule Google Sheet id: {sheet_id!r}")


def fetch_showup_sheet_export_bytes(sheet_id: str) -> bytes:
    """Download the live sheet as .xlsx via Google's public export endpoint.
    Requires the sheet to be shared as "anyone with the link can view" (same
    requirement as the class timetable sync)."""
    import requests  # already a project dependency (requirements.txt)

    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=xlsx"
    resp = requests.get(url, timeout=30)
    if resp.status_code != 200 or not resp.content.startswith(b"PK"):
        raise RuntimeError(
            f"Could not download the live showup sheet (HTTP {resp.status_code}). "
            "It may not be shared as 'Anyone with the link can view'."
        )
    return resp.content


def _write_json_file(path: str, document: dict[str, Any]) -> None:
    """Stores one synced document in MongoDB.

    Named for the file it used to write. db/*.json is gone - Mongo is the only
    store, and api/db.js serves these documents to the frontend live - so a sync
    no longer produces a commit at all. `path` is still the old repo-relative
    path because that is what identifies the document (see DOCUMENT_IDS).

    Raises if the write fails: silently dropping a freshly parsed timetable
    would leave the site serving last week's, with nothing to notice it by.
    """
    if _store is None or not _store.enabled():
        raise RuntimeError(
            "MONGODB_URI is not configured - refusing to discard the synced "
            f"document for {path}"
        )
    if not _store.save_document(path, document):
        raise RuntimeError(f"Could not store {path} in MongoDB")


# ── Vercel handler ───────────────────────────────────────────────────────────

class handler(BaseHTTPRequestHandler):
    """Vercel Python entrypoint – trigger via GET or POST /api/fetch-timetable.

    Gated behind SYNC_SECRET (Authorization: Bearer <secret>, X-Sync-Secret
    header, or ?secret= query). Without a configured secret the handler refuses
    to run, so anonymous traffic can never force a Gmail poll or a commit.
    """

    def _secret_from(self) -> str | None:
        auth = self.headers.get("Authorization") or ""
        if auth.lower().startswith("bearer "):
            return auth[len("Bearer "):].strip()
        secret = self.headers.get("X-Sync-Secret")
        if secret:
            return secret.strip()
        # Query parameter fallback for simple curl / scheduled callers.
        path = self.path or ""
        if "?" in path:
            query = path.split("?", 1)[1]
            for part in query.split("&"):
                key, _, value = part.partition("=")
                if key.strip() == "secret":
                    return unquote(value).strip()
        return None

    def _authenticated(self) -> bool:
        expected = os.environ.get("SYNC_SECRET") or ""
        if not expected:
            return False
        supplied = self._secret_from()
        if not supplied:
            return False
        return hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8"))

    def _reject(self, status: int, payload: dict) -> None:
        json_response(self, status, payload)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Sync-Secret")
        self.end_headers()

    def do_GET(self) -> None:
        self._run_sync()

    def do_POST(self) -> None:
        self._run_sync()

    def _run_sync(self) -> None:
        if not os.environ.get("SYNC_SECRET"):
            # Fail closed: without a configured secret there is no way to call
            # this safely, so refuse rather than expose the sync unauthenticated.
            self._reject(503, {"ok": False, "error": "sync_disabled",
                               "message": "SYNC_SECRET is not configured on the server."})
            return
        if not self._authenticated():
            self._reject(401, {"ok": False, "error": "unauthorized",
                               "message": "Missing or invalid sync secret."})
            return
        try:
            from schedule_sync import sync_gmail
            sync_gmail()
            json_response(self, 200, {"ok": True, "message": "Validated mailbox imports completed"})
        except Exception as exc:
            json_response(self, 500, {"ok": False, "error": type(exc).__name__})

    def log_message(self, format: str, *args: Any) -> None:
        return


# ── Standalone CLI (GitHub Actions / local) ────────────────────────────────────
# Same transactional Gmail pipeline as the authenticated Vercel handler.

def run_cli() -> int:
    from schedule_sync import sync_gmail
    sync_gmail()
    return 0


def run_showup_poll_cli() -> int:
    sheet_id = read_showup_sheet_id()
    if not sheet_id:
        print(f"No showup Google Sheet registered yet in {SHOWUP_SHEET_SOURCE_PATH} - nothing to poll.")
        return 0

    try:
        xlsx_bytes = fetch_showup_sheet_export_bytes(sheet_id)
    except RuntimeError as exc:
        # A transient fetch failure shouldn't fail the whole scheduled run.
        print(f"Could not fetch live showup sheet {sheet_id!r}: {exc}")
        return 0

    documents = parse_showup_schedule_workbook(
        xlsx_bytes, subject="Live Google Sheet poll", filename=f"Google Sheet ({sheet_id})",
    )
    for school, doc in documents.items():
        path = f"db/showup/{school}.json"
        _write_json_file(path, doc)
        print(f"Wrote {path}: {doc['count']} exam entries (polled live sheet {sheet_id!r})")
    return 0


if __name__ == "__main__":
    import sys
    if "--poll-showup" in sys.argv:
        sys.exit(run_showup_poll_cli())
    sys.exit(run_cli())
