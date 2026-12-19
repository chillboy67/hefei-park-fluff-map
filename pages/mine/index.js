const dataService = require("../../utils/data-service");

Page({
  data: {
    stats: null,
    viewer: dataService.getLoginSession(),
    adminCode: "",
    themeMode: "light",
    hasMemberAccess: false,
    showPromo: false,
    isLoggedIn: dataService.isLoggedIn()
  },

  async onShow() {
    const isLoggedIn = dataService.isLoggedIn();
    const viewer = dataService.getLoginSession();

    if (!isLoggedIn) {
      this.setData({
        isLoggedIn,
        stats: null,
        viewer,
        hasMemberAccess: false,
        themeMode: "light",
        showPromo: false
      });
      return;
    }

    wx.showLoading({
      title: "加载中"
    });

    try {
      const result = await Promise.allSettled([dataService.getMyStats(), dataService.getViewerProfile()]);
      const statsResult = result[0];
      const viewerResult = result[1];
      const nextViewer = viewerResult.status === "fulfilled" ? viewerResult.value : viewer;

      if (statsResult.status === "rejected") {
        console.error("mine getMyStats failed");
      }

      if (viewerResult.status === "rejected") {
        console.error("mine getViewerProfile failed");
      }

      this.setData({
        isLoggedIn,
        stats: statsResult.status === "fulfilled" ? statsResult.value : null,
        viewer: nextViewer,
        hasMemberAccess: viewerResult.status === "fulfilled" ? dataService.hasMemberAccess(nextViewer) : false,
        themeMode:
          viewerResult.status === "fulfilled" && dataService.hasDarkModeAccess(nextViewer)
            ? dataService.getThemeMode()
            : "light",
        showPromo: viewerResult.status === "fulfilled" ? dataService.isPromoVisible(nextViewer && nextViewer.promo) : false
      });

      if (statsResult.status === "rejected" || viewerResult.status === "rejected") {
        wx.showToast({
          title: "部分信息同步失败",
          icon: "none"
        });
      }
    } catch (error) {
      wx.showToast({
        title: "加载失败",
        icon: "none"
      });
    } finally {
      wx.hideLoading();
    }
  },

  goLogin() {
    wx.navigateTo({
      url: "/pages/auth/index"
    });
  },

  handleAdminCodeInput(event) {
    this.setData({
      adminCode: event.detail.value
    });
  },

  async enableAdminMode() {
    if (!this.data.isLoggedIn) {
      this.goLogin();
      return;
    }

    if (!this.data.adminCode.trim()) {
      wx.showToast({
        title: "请输入管理员引导码",
        icon: "none"
      });
      return;
    }

    wx.showLoading({
      title: "校验中"
    });

    try {
      const viewer = await dataService.bootstrapAdmin(this.data.adminCode.trim());
      this.setData({
        viewer,
        adminCode: "",
        hasMemberAccess: true,
        themeMode: dataService.getThemeMode(),
        showPromo: dataService.isPromoVisible(viewer && viewer.promo)
      });
      wx.showToast({
        title: "已开启管理员权限",
        icon: "success"
      });
    } catch (error) {
      wx.showToast({
        title:
          error && error.message && error.message.indexOf("创建集合") >= 0
            ? "请先创建 admin_users"
            : "管理员引导码错误",
        icon: "none"
      });
    } finally {
      wx.hideLoading();
    }
  },

  copyOpenId() {
    const openId = this.data.viewer && this.data.viewer.openId;
    if (!openId) {
      return;
    }

    wx.setClipboardData({
      data: openId
    });
  },

  goAdminReview() {
    wx.navigateTo({
      url: "/pages/admin/review"
    });
  },

  goAiAssistant() {
    if (!this.data.isLoggedIn) {
      this.goLogin();
      return;
    }

    if (!this.data.hasMemberAccess) {
      wx.showToast({
        title: "会员专享",
        icon: "none"
      });
      return;
    }

    wx.navigateTo({
      url: "/pages/assistant/index"
    });
  },

  toggleThemeMode(event) {
    if (!dataService.hasDarkModeAccess(this.data.viewer)) {
      return;
    }

    const nextMode = dataService.setThemeMode(event.detail.value ? "dark" : "light");
    this.setData({
      themeMode: nextMode
    });
  },

  handleLogout() {
    wx.showModal({
      title: "退出登录",
      content: "退出后需要重新使用微信登录。",
      success: function onConfirm(result) {
        if (!result.confirm) {
          return;
        }

        dataService.logout();
        this.setData({
          stats: null,
          viewer: dataService.getLoginSession(),
          adminCode: "",
          themeMode: "light",
          hasMemberAccess: false,
          showPromo: false,
          isLoggedIn: false
        });
      }.bind(this)
    });
  },

  goHome() {
    wx.switchTab({
      url: "/pages/index/index"
    });
  }
});
