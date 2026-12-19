function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

const db = {
  users: [
    {
      id: "user-001",
      nickname: "普通用户",
      avatarUrl: "",
      role: "user",
      subscriptionLevel: "free",
      trustScore: 58
    },
    {
      id: "user-002",
      nickname: "会员用户",
      avatarUrl: "",
      role: "user",
      subscriptionLevel: "member",
      trustScore: 76
    },
    {
      id: "reviewer-001",
      nickname: "审核员",
      avatarUrl: "",
      role: "reviewer",
      subscriptionLevel: "member",
      trustScore: 100
    },
    {
      id: "admin-001",
      nickname: "管理员",
      avatarUrl: "",
      role: "admin",
      subscriptionLevel: "member",
      trustScore: 100
    }
  ],
  plans: [
    {
      id: "plan-monthly-member",
      code: "member_monthly",
      name: "月度会员",
      level: "member",
      priceCents: 1990,
      durationDays: 30
    },
    {
      id: "plan-quarterly-member",
      code: "member_quarterly",
      name: "季度会员",
      level: "member",
      priceCents: 4990,
      durationDays: 90
    }
  ],
  parks: [
    {
      id: "park-001",
      name: "天鹅湖公园",
      district: "蜀山区",
      latitude: 31.81795,
      longitude: 117.22163,
      baseSeverity: 2.3
    },
    {
      id: "park-002",
      name: "逍遥津公园",
      district: "庐阳区",
      latitude: 31.87254,
      longitude: 117.29581,
      baseSeverity: 2.8
    }
  ],
  reports: [
    {
      id: "report-approved-001",
      reporterUserId: "user-002",
      parkId: "park-001",
      originalText: "今晚风大，主步道两侧飞絮明显，树下堆积更集中。",
      phenomenonLevel: 3,
      bodyFeeling: "刺痒",
      sceneFeatures: ["风大", "树下明显"],
      uncertain: false,
      location: {
        latitude: 31.81811,
        longitude: 117.22178
      },
      sourceType: "user_upload",
      confidenceScore: 82,
      reviewStatus: "approved",
      publishScope: "member_plus",
      aiStatus: "completed",
      rejectedReason: null,
      approvedAt: hoursAgo(1),
      offlineAt: null,
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(1),
      assets: [
        {
          id: "asset-approved-001",
          objectKey: "reports/2026/04/08/report-approved-001-1.jpg",
          mimeType: "image/jpeg",
          size: 2489001,
          sha256: "demo-sha-1",
          reviewStatus: "approved",
          visibilityScope: "member_only"
        }
      ],
      aiOutput: {
        status: "completed",
        publicSummary: "近几小时该园区飞絮较明显，迎风步道和树下区域更集中。",
        memberSummary: "现场图片显示主步道与树下絮团可见，视觉证据与文字描述基本一致。",
        memberAdvice: "建议优先选择开阔区通行，佩戴口罩和眼镜，儿童尽量避开树下停留。",
        extractedTags: ["飞絮", "风大", "树下集中"],
        extractedRisks: ["呼吸道刺激", "眼部不适"],
        confidenceScore: 0.82,
        modelName: "gpt-5.4-mini",
        modelVersion: "2026-04"
      }
    },
    {
      id: "report-approved-002",
      reporterUserId: "user-001",
      parkId: "park-002",
      originalText: "北门附近飞絮比昨天少，但靠近水边仍有成团飘散。",
      phenomenonLevel: 2,
      bodyFeeling: "轻微",
      sceneFeatures: ["水边明显"],
      uncertain: false,
      location: {
        latitude: 31.87288,
        longitude: 117.29601
      },
      sourceType: "user_upload",
      confidenceScore: 71,
      reviewStatus: "approved",
      publishScope: "summary_only",
      aiStatus: "completed",
      rejectedReason: null,
      approvedAt: hoursAgo(5),
      offlineAt: null,
      createdAt: hoursAgo(6),
      updatedAt: hoursAgo(5),
      assets: [],
      aiOutput: {
        status: "completed",
        publicSummary: "该园区整体飞絮强度中等，水边区域仍需留意。",
        memberSummary: null,
        memberAdvice: null,
        extractedTags: ["水边", "中等强度"],
        extractedRisks: ["局部聚集"],
        confidenceScore: 0.71,
        modelName: "gpt-5.4-mini",
        modelVersion: "2026-04"
      }
    },
    {
      id: "report-pending-001",
      reporterUserId: "user-001",
      parkId: "park-001",
      originalText: "刚拍的，湖边迎风口飞絮突然多起来。",
      phenomenonLevel: 3,
      bodyFeeling: "咳嗽",
      sceneFeatures: ["风大", "湖边"],
      uncertain: false,
      location: {
        latitude: 31.81742,
        longitude: 117.22095
      },
      sourceType: "user_upload",
      confidenceScore: 63,
      reviewStatus: "pending",
      publishScope: "private",
      aiStatus: "processing",
      rejectedReason: null,
      approvedAt: null,
      offlineAt: null,
      createdAt: hoursAgo(0.5),
      updatedAt: hoursAgo(0.5),
      assets: [
        {
          id: "asset-pending-001",
          objectKey: "reports/2026/04/08/report-pending-001-1.jpg",
          mimeType: "image/jpeg",
          size: 1874231,
          sha256: "demo-sha-2",
          reviewStatus: "pending",
          visibilityScope: "reviewer_only"
        }
      ],
      aiOutput: {
        status: "processing",
        publicSummary: null,
        memberSummary: null,
        memberAdvice: null,
        extractedTags: [],
        extractedRisks: [],
        confidenceScore: null,
        modelName: null,
        modelVersion: null
      }
    }
  ],
  moderationLogs: [],
  uploadSessions: [],
  orders: []
};

module.exports = {
  db
};
