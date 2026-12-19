const express = require("express");

const { getUserById } = require("../services/report-service");

const router = express.Router();

router.post("/wechat/login", function login(req, res) {
  const code = String(req.body.code || "").trim();
  if (!code) {
    res.status(400).json({
      error: {
        code: "INVALID_CODE",
        message: "code is required"
      }
    });
    return;
  }

  let userId = "user-001";
  if (code.indexOf("member") >= 0) {
    userId = "user-002";
  } else if (code.indexOf("reviewer") >= 0) {
    userId = "reviewer-001";
  } else if (code.indexOf("admin") >= 0) {
    userId = "admin-001";
  }

  const user = getUserById(userId);
  res.json({
    data: {
      accessToken: "mock-access-token-" + user.id,
      refreshToken: "mock-refresh-token-" + user.id,
      user: {
        id: user.id,
        nickname: req.body.nickname || user.nickname,
        avatarUrl: req.body.avatarUrl || user.avatarUrl,
        role: user.role,
        subscriptionLevel: user.subscriptionLevel
      }
    }
  });
});

module.exports = router;
