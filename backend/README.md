# 本地后端原型

仅用于本机测试。这里使用内存样例、模拟登录和请求头模拟角色权限。请勿接入真实用户数据，也不要向公网开放。小程序默认使用云函数。

这个目录把当前小程序需要的后端主线固定下来，目标不是一次写完整业务，而是先把下面三件事定死：

- 内容怎么存：用户、上报、图片、AI 结果、审核记录、会员状态
- 内容怎么流转：上传 -> 云存储 -> AI 初审 -> 人工复审 -> 分层发布
- 内容怎么鉴权：普通用户、会员、上传者、审核员、管理员分别能看什么

## 技术假设

- 小程序前端：微信原生小程序
- 业务后端：Node.js + Express
- 主数据库：PostgreSQL
- 对象存储：S3 / OSS / COS / R2 任一对象存储
- 队列：Redis + Worker
- AI：异步任务调用大模型或视觉模型

## 模块拆分

1. 认证与用户
- 微信登录
- 用户基础资料
- 角色权限：`user` / `reviewer` / `admin`
- 刷新令牌会话

2. 园区与上报
- 园区基础信息
- 用户文字上报
- 图片元数据
- 可信度分

3. 云存储
- 预签名上传
- 文件 hash / 大小 / 类型校验
- 图片只存对象存储，数据库只存元数据

4. AI 流水线
- 生成普通用户可见的 `public_summary`
- 生成会员可见的 `member_summary` 和 `member_advice`
- 抽取标签、风险点、置信度

5. 审核中心
- AI 初筛
- 人工审核文字、图片、AI 建议
- 发布、驳回、下架

6. 会员与支付
- 会员套餐
- 订单
- 当前会员状态

7. 审计与风控
- 操作日志
- 内容审核日志
- 资源访问日志

## 内容状态

`reports.review_status`

- `pending`: 刚提交，待 AI / 人工处理
- `ai_flagged`: AI 标记为高风险，需要优先人工看
- `approved`: 审核通过
- `rejected`: 审核拒绝
- `offline`: 已发布后被下架

`reports.publish_scope`

- `private`: 仅上传者和审核端可见
- `summary_only`: 公开层，只放 AI 粗略总结
- `member_plus`: 会员层，可看图片和 AI 建议
- `offline`: 对外不可见

`report_assets.visibility_scope`

- `reviewer_only`: 只有审核端可见
- `member_only`: 会员可看
- `hidden`: 不展示

## 可见性矩阵

| 角色 | 可见文字 | 可见图片 | 可见 AI 建议 |
| --- | --- | --- | --- |
| 普通用户 | `public_summary` | 否 | 否 |
| 会员用户 | `public_summary` + `member_summary` | 审核通过的会员图 | 是 |
| 上传者 | 自己的原始内容、审核状态 | 自己上传的图 | 自己内容对应 AI 结果 |
| 审核员/管理员 | 全部原始内容 | 全部 | 全部 |

## 推荐发布流

```mermaid
flowchart LR
  A["用户提交文字/图片"] --> B["后端创建 report"]
  B --> C["对象存储保存图片"]
  B --> D["AI 提取与总结"]
  D --> E["生成 public_summary / member_advice"]
  B --> F["人工审核"]
  E --> F
  F --> G["summary_only 发布给普通用户"]
  F --> H["member_plus 发布给会员用户"]
  F --> I["rejected / offline"]
```

## 当前目录

- `sql/schema.sql`: PostgreSQL 表结构
- `docs/api-contract.md`: 小程序对接接口清单
- `src/`: Express 骨架，先用内存数据模拟流程

## 本地启动

1. 进入 `backend`
2. 安装依赖：`npm install`
3. 启动：`npm run dev`

默认端口 `3100`

## 本地零云成本方案

在用户很少、还没上线时，可以先全部本地化：

- 业务后端：本机 Node 服务
- PostgreSQL：本地 Docker 容器
- Redis：本地 Docker 容器
- 图片存储：本地 MinIO，对象存储接口和 S3 类似，后面再切腾讯云 COS

仓库根目录已经提供 [docker-compose.local.yml](../docker-compose.local.yml)。

启动前提：

- 已安装 Docker Desktop
- Docker Desktop 已启动

在仓库根目录创建不会提交的 `.env`，填写下面四项。每个密码和密钥都使用独立的随机值。数据库密码会写入连接地址，建议使用 32 字节的随机十六进制文本。

```dotenv
POSTGRES_PASSWORD=
JWT_SECRET=
MINIO_ROOT_USER=
MINIO_ROOT_PASSWORD=
```

填好后在仓库根目录执行以下命令。

```bash
docker compose -f docker-compose.local.yml up -d
```

启动后：

- 后端 API: `http://localhost:3100`
- PostgreSQL: `localhost:5432`
- Redis: `localhost:6379`
- MinIO API: `http://localhost:9000`
- MinIO Console: `http://localhost:9001`

MinIO 的登录信息取自本地 `.env`。

停止命令：

```bash
docker compose -f docker-compose.local.yml down
```

如果要连数据卷一起清掉：

```bash
docker compose -f docker-compose.local.yml down -v
```

## 骨架阶段说明

现在 `src/` 里的接口先做两件事：

- 固化请求/响应形状，前端可以据此改造
- 把“普通用户 / 会员 / 审核员”的内容视图区别编码出来

真实落地时要把下面三块换掉：

- 内存数据 -> PostgreSQL
- 假签名链接 -> 真实对象存储预签名
- Header 模拟权限 -> JWT / Session + 网关鉴权
