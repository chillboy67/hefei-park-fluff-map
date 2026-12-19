const { CLOUD_ENV_ID, REPORT_API_FUNCTION } = require("./cloud-config");

const DEFAULT_ACTION_TIMEOUT_MS = 8000;
const ACTION_TIMEOUT_MS = {
  getWeatherSnapshot: 2200,
  getViewerProfile: 5000,
  listPublicReports: 4500,
  listMyReports: 6000,
  createReport: 7500,
  askAiAssistant: 6500
};
const ACTION_TIMEOUT_MESSAGES = {
  getViewerProfile: "账号状态同步超时，已先使用本地会话。",
  listPublicReports: "云端公开上报同步超时，已先使用本地基线。",
  getWeatherSnapshot: "天气同步超时，已先按本地基线展示。",
  createReport: "提交上报响应超时，请稍后查看“我的”页面；刚才的上报可能仍在处理中。",
  askAiAssistant: "AI 助手响应超时，请稍后重试。"
};

function createCloudError(message, code, details) {
  const error = new Error(message || "云调用失败");
  error.code = code || "CLOUD_CALL_FAILED";
  if (details) {
    error.details = details;
  }
  return error;
}

function getErrorMessage(error) {
  return String((error && (error.errMsg || error.message)) || "").trim();
}

function getErrorCode(error) {
  if (!error) {
    return "";
  }

  if (error.code !== undefined && error.code !== null) {
    return String(error.code);
  }

  if (error.errCode !== undefined && error.errCode !== null) {
    return String(error.errCode);
  }

  const match = getErrorMessage(error).match(/errCode:\s*(-?\d+)/i);
  return match ? match[1] : "";
}

function getActionTimeoutMs(action, options) {
  const optionTimeout = options && Number(options.timeoutMs);
  if (optionTimeout > 0) {
    return optionTimeout;
  }
  return ACTION_TIMEOUT_MS[action] || DEFAULT_ACTION_TIMEOUT_MS;
}

function getActionTimeoutMessage(action) {
  return ACTION_TIMEOUT_MESSAGES[action] || "云函数响应超时，请稍后重试。";
}

function isCloudFunctionTimeout(errorCode, rawMessage) {
  const message = String(rawMessage || "");
  return (
    errorCode === "-504003" ||
    message.indexOf("FUNCTIONS_TIME_LIMIT_EXCEEDED") >= 0 ||
    message.indexOf("Invoking task timed out") >= 0
  );
}

function ensureCloudReady() {
  if (!CLOUD_ENV_ID) {
    throw createCloudError("请先在本地配置云开发环境", "CLOUD_UNCONFIGURED");
  }
  if (typeof wx === "undefined" || !wx.cloud) {
    throw createCloudError("当前环境不支持云能力", "CLOUD_UNAVAILABLE");
  }
}

function callFunction(action, payload, options) {
  ensureCloudReady();

  return new Promise(function executor(resolve, reject) {
    let settled = false;
    const timeoutMs = getActionTimeoutMs(action, options);
    const timeoutTimer = setTimeout(function onTimeout() {
      if (settled) {
        return;
      }
      settled = true;
      reject(
        createCloudError(getActionTimeoutMessage(action), "CLOUD_CLIENT_TIMEOUT", {
          action,
          timeoutMs
        })
      );
    }, timeoutMs);

    function finish(callback, value) {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutTimer);
      callback(value);
    }

    wx.cloud.callFunction({
      name: REPORT_API_FUNCTION,
      data: Object.assign({ action }, payload || {}),
      success: function onSuccess(response) {
        const result = (response && response.result) || {};
        if (result && result.ok === false) {
          const cloudError = result.error || {};
          finish(
            reject,
            createCloudError(cloudError.message || action + " 执行失败", cloudError.code || "CLOUD_FUNCTION_ERROR", {
              action,
              result
            })
          );
          return;
        }
        finish(resolve, result);
      },
      fail: function onFail(error) {
        const rawMessage = getErrorMessage(error);
        const errorCode = getErrorCode(error);
        const normalizedCode = isCloudFunctionTimeout(errorCode, rawMessage)
          ? "CLOUD_FUNCTION_TIMEOUT"
          : errorCode || "CLOUD_CALL_FAILED";
        finish(
          reject,
          createCloudError(
            isCloudFunctionTimeout(errorCode, rawMessage)
              ? getActionTimeoutMessage(action)
              : "云服务调用失败，请稍后重试",
            normalizedCode,
            {
              action,
              errCode: errorCode
            }
          )
        );
      }
    });
  });
}

function uploadFile(cloudPath, filePath) {
  ensureCloudReady();

  return new Promise(function executor(resolve, reject) {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: function onSuccess(response) {
        resolve(response.fileID);
      },
      fail: function onFail(error) {
        reject(createCloudError("文件上传失败", "CLOUD_UPLOAD_FAILED"));
      }
    });
  });
}

function getTempFileURLMap(fileIDs) {
  ensureCloudReady();

  if (!Array.isArray(fileIDs) || !fileIDs.length) {
    return Promise.resolve({});
  }

  return new Promise(function executor(resolve, reject) {
    wx.cloud.getTempFileURL({
      fileList: fileIDs,
      success: function onSuccess(response) {
        const mapping = {};
        (response.fileList || []).forEach(function eachFile(item) {
          mapping[item.fileID] = item.tempFileURL || item.fileID;
        });
        resolve(mapping);
      },
      fail: function onFail(error) {
        reject(createCloudError("图片地址获取失败", "CLOUD_TEMP_URL_FAILED"));
      }
    });
  });
}

module.exports = {
  callFunction,
  getTempFileURLMap,
  uploadFile
};
