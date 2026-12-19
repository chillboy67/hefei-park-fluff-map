const { randomUUID } = require("node:crypto");

const config = require("../config");
const { db } = require("../data/mock-store");

function nowIso() {
  return new Date().toISOString();
}

function isModerator(viewer) {
  return viewer && (viewer.role === "reviewer" || viewer.role === "admin");
}

function isOwner(report, viewer) {
  return !!viewer && !!viewer.userId && report.reporterUserId === viewer.userId;
}

function isMember(viewer) {
  return !!viewer && viewer.subscriptionLevel === "member";
}

function isPublished(report) {
  return report.reviewStatus === "approved" &&
    (report.publishScope === "summary_only" || report.publishScope === "member_plus");
}

function getUserById(userId) {
  return db.users.find(function findUser(user) {
    return user.id === userId;
  }) || null;
}

function getParkById(parkId) {
  return db.parks.find(function findPark(park) {
    return park.id === parkId;
  }) || null;
}

function buildSignedAssetUrl(reportId, assetId) {
  return config.appBaseUrl +
    "/api/v1/reports/" +
    reportId +
    "/assets/" +
    assetId +
    "/access";
}

function ensureAiOutput(report) {
  if (report.aiOutput) {
    return report.aiOutput;
  }

  report.aiOutput = {
    status: report.aiStatus || "pending",
    publicSummary: null,
    memberSummary: null,
    memberAdvice: null,
    extractedTags: [],
    extractedRisks: [],
    confidenceScore: null,
    modelName: null,
    modelVersion: null
  };
  return report.aiOutput;
}

function serializeAsset(report, asset, mode) {
  if (mode === "moderator" || mode === "owner") {
    return {
      id: asset.id,
      objectKey: asset.objectKey,
      mimeType: asset.mimeType,
      size: asset.size,
      sha256: asset.sha256,
      reviewStatus: asset.reviewStatus,
      visibilityScope: asset.visibilityScope,
      previewUrl: buildSignedAssetUrl(report.id, asset.id)
    };
  }

  return {
    id: asset.id,
    previewUrl: buildSignedAssetUrl(report.id, asset.id)
  };
}

function presentReport(report, viewer) {
  const park = getParkById(report.parkId);
  const aiOutput = ensureAiOutput(report);
  const base = {
    id: report.id,
    parkId: report.parkId,
    parkName: park ? park.name : "未知园区",
    district: park ? park.district : "",
    confidenceScore: report.confidenceScore,
    createdAt: report.createdAt,
    reviewStatus: report.reviewStatus,
    publishScope: report.publishScope
  };

  if (isModerator(viewer)) {
    return Object.assign({}, base, {
      reporterUserId: report.reporterUserId,
      originalText: report.originalText,
      phenomenonLevel: report.phenomenonLevel,
      bodyFeeling: report.bodyFeeling,
      sceneFeatures: report.sceneFeatures,
      uncertain: report.uncertain,
      location: report.location,
      assets: report.assets.map(function mapAsset(asset) {
        return serializeAsset(report, asset, "moderator");
      }),
      aiOutput,
      rejectedReason: report.rejectedReason
    });
  }

  if (isOwner(report, viewer)) {
    return Object.assign({}, base, {
      originalText: report.originalText,
      phenomenonLevel: report.phenomenonLevel,
      bodyFeeling: report.bodyFeeling,
      sceneFeatures: report.sceneFeatures,
      uncertain: report.uncertain,
      location: report.location,
      assets: report.assets.map(function mapAsset(asset) {
        return serializeAsset(report, asset, "owner");
      }),
      aiOutput,
      rejectedReason: report.rejectedReason
    });
  }

  if (!isPublished(report)) {
    return null;
  }

  const publicView = Object.assign({}, base, {
    publicSummary: aiOutput.publicSummary,
    memberLocked: report.publishScope === "member_plus"
  });

  if (report.publishScope === "member_plus" && isMember(viewer)) {
    return Object.assign({}, publicView, {
      memberSummary: aiOutput.memberSummary,
      memberAdvice: aiOutput.memberAdvice,
      assets: report.assets
        .filter(function filterAsset(asset) {
          return asset.reviewStatus === "approved" && asset.visibilityScope === "member_only";
        })
        .map(function mapAsset(asset) {
          return serializeAsset(report, asset, "member");
        })
    });
  }

  return publicView;
}

function getParkSummaries(viewer) {
  return db.parks.map(function mapPark(park) {
    const visibleReports = db.reports.filter(function filterReport(report) {
      return report.parkId === park.id && !!presentReport(report, viewer);
    });
    const latestReport = visibleReports
      .slice()
      .sort(function sortByDate(a, b) {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })[0] || null;

    return {
      id: park.id,
      name: park.name,
      district: park.district,
      latitude: park.latitude,
      longitude: park.longitude,
      baseSeverity: park.baseSeverity,
      visibleReportCount: visibleReports.length,
      latestPublicSummary: latestReport ? ensureAiOutput(latestReport).publicSummary : null,
      latestUpdatedAt: latestReport ? latestReport.updatedAt : null
    };
  });
}

function getParkDetail(parkId, viewer) {
  const park = getParkById(parkId);
  if (!park) {
    return null;
  }

  const reports = db.reports
    .filter(function filterReport(report) {
      return report.parkId === parkId;
    })
    .map(function mapReport(report) {
      return presentReport(report, viewer);
    })
    .filter(Boolean)
    .sort(function sortByDate(a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return {
    id: park.id,
    name: park.name,
    district: park.district,
    latitude: park.latitude,
    longitude: park.longitude,
    baseSeverity: park.baseSeverity,
    reports
  };
}

function getFeed(viewer) {
  return db.reports
    .map(function mapReport(report) {
      return presentReport(report, viewer);
    })
    .filter(Boolean)
    .sort(function sortByDate(a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

function listMyReports(viewer) {
  return db.reports
    .filter(function filterReport(report) {
      return report.reporterUserId === viewer.userId;
    })
    .map(function mapReport(report) {
      return presentReport(report, viewer);
    })
    .filter(Boolean)
    .sort(function sortByDate(a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

function createUploadIntents(files, viewer) {
  const expiresAt = new Date(Date.now() + config.uploadUrlTtlSeconds * 1000).toISOString();
  const uploads = (files || []).map(function mapFile(file) {
    const uploadId = randomUUID();
    const cleanName = String(file.fileName || "upload.jpg").replace(/\s+/g, "-");
    const objectKey = "reports/" + new Date().toISOString().slice(0, 10).replace(/-/g, "/") + "/" + uploadId + "-" + cleanName;
    const session = {
      uploadId,
      userId: viewer.userId,
      objectKey,
      mimeType: file.mimeType || "application/octet-stream",
      size: file.size || 0,
      sha256: file.sha256 || null,
      expiresAt,
      createdAt: nowIso()
    };
    db.uploadSessions.push(session);
    return {
      uploadId,
      objectKey,
      uploadUrl: config.storageBaseUrl + "/upload/" + objectKey,
      expiresAt
    };
  });

  return {
    uploads
  };
}

function createReport(payload, viewer) {
  const park = getParkById(payload.parkId);
  if (!park) {
    const error = new Error("Park not found");
    error.statusCode = 404;
    throw error;
  }

  const createdAt = nowIso();
  const report = {
    id: randomUUID(),
    reporterUserId: viewer.userId,
    parkId: payload.parkId,
    originalText: payload.originalText || "",
    phenomenonLevel: Number(payload.phenomenonLevel) || 2,
    bodyFeeling: payload.bodyFeeling || "",
    sceneFeatures: Array.isArray(payload.sceneFeatures) ? payload.sceneFeatures : [],
    uncertain: !!payload.uncertain,
    location: payload.location || null,
    sourceType: "user_upload",
    confidenceScore: Array.isArray(payload.assets) && payload.assets.length ? 65 : 52,
    reviewStatus: "pending",
    publishScope: "private",
    aiStatus: "pending",
    rejectedReason: null,
    approvedAt: null,
    offlineAt: null,
    createdAt,
    updatedAt: createdAt,
    assets: (payload.assets || []).map(function mapAsset(asset) {
      return {
        id: randomUUID(),
        objectKey: asset.objectKey,
        mimeType: asset.mimeType || "image/jpeg",
        size: asset.size || 0,
        sha256: asset.sha256 || null,
        reviewStatus: "pending",
        visibilityScope: "reviewer_only"
      };
    }),
    aiOutput: {
      status: "pending",
      publicSummary: null,
      memberSummary: null,
      memberAdvice: null,
      extractedTags: [],
      extractedRisks: [],
      confidenceScore: null,
      modelName: null,
      modelVersion: null
    }
  };

  db.reports.unshift(report);
  db.moderationLogs.push({
    id: randomUUID(),
    reportId: report.id,
    actorUserId: viewer.userId,
    actorType: "system",
    action: "report_created",
    reason: null,
    detail: {
      parkId: report.parkId,
      assetCount: report.assets.length
    },
    createdAt
  });

  return {
    id: report.id,
    reviewStatus: report.reviewStatus,
    publishScope: report.publishScope,
    aiStatus: report.aiStatus
  };
}

function getAssetAccess(reportId, assetId, viewer) {
  const report = db.reports.find(function findReport(item) {
    return item.id === reportId;
  });
  if (!report) {
    return null;
  }

  const asset = report.assets.find(function findAsset(item) {
    return item.id === assetId;
  });
  if (!asset) {
    return null;
  }

  const canView =
    isModerator(viewer) ||
    isOwner(report, viewer) ||
    (isPublished(report) && isMember(viewer) && asset.reviewStatus === "approved" && asset.visibilityScope === "member_only");

  if (!canView) {
    return false;
  }

  return {
    assetId: asset.id,
    assetUrl: config.storageBaseUrl + "/" + asset.objectKey + "?token=demo",
    expiresAt: new Date(Date.now() + config.assetUrlTtlSeconds * 1000).toISOString()
  };
}

function listModerationQueue(reviewStatus) {
  return db.reports
    .filter(function filterReport(report) {
      return reviewStatus ? report.reviewStatus === reviewStatus : report.reviewStatus !== "approved";
    })
    .map(function mapReport(report) {
      return presentReport(report, {
        userId: "reviewer-001",
        role: "reviewer",
        subscriptionLevel: "member"
      });
    })
    .filter(Boolean)
    .sort(function sortByDate(a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

function moderateReport(reportId, body, reviewer) {
  const report = db.reports.find(function findReport(item) {
    return item.id === reportId;
  });
  if (!report) {
    return null;
  }

  const aiOutput = ensureAiOutput(report);
  const decision = body.decision;
  const changedAt = nowIso();

  if (decision === "approve") {
    report.reviewStatus = "approved";
    report.publishScope = body.publishScope || (report.assets.length ? "member_plus" : "summary_only");
    report.approvedAt = changedAt;
    report.offlineAt = null;
    report.rejectedReason = null;
    report.aiStatus = "completed";
    report.updatedAt = changedAt;

    report.assets = report.assets.map(function mapAsset(asset) {
      return Object.assign({}, asset, {
        reviewStatus: "approved",
        visibilityScope: body.assetVisibilityScope || (report.publishScope === "member_plus" ? "member_only" : "hidden")
      });
    });

    aiOutput.status = "completed";
    aiOutput.publicSummary = aiOutput.publicSummary || "审核通过后对外发布的公开摘要。";
    aiOutput.memberSummary = report.publishScope === "member_plus"
      ? aiOutput.memberSummary || "审核通过后对会员展示的图文补充说明。"
      : null;
    aiOutput.memberAdvice = report.publishScope === "member_plus"
      ? aiOutput.memberAdvice || "审核通过后对会员展示的建议内容。"
      : null;
    aiOutput.modelName = aiOutput.modelName || "gpt-5.4-mini";
    aiOutput.modelVersion = aiOutput.modelVersion || "2026-04";
  } else if (decision === "reject") {
    report.reviewStatus = "rejected";
    report.publishScope = "private";
    report.rejectedReason = body.reason || "内容未通过审核";
    report.updatedAt = changedAt;
  } else if (decision === "offline") {
    report.reviewStatus = "offline";
    report.publishScope = "offline";
    report.offlineAt = changedAt;
    report.updatedAt = changedAt;
  } else {
    const error = new Error("Unsupported decision");
    error.statusCode = 400;
    throw error;
  }

  db.moderationLogs.push({
    id: randomUUID(),
    reportId: report.id,
    actorUserId: reviewer.userId,
    actorType: reviewer.role === "admin" ? "admin" : "reviewer",
    action: "moderation_" + decision,
    reason: body.reason || null,
    detail: {
      publishScope: report.publishScope,
      assetVisibilityScope: body.assetVisibilityScope || null
    },
    createdAt: changedAt
  });

  return presentReport(report, reviewer);
}

function getPlans() {
  return db.plans.slice();
}

function createOrder(planId, viewer) {
  const plan = db.plans.find(function findPlan(item) {
    return item.id === planId;
  });
  if (!plan) {
    const error = new Error("Plan not found");
    error.statusCode = 404;
    throw error;
  }

  const order = {
    id: randomUUID(),
    userId: viewer.userId,
    planId: plan.id,
    amountCents: plan.priceCents,
    currency: "CNY",
    status: "pending",
    createdAt: nowIso()
  };

  db.orders.push(order);
  return order;
}

module.exports = {
  createOrder,
  createReport,
  createUploadIntents,
  getAssetAccess,
  getFeed,
  getParkDetail,
  getParkSummaries,
  getPlans,
  getUserById,
  listModerationQueue,
  listMyReports,
  moderateReport
};
