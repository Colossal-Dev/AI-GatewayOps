import {
  getGlobalAnalytics,
  getGlobalSection,
  getProjectOverview,
  getProjectSection,
  getProjectTopRoutes,
  getProjectRecentRequests,
} from "../services/analytics.service.js";

async function getOverview(req, res, next) {
  try {
    const data = await getGlobalAnalytics(req.user, req.query);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}

async function getRequests(req, res, next) {
  try {
    const data = await getGlobalSection(req.user, req.query, "requests");

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}

async function getStatusCodes(req, res, next) {
  try {
    const data = await getGlobalSection(req.user, req.query, "statusCodes");

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}

async function getRecentRequests(req, res, next) {
  try {
    const data = await getGlobalSection(req.user, req.query, "recentRequests");

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}

async function getProjectAnalytics(req, res, next) {
  try {
    const data = await getProjectOverview(req.project, req.query);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}
export async function getProjectRequests(req, res, next) {
  try {
    const data = await getProjectSection(req.project, req.query, "requests");

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getProjectStatusCodes(req, res, next) {
  try {
    const data = await getProjectSection(req.project, req.query, "statusCodes");

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}
export async function getProjectTopRoutesHandler(req, res, next) {
  try {
    const data = await getProjectTopRoutes(req.project, req.query);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}
export async function getProjectRecentRequestsHandler(req, res, next) {
  try {
    const data = await getProjectRecentRequests(req.project, req.query);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return next(error);
  }
}
export {
  getOverview,
  getRequests,
  getStatusCodes,
  getRecentRequests,
  getProjectAnalytics,
};
