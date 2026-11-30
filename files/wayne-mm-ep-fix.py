#!/usr/bin/env python3
"""Apply the wayne IPA/QRTR endpoint fix to ModemManager 1.22.0's mm-port-qmi.c.

Root cause on sdm660/wayne: the data netdev is `rmnet_ipa0` with kernel driver
`rmnet_ipa`. ModemManager 1.22.0's `mm_port_net_driver_to_qmi_endpoint_type()`
(src/mm-modem-helpers-qmi.c) maps `qmi_wwan`->HSUSB, `mhi_net`->PCIE,
`ipa`->EMBEDDED, `bam-dmux`->BAM_DMUX, and everything else ->
QMI_DATA_ENDPOINT_TYPE_UNKNOWN. `rmnet_ipa` is not in that list, so the QMI
data port's endpoint_type ends up UNKNOWN and the WDA Set/Get Data Format
requests that carry the endpoint TLV are rejected by modem firmware with
QMI_PROTOCOL_ERROR_INVALID_ARGUMENT (QMI error 48) — the data link never
completes setup.

FIX (port of justinr1234 / ModemManager MR !1452, Qualcomm Harsh Sharma):
for a QRTR control port whose endpoint_type is UNKNOWN/UNDEFINED, default to
EMBEDDED with interface number 0. This is exactly the endpoint our on-device
manual DPM-open used successfully:
  qmicli -d qrtr://0 --dpm-open-port="ctrl-ep-type=embedded,
    ctrl-ep-iface-number=0, ctrl-port-name=rmnet_ipa0,
    hw-data-ep-type=embedded, hw-data-ep-iface-number=0,
    hw-data-rx-id=1, hw-data-tx-id=1"
after which WDA Get/Set Data Format with ep-type=embedded, ep-iface-number=0
succeeded. Setting it on self->priv (not a local) matters: the DPM-open step
and mm_port_qmi_get_endpoint_info() both read self->priv->endpoint_type.

Exact string replacement — immune to line offsets (no quilt line matching).

Usage: python3 wayne-mm-ep-fix.py <path-to-mm-port-qmi.c>
Exits non-zero if the anchor is not found exactly once.
"""
import pathlib
import sys

OLD = (
    "    if (mm_port_get_subsys (MM_PORT (self)) == MM_PORT_SUBSYS_QRTR)\n"
    "        ctx->use_endpoint = TRUE;\n"
)

NEW = (
    "    if (mm_port_get_subsys (MM_PORT (self)) == MM_PORT_SUBSYS_QRTR) {\n"
    "        /* For QRTR-based SoC modems with an unrecognized net driver\n"
    "         * (e.g. 'rmnet_ipa' on sdm660/wayne, which\n"
    "         * mm_port_net_driver_to_qmi_endpoint_type() does not map),\n"
    "         * default to EMBEDDED/0. This is the standard endpoint type for\n"
    "         * integrated SoC modems and avoids InvalidArgument (QMI error\n"
    "         * 48) from modems that require the endpoint TLV in WDA\n"
    "         * requests. Ported from justinr1234 / MR !1452. */\n"
    "        if (self->priv->endpoint_type == QMI_DATA_ENDPOINT_TYPE_UNKNOWN ||\n"
    "            self->priv->endpoint_type == QMI_DATA_ENDPOINT_TYPE_UNDEFINED) {\n"
    "            self->priv->endpoint_type = QMI_DATA_ENDPOINT_TYPE_EMBEDDED;\n"
    "            self->priv->endpoint_interface_number = 0;\n"
    "        }\n"
    "        ctx->use_endpoint = TRUE;\n"
    "    }\n"
)


def main() -> int:
    if len(sys.argv) != 2:
        print(f"usage: {sys.argv[0]} <mm-port-qmi.c>", file=sys.stderr)
        return 2
    path = pathlib.Path(sys.argv[1])
    src = path.read_text()
    count = src.count(OLD)
    if count != 1:
        print(
            f"wayne-mm-ep-fix: QRTR anchor count != 1 (got {count}); "
            "source layout differs from expected 1.22.0",
            file=sys.stderr,
        )
        return 1
    path.write_text(src.replace(OLD, NEW))
    print("wayne-mm-ep-fix: QRTR EMBEDDED/0 fallback applied")
    return 0


if __name__ == "__main__":
    sys.exit(main())
