const { getSeverityMeta } = require("../../utils/severity");

Component({
  properties: {
    level: {
      type: Number,
      value: 0
    },
    label: {
      type: String,
      value: ""
    },
    compact: {
      type: Boolean,
      value: false
    }
  },
  data: {
    tone: getSeverityMeta(0)
  },
  observers: {
    level(newLevel) {
      this.setData({
        tone: getSeverityMeta(newLevel)
      });
    }
  },
  lifetimes: {
    attached() {
      this.setData({
        tone: getSeverityMeta(this.data.level)
      });
    }
  }
});
