const express = require("express");

const { requireAuthenticated } = require("../lib/auth-context");
const { getUserById, listMyReports } = require("../services/report-service");

const router = express.Router();

router.get("/", requireAuthenticated, function getMe(req, res) {
  const user = getUserById(req.viewer.userId);
  res.json({
    data: user
  });
});

router.get("/reports", requireAuthenticated, function myReports(req, res) {
  res.json({
    data: listMyReports(req.viewer)
  });
});

module.exports = router;
