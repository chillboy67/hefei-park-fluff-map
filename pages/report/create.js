const dataService = require("../../utils/data-service");
const { handleLocationFailure, requestFuzzyLocation } = require("../../utils/location");
const {
  getFeelingOptions,
  getReportPhenomenonOptions,
  getSceneFeatureOptions
} = require("../../utils/severity");

function decorateFeatureOptions(selectedValues) {
  return getSceneFeatureOptions().map(function mapOption(item) {
    return Object.assign({}, item, {
      selected: selectedValues.indexOf(item.label) >= 0
    });
  });
}

function getReportErrorMessage(error) {
  return dataService.getUserFacingErrorMessage(error, "提交失败，请稍后重试");
}

Page({
  data: {
    parks: [],
    parkIndex: 0,
    selectedParkId: "",
    selectedParkName: "",
    promo: null,
    phenomenonOptions: getReportPhenomenonOptions(),
    feelingOptions: getFeelingOptions(),
    featureOptions: decorateFeatureOptions([]),
    phenomenonLevel: 2,
    bodyFeeling: "",
    sceneFeatures: [],
    uncertain: false,
    content: "",
    images: [],
    viewer: dataService.getLoginSession(),
    isLoggedIn: dataService.isLoggedIn(),
    themeMode: "light",
    location: null,
    locationText: "获取定位会让反馈更可信"
  },

  onLoad() {
    this.initializeParks();
  },

  onShow() {
    this.initializeParks();
    this.consumeDraftPark();
    this.loadViewerPromo();
  },

  async loadViewerPromo() {
    const isLoggedIn = dataService.isLoggedIn();
    if (!isLoggedIn) {
      this.setData({
        isLoggedIn,
        viewer: dataService.getLoginSession(),
        promo: null,
        themeMode: "light"
      });
      return;
    }

    try {
      const viewer = await dataService.getViewerProfile();
      this.setData({
        isLoggedIn,
        viewer,
        promo: viewer && viewer.promo ? viewer.promo : null,
        themeMode: dataService.hasDarkModeAccess(viewer) ? dataService.getThemeMode() : "light"
      });
    } catch (error) {
      this.setData({
        isLoggedIn,
        viewer: dataService.getLoginSession(),
        promo: null,
        themeMode: "light"
      });
    }
  },

  initializeParks() {
    const parks = dataService.getParkPickerOptions();
    const selectedParkId = this.data.selectedParkId || (parks[0] ? parks[0].id : "");
    const parkIndex = Math.max(
      0,
      parks.findIndex(function findPark(park) {
        return park.id === selectedParkId;
      })
    );
    const selectedPark = parks[parkIndex] || {};
    this.setData({
      parks,
      parkIndex,
      selectedParkId: selectedPark.id || "",
      selectedParkName: selectedPark.name || ""
    });
  },

  consumeDraftPark() {
    const draftParkId = dataService.consumeDraftParkId();
    if (!draftParkId) {
      return;
    }

    const parkIndex = this.data.parks.findIndex(function findPark(park) {
      return park.id === draftParkId;
    });

    if (parkIndex >= 0) {
      this.setData({
        parkIndex,
        selectedParkId: this.data.parks[parkIndex].id,
        selectedParkName: this.data.parks[parkIndex].name
      });
    }
  },

  handleParkChange(event) {
    const parkIndex = Number(event.detail.value);
    const park = this.data.parks[parkIndex];
    this.setData({
      parkIndex,
      selectedParkId: park.id,
      selectedParkName: park.name
    });
  },

  selectPhenomenon(event) {
    this.setData({
      phenomenonLevel: Number(event.currentTarget.dataset.level)
    });
  },

  selectFeeling(event) {
    this.setData({
      bodyFeeling: event.currentTarget.dataset.value
    });
  },

  toggleFeature(event) {
    const value = event.currentTarget.dataset.value;
    const sceneFeatures = this.data.sceneFeatures.slice();
    const currentIndex = sceneFeatures.indexOf(value);

    if (currentIndex >= 0) {
      sceneFeatures.splice(currentIndex, 1);
    } else {
      sceneFeatures.push(value);
    }

    this.setData({
      sceneFeatures,
      featureOptions: decorateFeatureOptions(sceneFeatures)
    });
  },

  toggleUncertain() {
    this.setData({
      uncertain: !this.data.uncertain
    });
  },

  handleInput(event) {
    this.setData({
      content: event.detail.value
    });
  },

  chooseImages() {
    wx.chooseImage({
      count: 3,
      sourceType: ["album", "camera"],
      success: function success(result) {
        const files = result.tempFilePaths || [];
        this.setData({
          images: this.data.images.concat(files).slice(0, 3)
        });
      }.bind(this)
    });
  },

  removeImage(event) {
    const index = Number(event.currentTarget.dataset.index);
    const images = this.data.images.slice();
    images.splice(index, 1);
    this.setData({
      images
    });
  },

  getLocation() {
    requestFuzzyLocation({
      success: function success(result) {
        this.setData({
          location: {
            latitude: result.latitude,
            longitude: result.longitude,
            source: "fuzzy"
          },
          locationText: "已获取定位"
        });
      }.bind(this),
      fail: function fail(error) {
        this.setData({
          location: null,
          locationText: "获取定位会让反馈更可信"
        });
        handleLocationFailure(error);
      }.bind(this)
    });
  },

  goLogin() {
    wx.navigateTo({
      url: "/pages/auth/index"
    });
  },

  async submitReport() {
    if (!this.data.isLoggedIn) {
      wx.showModal({
        title: "请先登录",
        content: "登录后才能提交你的现场上报。",
        confirmText: "去登录",
        success: function onConfirm(result) {
          if (result.confirm) {
            this.goLogin();
          }
        }.bind(this)
      });
      return;
    }

    if (!this.data.selectedParkId) {
      wx.showToast({
        title: "请选择公园",
        icon: "none"
      });
      return;
    }

    if (!this.data.bodyFeeling) {
      wx.showToast({
        title: "请选择当前体感",
        icon: "none"
      });
      return;
    }

    wx.showLoading({
      title: "提交中"
    });

    try {
      const result = await dataService.createReport({
        parkId: this.data.selectedParkId,
        parkName: this.data.selectedParkName || (this.data.parks[this.data.parkIndex] || {}).name || "",
        phenomenonLevel: this.data.phenomenonLevel,
        bodyFeeling: this.data.bodyFeeling,
        sceneFeatures: this.data.sceneFeatures,
        uncertain: this.data.uncertain,
        content: this.data.content.trim(),
        images: this.data.images,
        location: this.data.location
      });

      wx.showToast({
        title: result && result.data && result.data.status ? result.data.status : "上报成功",
        icon: "success"
      });

      const targetParkId = this.data.selectedParkId;
      const nextPromo = dataService.getLoginSession().promo || this.data.promo;
      this.setData({
        promo: nextPromo,
        phenomenonLevel: 2,
        bodyFeeling: "",
        sceneFeatures: [],
        featureOptions: decorateFeatureOptions([]),
        uncertain: false,
        content: "",
        images: [],
        location: null,
        locationText: "获取定位会让反馈更可信"
      });

      if (result && result.data && result.data.reward) {
        wx.showModal({
          title: "已赠送会员",
          content: "你已获得 8 天会员，有效期至 " + (result.data.reward.expiresAtText || "稍后查看") + "。",
          showCancel: false,
          complete: function complete() {
            wx.navigateTo({
              url: "/pages/park/detail?id=" + targetParkId
            });
          }
        });
        return;
      }

      setTimeout(function jump() {
        wx.navigateTo({
          url: "/pages/park/detail?id=" + targetParkId
        });
      }, 500);
    } catch (error) {
      console.error("report submit failed");
      wx.showModal({
        title: "提交失败",
        content: getReportErrorMessage(error),
        showCancel: false
      });
    } finally {
      wx.hideLoading();
    }
  }
});
