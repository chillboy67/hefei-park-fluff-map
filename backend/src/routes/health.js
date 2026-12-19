const express = require("express");

const router = express.Router();

router.get("/", function health(req, res) {
  res.json({
    data: {
      status: "ok",
      service: "park-backend",
      timestamp: new Date().toISOString()
    }
  });
});

module.exports = router;
