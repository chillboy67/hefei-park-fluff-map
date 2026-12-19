const express = require("express");

const { getViewerContext } = require("../lib/auth-context");
const { getParkDetail, getParkSummaries } = require("../services/report-service");

const router = express.Router();

router.get("/", function listParks(req, res) {
  const viewer = getViewerContext(req);
  res.json({
    data: getParkSummaries(viewer)
  });
});

router.get("/:id", function getPark(req, res) {
  const viewer = getViewerContext(req);
  const park = getParkDetail(req.params.id, viewer);
  if (!park) {
    res.status(404).json({
      error: {
        code: "PARK_NOT_FOUND",
        message: "Park not found"
      }
    });
    return;
  }

  res.json({
    data: park
  });
});

module.exports = router;
