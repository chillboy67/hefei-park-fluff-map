const dataService = require("../../utils/data-service");

Page({
  data: {
    park: null,
    marker: [],
    trendBars: [],
    viewer: dataService.getLoginSession(),
    themeMode: "light",
    hasMemberAccess: false
  },

  onLoad(options) {
    this.parkId = options.id;
  },

  onShow() {
    this.loadDetail();
  },

  async loadDetail() {
    wx.showLoading({
      title: "加载中"
    });

    try {
      const viewerPromise = dataService.isLoggedIn()
        ? dataService.getViewerProfile().catch(function fallbackViewer() {
            return dataService.getLoginSession();
          })
        : Promise.resolve(dataService.getLoginSession());
      const result = await Promise.all([dataService.getParkDetail(this.parkId), viewerPromise]);
      const park = result[0];
      const viewer = result[1];
      if (!park) {
        wx.showToast({
          title: "公园不存在",
          icon: "none"
        });
        return;
      }

      const marker = [
        {
          id: 1,
          latitude: park.location.lat,
          longitude: park.location.lng,
          width: 36,
          height: 36,
          iconPath: "../../assets/marker-" + park.severity.level + ".png",
          callout: {
            content: park.name,
            fontSize: 12,
            color: "#0F172A",
            bgColor: "#FFFFFF",
            borderRadius: 8,
            padding: 8,
            display: "ALWAYS"
          }
        }
      ];

      const trendBars = park.trend.map(function mapTrend(item) {
        return {
          label: item.label,
          value: item.value,
          height: 90 + item.value * 24
        };
      });

      this.setData({
        park,
        marker,
        trendBars,
        viewer,
        hasMemberAccess: dataService.hasMemberAccess(viewer),
        themeMode: dataService.hasDarkModeAccess(viewer) ? dataService.getThemeMode() : "light"
      });
    } catch (error) {
      wx.showToast({
        title: "加载失败",
        icon: "none"
      });
    } finally {
      wx.hideLoading();
    }
  },

  goReport() {
    dataService.setDraftParkId(this.parkId);
    wx.switchTab({
      url: "/pages/report/create"
    });
  },

  previewImage(event) {
    const current = event.currentTarget.dataset.src;
    const urls = event.currentTarget.dataset.urls || [];
    wx.previewImage({
      current,
      urls
    });
  }
});
