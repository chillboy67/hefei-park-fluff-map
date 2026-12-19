function getViewerContext(req) {
  const userId = req.header("x-user-id") || null;
  const role = req.header("x-user-role") || "anonymous";
  const subscriptionLevel = req.header("x-subscription-level") || "free";

  return {
    userId,
    role,
    subscriptionLevel,
    isAuthenticated: !!userId
  };
}

function requireAuthenticated(req, res, next) {
  const viewer = getViewerContext(req);
  if (!viewer.isAuthenticated) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required"
      }
    });
    return;
  }

  req.viewer = viewer;
  next();
}

function requireRole(roles) {
  return function enforceRole(req, res, next) {
    const viewer = req.viewer || getViewerContext(req);
    if (roles.indexOf(viewer.role) === -1) {
      res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Permission denied"
        }
      });
      return;
    }

    req.viewer = viewer;
    next();
  };
}

module.exports = {
  getViewerContext,
  requireAuthenticated,
  requireRole
};
