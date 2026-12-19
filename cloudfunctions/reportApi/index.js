const https = require("https");
const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const dbCommand = db.command;
const reportsCollection = db.collection("reports");
const adminUsersCollection = db.collection("admin_users");
const reviewLogsCollection = db.collection("review_logs");
const usersCollection = db.collection("users");

const HEFEI_ADCODE = "340100";
const DAY_MS = 24 * 60 * 60 * 1000;
const CHINA_TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

const PARK_NAME_MAP = {
  dashushan: "大蜀山国家森林公园",
  binhulinhai: "滨湖国家森林公园",
  tianehu: "天鹅湖沙滩公园",
  tangxihe: "塘西河公园",
  xiaoyaojin: "逍遥津公园",
  xinghua: "杏花公园",
  yuanboyuan: "骆岗公园（园博园）",
  baogong: "包公园",
  zhiwuyuan: "合肥植物园",
  nanyanhu: "南艳湖公园",
  shaquanhu: "少荃湖湿地公园",
  taochonghu: "陶冲湖公园",
  shuxihu: "蜀西湖公园"
};

const PARK_LOCATION_MAP = {
  dashushan: { latitude: 31.84189167, longitude: 117.17196111 },
  binhulinhai: { latitude: 31.72153611, longitude: 117.38811111 },
  tianehu: { latitude: 31.80879722, longitude: 117.22727778 },
  tangxihe: { latitude: 31.7276, longitude: 117.3028 },
  xiaoyaojin: { latitude: 31.86894444, longitude: 117.29500833 },
  xinghua: { latitude: 31.86888889, longitude: 117.27303889 },
  yuanboyuan: { latitude: 31.77998611, longitude: 117.30604444 },
  baogong: { latitude: 31.85672778, longitude: 117.29473611 },
  zhiwuyuan: { latitude: 31.87403333, longitude: 117.20141111 },
  nanyanhu: { latitude: 31.7641, longitude: 117.262375 },
  shaquanhu: { latitude: 31.9533, longitude: 117.382975 },
  taochonghu: { latitude: 31.93126389, longitude: 117.32988333 },
  shuxihu: { latitude: 31.83835833, longitude: 117.12349444 }
};

const PROMO_CAMPAIGN = {
  key: "mayday_member_2026",
  title: "限时送会员",
  startsAt: Date.parse("2026-04-29T00:00:00+08:00"),
  endsAt: Date.parse("2026-05-05T23:59:59+08:00"),
  rewardDays: 8,
  periodText: "4.29 开始，持续到五一假期结束"
};

const FEATURE_FLAGS = {
  vip: true,
  aiSummary: true,
  aiAssistant: true,
  darkMode: true
};

const CONFIG = {
  adminBootstrapCode: process.env.ADMIN_BOOTSTRAP_CODE || "",
  amapWeatherApiKey: process.env.AMAP_WEATHER_API_KEY || "",
  aiApiKey: process.env.AI_API_KEY || "",
  aiBaseUrl: process.env.AI_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
  aiModel: process.env.AI_MODEL || "qwen3.6-plus",
  aiEnableThinking: String(process.env.AI_ENABLE_THINKING || "false") === "true"
};

const REQUEST_TIMEOUTS = {
  weather: 600,
  aiSummary: 1200,
  aiAssistant: 1400,
  assistantReports: 900,
  promoSync: 900,
  viewerPromo: 900
};

function createInternalTimeoutError(label, timeoutMs) {
  const error = new Error(label + " timed out after " + timeoutMs + "ms");
  error.code = "INTERNAL_TIMEOUT";
  return error;
}

function withTimeout(promise, timeoutMs, label) {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }

  return new Promise(function executor(resolve, reject) {
    const timer = setTimeout(function onTimeout() {
      reject(createInternalTimeoutError(label || "task", timeoutMs));
    }, timeoutMs);

    Promise.resolve(promise).then(
      function onResolve(value) {
        clearTimeout(timer);
        resolve(value);
      },
      function onReject(error) {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function settleWithTimeout(promise, timeoutMs, label, fallback) {
  try {
    return await withTimeout(promise, timeoutMs, label);
  } catch (error) {
    console.error(label + " failed");
    return fallback;
  }
}

function requireConfig(name, value) {
  if (value) {
    return value;
  }

  const error = new Error("Missing environment variable: " + name);
  error.code = "MISSING_ENV";
  throw error;
}

function toTimestamp(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function padNumber(value) {
  return String(value).padStart(2, "0");
}

function formatDateLabel(timestamp) {
  if (!timestamp) {
    return "";
  }

  const date = new Date(timestamp + CHINA_TZ_OFFSET_MS);
  return (
    date.getUTCFullYear() +
    "-" +
    padNumber(date.getUTCMonth() + 1) +
    "-" +
    padNumber(date.getUTCDate()) +
    " " +
    padNumber(date.getUTCHours()) +
    ":" +
    padNumber(date.getUTCMinutes())
  );
}

function normalizeImageList(images) {
  return Array.isArray(images) ? images.filter(Boolean) : [];
}

function normalizeSceneFeatures(sceneFeatures) {
  return Array.isArray(sceneFeatures) ? sceneFeatures.filter(Boolean) : [];
}

function createFreeMembership() {
  return {
    level: "free",
    isActive: false,
    expiresAt: 0,
    grantedAt: 0,
    source: ""
  };
}

function normalizeMembership(membership) {
  return Object.assign(createFreeMembership(), membership || {});
}

function createDefaultUserDoc(openId, now) {
  return {
    openId,
    displayName: "微信用户",
    avatarUrl: "",
    createdAt: now,
    lastLoginAt: now,
    membership: createFreeMembership(),
    promoBenefits: {}
  };
}

function normalizeUserDoc(userDoc, openId, now) {
  const source = userDoc || {};
  const normalized = createDefaultUserDoc(openId || source.openId || "", now);
  normalized._id = source._id;
  normalized.openId = source.openId || normalized.openId;
  normalized.displayName = source.displayName || normalized.displayName;
  normalized.avatarUrl = source.avatarUrl || normalized.avatarUrl;
  normalized.createdAt = toTimestamp(source.createdAt) || normalized.createdAt;
  normalized.lastLoginAt = toTimestamp(source.lastLoginAt) || normalized.lastLoginAt;
  normalized.membership = normalizeMembership(source.membership);
  normalized.promoBenefits =
    source.promoBenefits && typeof source.promoBenefits === "object" ? source.promoBenefits : {};
  return normalized;
}

function buildMembershipView(userDoc, now, isAdmin) {
  const membership = normalizeMembership(userDoc && userDoc.membership);
  const expiresAt = toTimestamp(membership.expiresAt);
  const isActive = expiresAt > now;

  if (isAdmin) {
    return {
      level: "member",
      isActive: true,
      expiresAt: null,
      expiresAtText: "管理员长期有效",
      grantedAt: toTimestamp(membership.grantedAt) || null,
      grantedAtText: membership.grantedAt ? formatDateLabel(membership.grantedAt) : "",
      source: membership.source || "admin",
      remainingDays: 0
    };
  }

  return {
    level: isActive ? "member" : "free",
    isActive,
    expiresAt: expiresAt || null,
    expiresAtText: expiresAt ? formatDateLabel(expiresAt) : "",
    grantedAt: toTimestamp(membership.grantedAt) || null,
    grantedAtText: membership.grantedAt ? formatDateLabel(membership.grantedAt) : "",
    source: membership.source || "",
    remainingDays: isActive ? Math.max(1, Math.ceil((expiresAt - now) / DAY_MS)) : 0
  };
}

function getPromoRewardRecord(userDoc) {
  if (!userDoc || !userDoc.promoBenefits || typeof userDoc.promoBenefits !== "object") {
    return null;
  }
  return userDoc.promoBenefits[PROMO_CAMPAIGN.key] || null;
}

function isPromoRunning(now) {
  return now >= PROMO_CAMPAIGN.startsAt && now <= PROMO_CAMPAIGN.endsAt;
}

function createEmptyPromoStats() {
  return {
    reportCount: 0,
    totalImages: 0,
    distinctParkCount: 0,
    maxImagesInSinglePark: 0,
    sameParkQualified: false,
    multiParkQualified: false,
    qualified: false
  };
}

function getPromoStatsFromReports(reports) {
  const eligibleReports = (reports || []).filter(function filterReport(report) {
    const createdAt = toTimestamp(report.createdAt);
    return (
      createdAt >= PROMO_CAMPAIGN.startsAt &&
      createdAt <= PROMO_CAMPAIGN.endsAt &&
      normalizeImageList(report.images).length > 0
    );
  });

  const parkImageMap = {};
  let totalImages = 0;

  eligibleReports.forEach(function eachReport(report) {
    const images = normalizeImageList(report.images);
    const parkId = report.parkId || "unknown";
    parkImageMap[parkId] = (parkImageMap[parkId] || 0) + images.length;
    totalImages += images.length;
  });

  const parkIds = Object.keys(parkImageMap);
  const maxImagesInSinglePark = parkIds.reduce(function reduceMax(maxValue, parkId) {
    return Math.max(maxValue, parkImageMap[parkId] || 0);
  }, 0);

  const sameParkQualified = maxImagesInSinglePark >= 2;
  const multiParkQualified = parkIds.length >= 2 && totalImages >= 2;

  return Object.assign(createEmptyPromoStats(), {
    reportCount: eligibleReports.length,
    totalImages,
    distinctParkCount: parkIds.length,
    maxImagesInSinglePark,
    sameParkQualified,
    multiParkQualified,
    qualified: totalImages >= 2 && (sameParkQualified || multiParkQualified)
  });
}

function buildPromoDetailText(stats) {
  if (!stats.totalImages) {
    return "上传 2 张图即可参与。可以是同一公园 2 张不同地点图片，或 2 个公园各 1 张。";
  }

  if (stats.sameParkQualified || stats.multiParkQualified) {
    return "条件已达成，本次活动会自动发放 8 天会员。";
  }

  if (stats.totalImages === 1 && stats.distinctParkCount <= 1) {
    return "再补 1 张同公园不同地点图片，或去另一个公园再传 1 张，即可获得 8 天会员。";
  }

  return "继续补充图片即可达成活动条件。";
}

function buildPromoView(userDoc, promoStats, now) {
  const rewardRecord = getPromoRewardRecord(userDoc);
  const isRunning = now >= PROMO_CAMPAIGN.startsAt && now <= PROMO_CAMPAIGN.endsAt;

  let status = "running";
  let headline = "上传图片得会员";
  let detailText = buildPromoDetailText(promoStats);

  if (rewardRecord) {
    status = "rewarded";
    headline = "已获得 8 天会员";
    detailText =
      "本次活动奖励已发放，当前会员有效期至 " + formatDateLabel(toTimestamp(rewardRecord.expiresAt)) + "。";
  } else if (now < PROMO_CAMPAIGN.startsAt) {
    status = "upcoming";
    headline = PROMO_CAMPAIGN.periodText;
    detailText = "活动期间上传现场图片达标后，系统会自动发放 8 天会员。";
  } else if (!isRunning && now > PROMO_CAMPAIGN.endsAt) {
    status = "ended";
    headline = "活动已结束";
    detailText = "活动结束时间为 2026-05-05 23:59。";
  } else if (promoStats.qualified) {
    status = "qualified";
    headline = "条件已达成";
    detailText = "本次上传后已自动发放 8 天会员。";
  }

  return {
    key: PROMO_CAMPAIGN.key,
    title: PROMO_CAMPAIGN.title,
    status,
    isRunning,
    rewardDays: PROMO_CAMPAIGN.rewardDays,
    startsAt: PROMO_CAMPAIGN.startsAt,
    startsAtText: formatDateLabel(PROMO_CAMPAIGN.startsAt),
    endsAt: PROMO_CAMPAIGN.endsAt,
    endsAtText: formatDateLabel(PROMO_CAMPAIGN.endsAt),
    periodText: PROMO_CAMPAIGN.periodText,
    headline,
    detailText,
    ruleText:
      "同一公园上传 2 张及以上不同地点图片，或 2 个公园各上传至少 1 张图片，即可获得 8 天会员。",
    totalImages: promoStats.totalImages,
    distinctParkCount: promoStats.distinctParkCount,
    maxImagesInSinglePark: promoStats.maxImagesInSinglePark,
    sameParkQualified: promoStats.sameParkQualified,
    multiParkQualified: promoStats.multiParkQualified,
    qualified: promoStats.qualified,
    rewardGrantedAt: rewardRecord ? toTimestamp(rewardRecord.grantedAt) : null,
    rewardGrantedAtText: rewardRecord ? formatDateLabel(toTimestamp(rewardRecord.grantedAt)) : "",
    rewardExpiresAt: rewardRecord ? toTimestamp(rewardRecord.expiresAt) : null,
    rewardExpiresAtText: rewardRecord ? formatDateLabel(toTimestamp(rewardRecord.expiresAt)) : "",
    progressText:
      status === "upcoming"
        ? "活动开始后开始累计图片。"
        : "已累计 " +
          promoStats.totalImages +
          " 张图，覆盖 " +
          promoStats.distinctParkCount +
          " 个公园；单公园最多 " +
          promoStats.maxImagesInSinglePark +
          " 张。"
  };
}

function requestJson(urlString, options) {
  const requestOptions = options || {};
  const method = requestOptions.method || "GET";
  const headers = requestOptions.headers || {};
  const body = requestOptions.body || "";
  const timeoutMs = Number(requestOptions.timeoutMs) > 0 ? Number(requestOptions.timeoutMs) : 1800;

  return new Promise(function executor(resolve, reject) {
    const url = new URL(urlString);
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: url.pathname + url.search,
        method,
        headers
      },
      function onResponse(response) {
        let rawBody = "";

        response.setEncoding("utf8");
        response.on("data", function onData(chunk) {
          rawBody += chunk;
        });
        response.on("end", function onEnd() {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error("HTTP " + response.statusCode));
            return;
          }

          try {
            resolve(rawBody ? JSON.parse(rawBody) : {});
          } catch (error) {
            reject(error);
          }
        });
      }
    );

    req.setTimeout(timeoutMs, function onTimeout() {
      req.destroy(new Error("Request timeout after " + timeoutMs + "ms"));
    });
    req.on("error", reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

async function getWeatherSnapshot() {
  const weatherApiKey = requireConfig("AMAP_WEATHER_API_KEY", CONFIG.amapWeatherApiKey);
  const payload = await requestJson(
    "https://restapi.amap.com/v3/weather/weatherInfo?city=" +
      HEFEI_ADCODE +
      "&extensions=base&output=json&key=" +
      encodeURIComponent(weatherApiKey),
    {
      timeoutMs: REQUEST_TIMEOUTS.weather
    }
  );

  if (!payload || payload.status !== "1" || !Array.isArray(payload.lives) || !payload.lives.length) {
    throw new Error("Unexpected weather payload");
  }

  const live = payload.lives[0];
  return {
    adcode: live.adcode || HEFEI_ADCODE,
    city: live.city || "合肥市",
    weather: live.weather || "",
    temperature: live.temperature || "",
    windDirection: live.winddirection || "",
    windPower: live.windpower || "",
    humidity: live.humidity || "",
    reportTime: live.reporttime || "",
    source: "高德天气"
  };
}

async function getWeatherSnapshotSafe() {
  try {
    return await getWeatherSnapshot();
  } catch (error) {
    console.error("getWeatherSnapshot failed");
    return null;
  }
}

function toFiniteNumber(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function normalizeLocation(location) {
  if (!location || typeof location !== "object") {
    return null;
  }

  const latitude = toFiniteNumber(location.latitude);
  const longitude = toFiniteNumber(location.longitude);
  if (latitude === null || longitude === null) {
    return null;
  }

  return {
    latitude,
    longitude,
    source: "fuzzy"
  };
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

function buildLocationAudit(location, parkId) {
  const normalizedLocation = normalizeLocation(location);
  const parkLocation = PARK_LOCATION_MAP[parkId];

  if (!normalizedLocation || !parkLocation) {
    return null;
  }

  const distanceKm = Number(
    getDistanceKm(
      normalizedLocation.latitude,
      normalizedLocation.longitude,
      parkLocation.latitude,
      parkLocation.longitude
    ).toFixed(1)
  );

  if (distanceKm <= 1.2) {
    return {
      source: normalizedLocation.source,
      distanceKm,
      matchLevel: "onsite",
      weight: 1.05,
      text: "模糊定位与所选公园基本重合"
    };
  }

  if (distanceKm <= 4.5) {
    return {
      source: normalizedLocation.source,
      distanceKm,
      matchLevel: "nearby",
      weight: 1,
      text: "模糊定位落在公园周边，按近场处理"
    };
  }

  if (normalizedLocation.source === "fuzzy" && distanceKm <= 10) {
    return {
      source: normalizedLocation.source,
      distanceKm,
      matchLevel: "fuzzy_nearby",
      weight: 0.97,
      text: "模糊定位偏移较大，但仍按同片区保守处理"
    };
  }

  return {
    source: normalizedLocation.source,
    distanceKm,
    matchLevel: "offsite",
    weight: 0.88,
    text: "定位与所选公园距离偏大，系统会下调权重但不会直接判定无效"
  };
}

function buildFallbackAiOutput(reportDoc, weatherSnapshot) {
  const parkName = reportDoc.parkName || PARK_NAME_MAP[reportDoc.parkId] || "该公园";
  const sceneFeatures = normalizeSceneFeatures(reportDoc.sceneFeatures);
  const featureText = sceneFeatures.length ? "，现场提到" + sceneFeatures.slice(0, 2).join("、") : "";
  const bodyFeeling = reportDoc.bodyFeeling ? "，体感为" + reportDoc.bodyFeeling : "";
  const weatherText = weatherSnapshot && weatherSnapshot.weather ? "；当前天气为" + weatherSnapshot.weather : "";
  const publicSummary =
    parkName +
    "近期有用户上报，当前判断为" +
    (reportDoc.phenomenonLabel || "现场有飞絮迹象") +
    bodyFeeling +
    "。";
  const memberSummary =
    "结合用户文字和结构化上报，" +
    parkName +
    "当前更可能出现" +
    (reportDoc.phenomenonDescription || reportDoc.phenomenonLabel || "飞絮影响") +
    featureText +
    weatherText +
    "。";
  const memberAdvice =
    reportDoc.severity >= 3
      ? "建议优先避开树下、背风口和连续林带，佩戴口罩与眼镜，缩短停留时间。"
      : "建议优先走开阔区域，尽量避开树下久留，敏感人群仍建议佩戴口罩。";

  return {
    publicSummary,
    memberSummary,
    memberAdvice,
    vipVisible: true,
    aiStatus: "fallback"
  };
}

function cleanAiText(value, maxLength) {
  const text = String(value || "")
    .replace(/\s+/g, " ")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
  if (!text) {
    return "";
  }
  return text.slice(0, maxLength);
}

function extractJsonObject(text) {
  const source = String(text || "").trim();
  if (!source) {
    return null;
  }

  try {
    return JSON.parse(source);
  } catch (error) {
    const fenced = source.match(/```json\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      try {
        return JSON.parse(fenced[1]);
      } catch (fencedError) {
        // ignore
      }
    }

    const objectMatch = source.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      try {
        return JSON.parse(objectMatch[0]);
      } catch (objectError) {
        return null;
      }
    }
  }

  return null;
}

async function callAiSummary(reportDoc, weatherSnapshot) {
  const apiKey = requireConfig("AI_API_KEY", CONFIG.aiApiKey);
  const payload = {
    model: CONFIG.aiModel,
    temperature: 0.2,
    max_tokens: 260,
    messages: [
      {
        role: "system",
        content:
          "你是合肥公园飞絮信息整理助手。你只能依据用户给定的上报结构化信息和天气信息总结，不得编造树种、地点、治理进展或确定性结论。输出严格 JSON，不要附加解释。JSON 结构为 {\"publicSummary\":\"\",\"memberSummary\":\"\",\"memberAdvice\":\"\"}。publicSummary 适合普通用户查看，40字内；memberSummary 适合会员查看，70字内；memberAdvice 给出可执行建议，70字内。"
      },
      {
        role: "user",
        content: JSON.stringify(
          {
            parkName: reportDoc.parkName || PARK_NAME_MAP[reportDoc.parkId] || reportDoc.parkId || "",
            phenomenonLabel: reportDoc.phenomenonLabel || "",
            phenomenonDescription: reportDoc.phenomenonDescription || "",
            severity: reportDoc.severity,
            bodyFeeling: reportDoc.bodyFeeling || "",
            sceneFeatures: normalizeSceneFeatures(reportDoc.sceneFeatures),
            imageCount: normalizeImageList(reportDoc.images).length,
            weather: weatherSnapshot
              ? {
                  weather: weatherSnapshot.weather,
                  temperature: weatherSnapshot.temperature,
                  humidity: weatherSnapshot.humidity,
                  windDirection: weatherSnapshot.windDirection,
                  windPower: weatherSnapshot.windPower
                }
              : null
          },
          null,
          2
        )
      }
    ]
  };

  if (CONFIG.aiEnableThinking !== undefined) {
    payload.extra_body = {
      enable_thinking: !!CONFIG.aiEnableThinking
    };
  }

  const response = await requestJson(CONFIG.aiBaseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey
    },
    body: JSON.stringify(payload),
    timeoutMs: REQUEST_TIMEOUTS.aiSummary
  });

  const content =
    response &&
    response.choices &&
    response.choices[0] &&
    response.choices[0].message &&
    response.choices[0].message.content;

  if (!content) {
    throw new Error("Empty AI response");
  }

  const parsed = extractJsonObject(content);
  if (!parsed) {
    throw new Error("AI response is not valid JSON");
  }

  return {
    publicSummary: cleanAiText(parsed.publicSummary, 60),
    memberSummary: cleanAiText(parsed.memberSummary, 100),
    memberAdvice: cleanAiText(parsed.memberAdvice, 100)
  };
}

async function generateAiOutput(reportDoc, weatherSnapshot) {
  const fallback = buildFallbackAiOutput(reportDoc, weatherSnapshot);

  if (!FEATURE_FLAGS.aiSummary) {
    return Object.assign({}, fallback, {
      aiStatus: "disabled"
    });
  }

  if (!CONFIG.aiApiKey || !CONFIG.aiBaseUrl || !CONFIG.aiModel) {
    return fallback;
  }

  try {
    const aiOutput = await callAiSummary(reportDoc, weatherSnapshot);
    return {
      publicSummary: aiOutput.publicSummary || fallback.publicSummary,
      memberSummary: aiOutput.memberSummary || fallback.memberSummary,
      memberAdvice: aiOutput.memberAdvice || fallback.memberAdvice,
      vipVisible: true,
      aiStatus: "ready"
    };
  } catch (error) {
    console.error("generateAiOutput failed");
    return fallback;
  }
}

function mapReportDoc(doc) {
  return {
    id: doc._id,
    parkId: doc.parkId,
    parkName: doc.parkName || PARK_NAME_MAP[doc.parkId] || "",
    severity: doc.severity,
    category: doc.category || "混合",
    phenomenonLevel: doc.phenomenonLevel,
    phenomenonLabel: doc.phenomenonLabel,
    phenomenonDescription: doc.phenomenonDescription,
    bodyFeeling: doc.bodyFeeling || "",
    sceneFeatures: normalizeSceneFeatures(doc.sceneFeatures),
    uncertain: !!doc.uncertain,
    content: doc.content || "",
    images: normalizeImageList(doc.images),
    authorName: doc.authorName || "用户上报",
    createdAt: toTimestamp(doc.createdAt) || Date.now(),
    location: doc.location || null,
    status: doc.status || "待审核",
    reviewState: doc.reviewState || "pending",
    isPublic: !!doc.isPublic,
    adminNote: doc.adminNote || "",
    reviewedAt: doc.reviewedAt || null,
    publicSummary: doc.publicSummary || "",
    memberSummary: doc.memberSummary || "",
    memberAdvice: doc.memberAdvice || "",
    aiStatus: doc.aiStatus || "pending",
    vipVisible: !!doc.vipVisible,
    confidenceTier: doc.confidenceTier || "",
    moderationReason: doc.moderationReason || "",
    locationAudit: doc.locationAudit || null
  };
}

function buildPublicReportView(doc, viewerProfile) {
  const mapped = mapReportDoc(doc);
  const isMember = !!(
    viewerProfile &&
    (viewerProfile.isAdmin || (viewerProfile.membership && viewerProfile.membership.isActive))
  );

  // Explicit public projection. Raw text, identifiers, coordinates and review notes stay private.
  const summary = mapped.publicSummary || "暂无公开摘要";
  return {
    id: mapped.id,
    parkId: mapped.parkId,
    parkName: PARK_NAME_MAP[mapped.parkId] || "",
    severity: mapped.severity,
    phenomenonLevel: mapped.phenomenonLevel,
    uncertain: mapped.uncertain,
    createdAt: mapped.createdAt,
    authorName: "用户上报",
    status: "人工审核通过",
    reviewState: "approved",
    confidenceTier: "manual",
    isPublic: true,
    publicSummary: summary,
    content: summary,
    displayContent: summary,
    images: isMember ? mapped.images : [],
    memberSummary: isMember ? mapped.memberSummary : "",
    memberAdvice: isMember ? mapped.memberAdvice : "",
    memberLocked: !!(mapped.vipVisible || mapped.memberSummary || mapped.memberAdvice) && !isMember,
    visibilityScope: isMember ? "member" : "public"
  };
}

function isApprovedPublicReport(doc) {
  return doc.isPublic === true && doc.reviewState === "approved";
}

function isMissingCollectionError(error) {
  const message = String((error && (error.errMsg || error.message)) || "");
  return message.indexOf("collection") >= 0 && message.indexOf("not exists") >= 0;
}

function normalizeClientRequestId(value) {
  return cleanAiText(value, 100).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
}

async function safeQuery(getter) {
  try {
    return await getter();
  } catch (error) {
    if (isMissingCollectionError(error)) {
      return { data: [] };
    }
    throw error;
  }
}

function buildMissingCollectionError(name) {
  const error = new Error("请先在云开发控制台创建集合：" + name);
  error.code = "MISSING_COLLECTION";
  return error;
}

async function addWithCollectionGuard(collectionName, getter) {
  try {
    return await getter();
  } catch (error) {
    if (isMissingCollectionError(error)) {
      throw buildMissingCollectionError(collectionName);
    }
    throw error;
  }
}

async function queryWithCollectionGuard(collectionName, getter) {
  try {
    return await getter();
  } catch (error) {
    if (isMissingCollectionError(error)) {
      throw buildMissingCollectionError(collectionName);
    }
    throw error;
  }
}

async function updateWithCollectionGuard(collectionName, getter) {
  try {
    return await getter();
  } catch (error) {
    if (isMissingCollectionError(error)) {
      throw buildMissingCollectionError(collectionName);
    }
    throw error;
  }
}

async function checkIsAdmin(openId) {
  const response = await safeQuery(function queryAdmins() {
    return adminUsersCollection.where({ openId }).limit(1).get();
  });
  return !!(response.data && response.data.length);
}

async function findUserByOpenId(openId) {
  const response = await safeQuery(function queryUsers() {
    return usersCollection.where({ openId }).limit(1).get();
  });
  return response.data && response.data.length ? response.data[0] : null;
}

async function ensureUserRecord(openId, now) {
  const existingUser = await findUserByOpenId(openId);
  if (existingUser) {
    return normalizeUserDoc(existingUser, openId, now);
  }

  const doc = createDefaultUserDoc(openId, now);
  const result = await addWithCollectionGuard("users", function addUser() {
    return usersCollection.add({
      data: doc
    });
  });

  doc._id = result._id;
  return normalizeUserDoc(doc, openId, now);
}

async function listUserReportsRaw(openId) {
  const response = await safeQuery(function queryReports() {
    return reportsCollection.where({ reporterOpenId: openId }).orderBy("createdAt", "desc").limit(200).get();
  });
  return response.data || [];
}

async function listPromoReportsRaw(openId) {
  const response = await safeQuery(function queryReports() {
    return reportsCollection
      .where({
        reporterOpenId: openId,
        createdAt: dbCommand.gte(PROMO_CAMPAIGN.startsAt).and(dbCommand.lte(PROMO_CAMPAIGN.endsAt))
      })
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();
  });
  return response.data || [];
}

async function findReportByClientRequestId(openId, clientRequestId) {
  if (!clientRequestId) {
    return null;
  }

  const response = await safeQuery(function queryDuplicateReport() {
    return reportsCollection
      .where({
        reporterOpenId: openId,
        clientRequestId
      })
      .limit(1)
      .get();
  });

  return response.data && response.data.length ? response.data[0] : null;
}

function buildCreateReportResponse(reportId, reportDoc, extras) {
  return Object.assign(
    {
      id: reportId,
      status: reportDoc.status,
      reviewState: reportDoc.reviewState,
      isPublic: !!reportDoc.isPublic,
      reward: null
    },
    extras || {}
  );
}

async function buildViewerProfile(openId, options) {
  const opts = options || {};
  const now = opts.now || Date.now();
  const userDocPromise = opts.userDoc
    ? Promise.resolve(normalizeUserDoc(opts.userDoc, openId, now))
    : ensureUserRecord(openId, now);
  const isAdminPromise =
    typeof opts.isAdmin === "boolean" ? Promise.resolve(opts.isAdmin) : checkIsAdmin(openId);
  const profileBase = await Promise.all([userDocPromise, isAdminPromise]);
  let userDoc = profileBase[0];
  const isAdmin = profileBase[1];
  let promoReportDocs = Array.isArray(opts.promoReportDocs)
    ? opts.promoReportDocs
    : Array.isArray(opts.reportDocs)
      ? opts.reportDocs
      : isPromoRunning(now)
        ? await settleWithTimeout(
            listPromoReportsRaw(openId),
            REQUEST_TIMEOUTS.viewerPromo,
            "buildViewerProfile promo report query",
            []
          )
        : [];

  if (isPromoRunning(now) && !isAdmin && promoReportDocs.length) {
    const rewardResult = await settleWithTimeout(
      maybeGrantPromoMembership(openId, userDoc, promoReportDocs, now),
      REQUEST_TIMEOUTS.viewerPromo,
      "buildViewerProfile promo reward sync",
      null
    );
    if (rewardResult && rewardResult.userDoc) {
      userDoc = rewardResult.userDoc;
    }
  }

  const promoStats = getPromoStatsFromReports(promoReportDocs);
  const membership = buildMembershipView(userDoc, now, isAdmin);

  return {
    openId,
    isAdmin,
    displayName: userDoc.displayName || "微信用户",
    avatarUrl: userDoc.avatarUrl || "",
    hasAccount: true,
    createdAt: userDoc.createdAt || null,
    lastLoginAt: userDoc.lastLoginAt || null,
    membership,
    promo: buildPromoView(userDoc, promoStats, now),
    featureFlags: FEATURE_FLAGS
  };
}

async function loginOrRegister(openId) {
  const now = Date.now();
  let userDoc = null;

  try {
    userDoc = await ensureUserRecord(openId, now);
    if (userDoc && userDoc._id) {
      await usersCollection.doc(userDoc._id).update({
        data: {
          lastLoginAt: now
        }
      });
      userDoc.lastLoginAt = now;
    }
  } catch (error) {
    console.error("loginOrRegister user sync failed");
    if (error && error.code === "MISSING_COLLECTION") {
      throw error;
    }
    userDoc = normalizeUserDoc(createDefaultUserDoc(openId, now), openId, now);
  }

  const promoReportDocs = isPromoRunning(now)
    ? await settleWithTimeout(
        listPromoReportsRaw(openId),
        REQUEST_TIMEOUTS.viewerPromo,
        "loginOrRegister promo report query",
        []
      )
    : [];
  return buildViewerProfile(openId, {
    now,
    userDoc,
    promoReportDocs
  });
}

async function listPublicReports(openId) {
  const now = Date.now();
  const userDocPromise = ensureUserRecord(openId, now).catch(function ignoreUserError() {
    return createDefaultUserDoc(openId, now);
  });
  const isAdminPromise = checkIsAdmin(openId).catch(function ignoreAdminError() {
    return false;
  });
  const reportsPromise = safeQuery(function queryReports() {
    return reportsCollection
      .where({
        isPublic: true,
        reviewState: "approved"
      })
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();
  });

  const results = await Promise.all([userDocPromise, isAdminPromise, reportsPromise]);
  const userDoc = results[0];
  const isAdmin = results[1];
  const response = results[2];
  const viewerProfile = {
    isAdmin,
    membership: buildMembershipView(userDoc, now, isAdmin)
  };

  return response.data
    .filter(isApprovedPublicReport)
    .map(function mapReport(reportDoc) {
      return buildPublicReportView(reportDoc, viewerProfile);
    });
}

async function listMyReports(openId) {
  const response = await safeQuery(function queryReports() {
    return reportsCollection.where({ reporterOpenId: openId }).orderBy("createdAt", "desc").limit(200).get();
  });

  return response.data.map(function mapOwnReport(doc) {
    const ownReport = mapReportDoc(doc);
    delete ownReport.adminNote;
    delete ownReport.moderationReason;
    return Object.assign({}, ownReport, {
      displayContent: doc.content || doc.publicSummary || doc.phenomenonDescription || "",
      memberLocked: false,
      visibilityScope: "owner"
    });
  });
}

async function maybeGrantPromoMembership(openId, currentUserDoc, reportDocs, now) {
  const userDoc = normalizeUserDoc(currentUserDoc, openId, now);
  const rewardRecord = getPromoRewardRecord(userDoc);
  const promoStats = getPromoStatsFromReports(reportDocs);

  if (
    rewardRecord ||
    now < PROMO_CAMPAIGN.startsAt ||
    now > PROMO_CAMPAIGN.endsAt ||
    !promoStats.qualified
  ) {
    return {
      userDoc,
      rewarded: false,
      reward: null
    };
  }

  const membership = normalizeMembership(userDoc.membership);
  const baseExpiresAt = toTimestamp(membership.expiresAt) > now ? toTimestamp(membership.expiresAt) : now;
  const expiresAt = baseExpiresAt + PROMO_CAMPAIGN.rewardDays * DAY_MS;
  const grantedAt = now;
  const nextMembership = {
    level: "member",
    isActive: true,
    expiresAt,
    grantedAt,
    source: "promo:" + PROMO_CAMPAIGN.key
  };
  const reward = {
    grantedAt,
    expiresAt,
    rewardDays: PROMO_CAMPAIGN.rewardDays,
    totalImages: promoStats.totalImages,
    distinctParkCount: promoStats.distinctParkCount,
    maxImagesInSinglePark: promoStats.maxImagesInSinglePark
  };
  const nextPromoBenefits = Object.assign({}, userDoc.promoBenefits || {});
  nextPromoBenefits[PROMO_CAMPAIGN.key] = reward;

  if (userDoc._id) {
    await updateWithCollectionGuard("users", function updateUser() {
      return usersCollection.doc(userDoc._id).update({
        data: {
          membership: nextMembership,
          promoBenefits: nextPromoBenefits,
          lastLoginAt: now
        }
      });
    });
  }

  userDoc.membership = nextMembership;
  userDoc.promoBenefits = nextPromoBenefits;
  userDoc.lastLoginAt = now;

  return {
    userDoc,
    rewarded: true,
    reward: {
      rewardDays: PROMO_CAMPAIGN.rewardDays,
      grantedAt,
      grantedAtText: formatDateLabel(grantedAt),
      expiresAt,
      expiresAtText: formatDateLabel(expiresAt)
    }
  };
}

async function createReport(event, openId) {
  const now = Date.now();
  const userDoc = await ensureUserRecord(openId, now);
  const clientRequestId = normalizeClientRequestId(event.clientRequestId);
  const duplicateReport = await findReportByClientRequestId(openId, clientRequestId);
  if (duplicateReport) {
    return buildCreateReportResponse(duplicateReport._id, duplicateReport, {
      duplicate: true
    });
  }

  const parkName = PARK_NAME_MAP[event.parkId] || "";
  const locationAudit = buildLocationAudit(event.location, event.parkId);
  const doc = {
    clientRequestId,
    parkId: event.parkId,
    parkName,
    severity: event.severity,
    category: event.category || "混合",
    phenomenonLevel: event.phenomenonLevel,
    phenomenonLabel: event.phenomenonLabel || "",
    phenomenonDescription: event.phenomenonDescription || "",
    bodyFeeling: event.bodyFeeling || "",
    sceneFeatures: normalizeSceneFeatures(event.sceneFeatures),
    uncertain: !!event.uncertain,
    content: event.content || "",
    images: normalizeImageList(event.images),
    authorName: "用户上报",
    createdAt: now,
    locationAudit,
    reporterOpenId: openId,
    isPublic: false,
    reviewState: "pending",
    status: "待审核",
    reviewedAt: null,
    reviewerOpenId: "",
    adminNote: "",
    publicSummary: "",
    memberSummary: "",
    memberAdvice: "",
    aiStatus: "pending",
    vipVisible: normalizeImageList(event.images).length > 0,
    confidenceTier: "pending",
    moderationReason: ""
  };

  const aiOutput = buildFallbackAiOutput(doc, null);
  doc.publicSummary = aiOutput.publicSummary || "";
  doc.memberSummary = aiOutput.memberSummary || "";
  doc.memberAdvice = aiOutput.memberAdvice || "";
  doc.aiStatus = aiOutput.aiStatus || "pending";
  doc.vipVisible = !!aiOutput.vipVisible || normalizeImageList(event.images).length > 0;

  const result = await addWithCollectionGuard("reports", function addReport() {
    return reportsCollection.add({
      data: doc
    });
  });

  const response = buildCreateReportResponse(result._id, doc);

  if (!isPromoRunning(now)) {
    return response;
  }

  const promoResult = await settleWithTimeout(
    (async function syncPromoAfterReport() {
      const promoReportDocs = await listPromoReportsRaw(openId);
      const currentReportDoc = Object.assign({ _id: result._id }, doc);
      const promoDocsForStats = promoReportDocs.some(function findCurrentReport(reportDoc) {
        return reportDoc && reportDoc._id === result._id;
      })
        ? promoReportDocs
        : [currentReportDoc].concat(promoReportDocs);
      const rewardResult = await maybeGrantPromoMembership(openId, userDoc, promoDocsForStats, now);
      const viewer = await buildViewerProfile(openId, {
        now,
        userDoc: rewardResult.userDoc,
        promoReportDocs: promoDocsForStats
      });
      return {
        reward: rewardResult.reward,
        viewer
      };
    })(),
    REQUEST_TIMEOUTS.promoSync,
    "createReport promo sync",
    null
  );

  if (promoResult) {
    Object.assign(response, {
      reward: promoResult.reward,
      viewer: promoResult.viewer
    });
  }

  return response;
}

async function bootstrapAdmin(code, openId) {
  if (!CONFIG.adminBootstrapCode) {
    const missingConfigError = new Error("未配置管理员引导码");
    missingConfigError.code = "MISSING_ENV";
    throw missingConfigError;
  }

  if (code !== CONFIG.adminBootstrapCode) {
    const error = new Error("管理员引导码错误");
    error.code = "INVALID_ADMIN_CODE";
    throw error;
  }

  const existing = await safeQuery(function queryAdmin() {
    return adminUsersCollection.where({ openId }).limit(1).get();
  });

  if (!existing.data || !existing.data.length) {
    await addWithCollectionGuard("admin_users", function addAdmin() {
      return adminUsersCollection.add({
        data: {
          openId,
          createdAt: Date.now(),
          source: "bootstrap_code"
        }
      });
    });
  }

  return buildViewerProfile(openId);
}

async function ensureAdmin(openId) {
  const isAdmin = await checkIsAdmin(openId);
  if (!isAdmin) {
    const error = new Error("仅管理员可执行该操作");
    error.code = "FORBIDDEN";
    throw error;
  }
}

async function ensureMember(openId) {
  const now = Date.now();
  const results = await Promise.all([checkIsAdmin(openId), ensureUserRecord(openId, now)]);
  const isAdmin = results[0];
  const userDoc = results[1];
  if (isAdmin) {
    return {
      isAdmin: true,
      userDoc,
      membership: buildMembershipView(null, now, true)
    };
  }

  const membership = buildMembershipView(userDoc, now, false);
  if (!membership.isActive) {
    const error = new Error("仅会员可使用该功能");
    error.code = "FORBIDDEN";
    throw error;
  }

  return {
    isAdmin: false,
    userDoc,
    membership
  };
}

async function listModerationReports(openId, reviewState) {
  await ensureAdmin(openId);

  const normalizedState = reviewState || "pending";
  const response = await safeQuery(function queryReports() {
    return reportsCollection.orderBy("createdAt", "desc").limit(200).get();
  });

  return response.data
    .filter(function filterReport(doc) {
      if (normalizedState === "all") {
        return true;
      }
      if (normalizedState === "needs_review") {
        return ["pending", "ai_media_pending", "ai_text_live"].includes(doc.reviewState);
      }
      return doc.reviewState === normalizedState;
    })
    .map(mapReportDoc);
}

async function writeReviewLog(log) {
  try {
    await reviewLogsCollection.add({
      data: log
    });
  } catch (error) {
    if (!isMissingCollectionError(error)) {
      throw error;
    }
  }
}

async function reviewReport(event, openId) {
  await ensureAdmin(openId);

  const decision = event.decision;
  const now = Date.now();
  const reportId = event.reportId;
  const existingResponse = await reportsCollection.doc(reportId).get();
  const existingDoc = existingResponse.data;

  if (!existingDoc) {
    throw new Error("上报不存在");
  }

  let reviewState = "pending";
  let isPublic = false;
  let status = "待审核";
  let aiPatch = {};
  let confidenceTier = existingDoc.confidenceTier || "";

  if (decision === "approve") {
    reviewState = "approved";
    isPublic = true;
    status = "人工审核通过";
    confidenceTier = "manual";
    if (!existingDoc.publicSummary || !existingDoc.memberSummary || !existingDoc.memberAdvice) {
      const weatherSnapshot = await getWeatherSnapshotSafe();
      aiPatch = await generateAiOutput(existingDoc, weatherSnapshot);
    }
  } else if (decision === "reject") {
    reviewState = "rejected";
    isPublic = false;
    status = "已驳回";
    confidenceTier = "pending";
  } else if (decision === "offline") {
    reviewState = "offline";
    isPublic = false;
    status = "已下架";
    confidenceTier = "pending";
  } else {
    const error = new Error("不支持的审核动作");
    error.code = "INVALID_DECISION";
    throw error;
  }

  await updateWithCollectionGuard("reports", function updateReport() {
    return reportsCollection.doc(reportId).update({
      data: Object.assign(
        {
          reviewState,
          isPublic,
          status,
          confidenceTier,
          adminNote: event.adminNote || "",
          reviewerOpenId: openId,
          reviewedAt: now
        },
        aiPatch
      )
    });
  });

  await writeReviewLog({
    reportId,
    decision,
    adminNote: event.adminNote || "",
    reviewerOpenId: openId,
    createdAt: now
  });

  const updated = await reportsCollection.doc(reportId).get();
  return mapReportDoc(updated.data);
}

function buildAssistantFallback(question, parkId, reportDocs, weatherSnapshot) {
  const parkName = parkId ? PARK_NAME_MAP[parkId] || "该公园" : "合肥公园";
  const latestDoc = Array.isArray(reportDocs) && reportDocs.length ? reportDocs[0] : null;
  const latestSummary = latestDoc
    ? latestDoc.publicSummary || "暂无公开摘要"
    : "";
  const weatherText =
    weatherSnapshot && weatherSnapshot.weather
      ? " 当前天气为" + weatherSnapshot.weather + "，风力" + (weatherSnapshot.windPower || "未知") + "级。"
      : "";

  if (latestDoc) {
    const advice =
      latestDoc.severity >= 3
        ? "建议避开树下、迎风口和连续林带，佩戴口罩。"
        : "建议优先走开阔区域，尽量减少树下久留。";
    return {
      answer: (parkName + "最近公开信息显示：" + latestSummary + "。" + advice + weatherText).slice(0, 220),
      usedReportCount: reportDocs.length,
      parkId: parkId || "",
      parkName
    };
  }

  return {
    answer:
      parkName +
      "当前可用公开上报较少，建议优先参考地图页实时等级，再结合现场风力和树下聚集情况判断是否久留。" +
      weatherText,
    usedReportCount: 0,
    parkId: parkId || "",
    parkName
  };
}

async function askAiAssistant(event, openId) {
  await ensureMember(openId);

  const question = cleanAiText(event.question, 220);
  if (!question) {
    const error = new Error("请输入想咨询的问题");
    error.code = "INVALID_QUESTION";
    throw error;
  }

  const parkId = event.parkId && PARK_NAME_MAP[event.parkId] ? event.parkId : "";
  const reportsPromise = withTimeout(
    queryWithCollectionGuard("reports", function queryReports() {
      if (parkId) {
        return reportsCollection
          .where({
            parkId,
            isPublic: true,
            reviewState: "approved"
          })
          .orderBy("createdAt", "desc")
          .limit(40)
          .get();
      }

      return reportsCollection
        .where({
          isPublic: true,
          reviewState: "approved"
        })
        .orderBy("createdAt", "desc")
        .limit(60)
        .get();
    }),
    REQUEST_TIMEOUTS.assistantReports,
    "askAiAssistant report query"
  );
  const weatherPromise = withTimeout(
    getWeatherSnapshotSafe(),
    REQUEST_TIMEOUTS.weather + 200,
    "askAiAssistant weather query"
  );
  const results = await Promise.allSettled([reportsPromise, weatherPromise]);
  const response = results[0].status === "fulfilled" ? results[0].value : { data: [] };
  const weatherSnapshot = results[1].status === "fulfilled" ? results[1].value : null;

  if (results[0].status === "rejected") {
    console.error("askAiAssistant report query failed");
  }

  const reportDocs = (response.data || []).filter(isApprovedPublicReport);
  const fallback = buildAssistantFallback(question, parkId, reportDocs, weatherSnapshot);

  if (!FEATURE_FLAGS.aiAssistant || !CONFIG.aiApiKey || !CONFIG.aiBaseUrl || !CONFIG.aiModel) {
    return fallback;
  }

  const compactReports = reportDocs.slice(0, 10).map(function mapReport(doc) {
    return {
      parkName: doc.parkName || PARK_NAME_MAP[doc.parkId] || doc.parkId || "",
      severity: doc.severity,
      publicSummary: doc.publicSummary || "",
      memberSummary: doc.memberSummary || "",
      createdAt: formatDateLabel(doc.createdAt),
      confidenceTier: doc.confidenceTier || "",
      status: doc.status || ""
    };
  });

  const payload = {
    model: CONFIG.aiModel,
    temperature: 0.2,
    max_tokens: 320,
    messages: [
      {
        role: "system",
        content:
          "你是合肥公园飞絮会员助手。你只能依据提供的公开上报、会员补充总结和天气信息回答，不得编造不存在的园区、图片内容或确定性结论。回答要简洁、直接、可执行，控制在 120 字内。如果信息不足，要明确说明“当前信息不足”。输出严格 JSON，格式为 {\"answer\":\"\"}。"
      },
      {
        role: "user",
        content: JSON.stringify(
          {
            question,
            parkId,
            parkName: parkId ? PARK_NAME_MAP[parkId] : "",
            weather: weatherSnapshot,
            reports: compactReports
          },
          null,
          2
        )
      }
    ]
  };

  payload.extra_body = {
    enable_thinking: false
  };

  try {
    const aiResponse = await requestJson(CONFIG.aiBaseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + CONFIG.aiApiKey
      },
      body: JSON.stringify(payload),
      timeoutMs: REQUEST_TIMEOUTS.aiAssistant
    });

    const content =
      aiResponse &&
      aiResponse.choices &&
      aiResponse.choices[0] &&
      aiResponse.choices[0].message &&
      aiResponse.choices[0].message.content;

    if (!content) {
      return fallback;
    }

    const parsed = extractJsonObject(content);
    if (!parsed || !parsed.answer) {
      return fallback;
    }

    return {
      answer: cleanAiText(parsed.answer, 220) || fallback.answer,
      usedReportCount: compactReports.length,
      parkId: parkId || "",
      parkName: parkId ? PARK_NAME_MAP[parkId] : ""
    };
  } catch (error) {
    console.error("askAiAssistant failed");
    return fallback;
  }
}

function buildErrorResponse(error) {
  const messages = {
    MISSING_ENV: "尚未配置所需的云函数环境变量",
    MISSING_COLLECTION: "请先在云开发控制台创建集合",
    INVALID_ADMIN_CODE: "管理员引导码错误",
    FORBIDDEN: "当前账号权限不足",
    INVALID_DECISION: "不支持的审核动作",
    INVALID_QUESTION: "请输入想咨询的问题",
    INTERNAL_TIMEOUT: "请求超时，请稍后重试",
    INTERNAL_ERROR: "服务暂时不可用，请稍后重试"
  };
  const code = error && Object.prototype.hasOwnProperty.call(messages, error.code)
    ? error.code : "INTERNAL_ERROR";
  return { ok: false, error: { code, message: messages[code] } };
}

exports.main = async function main(event) {
  const wxContext = cloud.getWXContext();
  const action = event.action;
  const openId = wxContext.OPENID;
  if (!openId) {
    return buildErrorResponse({ code: "FORBIDDEN" });
  }

  try {
    if (action === "listPublicReports") {
      return {
        ok: true,
        data: await listPublicReports(openId)
      };
    }

    if (action === "listMyReports") {
      return {
        ok: true,
        data: await listMyReports(openId)
      };
    }

    if (action === "loginOrRegister") {
      return {
        ok: true,
        data: await loginOrRegister(openId)
      };
    }

    if (action === "createReport") {
      return {
        ok: true,
        data: await createReport(event, openId)
      };
    }

    if (action === "getViewerProfile") {
      return {
        ok: true,
        data: await buildViewerProfile(openId)
      };
    }

    if (action === "bootstrapAdmin") {
      return {
        ok: true,
        data: await bootstrapAdmin(event.code, openId)
      };
    }

    if (action === "listModerationReports") {
      return {
        ok: true,
        data: await listModerationReports(openId, event.reviewState)
      };
    }

    if (action === "reviewReport") {
      return {
        ok: true,
        data: await reviewReport(event, openId)
      };
    }

    if (action === "askAiAssistant") {
      return {
        ok: true,
        data: await askAiAssistant(event, openId)
      };
    }

    if (action === "ping") {
      return {
        ok: true,
        data: {
          featureFlags: FEATURE_FLAGS
        }
      };
    }

    if (action === "getWeatherSnapshot") {
      return {
        ok: true,
        data: await getWeatherSnapshotSafe()
      };
    }

    throw new Error("Unsupported action: " + action);
  } catch (error) {
    return buildErrorResponse(error);
  }
};
