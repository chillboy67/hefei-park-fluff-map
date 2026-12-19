const express = require("express");

const { requireAuthenticated } = require("../lib/auth-context");
const { createOrder, getPlans } = require("../services/report-service");

const router = express.Router();

router.get("/plans", function listPlans(req, res) {
  res.json({
    data: getPlans()
  });
});

router.post("/orders", requireAuthenticated, function createSubscriptionOrder(req, res, next) {
  try {
    const order = createOrder(req.body.planId, req.viewer);
    res.status(201).json({
      data: order
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
