#!/usr/bin/env python3
"""Apply the wayne WDS bind-before-start fix to ModemManager 1.22.0's bearer.

Root cause on sdm660/wayne (verified on device, EVIDENCE.md of parent task):
the modem firmware rejects WDS Start Network (0x0020) with QMI protocol error
70 InvalidOperation unless the WDS client was first bound to a data port via
WDS Bind Mux Data Port (0x00a2). A retained-socket helper that issues 0x00a2
(ep-type=embedded, ep-iface-number=0, mux-id=0) THEN 0x0020 on the SAME live
QRTR socket establishes the data call and yields a real IPv4, gateway, DNS,
MTU and a default route. Both bare qmicli (one socket per invocation, so the
bind never carries to the start) and stock ModemManager fail with error 70.

MM 1.22.0's QMI bearer connect path only binds the WDS client when either
  * an SIO port is known (ctx->endpoint.sio_port != QMI_SIO_PORT_NONE), or
  * a mux id was assigned by setup-link (ctx->mux_id != UNBOUND).
Neither holds for wayne's non-multiplexed, no-SIO QRTR data port, so
CONNECT_STEP_BIND_DATA_PORT_IPV4/IPV6 falls straight through to
CONNECT_STEP_START_NETWORK_IPV4/IPV6 on an UNBOUND client -> error 70.

FIX: for QRTR control ports (integrated SoC modems like wayne), default the
bearer to mux-id 0 and run WDS Bind Mux Data Port (EMBEDDED / iface 0 — the
exact endpoint wayne's DPM-open uses) before Start Network. The bind is made
NON-FATAL: if a modem rejects 0x00a2 we log and continue so Start Network
still runs, preserving prior behaviour for any QRTR modem that does not need
the bind.

  Edit 1: include mm-port-qmi.h for mm_port_get_subsys / MM_PORT_SUBSYS_QRTR.
  Edit 2: add need_mux_bind to ConnectContext.
  Edit 3: resolve need_mux_bind when the QMI control port is grabbed.
  Edit 4: default mux_id to 0 for QRTR in BIND_DATA_PORT_IPV4.
  Edit 5: same for BIND_DATA_PORT_IPV6.
  Edit 6: make a failed Bind Mux Data Port non-fatal (log + continue).

Usage: python3 wayne-mm-wds-bind-fix.py <modemmanager-source-root>
Exits non-zero if any anchor count differs from the expected value.
"""
import pathlib
import sys

REPLACEMENTS = {
    "src/mm-bearer-qmi.c": [
        # 1. Header for mm_port_get_subsys / MM_PORT_SUBSYS_QRTR.
        (
            '#include "mm-modem-helpers.h"\n',
            '#include "mm-modem-helpers.h"\n'
            '#include "mm-port-qmi.h"\n',
            1,
        ),
        # 2. ConnectContext field.
        (
            "    gboolean           sio_port_failed;\n",
            "    gboolean           sio_port_failed;\n"
            "    /* wayne: QRTR control ports need a WDS Bind Mux Data Port before\n"
            "     * Start Network, or the modem rejects it with QMI error 70\n"
            "     * InvalidOperation. */\n"
            "    gboolean           need_mux_bind;\n",
            1,
        ),
        # 3. Resolve need_mux_bind when the QMI control port is grabbed
        #    (anchored to _init_connect's dap assignment + following comment
        #    so it does not match the SETUP_LINK dap read elsewhere).
        (
            "    ctx->dap = mm_port_qmi_get_data_aggregation_protocol (ctx->qmi);\n"
            "\n"
            "    /* load all settings from bearer */\n",
            "    ctx->dap = mm_port_qmi_get_data_aggregation_protocol (ctx->qmi);\n"
            "\n"
            "    /* Integrated-SoC modems expose their QMI control port over QRTR and\n"
            "     * require the WDS client to be bound to a mux data port before Start\n"
            "     * Network; otherwise the modem returns\n"
            "     * QMI_PROTOCOL_ERROR_INVALID_OPERATION (error 70). Default to mux-id 0 /\n"
            "     * EMBEDDED endpoint 0, matching the DPM-open endpoint used on the wayne\n"
            "     * rmnet_ipa0 data port. */\n"
            "    ctx->need_mux_bind = (mm_port_get_subsys (MM_PORT (ctx->qmi)) == MM_PORT_SUBSYS_QRTR);\n"
            "\n"
            "    /* load all settings from bearer */\n",
            1,
        ),
        # 4. IPv4 bind step: force mux-id 0 for QRTR.
        (
            "    case CONNECT_STEP_BIND_DATA_PORT_IPV4:\n"
            "        /* If SIO port given, bind client to it */\n",
            "    case CONNECT_STEP_BIND_DATA_PORT_IPV4:\n"
            "        /* wayne: QRTR data ports have no SIO port and no setup-link mux\n"
            "         * id, so the mux-bind step below would be skipped. Force mux-id 0\n"
            "         * so the WDS client gets bound before Start Network (else QMI\n"
            "         * error 70). */\n"
            "        if (ctx->need_mux_bind && ctx->mux_id == QMI_DEVICE_MUX_ID_UNBOUND)\n"
            "            ctx->mux_id = 0;\n"
            "\n"
            "        /* If SIO port given, bind client to it */\n",
            1,
        ),
        # 5. IPv6 bind step: same.
        (
            "    case CONNECT_STEP_BIND_DATA_PORT_IPV6:\n"
            "        /* If SIO port given, bind client to it */\n",
            "    case CONNECT_STEP_BIND_DATA_PORT_IPV6:\n"
            "        /* wayne: force mux-id 0 as in the IPv4 path (QRTR data ports\n"
            "         * have neither an SIO port nor a setup-link mux id). */\n"
            "        if (ctx->need_mux_bind && ctx->mux_id == QMI_DEVICE_MUX_ID_UNBOUND)\n"
            "            ctx->mux_id = 0;\n"
            "\n"
            "        /* If SIO port given, bind client to it */\n",
            1,
        ),
        # 6. Non-fatal Bind Mux Data Port (log + continue to Start Network).
        #    bind_mux_data_port_ready has no `self`, so fetch the bearer from
        #    the task the same way other callbacks in this file do.
        (
            "    ConnectContext                                *ctx;\n"
            "    GError                                        *error = NULL;\n"
            "    g_autoptr(QmiMessageWdsBindMuxDataPortOutput)  output = NULL;\n"
            "\n"
            "    ctx  = g_task_get_task_data (task);\n"
            "\n"
            "    g_assert (ctx->running_ipv4 || ctx->running_ipv6);\n"
            "    g_assert (!(ctx->running_ipv4 && ctx->running_ipv6));\n"
            "\n"
            "    output = qmi_client_wds_bind_mux_data_port_finish (client, res, &error);\n"
            "    if (!output || !qmi_message_wds_bind_mux_data_port_output_get_result (output, &error)) {\n"
            "        g_prefix_error (&error, \"Couldn't bind mux data port: \");\n"
            "        complete_connect (task, NULL, error);\n"
            "        return;\n"
            "    }\n",
            "    ConnectContext                                *ctx;\n"
            "    GError                                        *error = NULL;\n"
            "    g_autoptr(QmiMessageWdsBindMuxDataPortOutput)  output = NULL;\n"
            "    MMBearerQmi                                   *self;\n"
            "\n"
            "    ctx  = g_task_get_task_data (task);\n"
            "    self = g_task_get_source_object (task);\n"
            "\n"
            "    g_assert (ctx->running_ipv4 || ctx->running_ipv6);\n"
            "    g_assert (!(ctx->running_ipv4 && ctx->running_ipv6));\n"
            "\n"
            "    output = qmi_client_wds_bind_mux_data_port_finish (client, res, &error);\n"
            "    if (!output || !qmi_message_wds_bind_mux_data_port_output_get_result (output, &error)) {\n"
            "        /* Non-fatal: some modems reject Bind Mux Data Port. Log and fall\n"
            "         * through to Start Network, which will report the real error if\n"
            "         * the bind was actually required (e.g. QMI error 70). */\n"
            "        mm_obj_dbg (self, \"couldn't bind mux data port: %s\",\n"
            "                    error ? error->message : \"unknown error\");\n"
            "        g_clear_error (&error);\n"
            "    }\n",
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
            print(f"wayne-mm-wds-bind-fix: cannot read {path}: {exc}", file=sys.stderr)
            return 1
        updated = src
        for old, new, expected_count in replacements:
            count = updated.count(old)
            if count != expected_count:
                print(
                    f"wayne-mm-wds-bind-fix: anchor count != {expected_count} in "
                    f"{relative} (got {count}); source layout differs from 1.22.0",
                    file=sys.stderr,
                )
                return 1
            updated = updated.replace(old, new)
        edits.append((path, src, updated))

    for path, _src, updated in edits:
        path.write_text(updated)

    print("wayne-mm-wds-bind-fix: WDS bind-before-start (QRTR mux-id 0) applied")
    return 0


if __name__ == "__main__":
    sys.exit(main())
