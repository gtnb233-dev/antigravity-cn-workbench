"""Regression tests for the CN 2.42.0 maintenance fork."""
import contextlib
import importlib.util
import io
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

_PATCHER = pathlib.Path(__file__).resolve().parents[1] / "patcher.py"
_spec = importlib.util.spec_from_file_location("patcher", _PATCHER)
p = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = p
_spec.loader.exec_module(p)


class ForkMetadataTests(unittest.TestCase):
    def test_fork_version_and_offline_lock(self):
        self.assertEqual(p.VERSION, "2.5.0-cn2420")
        buf = io.StringIO()
        with mock.patch.object(p, "OFFLINE_FORK", True), contextlib.redirect_stdout(buf):
            self.assertEqual(p.cmd_update(), 0)
        self.assertIn("离线锁定", buf.getvalue())


class WslDiscoveryTests(unittest.TestCase):
    def test_wsl_distro_list_decodes_utf16(self):
        raw = "Ubuntu-24.04\r\ndocker-desktop\r\n".encode("utf-16-le")
        proc = mock.Mock(stdout=raw, returncode=0)
        with mock.patch("subprocess.run", return_value=proc) as run:
            self.assertEqual(p._wsl_distros(), ["Ubuntu-24.04", "docker-desktop"])
        self.assertEqual(run.call_args.args[0][:3], ["wsl.exe", "-l", "--quiet"])

    def test_wsl_discovery_failure_is_non_fatal(self):
        with mock.patch("subprocess.run", side_effect=OSError("no wsl")):
            self.assertEqual(p._wsl_distros(), [])

    def test_non_windows_has_no_wsl_targets(self):
        with mock.patch.object(p.sys, "platform", "linux"):
            self.assertEqual(p.find_wsl_manager_bins(), [])


class Gate2420Tests(unittest.TestCase):
    def test_auth_v2_matches_2420_long_spill_tail(self):
        raw = bytes.fromhex("807808007447488b94248800000048895060")
        patched = bytes.fromhex("c64008019090488b94248800000048895060")
        self.assertEqual(p.MGR_X64_AUTH_V2.sig.search(raw).start(), 0)
        self.assertEqual(p.MGR_X64_AUTH_V2.patched.search(patched).start(), 0)
        self.assertEqual(p.MGR_X64_AUTH_V2.fixes, [(0, bytes.fromhex("c64008019090"))])

    def test_full_rename_is_equal_length_and_idempotent(self):
        raw = (b"ineligible x2 ineligible license_required licenseRequired")
        once, n = p._apply_rename(raw)
        self.assertEqual(n, 2)
        self.assertEqual(len(once), len(raw))
        self.assertNotIn(b"ineligible", once)
        twice, n2 = p._apply_rename(once)
        self.assertEqual(n2, 0)
        self.assertEqual(once, twice)
        lic, ln = p._apply_license_rename(once)
        self.assertEqual(ln, 2)
        self.assertEqual(len(lic), len(raw))
        self.assertEqual(p.license_rename_state(lic)[0], "patched")

    def test_plans_2420_gate_rewrites_only_jne_site(self):
        raw = bytes.fromhex(
            "4885d27406448b4260eb0c4531c0660f1f8400000000004183f8010f856c060000")
        fixed = raw[:27] + b"\x90" * 6
        self.assertEqual(p.PLANS_GATE_2420.sig.search(raw).start(), 0)
        self.assertEqual(p.PLANS_GATE_2420.fixes, [(27, b"\x90" * 6)])
        self.assertEqual(p.PLANS_GATE_2420.patched.search(fixed).start(), 0)
        self.assertIsNone(p.PLANS_GATE_2420.patched.search(raw))
        self.assertIsNone(p.PLANS_GATE.sig.search(raw))

    def test_plans_patcher_dispatches_to_2420_gate(self):
        pad = b"\x90" * 32
        raw = bytes.fromhex(
            "4885d27406448b4260eb0c4531c0660f1f8400000000004183f8010f856c060000")
        with tempfile.TemporaryDirectory() as td:
            f = pathlib.Path(td) / "language_server"
            f.write_bytes(pad + raw + pad)
            with mock.patch.object(p, "exec_info", return_value=([(0, len(pad) * 2 + len(raw))], "x64")), \
                 mock.patch.object(p, "_locked_win", return_value=False):
                status, off = p._patch_plans_refusal(f)
                self.assertEqual((status, off), ("patched", len(pad)))
                self.assertEqual(f.read_bytes()[len(pad) + 27:len(pad) + 33], b"\x90" * 6)
                self.assertEqual(p._patch_plans_refusal(f, check_only=True)[0], "already")
                self.assertTrue(pathlib.Path(str(f) + ".preplansbak").exists())


class AllCopiesTests(unittest.TestCase):
    def test_explicit_all_copies_patches_every_manager(self):
        with tempfile.TemporaryDirectory() as td:
            a = pathlib.Path(td) / "win.exe"
            b = pathlib.Path(td) / "wsl_elf"
            a.write_bytes(b"x")
            b.write_bytes(b"y")
            seen = []
            def fake_unlock(path, if_needed=False, plans=True):
                seen.append(path)
                return "patched"
            groups = {"manager": [a, b], "cli": [], "ide": []}
            buf = io.StringIO()
            with mock.patch.object(p, "_target_groups", return_value=groups), \
                 mock.patch.object(p, "do_unlock", side_effect=fake_unlock), \
                 contextlib.redirect_stdout(buf):
                rc = p.cmd_unlock("app", True, None, all_copies=True)
            self.assertEqual(rc, 0)
            self.assertEqual(seen, [a, b])
            self.assertIn(str(a), buf.getvalue())
            self.assertIn(str(b), buf.getvalue())
            self.assertEqual(buf.getvalue().count("-> patched"), 2)


if __name__ == "__main__":
    unittest.main()
