# #### Explanation: packages the files made by build-all.sh into .ipk (24.10) or .apk (25.12+).
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wayne-modemmanager
PKG_VERSION:=1.1.0
PKG_RELEASE:=1
PKG_MAINTAINER:=devhamid
PKG_LICENSE:=MIT

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=LuCI Modem Manager for Xiaomi Mi 6X (wayne)
  DEPENDS:=@aarch64 +luci-base +rpcd +rpcd-mod-luci +rpcd-mod-iwinfo +modemmanager +vnstat2 +iwinfo +kmod-nf-conntrack
endef

define Package/$(PKG_NAME)/conffiles
/etc/config/wayne_dash
endef

define Build/Compile
	test -f ./files/usr/libexec/rpcd/wayne.telemetry
	test -f ./files/www/luci-static/resources/wayne-dash/app.js
endef

define Package/$(PKG_NAME)/install
	$(CP) ./files/* $(1)/
	chmod 0755 $(1)/usr/libexec/rpcd/wayne.telemetry $(1)/etc/init.d/wayne-dash $(1)/etc/uci-defaults/40_luci-app-wayne
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
