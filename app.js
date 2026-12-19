const { CLOUD_ENV_ID } = require("./utils/cloud-config");

App({
  onLaunch() {
    if (wx.cloud && CLOUD_ENV_ID) {
      wx.cloud.init({
        env: CLOUD_ENV_ID,
        traceUser: false
      });
    } else {
      console.warn("未配置云开发或客户端不支持，将使用本地公园数据。");
    }
  },

  globalData: {
    cityCenter: {
      latitude: 31.8206,
      longitude: 117.2272
    },
    cloudEnvId: CLOUD_ENV_ID
  }
});
