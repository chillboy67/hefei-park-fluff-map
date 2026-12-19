const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Run the cloud function with in-memory fixtures and no network or local credentials.
function fixture() {
  const tables = {
    users: [{ openId: "member", membership: { expiresAt: Date.now() + 60000 } }],
    admin_users: [{ openId: "moderator" }],
    reports: [],
    review_logs: []
  };
  let identity;
  function collection(name, filter = {}) {
    const rows = tables[name];
    return {
      where: (values) => collection(name, values),
      orderBy() { return this; },
      limit() { return this; },
      get: async () => ({
        data: rows.filter(row => Object.keys(filter).every(key => row[key] === filter[key]))
      }),
      add({ data }) {
        const _id = "item-" + rows.length;
        rows.push({ ...data, _id });
        return { _id };
      },
      doc(id) {
        const data = rows.find(row => row._id === id);
        return { get: () => ({ data }), update: patch => Object.assign(data, patch.data) };
      }
    };
  }
  const sdk = {
    init() {},
    database: () => ({ collection }),
    getWXContext: () => ({ OPENID: identity, APPID: "private-app" })
  };
  const sandbox = {
    exports: {}, process: { env: {} }, setTimeout, clearTimeout,
    require(name) {
      if (name === "https") return {};
      assert.equal(name, "wx-server-sdk");
      return sdk;
    }
  };
  const file = require.resolve("../cloudfunctions/reportApi/index.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox);
  async function call(user, action, data = {}) {
    identity = user;
    return JSON.parse(JSON.stringify(await sandbox.exports.main({ ...data, action })));
  }
  return { call, tables };
}

test("带图与纯文字上报均需人工审核，不保存原坐标，重复请求只入库一次", async () => {
  const { call, tables } = fixture();
  for (const images of [[], ["sample-image"]]) {
    const input = {
      parkId: "tianehu", severity: 2, content: "现场观察示例，尚未审核", images,
      clientRequestId: "request-" + images.length,
      location: { latitude: 31.8, longitude: 117.2 }
    };
    const result = await call("owner", "createReport", input);
    assert.equal(result.data.reviewState, "pending");
    assert.equal(result.data.isPublic, false);
    assert.equal((await call("owner", "createReport", input)).data.duplicate, true);
  }
  assert.equal(tables.reports.length, 2);
  for (const row of tables.reports) {
    assert.ok(row.locationAudit);
    assert.doesNotMatch(JSON.stringify(row), /latitude|longitude/);
  }
  assert.deepEqual((await call("member", "listPublicReports")).data, []);
  assert.equal((await call("owner", "listMyReports")).data.length, 2);
  assert.equal((await call("moderator", "listModerationReports", { reviewState: "needs_review" })).data.length, 2);
});

test("公开接口区分访客与会员，管理员备注、原文、身份和定位均不可公开", async () => {
  const { call, tables } = fixture();
  const row = {
    _id: "example", parkId: "tianehu", reporterOpenId: "owner", authorName: "private-author",
    content: "private-body", location: { latitude: 31.8 }, locationAudit: { distanceKm: 1 },
    moderationReason: "private-reason", images: ["reviewed-image"], reviewState: "pending",
    publicSummary: "公开摘要", memberSummary: "会员摘要", memberAdvice: "会员建议"
  };
  tables.reports.push(row);
  const approval = { reportId: row._id, decision: "approve", adminNote: "private-note" };
  assert.equal((await call("member", "reviewReport", approval)).error.code, "FORBIDDEN");
  assert.equal((await call("moderator", "reviewReport", approval)).ok, true);
  for (const user of ["visitor", "member", "moderator"]) {
    const [report] = (await call(user, "listPublicReports")).data;
    assert.equal(report.displayContent, "公开摘要");
    assert.doesNotMatch(JSON.stringify(report), /private-|OpenId|adminNote|moderationReason|location|distanceKm/);
    assert.deepEqual(report.images, user === "visitor" ? [] : ["reviewed-image"]);
    assert.equal(report.memberSummary, user === "visitor" ? "" : "会员摘要");
  }
  assert.doesNotMatch(JSON.stringify(await call("owner", "listMyReports")), /private-note|private-reason/);
  await call("moderator", "reviewReport", { reportId: row._id, decision: "offline" });
  assert.deepEqual((await call("member", "listPublicReports")).data, []);
});

test("历史自动发布、驳回和下架记录不进入列表或问答，摘要缺失时不回传原文", async () => {
  const { call, tables } = fixture();
  for (const reviewState of ["ai_media_pending", "ai_text_live", "pending", "rejected", "offline"]) {
    tables.reports.push({ isPublic: true, reviewState, publicSummary: "private-history" });
  }
  tables.reports.push({ isPublic: false, reviewState: "approved", publicSummary: "private-hidden" });
  tables.reports.push({ isPublic: true, reviewState: "approved", content: "private-body" });
  const list = await call("member", "listPublicReports");
  assert.equal(list.data.length, 1);
  const reply = await call("member", "askAiAssistant", { question: "公园情况如何？" });
  assert.equal(reply.data.usedReportCount, 1);
  assert.doesNotMatch(JSON.stringify([reply, list]), /private-/);
});

test("未配置管理员引导码时不能登记，缺身份时拒绝请求，错误不回显参数", async () => {
  const { call } = fixture();
  assert.equal((await call("visitor", "bootstrapAdmin", { code: "" })).error.code, "MISSING_ENV");
  assert.equal((await call("", "listMyReports")).error.code, "FORBIDDEN");
  assert.equal((await call("visitor", "listModerationReports")).error.code, "FORBIDDEN");
  assert.doesNotMatch(JSON.stringify(await call("visitor", "private-input")), /private-input/);
  assert.doesNotMatch(JSON.stringify(await call("visitor", "ping")), /visitor|private-app/);
});
