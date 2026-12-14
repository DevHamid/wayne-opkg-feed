# Wayne Modem page packaged as `luci-app-wayne-modem` (ipk + apk)

Task: t_7e3ddd4f (`[PKG] Ship the overhauled Wayne Modem page as luci-app-wayne-modem`).
Repo: **DevHamid/wayne-opkg-feed**, branch `master`.
Pushed commit: `596295f80ab29e2bdab9fe2a2c37bb66df04b87a`
(`feat(modem): ship luci-app-wayne-modem as a package (ipk + apk)`, author `shifu <shifu@hermes.local>`).

## What was done

| # | Change |
| --- | --- |
| 1 | Consolidated the split views into one package: `packages/luci-app-wayne-modem/{Makefile,files/}` shipping `www/luci-static/resources/view/wayne-modem/{modem.js,dashboard.css,modem-house.svg}`, the menu JSON and the rpcd ACL. |
| 2 | `modem.js` merges overlay `wayne-modem/status.js` (dashboard, charts, quick actions, charge policy, APN) + `connection.js` (ModemManager identity/bearer table) + the read-only half of `radio.js` (serving/neighbour cells) + `adguardhome.js` (Services section) into four in-page sections. |
| 3 | `.github/workflows/build-wayne-modem.yml` — SDK 24.10.4 `armsr/armv8` build of the `.ipk` into `aarch64_generic/`, then repack of the same payload into a noarch `.apk` and a byte-identity assertion against the published, signed `.apk`. |
| 4 | `make-wayne-modem-apk.py` — ipk→apk converter: rejects ELF payloads, pins file modes/ownership/mtime (root:root via an owner map), so the `.apk` is byte-reproducible. |
| 5 | `check-page-acl.py` — offline gate: every `rpc.declare`/file path/uci config the page uses is granted, and the menu node + ACL object name are unchanged. |
| 6 | `apk/25.12/noarch/luci-app-wayne-modem-1.0.0-r1.apk` signed with the existing Wayne feed key + `packages.adb` regenerated + `upstream.json` entry (this is the 25.12 lane). |
| 7 | `docs/evidence/modem-page-route.md` — the route/pin contract for the debug board, plus the ROM-side overlay files that become redundant. |
| 8 | `check-apk.yml` + `make-apk-index.py` — the pinned `apk-tools-static-3.0.11-r0.apk` now 404s on the Alpine CDN, which broke the apk lane verification; pinned `3.0.12-r0` with the ROM CI digest, and `mkndx` now gets `--allow-untrusted` (apk-tools 3.0.12 refuses to index otherwise). |

## Verified (real evidence)

| Check | Evidence |
| --- | --- |
| Page JS parses | `node --check …/view/wayne-modem/modem.js` → OK |
| ACL gate | `python3 check-page-acl.py .` → "ACL gate OK…"; negative test (dropping `wayne.dashboard:metrics`) correctly fails the gate |
| apk payload installs | `apk.static --root /tmp/instroot --allow-untrusted --no-network extract` → all 5 files with correct paths, `0644`; archive records `root:root` |
| apk signature + index | `apk.static --keys-dir apk/25.12/keys verify <4 pkgs> packages.adb` → all OK |
| apk reproducibility | two `mkpkg` runs of the same payload → identical SHA-256 |
| apk payload == source | `apk extract` → 5 files at the right paths, `modem.js` byte-identical to `packages/luci-app-wayne-modem/files/` |
| opkg lane | `set-ipk-depends.py` → control record `Depends: libc, luci-base`; `make-index.py` regenerates `Packages`/`Packages.gz`; the ROM's own `package_fields()` parser + SHA256 check accepts it |
| page renders (offline) | stub-LuCI harness `tools/page-sim.js`: full payload writes all 29 fields, all 8 quick-action buttons + charge policy + notices + 11-table-row Cell & RF + 4 sections present, absent-modem payload shows the banner — no JS exception in any case |
| two real bugs caught by that harness | charge-policy/system-resources card was dropped in the restructure (update() threw, blanked the page) and the overview's PCI/EARFCN/Cell-ID fields stopped being set |
| CI | run 49216139496 **"Verify self-hosted 25.12 APK feed" completed success** at `596295f8` |
| Feed lane index | `python3 make-index.py` unchanged for the ipk lane until CI commits the `.ipk` (index.yml regenerates `Packages`/`Packages.gz` then) |
| Device (read-only probe) | page files, `wayne.dashboard`/`wayne.charge` ubus objects and all `/usr/lib/wayne` helpers present on the running ROM; no `luci-app-*` opkg records (overlay-installed) |

## NOT verified (state this, do not claim it)

* **The SDK build of the `.ipk` is still unproven.** Three CI attempts ran; the first exposed that the 24.10.4 SDK cannot compile the `luci-base` dependency chain (three GitHub sources no longer reproduce their recorded hashes — "Wrong hash, probably caused by .gitattributes"), the second calibrated the install recipe cwd, and the third (run 49218591406) was still running. Until a build job completes, the published `.ipk` does not exist in `aarch64_generic/`, `assemble-2410.py` cannot resolve the package, and the opkg lane is source-only. Also note the `.apk` in the repo was repacked from an equivalent payload, not from the SDK `.ipk` itself — CI asserts byte-identity of that conversion.
* **The `.apk` was built from a payload identical to the SDK install tree, but not from the SDK `.ipk` itself.** The CI job asserts the two are byte-identical; until that run passes, treat the apk as unproven against the SDK output.
* **No device install, no page render, no hardware behaviour.** Nothing was installed on the phone, the phone was only read-probed. "Renders with modem absent" is a code-level guarantee (all payloads wrapped in `safe()`, explicit absent banner) — **not** an observed render.
* The SDK `$(PKG_BUILD_DIR)/files` staging in the Makefile install recipe follows the documented OpenWrt convention; if the SDK disagrees, the CI run fails and must be fixed, not hand-waved.
* The debug board still owns: removing the ROM overlay copies, the landing-page redirect, and everything else on `debug-wayne-openwrt`.

## Coordination record

Posted to the card (comment id 1): route, artifacts, pins, landing-page fallback order, the parent-node decision, and the list of ROM-side leftovers to delete.