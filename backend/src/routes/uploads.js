const express = require("express");

const { requireAuthenticated } = require("../lib/auth-context");
const { createUploadIntents } = require("../services/report-service");

const router = express.Router();

router.post("/presign", requireAuthenticated, function presign(req, res) {
  const files = Array.isArray(req.body.files) ? req.body.files : [];
  res.json({
    data: createUploadIntents(files, req.viewer)
  });
});

module.exports = router;
