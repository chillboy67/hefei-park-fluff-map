const express = require("express");
const cors = require("cors");
const morgan = require("morgan");

const config = require("./config");
const healthRouter = require("./routes/health");
const authRouter = require("./routes/auth");
const parksRouter = require("./routes/parks");
const uploadsRouter = require("./routes/uploads");
const reportsRouter = require("./routes/reports");
const meRouter = require("./routes/me");
const subscriptionsRouter = require("./routes/subscriptions");
const adminRouter = require("./routes/admin");

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(morgan(":method :status :response-time ms"));

app.use("/api/v1/health", healthRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/parks", parksRouter);
app.use("/api/v1/uploads", uploadsRouter);
app.use("/api/v1/reports", reportsRouter);
app.use("/api/v1/me", meRouter);
app.use("/api/v1/subscriptions", subscriptionsRouter);
app.use("/api/v1/admin", adminRouter);

app.use(function notFound(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found"
    }
  });
});

app.use(function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }

  res.status(error.statusCode || 500).json({
    error: {
      code: error.code || "INTERNAL_ERROR",
      message: "Request failed"
    }
  });
});

if (require.main === module) {
  app.listen(config.port, process.env.HOST || "127.0.0.1", function onListen() {
    console.log("park-backend listening on port " + config.port);
  });
}

module.exports = app;
