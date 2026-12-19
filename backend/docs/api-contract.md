# API 合同

Base URL: `/api/v1`

## 认证

### `POST /auth/wechat/login`

用途：
- 小程序通过 `code` 换取服务端会话
- 首次登录时创建用户

请求体：

```json
{
  "code": "wx-login-code",
  "nickname": "用户昵称",
  "avatarUrl": "https://..."
}
```

响应重点：

```json
{
  "data": {
    "accessToken": "jwt-access-token",
    "refreshToken": "refresh-token",
    "user": {
      "id": "user-id",
      "role": "user",
      "subscriptionLevel": "free"
    }
  }
}
```

## 园区

### `GET /parks`

返回园区基础信息，用于首页地图和上报页选择器。

### `GET /parks/:id`

返回单个园区详情和统计摘要。

## 上传

### `POST /uploads/presign`

用途：
- 为图片申请对象存储预签名
- 前端直传对象存储

请求体：

```json
{
  "files": [
    {
      "fileName": "scene-1.jpg",
      "mimeType": "image/jpeg",
      "size": 2456789,
      "sha256": "..."
    }
  ]
}
```

响应重点：

```json
{
  "data": {
    "uploads": [
      {
        "uploadId": "upload-1",
        "objectKey": "reports/2026/04/08/scene-1.jpg",
        "uploadUrl": "https://storage.example.com/...",
        "expiresAt": "2026-04-08T12:30:00.000Z"
      }
    ]
  }
}
```

## 上报

### `POST /reports`

用途：
- 提交用户上报
- 只保存文字和对象存储 key，不保存本地文件

请求体：

```json
{
  "parkId": "park-001",
  "originalText": "今天傍晚风大，靠近湖边飞絮很多。",
  "phenomenonLevel": 3,
  "bodyFeeling": "刺痒",
  "sceneFeatures": ["风大", "树下明显"],
  "uncertain": false,
  "location": {
    "latitude": 31.812,
    "longitude": 117.227
  },
  "assets": [
    {
      "objectKey": "reports/2026/04/08/scene-1.jpg",
      "mimeType": "image/jpeg",
      "size": 2456789,
      "sha256": "..."
    }
  ]
}
```

响应重点：

```json
{
  "data": {
    "id": "report-id",
    "reviewStatus": "pending",
    "publishScope": "private",
    "aiStatus": "pending"
  }
}
```

### `GET /reports/feed`

用途：
- 首页流式卡片
- 按调用者身份自动裁剪字段

普通用户返回：

```json
{
  "id": "report-id",
  "parkId": "park-001",
  "publicSummary": "该园区近几小时存在较明显飞絮，靠近迎风通道更集中。",
  "confidenceScore": 82,
  "memberLocked": true
}
```

会员用户额外返回：

```json
{
  "memberSummary": "现场图像显示主步道两侧絮团较多。",
  "memberAdvice": "建议绕开湖边迎风步道，佩戴口罩和眼镜。",
  "assets": [
    {
      "id": "asset-id",
      "previewUrl": "/api/v1/reports/report-id/assets/asset-id/access"
    }
  ]
}
```

### `GET /reports/:id`

用途：
- 单条上报详情
- 依角色返回不同视图

### `GET /me/reports`

用途：
- 上传者查看自己的历史上报、审核状态、驳回原因

## 会员

### `GET /subscriptions/plans`

返回会员套餐。

### `POST /subscriptions/orders`

创建会员订单。

## 审核端

### `GET /admin/moderation/reports`

返回待审核队列。

支持筛选：

- `reviewStatus=pending`
- `reviewStatus=ai_flagged`

### `POST /admin/moderation/reports/:id/decision`

用途：
- 审核文字、图片、AI 结果
- 决定对外发布范围

请求体：

```json
{
  "decision": "approve",
  "publishScope": "member_plus",
  "assetVisibilityScope": "member_only",
  "reason": "图片与文字基本一致，无明显隐私问题。"
}
```

可选值：

- `decision`: `approve` / `reject` / `offline`
- `publishScope`: `summary_only` / `member_plus` / `offline`

## 权限约定

骨架阶段先用请求头模拟：

- `x-user-id`
- `x-user-role`
- `x-subscription-level`

真实落地时替换成：

- `Authorization: Bearer <jwt>`
- 服务端根据会话恢复 `userId`、`role`、`subscriptionLevel`

## 前端改造建议

当前小程序前端本地存储逻辑可以按下面替换：

1. `chooseImage` 后先调 `/uploads/presign`
2. 文件直传对象存储
3. 拿 `objectKey` 调 `/reports`
4. 首页和详情改读 `/reports/feed` 与 `/reports/:id`
5. “我的上报”改读 `/me/reports`
