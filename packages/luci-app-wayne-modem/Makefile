#
# luci-app-wayne-modem — Wayne Modem page (Wayne / Mi 6X, SDM660).
#
# Source-build lane: CI compiles this Makefile in the ImmortalWrt 24.10.4
# armsr/armv8 SDK, then converts the resulting .ipk to a noarch .apk for the
# 25.12 apk lane. See .github/workflows/build-wayne-modem.yml.
#
# The package carries the consolidated modem page (overview / bearer detail /
# read-only cell & RF / services) plus its rpcd ACL and menu entry. It does NOT
# carry the ROM-side helpers (/usr/lib/wayne/*, /usr/libexec/rpcd/*) that it
# reads: those stay in the ROM overlay, and the ACL object name stays
# "luci-app-wayne-modem" so existing grants keep working.
#

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wayne-modem
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
# Numeric PKG_RELEASE => the SDK emits Version 1.0.0-r1 (OpenWrt's "-rN" release
# form) and luci-app-wayne-modem_1.0.0-r1_all.ipk. apk-tools accepts that exact
# version, so the noarch APK lane ships the same 1.0.0-r1. Pinned in
# .github/workflows/build-wayne-modem.yml and docs/evidence/modem-page-route.md.
# Do NOT set PKG_RELEASE:=r1: that produces the doubled "1.0.0-rr1".
PKG_LICENSE:=Apache-2.0
PKG_MAINTAINER:=wayne

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-wayne-modem
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=Wayne Modem page (consolidated)
  # Deliberately empty: this package is pure data (JS/CSS/SVG/JSON) and has no
  # build-time dependency. Declaring luci-base here would make the SDK compile
  # the luci-base chain first, and the 24.10.4 SDK's three GitHub sources
  # (jow-/ucode, jow-/lucihttp, jow-/csstidy-cpp) no longer reproduce their
  # recorded hashes, so that build dies before reaching this package.
  # The runtime requirement is written into the ipk control record by
  # set-ipk-depends.py, which CI runs after the SDK build.
  DEPENDS:=
  PKGARCH:=all
  URL:=https://github.com/DevHamid/wayne-opkg-feed
endef

define Package/luci-app-wayne-modem/description
  One LuCI page for the Wayne pocket modem: LTE telemetry charts, ModemManager
  bearer detail, read-only serving/neighbour-cell status, confirmed quick
  actions (mobile data / Wi-Fi / airplane / Bluetooth / flashlights / restart /
  power off), charge-limit policy and APN. Replaces the split wayne-modem
  views (status, connection, radio readout, adguardhome) as an installable
  package instead of loose ROM overlay files.
endef

define Package/luci-app-wayne-modem/conffiles
/usr/share/luci/menu.d/luci-app-wayne-modem.json
/usr/share/rpcd/acl.d/luci-app-wayne-modem.json
endef

# Nothing to compile: the package is arch-independent data. An empty
# Build/Compile also keeps the SDK from trying to run make in a build dir that
# this SDK never populates for a source-less package.
define Build/Compile
endef

# The package install recipe runs in the package directory (CI proves it: the
# recipe's cwd is <pkg dir>), so ./files resolves here. Do NOT use
# $(PKG_BUILD_DIR)/files — this SDK does not stage files/ into the build dir.
define Package/luci-app-wayne-modem/install
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./files/usr/share/rpcd/acl.d/luci-app-wayne-modem.json \
		$(1)/usr/share/rpcd/acl.d/

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./files/usr/share/luci/menu.d/luci-app-wayne-modem.json \
		$(1)/usr/share/luci/menu.d/

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/wayne-modem
	$(INSTALL_DATA) ./files/www/luci-static/resources/view/wayne-modem/* \
		$(1)/www/luci-static/resources/view/wayne-modem/
endef

$(eval $(call BuildPackage,luci-app-wayne-modem))