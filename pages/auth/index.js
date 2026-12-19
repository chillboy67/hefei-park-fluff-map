const dataService = require("../../utils/data-service");

Page({
  data: {
    submitting: false,
    isLoggedIn: false
  },

  onShow() {
    this.setData({
      isLoggedIn: dataService.isLoggedIn()
    });
  },

  async handleWechatLogin() {
    if (this.data.submitting) {
      return;
    }

    this.setData({
      submitting: true
    });

    wx.showLoading({
      title: "登录中"
    });

    try {
      await dataService.loginWithWeChat();
      wx.showToast({
        title: "登录成功",
        icon: "success"
      });

      setTimeout(
        function navigate() {
          this.goHome();
        }.bind(this),
        300
      );
    } catch (error) {
      const message =
        (error && (error.errMsg || error.message)) || "云函数调用失败，请打开开发者工具控制台查看详情";

      console.error("wechat login failed");
      wx.showModal({
        title: "登录失败",
        content: message,
        showCancel: false
      });
    } finally {
      this.setData({
        submitting: false
      });
      wx.hideLoading();
    }
  },

  goHome() {
    wx.switchTab({
      url: "/pages/index/index"
    });
  }
});
