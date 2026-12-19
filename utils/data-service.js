const {
  baseParks,
  seedReports,
  SYSTEM_SNAPSHOT_DATE,
  SYSTEM_SNAPSHOT_TIMESTAMP
} = require("./parks");
const {
  clampSeverity,
  computeReportSeverity,
  getPhenomenonMeta,
  getSeverityMeta
} = require("./severity");
const { getStorage, setStorage, removeStorage } = require("./storage");
const { formatDateTime, formatMonthDay, formatRelativeTime, startOfDay } = require("./date");
const { callFunction, getTempFileURLMap, uploadFile } = require("./cloud-api");

const REPORT_DRAFT_PARK_KEY = "hf-fluff-report-draft";
// Keep retry content and location in memory only.
let pendingReportRequest = null;
const REPORT_REQUEST_TTL_MS = 30 * 60 * 1000;
const USER_SESSION_KEY = "hf-fluff-user-session";
const WEATHER_CACHE_KEY = "hf-fluff-weather-cache";
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const THEME_MODE_KEY = "hf-theme-mode";

function createEmptyViewer() {
  return {
    openId: "",
    displayName: "",
    avatarUrl: "",
    isAdmin: false,
    hasAccount: false,
    createdAt: null,
    lastLoginAt: null,
    membership: {
      level: "free",
      isActive: false,
      expiresAt: null,
      expiresAtText: "",
      grantedAt: null,
      grantedAtText: "",
      source: "",
      remainingDays: 0
    },
    promo: {
      key: "",
      title: "",
      status: "idle",
      isRunning: false,
      rewardDays: 0,
      startsAt: null,
      startsAtText: "",
      endsAt: null,
      endsAtText: "",
      periodText: "",
      headline: "",
      detailText: "",
      ruleText: "",
      totalImages: 0,
      distinctParkCount: 0,
      maxImagesInSinglePark: 0,
      sameParkQualified: false,
      multiParkQualified: false,
      qualified: false,
      rewardGrantedAt: null,
      rewardGrantedAtText: "",
      rewardExpiresAt: null,
      rewardExpiresAtText: "",
      progressText: ""
    },
    featureFlags: {
      vip: false,
      aiSummary: false
    }
  };
}

function normalizeViewer(viewer) {
  const source = viewer || {};
  const emptyViewer = createEmptyViewer();
  return {
    openId: source.openId || emptyViewer.openId,
    displayName: source.displayName || emptyViewer.displayName,
    avatarUrl: source.avatarUrl || emptyViewer.avatarUrl,
    isAdmin: !!source.isAdmin,
    hasAccount: typeof source.hasAccount === "boolean" ? source.hasAccount : !!source.openId,
    createdAt: source.createdAt || emptyViewer.createdAt,
    lastLoginAt: source.lastLoginAt || emptyViewer.lastLoginAt,
    membership: Object.assign({}, emptyViewer.membership, source.membership || {}),
    promo: Object.assign({}, emptyViewer.promo, source.promo || {}),
    featureFlags: source.featureFlags || emptyViewer.featureFlags
  };
}

function getLoginSession() {
  return normalizeViewer(getStorage(USER_SESSION_KEY, null));
}

function saveLoginSession(viewer) {
  const normalizedViewer = normalizeViewer(viewer);
  if (normalizedViewer.openId) {
    setStorage(USER_SESSION_KEY, normalizedViewer);
  }
  return normalizedViewer;
}

function isLoggedIn() {
  return !!getLoginSession().openId;
}

function logout() {
  removeStorage(USER_SESSION_KEY);
  pendingReportRequest = null;
}

function getThemeMode() {
  return getStorage(THEME_MODE_KEY, "light") === "dark" ? "dark" : "light";
}

function setThemeMode(mode) {
  const nextMode = mode === "dark" ? "dark" : "light";
  setStorage(THEME_MODE_KEY, nextMode);
  return nextMode;
}

function getUserFacingErrorMessage(error, fallbackMessage) {
  const fallback = fallbackMessage || "操作失败，请稍后重试";
  if (!error) {
    return fallback;
  }

  const message = String((error && (error.message || error.errMsg)) || "").trim();
  const code = String((error && error.code) || "").trim();
  const details = error.details || {};
  const rawError = details.rawError || {};
  const rawMessage = String((rawError && (rawError.errMsg || rawError.message)) || "").trim();
  const rawCode = String(details.errCode || rawError.errCode || "").trim();
  const combinedMessage = [message, rawMessage].join(" ");

  if (
    code === "CLOUD_CLIENT_TIMEOUT" ||
    code === "CLOUD_FUNCTION_TIMEOUT" ||
    code === "-504003" ||
    rawCode === "-504003" ||
    combinedMessage.indexOf("FUNCTIONS_TIME_LIMIT_EXCEEDED") >= 0 ||
    combinedMessage.indexOf("Invoking task timed out") >= 0
  ) {
    return message || "云函数响应超时，请稍后重试；刚才的操作可能仍在处理中。";
  }

  if (code === "FORBIDDEN") {
    return message || "当前账号权限不足";
  }

  if (code === "MISSING_COLLECTION") {
    return message || "请先在云开发控制台创建所需集合";
  }

  if (code === "MISSING_ENV") {
    return message ? "云环境缺少配置：" + message.replace(/^Missing environment variable:\s*/i, "") : fallback;
  }

  return message || fallback;
}

function hasMemberAccess(viewer) {
  const source = viewer || getLoginSession();
  return !!(
    source &&
    (source.isAdmin || (source.membership && source.membership.isActive))
  );
}

function hasAiAccess(viewer) {
  return hasMemberAccess(viewer);
}

function hasDarkModeAccess(viewer) {
  return hasMemberAccess(viewer);
}

function isPromoVisible(promo) {
  return !!(
    promo &&
    promo.title &&
    (promo.isRunning ||
      promo.status === "upcoming" ||
      promo.status === "rewarded" ||
      promo.status === "qualified" ||
      promo.status === "ended" ||
      promo.totalImages > 0)
  );
}

function parseInteger(value) {
  const matched = String(value || "").match(/\d+/);
  return matched ? Number(matched[0]) : 0;
}

function parseWindPower(value) {
  const matched = String(value || "").match(/\d+/g);
  if (!matched || !matched.length) {
    return 0;
  }
  return Number(matched[matched.length - 1]);
}

function hasPrecipitation(weatherText) {
  return /(雨|雪|雷|雹)/.test(weatherText || "");
}

function buildWeatherImpact(weatherContext) {
  if (!weatherContext) {
    return {
      offset: 0,
      label: "天气影响较小",
      description: "天气数据不可用，当前分数仅基于系统基线和用户上报。",
      summaryText: "天气数据暂不可用"
    };
  }

  let offset = 0;
  const reasons = [];

  if (hasPrecipitation(weatherContext.weather)) {
    offset -= 0.9;
    reasons.push("降水会明显压低空中飞絮");
  }

  if (weatherContext.humidity >= 80) {
    offset -= 0.25;
    reasons.push("空气湿度高，飞絮更容易落地");
  } else if (weatherContext.humidity >= 65) {
    offset -= 0.12;
    reasons.push("湿度偏高，对飞絮有一定抑制");
  }

  if (weatherContext.windPower >= 6) {
    offset += 0.8;
    reasons.push("风力较强，会明显放大飘散范围");
  } else if (weatherContext.windPower >= 4) {
    offset += 0.45;
    reasons.push("风力偏强，会加重体感");
  } else if (weatherContext.windPower >= 3) {
    offset += 0.2;
    reasons.push("有风会放大飘散");
  }

  if (
    !hasPrecipitation(weatherContext.weather) &&
    weatherContext.temperature >= 24 &&
    weatherContext.humidity > 0 &&
    weatherContext.humidity <= 40
  ) {
    offset += 0.2;
    reasons.push("晴暖干燥更容易放大飞絮体感");
  }

  offset = Math.max(-1, Math.min(1, Number(offset.toFixed(2))));

  let label = "天气影响较小";
  if (offset <= -0.45) {
    label = "天气明显压制飞絮";
  } else if (offset < -0.1) {
    label = "天气轻度压制飞絮";
  } else if (offset >= 0.45) {
    label = "天气明显放大飞絮";
  } else if (offset > 0.1) {
    label = "天气轻度放大飞絮";
  }

  const summaryParts = [weatherContext.source || "高德天气"];
  if (weatherContext.weather) {
    summaryParts.push(weatherContext.weather);
  }
  if (weatherContext.temperature) {
    summaryParts.push(weatherContext.temperature + "°C");
  }
  if (weatherContext.humidity) {
    summaryParts.push("湿度" + weatherContext.humidity + "%");
  }
  if (weatherContext.windPower) {
    summaryParts.push("风力" + weatherContext.windPower + "级");
  }

  return {
    offset,
    label,
    description: reasons.length ? reasons.join("；") : "当前天气对飞絮影响不明显。",
    summaryText: summaryParts.join(" · ")
  };
}

function normalizeWeatherContext(data) {
  if (!data || !data.weather) {
    return null;
  }

  const weatherContext = {
    city: data.city || "合肥市",
    adcode: data.adcode || "340100",
    weather: data.weather || "",
    temperature: parseInteger(data.temperature),
    humidity: parseInteger(data.humidity),
    windDirection: data.windDirection || "",
    windPower: parseWindPower(data.windPower),
    reportTime: data.reportTime || "",
    source: data.source || "高德天气"
  };

  return Object.assign(weatherContext, {
    impact: buildWeatherImpact(weatherContext)
  });
}

function getCachedWeatherContext() {
  const cached = getStorage(WEATHER_CACHE_KEY, null);
  if (!cached || !cached.data || !cached.expiresAt) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    removeStorage(WEATHER_CACHE_KEY);
    return null;
  }

  return normalizeWeatherContext(cached.data);
}

function setCachedWeatherContext(weatherContext) {
  if (!weatherContext) {
    return;
  }

  setStorage(WEATHER_CACHE_KEY, {
    data: weatherContext,
    expiresAt: Date.now() + WEATHER_CACHE_TTL_MS
  });
}

async function fetchWeatherContext() {
  const cached = getCachedWeatherContext();
  if (cached) {
    return cached;
  }

  try {
    const response = await callFunction("getWeatherSnapshot");
    const weatherContext = normalizeWeatherContext(response.data || null);
    if (weatherContext) {
      setCachedWeatherContext(weatherContext);
    }
    return weatherContext;
  } catch (error) {
    return null;
  }
}

async function getWeatherSummary() {
  return fetchWeatherContext();
}

function ensureLoggedIn() {
  if (isLoggedIn()) {
    return true;
  }

  if (typeof wx !== "undefined" && typeof wx.reLaunch === "function") {
    const pages = typeof getCurrentPages === "function" ? getCurrentPages() : [];
    const currentPage = pages.length ? pages[pages.length - 1] : null;
    if (!currentPage || currentPage.route !== "pages/auth/index") {
      wx.reLaunch({
        url: "/pages/auth/index"
      });
    }
  }

  return false;
}

async function loginWithWeChat() {
  const response = await callFunction("loginOrRegister");
  return saveLoginSession(response.data || {});
}

function getHydratedSeedReports() {
  return seedReports.map(function mapSeed(report) {
    return {
      id: report.id,
      parkId: report.parkId,
      severity: report.severity,
      category: report.category || "研究整理",
      phenomenonLevel: report.severity,
      content: report.content,
      images: report.images || [],
      authorName: report.authorName,
      createdAt: SYSTEM_SNAPSHOT_TIMESTAMP,
      status: "已核验",
      reviewState: "approved",
      isPublic: true,
      source: "seed",
      fixedTimeLabel: "系统基线 " + SYSTEM_SNAPSHOT_DATE,
      frozenHoursAgo: 18,
      sceneFeatures: [],
      uncertain: false,
      bodyFeeling: "",
      adminNote: ""
    };
  });
}

function normalizeImages(images) {
  return Array.isArray(images) ? images.filter(Boolean) : [];
}

function createClientRequestId() {
  return "rpt-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function roundLocationValue(value) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? Number(numberValue.toFixed(5)) : null;
}

function buildReportFingerprint(payload) {
  const location = payload.location || null;
  return JSON.stringify({
    parkId: payload.parkId || "",
    phenomenonLevel: payload.phenomenonLevel || 2,
    bodyFeeling: payload.bodyFeeling || "",
    sceneFeatures: normalizeSceneFeatures(payload.sceneFeatures).slice().sort(),
    uncertain: !!payload.uncertain,
    content: String(payload.content || "").trim(),
    images: normalizeImages(payload.images).map(function mapImage(filePath) {
      return String(filePath || "");
    }),
    location: location
      ? {
          latitude: roundLocationValue(location.latitude),
          longitude: roundLocationValue(location.longitude),
          source: location.source || ""
        }
      : null
  });
}

function getClientRequestIdForReport(payload) {
  const fingerprint = buildReportFingerprint(payload);
  const pending = pendingReportRequest;
  if (
    pending &&
    pending.clientRequestId &&
    pending.fingerprint === fingerprint &&
    pending.expiresAt > Date.now()
  ) {
    return pending.clientRequestId;
  }

  const clientRequestId = createClientRequestId();
  pendingReportRequest = {
    clientRequestId,
    fingerprint,
    expiresAt: Date.now() + REPORT_REQUEST_TTL_MS
  };
  return clientRequestId;
}

function clearPendingReportRequest(clientRequestId) {
  const pending = pendingReportRequest;
  if (pending && pending.clientRequestId === clientRequestId) {
    pendingReportRequest = null;
  }
}

function normalizeSceneFeatures(sceneFeatures) {
  return Array.isArray(sceneFeatures) ? sceneFeatures.filter(Boolean) : [];
}

function normalizeCategories(categories) {
  return Array.isArray(categories) ? categories.filter(Boolean) : [];
}

function getHoursAgo(timestamp) {
  return Math.max(0, (Date.now() - timestamp) / (60 * 60 * 1000));
}

function getFrozenHoursAgo(report) {
  if (typeof report.frozenHoursAgo === "number") {
    return report.frozenHoursAgo;
  }
  return getHoursAgo(report.createdAt);
}

function getReportTimeText(report) {
  return report.fixedTimeLabel || formatRelativeTime(report.createdAt);
}

function buildReportSummary(report) {
  const parts = [report.phenomenonLabel || getPhenomenonMeta(report.severity).title];
  if (report.bodyFeeling) {
    parts.push(report.bodyFeeling);
  }
  if (report.sceneFeatures.length) {
    parts.push(report.sceneFeatures.slice(0, 2).join("、"));
  }
  if (report.uncertain) {
    parts.push("判断保守");
  }
  return parts.join(" · ");
}

function hydrateReportFields(report) {
  const images = normalizeImages(report.images);
  const sceneFeatures = normalizeSceneFeatures(report.sceneFeatures);
  const phenomenonLevel =
    typeof report.phenomenonLevel === "number" ? report.phenomenonLevel : clampSeverity(report.severity);
  const phenomenonMeta = getPhenomenonMeta(phenomenonLevel);

  const normalizedReport = Object.assign({}, report, {
    images,
    sceneFeatures,
    phenomenonLevel,
    phenomenonLabel: report.phenomenonLabel || phenomenonMeta.title,
    phenomenonDescription: report.phenomenonDescription || phenomenonMeta.description,
    bodyFeeling: report.bodyFeeling || "",
    uncertain: !!report.uncertain,
    confidenceTier: report.confidenceTier || "",
    locationAudit: report.locationAudit || null,
    moderationReason: report.moderationReason || "",
    createdText: report.fixedTimeLabel || formatDateTime(report.createdAt),
    relativeTime: getReportTimeText(report)
  });

  normalizedReport.summaryText = buildReportSummary(normalizedReport);
  return normalizedReport;
}

function getReportWeight(report) {
  const hoursAgo = getFrozenHoursAgo(report);
  let recencyWeight = 0.55;
  if (hoursAgo <= 6) {
    recencyWeight = 1.45;
  } else if (hoursAgo <= 24) {
    recencyWeight = 1.15;
  } else if (hoursAgo <= 72) {
    recencyWeight = 0.85;
  }

  const photoWeight = normalizeImages(report.images).length ? 1.2 : 1;
  let statusWeight = 0.9;
  if (report.source === "seed" || report.reviewState === "approved" || report.confidenceTier === "manual") {
    statusWeight = 1.1;
  } else if (report.confidenceTier === "ai_media") {
    statusWeight = 1;
  } else if (report.confidenceTier === "ai_text" || report.reviewState === "ai_approved") {
    statusWeight = 0.8;
  }
  const certaintyWeight = report.uncertain ? 0.78 : 1;
  const sourceWeight = report.source === "seed" ? 0.68 : 1;
  const signalWeight =
    0.92 +
    (report.bodyFeeling ? 0.08 : 0) +
    Math.min(0.12, normalizeSceneFeatures(report.sceneFeatures).length * 0.04);
  const locationWeight =
    report.locationAudit && typeof report.locationAudit.weight === "number"
      ? report.locationAudit.weight
      : 1;

  return (
    recencyWeight *
    photoWeight *
    statusWeight *
    certaintyWeight *
    signalWeight *
    sourceWeight *
    locationWeight
  );
}

function getWeatherSeverityOffset(weatherContext, reports) {
  if (!weatherContext || !weatherContext.impact) {
    return 0;
  }

  const liveReportCount = reports.filter(function filterLiveReports(report) {
    return report.source !== "seed";
  }).length;
  let multiplier = 1;
  if (liveReportCount >= 3) {
    multiplier = 0.6;
  } else if (liveReportCount >= 1) {
    multiplier = 0.8;
  }

  return Number((weatherContext.impact.offset * multiplier).toFixed(2));
}

function buildWeatherDisplay(weatherContext, reports) {
  if (!weatherContext || !weatherContext.impact) {
    return null;
  }

  const severityOffset = getWeatherSeverityOffset(weatherContext, reports);
  return {
    city: weatherContext.city,
    weather: weatherContext.weather,
    temperature: weatherContext.temperature,
    humidity: weatherContext.humidity,
    windDirection: weatherContext.windDirection,
    windPower: weatherContext.windPower,
    reportTime: weatherContext.reportTime,
    source: weatherContext.source,
    summaryText: weatherContext.impact.summaryText,
    effectLabel: weatherContext.impact.label,
    effectDescription: weatherContext.impact.description,
    severityOffset,
    severityOffsetText:
      severityOffset > 0 ? "+" + severityOffset.toFixed(2) : severityOffset.toFixed(2)
  };
}

function buildSeverity(park, reports, weatherContext) {
  const baseWeight = 1.4;
  let scoreSum = park.baseSeverity * baseWeight;
  let weightSum = baseWeight;

  reports.forEach(function accumulate(report) {
    const weight = getReportWeight(report);
    scoreSum += report.severity * weight;
    weightSum += weight;
  });

  const weatherOffset = getWeatherSeverityOffset(weatherContext, reports);
  const score = Number(Math.max(0, Math.min(4, scoreSum / weightSum + weatherOffset)).toFixed(1));
  const level = clampSeverity(score);
  const meta = getSeverityMeta(level);
  return {
    score,
    level,
    label: meta.label,
    shortLabel: meta.shortLabel,
    tip: meta.tip,
    color: meta.color,
    bgColor: meta.bgColor,
    weatherOffset
  };
}

function buildConfidence(reports) {
  const latest = reports[0];
  const freshBoost = latest ? Math.max(0, 24 - getFrozenHoursAgo(latest)) / 24 : 0;
  const photoCount = reports.filter(function filterPhotos(report) {
    return normalizeImages(report.images).length;
  }).length;
  const structuredCount = reports.filter(function filterStructured(report) {
    return !!report.bodyFeeling || normalizeSceneFeatures(report.sceneFeatures).length > 0;
  }).length;
  const tierBoost = reports.reduce(function reduceTierBoost(sum, report) {
    if (report.source === "seed" || report.confidenceTier === "manual" || report.reviewState === "approved") {
      return sum + 9;
    }
    if (report.confidenceTier === "ai_media" || report.reviewState === "ai_media_pending") {
      return sum + 6.5;
    }
    if (report.confidenceTier === "ai_text" || report.reviewState === "ai_text_live") {
      return sum + 3.5;
    }
    return sum + 1;
  }, 0);
  return Math.min(
    97,
    Math.round(36 + reports.length * 6 + photoCount * 4 + structuredCount * 2 + freshBoost * 10 + tierBoost)
  );
}

function buildTrend(park, reports) {
  const hasLiveReports = reports.some(function hasLiveReport(report) {
    return report.source !== "seed";
  });
  const anchorTime = hasLiveReports ? Date.now() : SYSTEM_SNAPSHOT_TIMESTAMP;
  const trend = [];
  for (let index = 4; index >= 0; index -= 1) {
    const targetDate = anchorTime - index * 24 * 60 * 60 * 1000;
    const begin = startOfDay(targetDate);
    const end = begin + 24 * 60 * 60 * 1000;
    const dayReports = reports.filter(function filterDay(report) {
      return report.createdAt >= begin && report.createdAt < end;
    });
    const average = dayReports.length
      ? dayReports.reduce(function reduce(sum, item) {
          return sum + item.severity;
        }, 0) / dayReports.length
      : park.baseSeverity;
    trend.push({
      label: formatMonthDay(begin),
      value: clampSeverity(average)
    });
  }
  return trend;
}

function getDistanceKm(lat1, lng1, lat2, lng2) {
  const earthRadiusKm = 6371;
  const toRadians = function toRadians(value) {
    return (value * Math.PI) / 180;
  };
  const deltaLat = toRadians(lat2 - lat1);
  const deltaLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(deltaLng / 2) *
      Math.sin(deltaLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

function withDistance(park, origin) {
  if (!origin || !origin.latitude || !origin.longitude) {
    return Object.assign({}, park, {
      distanceKm: null,
      distanceText: "定位后可计算"
    });
  }

  const distanceKm = getDistanceKm(
    origin.latitude,
    origin.longitude,
    park.location.lat,
    park.location.lng
  );
  return Object.assign({}, park, {
    distanceKm,
    distanceText: distanceKm < 1 ? Math.round(distanceKm * 1000) + " m" : distanceKm.toFixed(1) + " km"
  });
}

function buildParkSnapshot(park, allReports, origin, weatherContext) {
  const reports = allReports
    .filter(function filterPark(report) {
      return report.parkId === park.id;
    })
    .map(hydrateReportFields)
    .sort(function sortByTime(a, b) {
      return b.createdAt - a.createdAt;
    });

  const severity = buildSeverity(park, reports, weatherContext);
  const confidence = buildConfidence(reports);
  const latest = reports[0];
  const reportCount24h = reports.filter(function filter24h(report) {
    return getFrozenHoursAgo(report) <= 24;
  }).length;
  const categories = normalizeCategories(park.categories);
  const weather = buildWeatherDisplay(weatherContext, reports);

  return withDistance(
    {
      id: park.id,
      name: park.name,
      district: park.district,
      location: park.location,
      categories,
      categoriesText: categories.join(" / "),
      bestTime: park.bestTime,
      treeProfile: park.treeProfile,
      riskTags: park.riskTags,
      riskTagsText: park.riskTags.join(" · "),
      highlights: park.highlights,
      severity,
      confidence,
      reportCount24h,
      latestReportAt: latest ? latest.createdAt : null,
      lastUpdatedText: latest ? getReportTimeText(latest) : "暂无上报",
      weather,
      trend: buildTrend(park, reports),
      reports
    },
    origin
  );
}

function getCityOverview(parks) {
  const snapshots = parks || [];
  const severeCount = snapshots.filter(function filterHighRisk(park) {
    return park.severity.level >= 3;
  }).length;
  const reportCount24h = snapshots.reduce(function reduce(sum, park) {
    return sum + park.reportCount24h;
  }, 0);
  const avgScore = snapshots.length
    ? snapshots.reduce(function reduce(sum, park) {
        return sum + park.severity.score;
      }, 0) / snapshots.length
    : 0;
  const newest = snapshots
    .filter(function filterLatest(park) {
      return !!park.latestReportAt;
    })
    .sort(function sortLatest(a, b) {
      return b.latestReportAt - a.latestReportAt;
    })[0];
  const bestPark = snapshots
    .slice()
    .sort(function sortRecommended(a, b) {
      if (a.severity.level !== b.severity.level) {
        return a.severity.level - b.severity.level;
      }
      if (a.distanceKm === null || b.distanceKm === null) {
        return a.name.localeCompare(b.name, "zh-Hans-CN");
      }
      return a.distanceKm - b.distanceKm;
    })[0];

  return {
    severeCount,
    reportCount24h,
    averageScore: Number(avgScore.toFixed(1)),
    lastUpdatedText: newest ? newest.lastUpdatedText : "暂无更新",
    bestPark,
    weather: snapshots.length ? snapshots[0].weather : null
  };
}

function getParkPickerOptions() {
  return baseParks
    .slice()
    .sort(function sortByDistrict(a, b) {
      if (a.district !== b.district) {
        return a.district.localeCompare(b.district, "zh-Hans-CN");
      }
      return a.name.localeCompare(b.name, "zh-Hans-CN");
    })
    .map(function mapPark(park) {
      return {
        id: park.id,
        name: park.name,
        district: park.district
      };
    });
}

function setDraftParkId(parkId) {
  setStorage(REPORT_DRAFT_PARK_KEY, parkId);
}

function consumeDraftParkId() {
  const parkId = getStorage(REPORT_DRAFT_PARK_KEY, "");
  removeStorage(REPORT_DRAFT_PARK_KEY);
  return parkId;
}

function normalizeCloudReport(report) {
  return {
    id: report.id,
    parkId: report.parkId,
    parkName: report.parkName || "",
    severity: report.severity,
    category: report.category || "混合",
    phenomenonLevel: report.phenomenonLevel,
    phenomenonLabel: report.phenomenonLabel,
    phenomenonDescription: report.phenomenonDescription,
    bodyFeeling: report.bodyFeeling || "",
    sceneFeatures: normalizeSceneFeatures(report.sceneFeatures),
    uncertain: !!report.uncertain,
    content: report.content || "",
    images: normalizeImages(report.images),
    authorName: report.authorName || "用户上报",
    createdAt: Number(report.createdAt) || Date.now(),
    location: report.location || null,
    status: report.status || "待审核",
    reviewState: report.reviewState || "pending",
    isPublic: !!report.isPublic,
    adminNote: report.adminNote || "",
    publicSummary: report.publicSummary || "",
    memberSummary: report.memberSummary || "",
    memberAdvice: report.memberAdvice || "",
    aiStatus: report.aiStatus || "pending",
    vipVisible: !!report.vipVisible,
    memberLocked: !!report.memberLocked,
    visibilityScope: report.visibilityScope || "public",
    displayContent: report.displayContent || report.publicSummary || report.content || "",
    confidenceTier: report.confidenceTier || "",
    moderationReason: report.moderationReason || "",
    locationAudit: report.locationAudit || null,
    source: "cloud"
  };
}

async function fetchPublicReports(options) {
  try {
    const response = await callFunction("listPublicReports");
    return (response.data || []).map(normalizeCloudReport);
  } catch (error) {
    if (options && options.throwOnError) {
      throw error;
    }
    return [];
  }
}

async function fetchMyReportDocs() {
  try {
    const response = await callFunction("listMyReports");
    return (response.data || []).map(normalizeCloudReport);
  } catch (error) {
    return [];
  }
}

async function getViewerProfile() {
  const response = await callFunction("getViewerProfile");
  return saveLoginSession(response.data || {});
}

async function bootstrapAdmin(code) {
  const response = await callFunction("bootstrapAdmin", { code });
  return saveLoginSession(response.data || {});
}

async function getPublicReports() {
  return getHydratedSeedReports()
    .concat(await fetchPublicReports())
    .sort(function sortByTime(a, b) {
      return b.createdAt - a.createdAt;
    });
}

function buildSnapshotsFromReports(origin, reports, weatherContext) {
  return baseParks
    .map(function mapPark(park) {
      return buildParkSnapshot(park, reports, origin, weatherContext);
    })
    .sort(function sortBySeverity(a, b) {
      if (b.severity.level !== a.severity.level) {
        return b.severity.level - a.severity.level;
      }
      return a.name.localeCompare(b.name, "zh-Hans-CN");
    });
}

function getSeedParkSnapshots(origin) {
  return buildSnapshotsFromReports(origin, getHydratedSeedReports(), getCachedWeatherContext());
}

async function resolveReportImageUrls(reports) {
  const fileIDs = [];
  reports.forEach(function eachReport(report) {
    normalizeImages(report.images).forEach(function eachImage(fileID) {
      fileIDs.push(fileID);
    });
  });

  const urlMap = await getTempFileURLMap(fileIDs);
  return reports.map(function mapReport(report) {
    return Object.assign({}, report, {
      images: normalizeImages(report.images).map(function mapImage(fileID) {
        return urlMap[fileID] || fileID;
      })
    });
  });
}

async function getParkSnapshots(origin, options) {
  const opts = options || {};
  const results = await Promise.all([
    fetchWeatherContext().then(
      function resolveWeather(value) {
        return { ok: true, value };
      },
      function rejectWeather() {
        return { ok: false, value: null };
      }
    ),
    fetchPublicReports({ throwOnError: !!opts.throwOnCloudError }).then(
      function resolveReports(value) {
        return { ok: true, value };
      },
      function rejectReports(error) {
        return { ok: false, error, value: [] };
      }
    )
  ]);
  const weatherContext = results[0].ok ? results[0].value : null;
  if (!results[1].ok && opts.throwOnCloudError) {
    throw results[1].error;
  }
  const cloudReports = results[1].ok ? results[1].value : [];
  const reports = getHydratedSeedReports()
    .concat(cloudReports || [])
    .sort(function sortByTime(a, b) {
      return b.createdAt - a.createdAt;
    });
  return buildSnapshotsFromReports(origin, reports, weatherContext);
}

async function getParkDetail(parkId, origin) {
  const park = baseParks.find(function matchPark(item) {
    return item.id === parkId;
  });
  if (!park) {
    return null;
  }

  let snapshot = null;
  const weatherContext = await fetchWeatherContext();
  try {
    const reports = await getPublicReports();
    snapshot = buildParkSnapshot(park, reports, origin, weatherContext);
  } catch (error) {
    snapshot = buildParkSnapshot(park, getHydratedSeedReports(), origin, weatherContext);
  }

  let reportsWithImages = snapshot.reports;
  try {
    reportsWithImages = await resolveReportImageUrls(snapshot.reports);
  } catch (error) {
    reportsWithImages = snapshot.reports;
  }
  return Object.assign({}, snapshot, {
    reports: reportsWithImages,
    recommendedText:
      snapshot.severity.level >= 3
        ? "建议优先选择开阔区域活动，减少在树下和迎风口久留。"
        : "当前整体还可以，仍建议避开飞絮聚集路段并随身携带口罩。"
  });
}

async function uploadImagesToCloud(images, clientRequestId) {
  const filePaths = normalizeImages(images);
  const fileIDs = [];

  for (let index = 0; index < filePaths.length; index += 1) {
    const filePath = filePaths[index];
    const extensionMatch = /\.[^.]+$/.exec(filePath);
    const extension = extensionMatch ? extensionMatch[0] : ".jpg";
    const cloudPath =
      "reports/" +
      clientRequestId +
      "/" +
      index +
      "-" +
      Date.now() +
      "-" +
      Math.random().toString(36).slice(2, 8) +
      extension;
    // eslint-disable-next-line no-await-in-loop
    const fileID = await uploadFile(cloudPath, filePath);
    fileIDs.push(fileID);
  }

  return fileIDs;
}

async function createReport(payload) {
  const sceneFeatures = normalizeSceneFeatures(payload.sceneFeatures);
  const phenomenonLevel =
    typeof payload.phenomenonLevel === "number" ? clampSeverity(payload.phenomenonLevel) : 2;
  const phenomenonMeta = getPhenomenonMeta(phenomenonLevel);
  const clientRequestId = payload.clientRequestId || getClientRequestIdForReport(payload);
  const uploadedImages = await uploadImagesToCloud(payload.images, clientRequestId);

  const reportPayload = {
    clientRequestId,
    parkId: payload.parkId,
    parkName: payload.parkName || "",
    severity: computeReportSeverity({
      phenomenonLevel,
      bodyFeeling: payload.bodyFeeling,
      sceneFeatures,
      uncertain: payload.uncertain
    }),
    category: "混合",
    phenomenonLevel,
    phenomenonLabel: phenomenonMeta.title,
    phenomenonDescription: phenomenonMeta.description,
    bodyFeeling: payload.bodyFeeling || "",
    sceneFeatures,
    uncertain: !!payload.uncertain,
    content: payload.content || phenomenonMeta.description,
    images: uploadedImages,
    location: payload.location || null
  };

  return callFunction("createReport", reportPayload).then(function saveViewer(response) {
    if (response && response.data && response.data.viewer) {
      saveLoginSession(response.data.viewer);
    }
    clearPendingReportRequest(clientRequestId);
    return response;
  });
}

async function listMyReports() {
  const parks = await getParkSnapshots();
  const myReports = await fetchMyReportDocs();
  return myReports.map(function mapReport(report) {
    const park = parks.find(function findPark(item) {
      return item.id === report.parkId;
    });
    return Object.assign({}, hydrateReportFields(report), {
      parkName: park ? park.name : "未知公园",
      severityMeta: getSeverityMeta(report.severity)
    });
  });
}

async function listModerationReports(reviewState) {
  const response = await callFunction("listModerationReports", {
    reviewState: reviewState || "pending"
  });
  const reports = (response.data || []).map(function mapReport(report) {
    const park = baseParks.find(function findPark(item) {
      return item.id === report.parkId;
    });
    return Object.assign({}, normalizeCloudReport(report), {
      parkName: park ? park.name : "未知公园"
    });
  });

  return resolveReportImageUrls(reports);
}

async function reviewReport(payload) {
  const response = await callFunction("reviewReport", payload);
  return response.data || null;
}

async function askAiAssistant(payload) {
  const response = await callFunction("askAiAssistant", payload || {});
  return response.data || {};
}

async function getMyStats() {
  const myReports = await listMyReports();
  return {
    totalReports: myReports.length,
    photoReports: myReports.filter(function filterPhotos(report) {
      return report.images.length;
    }).length,
    pendingReports: myReports.filter(function filterPending(report) {
      return ["pending", "ai_media_pending", "ai_text_live"].includes(report.reviewState);
    }).length,
    recentReports: myReports.slice(0, 5),
    lastSubmittedText: myReports[0] ? myReports[0].relativeTime : "还没有上报记录"
  };
}

async function findRecommendedPark(origin) {
  const parks = await getParkSnapshots(origin);
  return (
    parks
      .slice()
      .sort(function sortRecommended(a, b) {
        if (a.severity.level !== b.severity.level) {
          return a.severity.level - b.severity.level;
        }
        if (a.distanceKm === null || b.distanceKm === null) {
          return a.name.localeCompare(b.name, "zh-Hans-CN");
        }
        return a.distanceKm - b.distanceKm;
      })[0] || null
  );
}

module.exports = {
  askAiAssistant,
  bootstrapAdmin,
  consumeDraftParkId,
  createReport,
  ensureLoggedIn,
  findRecommendedPark,
  getCityOverview,
  getLoginSession,
  getMyStats,
  getParkDetail,
  getParkPickerOptions,
  getParkSnapshots,
  getSeedParkSnapshots,
  getThemeMode,
  getWeatherSummary,
  getViewerProfile,
  hasAiAccess,
  hasDarkModeAccess,
  hasMemberAccess,
  getUserFacingErrorMessage,
  isPromoVisible,
  isLoggedIn,
  loginWithWeChat,
  listModerationReports,
  listMyReports,
  logout,
  reviewReport,
  setThemeMode,
  setDraftParkId
};
