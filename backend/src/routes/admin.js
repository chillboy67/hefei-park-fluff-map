const express = require("express");

const { requireAuthenticated, requireRole } = require("../lib/auth-context");
const { listModerationQueue, moderateReport } = require("../services/report-service");

const router = express.Router();

router.use(requireAuthenticated);
router.use(requireRole(["reviewer", "admin"]));

router.get("/moderation/reports", function moderationQueue(req, res) {
  res.json({
    data: listModerationQueue(req.query.reviewStatus || "")
  });
});

router.post("/moderation/reports/:id/decision", function moderationDecision(req, res, next) {
  try {
    const result = moderateReport(req.params.id, req.body, req.viewer);
    if (!result) {
      res.status(404).json({
        error: {
          code: "REPORT_NOT_FOUND",
          message: "Report not found"
        }
      });
      return;
    }

    res.json({
      data: result
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
