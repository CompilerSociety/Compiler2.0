import io
import sys
from email.message import EmailMessage
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

import openpyxl
import schedule_sync as sync


class ScheduleSyncTests(unittest.TestCase):
    def workbook(self, names=("FSC",)):
        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        for name in names:
            ws = wb.create_sheet(name)
            ws.append(["Date", "9:00 to 10:00 AM", None, "10:20 to 11:20 AM"])
            ws.append([datetime(2026, 9, 19), "CS1001\nProgramming\nBS(CS) A,B\n2026"])
        out = io.BytesIO()
        wb.save(out)
        return out.getvalue()

    def test_scopes_and_course_continuation(self):
        row = sync.parser.parse_exam_paper_cell("EE2003\nComputer Organization\nBCE-A\nBEE-A,B\n2025")
        self.assertEqual(row["course"], "Computer Organization")
        self.assertEqual(row["sections"], {"CE": ["A"], "EE": ["A", "B"]})
        self.assertEqual(sync.parser.parse_exam_paper_cell("AF1001 Accounting\nBBA-A,B\n2026")["sections"], {"BBA": ["A", "B"]})

    def test_multiple_sheets_accumulate(self):
        docs = sync.parse_attachment(self.workbook(("FSC A", "FSC B")), "exam.xlsx", "exams")
        self.assertEqual(docs["exams/computing"]["count"], 2)

    def test_room_grid_merges_and_four_slots(self):
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "FSC"
        ws.append(["Date", "Room", "9:00 to 10:00", None, "10:20 to 11:20", None,
                   "11:40 to 12:40", None, "13:00 to 14:00"])
        ws.append([datetime(2026, 9, 19), "C-301", "CS-1001 Programming", None, None, None, None, None, "MT-1001 Calculus"])
        ws.append([None, "C-302"])
        ws.merge_cells("A2:A3")
        ws.merge_cells("C2:C3")
        out = io.BytesIO()
        wb.save(out)
        doc = sync.parse_attachment(out.getvalue(), "exam.xlsx", "exams")["exams/computing"]
        self.assertEqual(len(doc["flat_exams"]), 3)
        self.assertFalse(doc["exams"])
        self.assertEqual(doc["flat_exams"][-1]["room"], "C-302")

    def test_routes(self):
        self.assertEqual(sync.route("Show Up Schedule", "schedule.xlsx"), "showup")
        self.assertEqual(sync.route("Schedule of Final Examination", "attachment.xlsx"), "exams")
        self.assertEqual(sync.route("Seating Plan", "plan.pdf"), "seating")
        self.assertIsNone(sync.route("Class schedule", "classes.xlsx"))

    def showup_workbook(self, header, row):
        wb = openpyxl.Workbook()
        wb.active.title = "Final Examination, Fall-2026"
        wb.active.append(["Final Examination Show-up Schedule"])
        wb.active.append(header)
        wb.active.append(row)
        out = io.BytesIO()
        wb.save(out)
        return sync.parse_attachment(out.getvalue(), "Show Up.xlsx", "showup")["showup/computing"]["exams"]

    def test_showup_columns_found_by_name_in_both_layouts(self):
        day = datetime(2026, 12, 29)
        new = self.showup_workbook(
            ["Code", "Course", "Section", "Teacher Name", "Total Req.", "Show-Up Date", "Show-Up Time", "Show-Up Venue"],
            ["CS3001", "Computer Networks", "BCS-5A", "A Teacher", 43, day, "09:00-09:15", "D-502"])
        old = self.showup_workbook(
            ["Sr No.", "Code", "Course", "Section", "Teacher Name", "Total Students", "Exam Date", "Show-Up Date", "Show-Up Time", "Show-Up Venue"],
            [1, "CS3001", "Computer Networks", "BCS-5A", "A Teacher", 43, datetime(2026, 12, 20), day, "09:00-09:15", "D-502"])
        self.assertEqual(old[0].pop("exam_date"), "2026-12-20")
        self.assertEqual(new, old)
        self.assertEqual(new[0]["batch"], "2024")
        self.assertEqual(new[0]["sections"], {"CS": ["A"]})

    def test_showup_pdf_keeps_unannounced_slots(self):
        path = sync.ROOT / "Show-Up Schedule for Final Exam, Fall-2026.pdf"
        doc = sync.parse_attachment(path.read_bytes(), path.name, "showup")["showup/computing"]
        find = lambda code, dept, batch, sec: next(
            e for e in doc["exams"] if e["code"] == code and e["batch"] == batch and e["sections"] == {dept: [sec]})
        first = find("MT1003", "AI", "2026", "B")
        self.assertEqual((first["date"], first["day"], first["time"], first["venue"]),
                         ("2026-12-29", "Tuesday", "12:15-12:30", "D-504"))
        pending = find("MT1003", "CS", "2026", "A")
        self.assertEqual((pending["date"], pending["time"], pending["venue"]), ("2027-01-02", "", ""))
        self.assertIsNone(find("CS4001", "CS", "2023", "C")["date"])
        self.assertEqual({(e["code"], *e["sections"]["CS"]) for e in doc["exams"] if e.get("cancelled")},
                         {("MT1004", s) for s in "FGHJ"})

    def test_showup_cancellation_ends_when_rescheduled(self):
        exam = {"code": "MT1004", "batch": "2025", "sections": {"CS": ["F"]}, "date": "2026-12-29", "time": "10:00-10:15"}
        moved = dict(exam, date="2027-01-04")
        sync.parser._apply_showup_cancellations([exam, moved])
        self.assertTrue(exam["cancelled"])
        self.assertNotIn("cancelled", moved)

    def test_invalid_records_rejected_before_connection(self):
        with self.assertRaises(ValueError):
            sync.publish(None, {"exams/computing": {"count": 0, "exams": []}}, {})
        docs = sync.parse_attachment(self.workbook(), "exam.xlsx", "exams")
        docs["exams/computing"]["exams"][0]["date"] = None
        with self.assertRaises(ValueError):
            sync.validate(docs)

    def test_incomplete_pdf_rejected(self):
        with patch.object(sync.parser, "parse_seating_plan_email", return_value={"room_occupancy": {"complete": False}}):
            with self.assertRaisesRegex(ValueError, "Incomplete seating"):
                sync.parse_attachment(b"pdf", "seating.pdf", "seating")

    def database(self, old):
        db = MagicMock()
        db.documents.find_one.return_value = old
        session = db.client.start_session.return_value.__enter__.return_value
        session.with_transaction.side_effect = lambda fn, **kwargs: fn(session)
        return db

    def test_unchanged_import_has_no_document_write(self):
        docs = sync.parse_attachment(self.workbook(), "exam.xlsx", "exams")
        db = self.database({"data": docs["exams/computing"]})
        result = sync.publish(db, docs, {"received_at": "2026-09-11T00:00:00+00:00"}, "uid")
        self.assertEqual(result["exams/computing"], "unchanged")
        db.documents.replace_one.assert_not_called()
        db.schedule_imports.update_one.assert_called_once()

    def test_older_revision_cannot_replace_newer(self):
        docs = sync.parse_attachment(self.workbook(), "exam.xlsx", "exams")
        old = {"data": {**docs["exams/computing"], "extra": "new"},
               "source": {"received_at": "2026-09-12T00:00:00+00:00"}}
        db = self.database(old)
        result = sync.publish(db, docs, {"received_at": "2026-09-11T00:00:00+00:00"})
        self.assertIn("older", result["exams/computing"])
        db.documents.replace_one.assert_not_called()

    def test_write_archives_previous_document_in_same_session(self):
        docs = sync.parse_attachment(self.workbook(), "exam.xlsx", "exams")
        db = self.database({"_id": "exams/computing", "data": {**docs["exams/computing"], "extra": "old"}})
        result = sync.publish(db, docs, {"received_at": "2026-09-11T00:00:00+00:00"}, "uid")
        self.assertEqual(result["exams/computing"], "written")
        session = db.documents.replace_one.call_args.kwargs["session"]
        self.assertIs(db.schedule_revisions.update_one.call_args.kwargs["session"], session)
        self.assertIs(db.schedule_imports.update_one.call_args.kwargs["session"], session)

    def test_supplied_workbook(self):
        files = list(Path(sync.ROOT).glob("1st Sessional*11-09-2026.xlsx"))
        if not files:
            self.skipTest("Source workbook not present")
        docs = sync.parse_attachment(files[0].read_bytes(), files[0].name, "exams")
        self.assertEqual({k: d["count"] for k, d in docs.items()},
                         {"exams/computing": 109, "exams/business": 98, "exams/engineering": 45})
        self.assertEqual(len({e["time"] for e in docs["exams/computing"]["exams"]}), 8)
        self.assertTrue(all(e["course"] for d in docs.values() for e in d["exams"]))

    def test_gmail_failure_retries_without_marking_read_and_continues(self):
        msg = EmailMessage()
        msg["Subject"] = "Sessional Exam Schedule"
        msg.set_content("Attached")
        msg.add_attachment(self.workbook(), maintype="application", subtype="octet-stream", filename="exam.xlsx")
        mail = MagicMock()
        mail.select.return_value = ("OK", [])
        mail.response.return_value = ("UIDVALIDITY", [b"123"])
        def uid(command, *args):
            if command == "search":
                return "OK", [b"1 2"]
            if command == "fetch":
                self.assertIn("BODY.PEEK[]", args[1])
                return "OK", [(b'1 (INTERNALDATE "11-Sep-2026 12:00:00 +0000")', msg.as_bytes())]
            return "OK", []
        mail.uid.side_effect = uid
        db = MagicMock()
        db.schedule_imports.find_one.return_value = None
        with patch.dict(sync.os.environ, {"GMAIL_USER": "test@example.com", "GMAIL_PASS": "fixture"}), \
             patch.object(sync, "connect", return_value=db), \
             patch("imaplib.IMAP4_SSL", return_value=mail) as imap_ssl, \
             patch.object(sync, "publish", side_effect=[RuntimeError("write failed"), {"exams/computing": "written"}]) as publish:
            with self.assertRaisesRegex(RuntimeError, "1 message"):
                sync.sync_gmail(days=30)
            self.assertEqual(imap_ssl.call_args.kwargs["timeout"], 60.0)
        self.assertEqual(publish.call_count, 2)
        stores = [c for c in mail.uid.call_args_list if c.args[0] == "store"]
        self.assertEqual(len(stores), 1)
        self.assertEqual(stores[0].args[1], b"2")

    def test_exam_workflow_reads_latest_gmail_schedule_only(self):
        messages = {}
        for uid, subject in ((b"1", "Old Exam Schedule"), (b"2", "Sessional Exam Schedule"),
                             (b"3", "Seating Plan of Final Exam")):
            msg = EmailMessage()
            msg["Subject"] = subject
            msg.set_content("Attached")
            msg.add_attachment(self.workbook(), maintype="application", subtype="octet-stream", filename="exam.xlsx")
            msg.add_attachment(b"must not parse", maintype="application", subtype="pdf", filename="seating.pdf")
            messages[uid] = msg.as_bytes()
        mail = MagicMock()
        mail.select.return_value = ("OK", [])
        mail.response.return_value = ("UIDVALIDITY", [b"123"])
        def uid(command, *args):
            if command == "search":
                self.assertNotIn("SINCE", args)
                self.assertNotIn("UNSEEN", args)
                return "OK", [b"1 2 3"]
            if command == "fetch":
                return "OK", [(b'1 (INTERNALDATE "11-Sep-2026 12:00:00 +0000")', messages[args[0]])]
            return "OK", []
        mail.uid.side_effect = uid
        db = MagicMock()
        db.schedule_imports.find_one.return_value = None
        with patch.dict(sync.os.environ, {"GMAIL_USER": "test@example.com", "GMAIL_PASS": "fixture"}), \
             patch.object(sync, "connect", return_value=db), \
             patch("imaplib.IMAP4_SSL", return_value=mail), \
             patch.object(sync, "parse_attachment", wraps=sync.parse_attachment) as parse, \
             patch.object(sync, "publish", return_value={"exams/computing": "written"}) as publish:
            sync.sync_gmail(days=30, exams_only=True)
            self.assertEqual(parse.call_count, 1)
            self.assertEqual(parse.call_args.args[2], "exams")
            self.assertEqual(publish.call_args.args[2]["message_uid"], "2")
            self.assertEqual([c.args[1] for c in mail.uid.call_args_list if c.args[0] == "fetch"], [b"3", b"2"])
            # A broken newest schedule must never fall back to the older one.
            mail.uid.reset_mock()
            publish.side_effect = ValueError("invalid schedule")
            with self.assertRaisesRegex(RuntimeError, "UID 2 failed"):
                sync.sync_gmail(days=30, exams_only=True)
            self.assertEqual([c.args[1] for c in mail.uid.call_args_list if c.args[0] == "fetch"], [b"3", b"2"])
            self.assertFalse(any(c.args[0] == "store" for c in mail.uid.call_args_list))


if __name__ == "__main__":
    unittest.main()
