# ModemManager 1.22.0: driver discovery, IPA gates and remaining unknowns

Source reviewed: upstream tag `1.22.0`, peeled commit
`03f786ce66360d67c669f4f122f8aa458e6f01ea`, obtained from the
[upstream GitHub mirror](https://github.com/linux-mobile-broadband/ModemManager/tree/03f786ce66360d67c669f4f122f8aa458e6f01ea).
Line numbers below refer to that pristine source. No device was contacted.

## The error and DPM are separate gates

- `src/plugins/qcom-soc/mm-broadband-modem-qmi-qcom-soc.c:128`: the
  `peek_port_qmi_for_data()` override accepts `ipa`, then `bam-dmux` at line
  131. Its error at line 137 is `Unsupported QMI kernel driver for 'net/%s': %s`.
  A null driver is rejected here. This is not an error emitted by DPM.
- `src/mm-port-qmi.c:1880`: allocate a DPM client on the first setup iteration
  only if `net_driver` is `ipa`.
- `src/mm-port-qmi.c:1896`: run `dpm_open_port()` only if `net_driver` is `ipa`.

The patch accepts exactly `rmnet_ipa` as an additional name in these three
conditions. `NULL`, an empty string, unrelated names and netdev names such as
`rmnet_ipa0` do not become accepted driver names.

## OpenWrt event and sysfs trace

The OpenWrt 24.10 [package Makefile](https://github.com/openwrt/packages/blob/openwrt-24.10/net/modemmanager/Makefile)
builds MM with `-Dudev=false`. In its
`files/etc/hotplug.d/net/25-modemmanager-net`, line 16 calls
`mm_report_event "$ACTION" "$INTERFACE" "net" "/sys$DEVPATH"`.
`files/usr/share/ModemManager/modemmanager.common:128-146` filters virtual
interfaces before caching/reporting; stock only allows the listed mux names.
The wayne ROM assembly has a separate `rmnet_ipa*` allowlist patch. That is not
part of this feed change. An event that never reaches MM is not repaired here.

`modemmanager.common:164` sends only `action`, `name` and `subsystem` through
`mmcli --report-kernel-event`. The cached/sysfs path and the hotplug environment's
`DRIVER` are **not** a driver override in that call.

`mm-base-manager.c:460-467` creates `MMKernelDeviceGeneric` for add events in the
no-udev build. `kerneldevice/mm-kernel-device-generic.c:179-183` resolves
`/sys/class/<subsystem>/<name>` itself. Its bus detection at lines 495-524 and
platform traversal at lines 298-332 walk directory parents. For a virtual
netdev, `preload_contents_other():262` only reads `<netdev>/driver`; a
`<netdev>/device/driver` symlink is not consulted. `kernel_device_get_driver()`
at line 687 consequently returns NULL if the first path is missing.

The patch adds a **net-only, missing-direct-driver fallback** to read the
basename of an existing, resolvable `<netdev>/device/driver`. It preserves the
normal direct driver and leaves the driver NULL when both paths are absent or
broken. It does not infer a driver from the interface name, create symlinks,
change device IDs, or accept arbitrary null drivers. This fixes a source-level
lookup gap; whether the current device actually supplies that link remains
unverified. The udev backend is unchanged because this SDK uses the generic one.

`mm-base-modem.c:1634-1645` copies the first data netport's discovered driver
and canonical sysfs path into every QMI port. Thus missing driver discovery
also prevents the independent DPM conditions from matching.

## DPM endpoint attributes are not inferred

`mm-port-qmi.c:1749-1756` reads:

- `<net_sysfs_path>/device/modem/tx_endpoint_id`
- `<net_sysfs_path>/device/modem/rx_endpoint_id`

If either parsed value remains zero, lines 1760-1766 warn and skip automatic
DPM opening. Lines 1772-1775 swap host TX/RX to modem RX/TX and use the stored
endpoint type and interface number. Only hardware data ports are included;
this routine does not reproduce the manual command's control-port TLV.
The entire `dpm_open_port()` function is unchanged by this patch.

A successful manual DPM request with endpoint values `1` does **not** prove
these actual hardware IDs, their sysfs availability or the required endpoint
binding. No IDs, control-port names or DPM payload defaults were added.

## Other literal IPA checks (reviewed, intentionally unchanged)

- `mm-port-qmi.c:697`: checksum/offload attributes under `device/feature/`.
- `mm-port-qmi.c:1142,1181`: assumes IPA requires rmnet multiplexing.
- `mm-bearer-qmi.c:2466`: default multiplex policy is required for `ipa`.
- `mm-modem-helpers-qmi.c:2428`: maps `ipa` to EMBEDDED. Mapping `rmnet_ipa`
  here would also select interface **1** in `mm-port-qmi.c:152-154`, bypassing
  the existing wayne QRTR fallback to EMBEDDED/0. This change does not make
  that additional, unverified endpoint assumption.
- `plugins/qcom-soc/77-mm-qcom-soc.rules:7`: driver-based tagging; ROM assembly
  separately supplies the existing name-based tagging rule.

These are not evidence of downstream `rmnet_ipa` feature compatibility. To keep
this change bounded to discovery/pairing/DPM, they are reported rather than
silently treating the two drivers as ABI-identical everywhere. The pre-existing
UNKNOWN/UNDEFINED QRTR fallback is retained; it is not newly validated here.
The historical root-level patch is not CI's input; CI generates its patch from
`files/wayne-mm-ep-fix.py`.

## Verification and limits

`python3 files/test-wayne-mm-fix.py <pristine-source-root>` checks source anchors,
patch round-trip application, fail-without-partial-edits on source drift and
reapplication, unchanged DPM attribute/payload logic and existing fallback.
It compiles the extracted gate predicates and discovery block using a small
standalone C harness. Synthetic filesystem fixtures test direct-driver priority,
existing `device/driver`, missing/broken links and non-net exclusion; these are
explicit test fixtures, not device observations or fabricated endpoint IDs.

The SDK staging step runs these tests before packaging and bumps the next
package to `1.22.0-r22`. No new IPK, complete SDK build, CI run, push, flash or
on-device validation is claimed.

WDS error 70 persisted after the reported manual DPM/WDA steps. Its cause is
not established. The earlier separate qmicli invocations allocated/released
different WDS clients; they did not test endpoint binding and start-network on
the same retained client. Actual sysfs layout/IDs, endpoint interface, downstream
multiplex/offload compatibility and correct WDS CID lifetime remain unknown.
