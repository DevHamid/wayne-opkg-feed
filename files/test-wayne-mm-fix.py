#!/usr/bin/env python3
"""Offline tests against pristine 1.22.0 sources; never contact a device.

Usage: python3 files/test-wayne-mm-fix.py <pristine-source-root>
Requires Python 3, git and a C compiler. No GLib development package is needed:
the small C harness below supplies only null-safe string comparison and array
plumbing, while executing the actual patched predicates and discovery block.
"""
import difflib
import importlib.util
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

FIX_PATH = pathlib.Path(__file__).with_name("wayne-mm-ep-fix.py")
SPEC = importlib.util.spec_from_file_location("fix", FIX_PATH)
assert SPEC is not None and SPEC.loader is not None
FIX = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(FIX)
SOURCE = pathlib.Path(sys.argv.pop(1))


def function(src, name):
    start = src.index("\n" + name + " (")
    start = src.index("{", start)
    depth = 1
    end = start + 1
    while depth:
        depth += (src[end] == "{") - (src[end] == "}")
        end += 1
    return src[start:end]


class SourceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name)
        self.original = {}
        for rel in FIX.REPLACEMENTS:
            text = (SOURCE / rel).read_text()
            self.original[rel] = text
            p = self.root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(text)
        self.run_fix()
        self.port = (self.root / "src/mm-port-qmi.c").read_text()

    def run_fix(self, ok=True):
        result = subprocess.run([sys.executable, str(FIX_PATH), str(self.root)], capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, ok, result.stdout + result.stderr)

    def test_unchanged_dpm_ids_and_existing_fallback(self):
        original = self.original["src/mm-port-qmi.c"]
        self.assertEqual(function(original, "dpm_open_port"), function(self.port, "dpm_open_port"))
        self.assertIn('"device", "modem", "tx_endpoint_id"', self.port)
        self.assertIn('"device", "modem", "rx_endpoint_id"', self.port)
        self.assertIn("if (tx_id == 0 || rx_id == 0)", self.port)
        self.assertIn("hw_port.rx_endpoint_number = tx_id;", self.port)
        self.assertIn("hw_port.tx_endpoint_number = rx_id;", self.port)
        self.assertIn("self->priv->endpoint_type == QMI_DATA_ENDPOINT_TYPE_UNKNOWN ||", self.port)
        self.assertIn("self->priv->endpoint_interface_number = 0;", function(self.port, "internal_setup_data_format"))
        # No unrelated IPA mode/offload assumptions are changed.
        for name in ("get_rmnet_device_add_link_flags", "load_current_kernel_data_modes", "load_supported_kernel_data_modes"):
            self.assertEqual(function(original, name), function(self.port, name))

    def test_patch_round_trip(self):
        target = self.root / "apply"
        target.mkdir()
        diff = []
        for rel, original in self.original.items():
            changed = (self.root / rel).read_text()
            diff.extend(difflib.unified_diff(original.splitlines(True), changed.splitlines(True), fromfile="a/" + rel, tofile="b/" + rel))
            p = target / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(original)
        patch = "".join(diff)
        subprocess.run(["git", "apply", "--check", "-"], cwd=target, input=patch, text=True, check=True)
        subprocess.run(["git", "apply", "-"], cwd=target, input=patch, text=True, check=True)
        for rel in self.original:
            self.assertEqual((target / rel).read_bytes(), (self.root / rel).read_bytes())

    def test_reapply_fails_without_writes(self):
        before = {rel: (self.root / rel).read_bytes() for rel in self.original}
        self.run_fix(ok=False)
        self.assertEqual(before, {rel: (self.root / rel).read_bytes() for rel in self.original})

    def test_drift_fails_without_partial_writes(self):
        for rel, text in self.original.items():
            (self.root / rel).write_text(text)
        rel = "src/plugins/qcom-soc/mm-broadband-modem-qmi-qcom-soc.c"
        p = self.root / rel
        p.write_text(p.read_text().replace('net_port_driver, "ipa"', 'net_port_driver, "different"'))
        before = {rel: (self.root / rel).read_bytes() for rel in self.original}
        self.run_fix(ok=False)
        self.assertEqual(before, {rel: (self.root / rel).read_bytes() for rel in self.original})

    def test_compiled_driver_predicates_and_real_symlink_lookup(self):
        qcom = (self.root / "src/plugins/qcom-soc/mm-broadband-modem-qmi-qcom-soc.c").read_text()
        generic = (self.root / "src/kerneldevice/mm-kernel-device-generic.c").read_text()
        # Extract, do not reimplement, the two modified DPM conditions and the
        # plugin's pairing condition. Exercise NULL, unknown and accepted names.
        def condition(src, anchor):
            section = src[src.index(anchor):]
            match = re.search(r"if \((.*?)\)\s*(?:\{|return)", section, re.S)
            assert match is not None
            return match[1]
        allocate = condition(self.port, "case INTERNAL_SETUP_DATA_FORMAT_STEP_ALLOCATE_DPM_CLIENT:")
        open_dpm = condition(self.port, "case INTERNAL_SETUP_DATA_FORMAT_STEP_DPM_OPEN:")
        pair = condition(qcom, "net_port_driver = mm_kernel_device_get_driver (net_port);")
        lookup = function(generic, "preload_contents_other")
        lookup = lookup[lookup.index("    drivers ="):lookup.index("    self->priv->drivers =")]
        c = r'''#define _XOPEN_SOURCE 700
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <limits.h>
typedef struct { char *v[4]; unsigned len; } GPtrArray;
static int g_strcmp0(const char *a, const char *b) { return a == b ? 0 : !a ? -1 : !b ? 1 : strcmp(a,b); }
static GPtrArray *g_ptr_array_sized_new(int n) { (void)n; return calloc(1, sizeof(GPtrArray)); }
static void g_ptr_array_add(GPtrArray *a, char *v) { a->v[a->len++] = v; }
static void ptr_array_add_sysfs_attribute_link_basename(GPtrArray *a, const char *p, const char *attr, void *unused) {
    char path[PATH_MAX], resolved[PATH_MAX]; (void)unused;
    snprintf(path, sizeof(path), "%s/%s", p, attr);
    if (realpath(path, resolved)) g_ptr_array_add(a, strdup(strrchr(resolved, '/') + 1));
}
static const char *mm_kernel_event_properties_get_subsystem(const char *p) { return p; }
int main(int argc, char **argv) {
    assert(argc == 3);
    struct { const char *net_driver; const char *sysfs_path; const char *properties; } priv = {0};
    struct { void *unused; __typeof__(priv) *priv; } obj = {0, &priv}, *self = &obj;
    struct { int data_format_combination_i; } context, *ctx = &context;
    const char *net_port_driver;
    const char *names[] = {NULL, "", "unrelated", "rmnet_ipa0", "ipa", "rmnet_ipa", "bam-dmux", "qmi_wwan"};
    for (unsigned i=0; i<sizeof(names)/sizeof(names[0]); i++) {
        int expected = i == 4 || i == 5;
        net_port_driver = priv.net_driver = names[i];
        for (int loop=-1; loop<=0; loop++) {
            ctx->data_format_combination_i = loop;
            assert((ALLOCATE) == (expected && loop < 0));
            assert((OPEN_DPM) == expected);
            assert((PAIR) == expected);
        }
    }
    priv.sysfs_path = argv[1]; priv.properties = argv[2];
    GPtrArray *drivers;
LOOKUP
    puts(drivers->v[0] ? drivers->v[0] : "(null)");
    for (unsigned i=0; i<drivers->len; i++) free(drivers->v[i]);
    free(drivers);
}
'''
        c = c.replace("ALLOCATE", allocate).replace("OPEN_DPM", open_dpm).replace("PAIR", pair).replace("LOOKUP", lookup)
        source = self.root / "harness.c"
        source.write_text(c)
        binary = self.root / "harness"
        subprocess.run([os.environ.get("CC", "cc"), "-Wall", "-Wextra", "-Werror", str(source), "-o", str(binary)], check=True)
        fixture = self.root / "sysfs-fixture"
        fixture.mkdir()
        real_driver = self.root / "drivers" / "rmnet_ipa"
        real_driver.mkdir(parents=True)
        def run(subsystem="net"):
            return subprocess.check_output([str(binary), str(fixture), subsystem], text=True).strip()
        self.assertEqual(run(), "(null)")
        (fixture / "device").mkdir()
        (fixture / "device/driver").symlink_to(real_driver)
        self.assertEqual(run(), "rmnet_ipa")
        self.assertEqual(run("tty"), "(null)")
        direct = self.root / "drivers" / "other"
        direct.mkdir()
        (fixture / "driver").symlink_to(direct)
        self.assertEqual(run(), "other")
        (fixture / "driver").unlink()
        (fixture / "device/driver").unlink()
        (fixture / "device/driver").symlink_to(self.root / "absent-driver")
        self.assertEqual(run(), "(null)")


if __name__ == "__main__":
    unittest.main(verbosity=2)
