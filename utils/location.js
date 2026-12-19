function getLocationFailureMeta(error) {
  const rawMessage = (error && error.errMsg) || "";
  const message = String(rawMessage).toLowerCase();

  if (
    message.indexOf("auth deny") >= 0 ||
    message.indexOf("auth denied") >= 0 ||
    message.indexOf("no permission") >= 0 ||
    message.indexOf("userfuzzylocation") >= 0
  ) {
    return {
      title: "需要定位授权",
      content: "请在小程序设置中允许模糊定位权限，然后再重试。",
      allowOpenSetting: true
    };
  }

  if (message.indexOf("system permission denied") >= 0) {
    return {
      title: "系统定位未开启",
      content: "请检查手机系统定位开关，以及微信的模糊定位权限是否已开启。",
      allowOpenSetting: false
    };
  }

  return {
    title: "定位失败",
    content:
      "如果你在微信开发者工具中调试，请先设置一个模拟定位；如果在真机上，请确认系统定位和微信模糊定位权限都已开启。",
    allowOpenSetting: false
  };
}

function handleLocationFailure(error) {
  const meta = getLocationFailureMeta(error);
  wx.showModal({
    title: meta.title,
    content: meta.content,
    confirmText: meta.allowOpenSetting ? "去设置" : "知道了",
    cancelText: "取消",
    showCancel: meta.allowOpenSetting,
    success: function onSuccess(result) {
      if (meta.allowOpenSetting && result.confirm) {
        wx.openSetting();
      }
    }
  });
}

function requestFuzzyLocation(options) {
  const requestOptions = Object.assign({}, options || {});
  if (typeof wx !== "undefined" && typeof wx.getFuzzyLocation === "function") {
    wx.getFuzzyLocation(requestOptions);
    return;
  }

  if (typeof requestOptions.fail === "function") {
    requestOptions.fail({
      errMsg: "getFuzzyLocation:fail unavailable"
    });
  }
}

module.exports = {
  getLocationFailureMeta,
  handleLocationFailure,
  requestFuzzyLocation
};
