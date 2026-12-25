# #### Explanation: packs the files made by build-all.sh into .ipk (24.10) or .apk (25.12+).
#
# One package provides the whole Wayne Modem Manager UI: the React dashboard, the
# consolidated Modem & bearer page and the armed-gated Radio page, behind ONE menu
# entry and ONE rpcd ACL object. The superseded packages/luci-app-wayne-modem tree
# was folded in here and deleted; see docs/evidence/t_c18e9585-modem-radio-merge.md.
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wayne-modemmanager
PKG_VERSION:=1.3.27
PKG_RELEASE:=1
PKG_MAINTAINER:=devhamid
PKG_LICENSE:=MIT

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=LuCI Modem Manager for Xiaomi Mi 6X (wayne)
  # No kmod-* dependency: this app targets images that reuse a vendor
  # 4.19 kernel with NF_CONNTRACK built in (CONFIG_NF_CONNTRACK=y), and the
  # armsr target publishes no kmods at all, so a hard kmod dep makes the
  # package uninstallable on the only hardware it ships to.
  DEPENDS:=@aarch64 +luci-base +rpcd +rpcd-mod-luci +rpcd-mod-iwinfo +modemmanager +vnstat2 +iwinfo
endef

define Package/$(PKG_NAME)/conffiles
/etc/config/wayne_dash
endef

# The three views are hand-written LuCI modules (the React bundle and the radio
# view are vendored, see vendor-provenance.json); fail the build early if any of
# them is missing rather than shipping a package with a dead menu tab.
define Build/Compile
	test -f ./files/usr/libexec/rpcd/wayne.telemetry
	test -f ./files/www/luci-static/resources/wayne-dash/app.js
	test -f ./files/www/luci-static/resources/view/wayne/dashboard.js
	test -f ./files/www/luci-static/resources/view/wayne/modem.js
	test -f ./files/www/luci-static/resources/view/wayne/modem.css
	test -f ./files/www/luci-static/resources/view/wayne/modem-house.svg
	test -f ./files/www/luci-static/resources/view/wayne/radio.js
	test -f ./files/usr/share/luci/menu.d/luci-app-wayne-modemmanager.json
	test -f ./files/usr/share/rpcd/acl.d/luci-app-wayne-modemmanager.json
endef

define Package/$(PKG_NAME)/install
	$(CP) ./files/* $(1)/
	chmod 0755 $(1)/usr/libexec/rpcd/wayne.telemetry $(1)/etc/init.d/wayne-dash $(1)/etc/uci-defaults/40_luci-app-wayne
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
