const { CLOUD_ENV_ID } = require("../../utils/cloud-config");
const dataService = require("../../utils/data-service");
const { handleLocationFailure, requestFuzzyLocation } = require("../../utils/location");

function getIndexErrorMessage(error) {
  return dataService.getUserFacingErrorMessage(error, "地图页加载失败，请稍后重试");
}

Page({
  data: {
    cityCenter: {
      latitude: 31.8206,
      longitude: 117.2272
    },
    userLocation: null,
    districtFilters: ["全部"],
    activeDistrict: "全部",
    onlyHighRisk: false,
    parks: [],
    displayParks: [],
    markers: [],
    summary: null,
    recommendedPark: null,
    viewer: dataService.getLoginSession(),
    themeMode: "light",
    loading: false,
    ready: false,
    loadError: false,
    loadErrorMessage: "",
    mapVisible: false,
    mapAutoDisabled: false,
    fallbackMode: false,
    syncStatusText: ""
  },

  onShow() {
    this.initializePage();
  },

  onHide() {
    this.clearMapRenderTimer();
  },

  onUnload() {
    this.clearMapRenderTimer();
  },

  getRuntimePlatform() {
    try {
      const systemInfo = wx.getSystemInfoSync();
      return systemInfo && systemInfo.platform ? systemInfo.platform : "";
    } catch (error) {
      return "";
    }
  },

  shouldAutoRenderMap() {
    return this.getRuntimePlatform() !== "devtools";
  },

  clearMapRenderTimer() {
    if (this.mapRenderTimer) {
      clearTimeout(this.mapRenderTimer);
      this.mapRenderTimer = null;
    }
  },

  deferMapRender() {
    if (!this.data.displayParks.length) {
      return;
    }

    this.clearMapRenderTimer();
    this.mapRenderTimer = setTimeout(
      function renderMapLater() {
        this.setData({
          mapVisible: true
        });
      }.bind(this),
      80
    );
  },

  async initializePage() {
    const errors = [];
    const localViewer = dataService.getLoginSession();
    const mapAutoDisabled = !this.shouldAutoRenderMap();

    this.clearMapRenderTimer();
    this.setData({
      loading: true,
      ready: false,
      loadError: false,
      loadErrorMessage: "",
      mapVisible: false,
      mapAutoDisabled,
      fallbackMode: false,
      syncStatusText: "正在同步云端最新数据"
    });

    try {
      this.renderLocalParks();
      this.setData({
        ready: true,
        fallbackMode: true
      });
      if (!mapAutoDisabled) {
        this.deferMapRender();
      }
    } catch (error) {
      console.error("index renderLocalParks failed");
      errors.push(error);
    }

    if (!CLOUD_ENV_ID && !errors.length) {
      this.setData({ loading: false, syncStatusText: "当前展示本地资料，尚未连接云开发环境" });
      return;
    }

    const viewerTask = dataService.isLoggedIn()
      ? dataService.getViewerProfile()
      : Promise.resolve(localViewer);
    const results = await Promise.all([
      viewerTask.then(
        function resolveViewer(viewer) {
          return { ok: true, value: viewer };
        },
        function rejectViewer(error) {
          return { ok: false, error };
        }
      ),
      this.loadParks().then(
        function resolveParks() {
          return { ok: true };
        },
        function rejectParks(error) {
          return { ok: false, error };
        }
      )
    ]);

    const viewerResult = results[0];
    const parksResult = results[1];
    const viewer = viewerResult.ok ? viewerResult.value : localViewer;

    if (!viewerResult.ok) {
      console.error("index getViewerProfile failed");
      errors.push(viewerResult.error);
    }

    if (!parksResult.ok) {
      console.error("index loadParks failed");
      errors.push(parksResult.error);
    }

    this.setData({
      viewer,
      themeMode: dataService.hasDarkModeAccess(viewer) ? dataService.getThemeMode() : "light"
    });

    const errorMessages = Array.from(
      new Set(
        errors
          .map(getIndexErrorMessage)
          .filter(Boolean)
      )
    );

    this.setData({
      loading: false,
      ready: true,
      loadError: errorMessages.length > 0,
      loadErrorMessage: errorMessages.join("；"),
      syncStatusText: errorMessages.length > 0 ? "已使用本地基线，稍后可重新加载" : "已同步最新数据"
    });

    if (!this.data.mapAutoDisabled) {
      this.deferMapRender();
    }
  },

  renderParks(parks, fallbackMode) {
    const districts = ["全部"].concat(
      Array.from(
        new Set(
          parks
            .map(function getDistrict(park) {
              return park.district;
            })
            .filter(Boolean)
        )
      )
    );
    const activeDistrict = districts.indexOf(this.data.activeDistrict) >= 0 ? this.data.activeDistrict : "全部";
    const summary = dataService.getCityOverview(parks);
    const displayParks = this.applyFilters(parks, activeDistrict, this.data.onlyHighRisk);

    this.setData({
      parks,
      districtFilters: districts,
      activeDistrict,
      displayParks,
      markers: this.buildMarkers(displayParks),
      summary,
      recommendedPark: summary ? summary.bestPark : null,
      fallbackMode: !!fallbackMode
    });
  },

  renderLocalParks(origin) {
    const nextOrigin = origin || this.data.userLocation || this.data.cityCenter;
    this.renderParks(dataService.getSeedParkSnapshots(nextOrigin), true);
  },

  async loadParks(origin) {
    if (!CLOUD_ENV_ID) return;
    const nextOrigin = origin || this.data.userLocation || this.data.cityCenter;
    const parks = await dataService.getParkSnapshots(nextOrigin, {
      throwOnCloudError: true
    });
    this.renderParks(parks, false);
  },

  applyFilters(parks, activeDistrict, onlyHighRisk) {
    const source = parks || this.data.parks;
    const selectedDistrict = activeDistrict || this.data.activeDistrict;
    const riskOnly = typeof onlyHighRisk === "boolean" ? onlyHighRisk : this.data.onlyHighRisk;

    return source.filter(function filterPark(park) {
      const districtMatch = selectedDistrict === "全部" || park.district === selectedDistrict;
      const riskMatch = !riskOnly || park.severity.level >= 3;
      return districtMatch && riskMatch;
    });
  },

  buildMarkers(parks) {
    return parks
      .filter(function filterLocation(park) {
        return !!(park && park.location);
      })
      .map(function mapMarker(park, index) {
        return {
          id: index + 1,
          parkId: park.id,
          latitude: park.location.lat,
          longitude: park.location.lng,
          width: 30,
          height: 30,
          iconPath: "../../assets/marker-" + park.severity.level + ".png",
          callout: {
            content: park.name + "\n" + park.severity.label,
            fontSize: 11,
            color: "#0F172A",
            bgColor: "#FFFFFF",
            borderRadius: 8,
            padding: 8,
            display: "BYCLICK"
          }
        };
      });
  },

  updateDisplay() {
    const displayParks = this.applyFilters();
    const shouldRestoreMap = this.data.mapVisible;
    this.clearMapRenderTimer();
    this.setData({
      mapVisible: false,
      displayParks,
      markers: this.buildMarkers(displayParks)
    });

    if (!this.data.mapAutoDisabled || shouldRestoreMap) {
      this.deferMapRender();
    }
  },

  selectDistrict(event) {
    this.setData({
      activeDistrict: event.currentTarget.dataset.value
    });
    this.updateDisplay();
  },

  toggleHighRisk() {
    this.setData({
      onlyHighRisk: !this.data.onlyHighRisk
    });
    this.updateDisplay();
  },

  retryLoad() {
    this.initializePage();
  },

  revealMap() {
    this.deferMapRender();
  },

  handleMarkerTap(event) {
    const marker = this.data.markers.find(function findMarker(item) {
      return item.id === event.detail.markerId;
    });
    if (marker) {
      this.openParkById(marker.parkId);
    }
  },

  openPark(event) {
    this.openParkById(event.currentTarget.dataset.id);
  },

  openParkById(parkId) {
    wx.navigateTo({
      url: "/pages/park/detail?id=" + parkId
    });
  },

  goToReport() {
    wx.switchTab({
      url: "/pages/report/create"
    });
  },

  locateAndRecommend() {
    requestFuzzyLocation({
      success: async function success(result) {
        const userLocation = {
          latitude: result.latitude,
          longitude: result.longitude
        };

        this.setData({
          userLocation,
          loadError: false,
          loadErrorMessage: "",
          ready: true,
          loading: true,
          syncStatusText: "正在按当前位置同步最新数据"
        });
        this.renderLocalParks(userLocation);

        try {
          await this.loadParks(userLocation);
          if (!this.data.mapAutoDisabled) {
            this.deferMapRender();
          }
        } catch (error) {
          console.error("index locateAndRecommend load failed");
          this.setData({
            loadError: true,
            loadErrorMessage: getIndexErrorMessage(error),
            loading: false,
            syncStatusText: "已按当前位置使用本地基线"
          });
          return;
        }

        this.setData({
          loading: false,
          syncStatusText: CLOUD_ENV_ID ? "已按当前位置同步最新数据" : "已根据当前位置筛选本地资料"
        });

        const park = this.data.recommendedPark;
        if (park) {
          wx.showModal({
            title: "推荐公园",
            content: park.name + " 当前为 " + park.severity.label + "，距离约 " + park.distanceText + "。",
            confirmText: "查看详情",
            cancelText: "知道了",
            success: function onConfirm(response) {
              if (response.confirm) {
                wx.navigateTo({
                  url: "/pages/park/detail?id=" + park.id
                });
              }
            }
          });
        }
      }.bind(this),
      fail: async function fail(error) {
        handleLocationFailure(error);
      }
    });
  }
});
