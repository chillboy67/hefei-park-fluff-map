const SEVERITY_MAP = [
  {
    level: 0,
    label: "无明显飞絮",
    shortLabel: "无",
    color: "#059669",
    bgColor: "#ECFDF5",
    borderColor: "#A7F3D0",
    tip: "当前飞絮影响很低，适合带儿童和老人出行。"
  },
  {
    level: 1,
    label: "轻微",
    shortLabel: "轻",
    color: "#0F766E",
    bgColor: "#CCFBF1",
    borderColor: "#99F6E4",
    tip: "局部区域会有飞絮，普通人群基本可正常活动。"
  },
  {
    level: 2,
    label: "一般",
    shortLabel: "中",
    color: "#B45309",
    bgColor: "#FEF3C7",
    borderColor: "#FCD34D",
    tip: "沿湖、林荫道和迎风口体感会更明显。"
  },
  {
    level: 3,
    label: "较重",
    shortLabel: "重",
    color: "#C2410C",
    bgColor: "#FFEDD5",
    borderColor: "#FDBA74",
    tip: "建议佩戴口罩，尽量避开迎风步道和树下停留。"
  },
  {
    level: 4,
    label: "严重",
    shortLabel: "高",
    color: "#B91C1C",
    bgColor: "#FEE2E2",
    borderColor: "#FCA5A5",
    tip: "飞絮浓度高，易过敏人群建议更换出行地点。"
  }
];

const REPORT_PHENOMENON_OPTIONS = [
  {
    level: 0,
    title: "几乎看不到",
    description: "园路上基本看不到飞絮，通行和停留影响很低。",
    tip: "适合作为最低风险上报。"
  },
  {
    level: 1,
    title: "偶尔有，基本不影响",
    description: "偶尔能看到少量飞絮，正常走路和停留基本不受影响。",
    tip: "通常只在靠树边或角落更明显。"
  },
  {
    level: 2,
    title: "持续能看到，靠树边更明显",
    description: "一路都能看到飞絮，树下、沿湖和背风位置会更明显。",
    tip: "适合描述中等程度的现场。"
  },
  {
    level: 3,
    title: "明显扑面，衣服上会沾",
    description: "飞絮会扑面或粘在衣物上，建议佩戴口罩。",
    tip: "已接近高风险状态。"
  },
  {
    level: 4,
    title: "很密集，想尽快离开",
    description: "飞絮明显成团，停留体验差，易过敏人群应尽快离开。",
    tip: "适合作为严重等级上报。"
  }
];

const BODY_FEELING_OPTIONS = [
  {
    id: "none",
    label: "无感",
    hint: "几乎没有体感影响",
    offset: 0
  },
  {
    id: "slight",
    label: "有点烦",
    hint: "会注意到，但还能接受",
    offset: 0.15
  },
  {
    id: "uncomfortable",
    label: "明显不舒服",
    hint: "会想戴口罩或缩短停留",
    offset: 0.45
  },
  {
    id: "leave",
    label: "影响停留",
    hint: "想尽快离开当前区域",
    offset: 0.85
  }
];

const SCENE_FEATURE_OPTIONS = [
  {
    id: "ground",
    label: "地上有堆积",
    offset: 0.12
  },
  {
    id: "air",
    label: "空中持续飘",
    offset: 0.32
  },
  {
    id: "wind",
    label: "风一吹明显加重",
    offset: 0.22
  },
  {
    id: "tree",
    label: "树下最严重",
    offset: 0.18
  }
];

const PUBLIC_STATUS_MAP = [
  {
    level: 0,
    label: "无公开实证",
    tip: "截至当前公开检索范围，未找到该公园 2026 年飞絮实证内容。"
  },
  {
    level: 1,
    label: "线索有限",
    tip: "公开内容里出现了相关景观线索，但还不能证明已有明显飞絮影响。"
  },
  {
    level: 2,
    label: "理论风险",
    tip: "树种、湿地或湖岸结构提示存在飞絮条件，但缺乏 2026 年实证反馈。"
  },
  {
    level: 3,
    label: "治理关注",
    tip: "公开信息显示该区域属于治理重点或重点关注区域，建议继续观察。"
  },
  {
    level: 4,
    label: "公开提及",
    tip: "公开可访问内容中已经出现该地点与飞絮相关的直接提及。"
  }
];

function clampSeverity(level) {
  if (level < 0) {
    return 0;
  }
  if (level > 4) {
    return 4;
  }
  return Math.round(level);
}

function getSeverityMeta(level) {
  return SEVERITY_MAP[clampSeverity(level)];
}

function getSeverityOptions() {
  return SEVERITY_MAP.map(function mapItem(item) {
    return {
      level: item.level,
      label: item.label
    };
  });
}

function getPhenomenonMeta(level) {
  return REPORT_PHENOMENON_OPTIONS[clampSeverity(level)];
}

function getReportPhenomenonOptions() {
  return REPORT_PHENOMENON_OPTIONS.map(function mapItem(item) {
    return Object.assign({}, item);
  });
}

function getFeelingOptions() {
  return BODY_FEELING_OPTIONS.map(function mapItem(item) {
    return Object.assign({}, item);
  });
}

function getSceneFeatureOptions() {
  return SCENE_FEATURE_OPTIONS.map(function mapItem(item) {
    return Object.assign({}, item);
  });
}

function getFeelingOffset(feelingId) {
  const feeling = BODY_FEELING_OPTIONS.find(function findFeeling(item) {
    return item.id === feelingId || item.label === feelingId;
  });
  return feeling ? feeling.offset : 0;
}

function getSceneFeatureOffset(featureIds) {
  if (!Array.isArray(featureIds)) {
    return 0;
  }

  const total = featureIds.reduce(function reduce(sum, id) {
    const feature = SCENE_FEATURE_OPTIONS.find(function findFeature(item) {
      return item.id === id || item.label === id;
    });
    return sum + (feature ? feature.offset : 0);
  }, 0);

  return Math.min(0.65, total);
}

function getPublicStatusMeta(level) {
  return PUBLIC_STATUS_MAP[clampSeverity(level)];
}

function computeReportSeverity(payload) {
  const baseLevel = clampSeverity(
    typeof payload.phenomenonLevel === "number" ? payload.phenomenonLevel : 0
  );
  const feelingOffset = getFeelingOffset(payload.bodyFeeling);
  const featureOffset = getSceneFeatureOffset(payload.sceneFeatures);
  const uncertaintyPenalty = payload.uncertain ? 0.35 : 0;
  return clampSeverity(baseLevel + feelingOffset + featureOffset - uncertaintyPenalty);
}

module.exports = {
  clampSeverity,
  computeReportSeverity,
  getFeelingOptions,
  getPhenomenonMeta,
  getPublicStatusMeta,
  getReportPhenomenonOptions,
  getSceneFeatureOptions,
  getSeverityMeta,
  getSeverityOptions
};
