const memoryStorage = {};

function hasWxStorage() {
  return typeof wx !== "undefined" && !!wx.getStorageSync && !!wx.setStorageSync;
}

function getStorage(key, fallback) {
  if (hasWxStorage()) {
    try {
      const value = wx.getStorageSync(key);
      return value === "" || typeof value === "undefined" ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : fallback;
}

function setStorage(key, value) {
  if (hasWxStorage()) {
    try {
      wx.setStorageSync(key, value);
      return;
    } catch (error) {
      memoryStorage[key] = value;
      return;
    }
  }

  memoryStorage[key] = value;
}

function removeStorage(key) {
  if (hasWxStorage()) {
    try {
      wx.removeStorageSync(key);
    } catch (error) {
      delete memoryStorage[key];
    }
    return;
  }

  delete memoryStorage[key];
}

module.exports = {
  getStorage,
  setStorage,
  removeStorage
};
