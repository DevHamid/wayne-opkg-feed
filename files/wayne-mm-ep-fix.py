#!/usr/bin/env python3
"""Apply the wayne QRTR endpoint and rmnet_ipa driver fixes.

Usage: python3 wayne-mm-ep-fix.py <modemmanager-source-root>

The source root must contain ModemManager 1.22.0's src/ directory. Every
replacement is anchored to the expected 1.22.0 source layout and match count.
The endpoint helper intentionally keeps `rmnet_ipa` as UNKNOWN: the existing
QRTR fallback in mm-port-qmi.c then selects EMBEDDED/0 instead of assuming an
unverified interface number.
"""
import pathlib
import sys


REPLACEMENTS = {
    "src/mm-port-qmi.c": [
        (
            "    if (mm_port_get_subsys (MM_PORT (self)) == MM_PORT_SUBSYS_QRTR)\n"
            "        ctx->use_endpoint = TRUE;\n",
            "    if (mm_port_get_subsys (MM_PORT (self)) == MM_PORT_SUBSYS_QRTR) {\n"
            "        /* Preserve the existing wayne QRTR fallback. */\n"
            "        if (self->priv->endpoint_type == QMI_DATA_ENDPOINT_TYPE_UNKNOWN ||\n"
            "            self->priv->endpoint_type == QMI_DATA_ENDPOINT_TYPE_UNDEFINED) {\n"
            "            self->priv->endpoint_type = QMI_DATA_ENDPOINT_TYPE_EMBEDDED;\n"
            "            self->priv->endpoint_interface_number = 0;\n"
            "        }\n"
            "        ctx->use_endpoint = TRUE;\n"
            "    }\n",
            1,
        ),
        (
            '            if ((g_strcmp0 (self->priv->net_driver, "ipa") == 0) && (ctx->data_format_combination_i < 0)) {\n',
            '            if (((g_strcmp0 (self->priv->net_driver, "ipa") == 0) ||\n'
            '                 (g_strcmp0 (self->priv->net_driver, "rmnet_ipa") == 0)) &&\n'
            '                (ctx->data_format_combination_i < 0)) {\n',
            1,
        ),
        (
            '            if (g_strcmp0 (self->priv->net_driver, "ipa") == 0) {\n',
            '            if (g_strcmp0 (self->priv->net_driver, "ipa") == 0 ||\n'
            '                g_strcmp0 (self->priv->net_driver, "rmnet_ipa") == 0) {\n',
            1,
        ),
    ],
    "src/plugins/qcom-soc/mm-broadband-modem-qmi-qcom-soc.c": [
        (
            'if (g_strcmp0 (net_port_driver, "ipa") == 0)',
            'if (g_strcmp0 (net_port_driver, "ipa") == 0 ||\n'
            '        g_strcmp0 (net_port_driver, "rmnet_ipa") == 0)',
            1,
        ),
    ],

    "src/kerneldevice/mm-kernel-device-generic.c": [
        (
            '    ptr_array_add_sysfs_attribute_link_basename (drivers, self->priv->sysfs_path, "driver", NULL);\n',
            '    ptr_array_add_sysfs_attribute_link_basename (drivers, self->priv->sysfs_path, "driver", NULL);\n'
            '    /* A virtual netdev may expose its real driver via a device link. */\n'
            '    if (drivers->len == 0 &&\n'
            '        g_strcmp0 (mm_kernel_event_properties_get_subsystem (self->priv->properties), "net") == 0)\n'
            '        ptr_array_add_sysfs_attribute_link_basename (drivers, self->priv->sysfs_path, "device/driver", NULL);\n',
            1,
        ),
    ],
}


def main() -> int:
    if len(sys.argv) != 2:
        print(f"usage: {sys.argv[0]} <modemmanager-source-root>", file=sys.stderr)
        return 2

    root = pathlib.Path(sys.argv[1])
    edits = []
    for relative, replacements in REPLACEMENTS.items():
        path = root / relative
        try:
            src = path.read_text()
        except OSError as exc:
            print(f"wayne-mm-fix: cannot read {path}: {exc}", file=sys.stderr)
            return 1
        updated = src
        for old, new, expected_count in replacements:
            count = updated.count(old)
            if count != expected_count:
                print(
                    f"wayne-mm-fix: anchor count != {expected_count} in {relative} "
                    f"(got {count} for {old!r}); source layout differs from expected 1.22.0",
                    file=sys.stderr,
                )
                return 1
            updated = updated.replace(old, new)
        edits.append((path, src, updated))

    for path, _src, updated in edits:
        path.write_text(updated)

    print("wayne-mm-fix: QRTR fallback, net device/driver discovery and rmnet_ipa gates applied")
    return 0


if __name__ == "__main__":
    sys.exit(main())
