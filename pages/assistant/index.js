const dataService = require("../../utils/data-service");

function createWelcomeMessage() {
  return {
    id: "welcome",
    role: "assistant",
    content: "可以直接问我某个公园现在适不适合去、要不要戴口罩，或让系统帮你做出行判断。"
  };
}

function getLoginAccessState() {
  return {
    title: "登录后可用",
    desc: "先登录，再查看你的会员状态并使用 AI 助手。"
  };
}

function getMemberAccessState() {
  return {
    title: "仅会员可用",
    desc: "AI 问答、夜间模式和 AI 出行建议目前仅对会员开放。"
  };
}

function getUnavailableAccessState(error) {
  return {
    title: "云端状态不可用",
    desc: dataService.getUserFacingErrorMessage(error, "当前无法确认会员状态，请稍后重试。")
  };
}

function getAssistantErrorReply(error) {
  const code = String((error && error.code) || "");
  const message = dataService.getUserFacingErrorMessage(error, "AI 助手暂时不可用");

  if (code === "FORBIDDEN") {
    return "当前账号不是有效会员，AI 助手仅对会员开放。";
  }

  if (
    code === "MISSING_COLLECTION" ||
    code === "CLOUD_CALL_FAILED" ||
    code === "CLOUD_UNAVAILABLE" ||
    code === "CLOUD_CLIENT_TIMEOUT" ||
    code === "CLOUD_FUNCTION_TIMEOUT"
  ) {
    return message;
  }

  return "AI 助手当前不可用：" + message;
}

Page({
  data: {
    viewer: dataService.getLoginSession(),
    isLoggedIn: dataService.isLoggedIn(),
    parks: [],
    parkIndex: 0,
    selectedParkId: "",
    question: "",
    messages: [createWelcomeMessage()],
    submitting: false,
    canUse: false,
    themeMode: "light",
    viewerStatus: "idle",
    accessTitle: getLoginAccessState().title,
    accessDesc: getLoginAccessState().desc
  },

  onLoad() {
    this.initializeParks();
  },

  async onShow() {
    const isLoggedIn = dataService.isLoggedIn();
    const localViewer = dataService.getLoginSession();

    if (!isLoggedIn) {
      const accessState = getLoginAccessState();
      this.setData({
        isLoggedIn,
        viewer: localViewer,
        canUse: false,
        viewerStatus: "guest",
        themeMode: "light",
        accessTitle: accessState.title,
        accessDesc: accessState.desc
      });
      return;
    }

    this.setData({
      isLoggedIn,
      viewerStatus: "loading",
      canUse: false,
      accessTitle: "正在同步账号状态",
      accessDesc: "请稍候。"
    });

    try {
      const viewer = await dataService.getViewerProfile();
      const canUse = dataService.hasAiAccess(viewer);
      const accessState = canUse ? { title: "", desc: "" } : getMemberAccessState();
      this.setData({
        viewer,
        canUse,
        viewerStatus: "ready",
        themeMode: dataService.hasDarkModeAccess(viewer) ? dataService.getThemeMode() : "light",
        accessTitle: accessState.title,
        accessDesc: accessState.desc
      });
    } catch (error) {
      console.error("assistant getViewerProfile failed");
      const accessState = getUnavailableAccessState(error);
      this.setData({
        viewer: localViewer,
        canUse: false,
        viewerStatus: "unavailable",
        themeMode: "light",
        accessTitle: accessState.title,
        accessDesc: accessState.desc
      });
    }
  },

  initializeParks() {
    const parks = [{ id: "", name: "不限定公园", district: "全市" }].concat(dataService.getParkPickerOptions());
    const selectedParkId = this.data.selectedParkId;
    const parkIndex = Math.max(
      0,
      parks.findIndex(function findPark(item) {
        return item.id === selectedParkId;
      })
    );

    this.setData({
      parks,
      parkIndex,
      selectedParkId: parks[parkIndex] ? parks[parkIndex].id : ""
    });
  },

  handleParkChange(event) {
    const parkIndex = Number(event.detail.value);
    const park = this.data.parks[parkIndex] || {};
    this.setData({
      parkIndex,
      selectedParkId: park.id || ""
    });
  },

  handleQuestionInput(event) {
    this.setData({
      question: event.detail.value
    });
  },

  goLogin() {
    wx.navigateTo({
      url: "/pages/auth/index"
    });
  },

  async sendQuestion() {
    const question = this.data.question.trim();
    if (!this.data.isLoggedIn) {
      wx.showModal({
        title: "请先登录",
        content: "登录后才能查看会员状态并使用 AI 助手。",
        confirmText: "去登录",
        success: function onConfirm(result) {
          if (result.confirm) {
            this.goLogin();
          }
        }.bind(this)
      });
      return;
    }

    if (this.data.viewerStatus === "unavailable") {
      wx.showModal({
        title: this.data.accessTitle,
        content: this.data.accessDesc,
        showCancel: false
      });
      return;
    }

    if (!this.data.canUse) {
      wx.showToast({
        title: "会员专享",
        icon: "none"
      });
      return;
    }

    if (!question) {
      wx.showToast({
        title: "请输入问题",
        icon: "none"
      });
      return;
    }

    if (this.data.submitting) {
      return;
    }

    const userMessage = {
      id: "user-" + Date.now(),
      role: "user",
      content: question
    };
    const messagesAfterUser = this.data.messages.concat(userMessage);

    this.setData({
      submitting: true,
      question: "",
      messages: messagesAfterUser
    });

    try {
      const result = await dataService.askAiAssistant({
        question,
        parkId: this.data.selectedParkId
      });
      this.setData({
        messages: messagesAfterUser.concat({
          id: "assistant-" + Date.now(),
          role: "assistant",
          content: result.answer || "当前信息不足，建议先看地图页最新等级。"
        })
      });
    } catch (error) {
      console.error("assistant sendQuestion failed");
      this.setData({
        messages: messagesAfterUser.concat({
          id: "assistant-error-" + Date.now(),
          role: "assistant",
          content: getAssistantErrorReply(error)
        })
      });
    } finally {
      this.setData({
        submitting: false
      });
    }
  }
});
