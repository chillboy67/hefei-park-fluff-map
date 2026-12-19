const dataService = require("../../utils/data-service");

const REVIEW_STATES = [
  { value: "needs_review", label: "待复核" },
  { value: "approved", label: "已通过" },
  { value: "rejected", label: "已驳回" },
  { value: "offline", label: "已下架" },
  { value: "all", label: "全部" }
];

Page({
  data: {
    viewer: null,
    themeMode: "light",
    reviewStates: REVIEW_STATES,
    activeReviewState: "needs_review",
    reports: []
  },

  onShow() {
    if (!dataService.ensureLoggedIn()) {
      return;
    }
    this.initialize();
  },

  async initialize() {
    wx.showLoading({
      title: "加载中"
    });

    try {
      const viewer = await dataService.getViewerProfile();
      this.setData({
        viewer,
        themeMode: dataService.hasDarkModeAccess(viewer) ? dataService.getThemeMode() : "light"
      });

      if (viewer.isAdmin) {
        await this.loadReports();
      }
    } catch (error) {
      wx.showToast({
        title:
          error && error.message && error.message.indexOf("创建集合") >= 0 ? "请先创建集合" : "加载失败",
        icon: "none"
      });
    } finally {
      wx.hideLoading();
    }
  },

  async loadReports() {
    const reports = await dataService.listModerationReports(this.data.activeReviewState);
    this.setData({
      reports: reports.map(function mapReport(report) {
        return Object.assign({}, report, {
          sceneFeaturesText: report.sceneFeatures.join(" · "),
          locationAuditText: report.locationAudit ? report.locationAudit.text : "",
          draftNote: report.adminNote || ""
        });
      })
    });
  },

  async selectReviewState(event) {
    this.setData({
      activeReviewState: event.currentTarget.dataset.value
    });
    wx.showLoading({
      title: "筛选中"
    });
    try {
      await this.loadReports();
    } finally {
      wx.hideLoading();
    }
  },

  handleNoteInput(event) {
    const index = Number(event.currentTarget.dataset.index);
    const value = event.detail.value;
    const reports = this.data.reports.slice();
    reports[index].draftNote = value;
    this.setData({
      reports
    });
  },

  async submitDecision(event) {
    const index = Number(event.currentTarget.dataset.index);
    const decision = event.currentTarget.dataset.decision;
    const report = this.data.reports[index];

    wx.showLoading({
      title: "提交中"
    });

    try {
      await dataService.reviewReport({
        reportId: report.id,
        decision,
        adminNote: report.draftNote || ""
      });
      wx.showToast({
        title: "处理成功",
        icon: "success"
      });
      await this.loadReports();
    } catch (error) {
      wx.showToast({
        title:
          error && error.message && error.message.indexOf("创建集合") >= 0 ? "请先创建集合" : "处理失败",
        icon: "none"
      });
    } finally {
      wx.hideLoading();
    }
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
