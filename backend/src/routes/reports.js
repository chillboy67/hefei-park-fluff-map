const express = require("express");

const { getViewerContext, requireAuthenticated } = require("../lib/auth-context");
const {
  createReport,
  getAssetAccess,
  getFeed
} = require("../services/report-service");

const router = express.Router();

router.get("/feed", function listFeed(req, res) {
  const viewer = getViewerContext(req);
  res.json({
    data: getFeed(viewer)
  });
});

router.post("/", requireAuthenticated, function submitReport(req, res, next) {
  try {
    const result = createReport(req.body, req.viewer);
    res.status(201).json({
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/assets/:assetId/access", function getAsset(req, res) {
  const viewer = getViewerContext(req);
  const access = getAssetAccess(req.params.id, req.params.assetId, viewer);
  if (access === null) {
    res.status(404).json({
      error: {
        code: "ASSET_NOT_FOUND",
        message: "Asset not found"
      }
    });
    return;
  }

  if (access === false) {
    res.status(403).json({
      error: {
        code: "ASSET_FORBIDDEN",
        message: "Asset access denied"
      }
    });
    return;
  }

  res.json({
    data: access
  });
});

module.exports = router;
