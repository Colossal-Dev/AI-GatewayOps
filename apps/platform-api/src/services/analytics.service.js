import Project from "../models/Project.js";
import RequestLog from "../../../gateway/src/models/request-log.model.js";
import ApiError from "../utils/ApiError.js";

const MAX_DATE_RANGE_DAYS = 90;
const DEFAULT_DATE_RANGE_DAYS = 7;

function getDateRange({ from, to } = {}) {
  const endDate = to ? new Date(to) : new Date();

  const startDate = from
    ? new Date(from)
    : new Date(
        endDate.getTime() - DEFAULT_DATE_RANGE_DAYS * 24 * 60 * 60 * 1000,
      );

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new ApiError(400, "INVALID_DATE", "Invalid date supplied");
  }

  if (startDate >= endDate) {
    throw new ApiError(
      400,
      "INVALID_DATE_RANGE",
      "The from date must be earlier than the to date",
    );
  }

  const rangeInDays =
    (endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000);

  if (rangeInDays > MAX_DATE_RANGE_DAYS) {
    throw new ApiError(
      400,
      "DATE_RANGE_TOO_LARGE",
      `Date range cannot exceed ${MAX_DATE_RANGE_DAYS} days`,
    );
  }

  return { startDate, endDate };
}

function buildMatch(projectIds, startDate, endDate) {
  return {
    projectId: { $in: projectIds },
    createdAt: {
      $gte: startDate,
      $lte: endDate,
    },
  };
}

async function getAccessibleProjectIds(user) {
  const filter = user.role === "admin" ? {} : { ownerId: user.id };

  const projects = await Project.find(filter).select("_id").lean();

  return projects.map((project) => project._id);
}

async function getOverview(projectIds, startDate, endDate) {
  const [result] = await RequestLog.aggregate([
    {
      $match: buildMatch(projectIds, startDate, endDate),
    },
    {
      $group: {
        _id: null,
        totalRequests: { $sum: 1 },

        successfulRequests: {
          $sum: {
            $cond: [{ $lt: ["$statusCode", 400] }, 1, 0],
          },
        },

        errorRequests: {
          $sum: {
            $cond: [{ $gte: ["$statusCode", 400] }, 1, 0],
          },
        },

        averageLatencyMs: {
          $avg: "$durationMs",
        },

        cacheHits: {
          $sum: {
            $cond: [{ $eq: ["$cacheStatus", "HIT"] }, 1, 0],
          },
        },
      },
    },
  ]);

  const totalRequests = result?.totalRequests ?? 0;
  const successfulRequests = result?.successfulRequests ?? 0;
  const errorRequests = result?.errorRequests ?? 0;

  return {
    totalRequests,
    successfulRequests,
    errorRequests,

    successRate:
      totalRequests === 0
        ? 0
        : Number(((successfulRequests / totalRequests) * 100).toFixed(2)),

    errorRate:
      totalRequests === 0
        ? 0
        : Number(((errorRequests / totalRequests) * 100).toFixed(2)),

    averageLatencyMs: Number((result?.averageLatencyMs ?? 0).toFixed(2)),

    cacheHits: result?.cacheHits ?? 0,
  };
}

async function getRequestVolume(projectIds, startDate, endDate) {
  return RequestLog.aggregate([
    {
      $match: buildMatch(projectIds, startDate, endDate),
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$createdAt",
            timezone: "UTC",
          },
        },
        totalRequests: { $sum: 1 },
      },
    },
    {
      $sort: { _id: 1 },
    },
    {
      $project: {
        _id: 0,
        date: "$_id",
        totalRequests: 1,
      },
    },
  ]);
}

async function getStatusCodeDistribution(projectIds, startDate, endDate) {
  return RequestLog.aggregate([
    {
      $match: buildMatch(projectIds, startDate, endDate),
    },
    {
      $group: {
        _id: "$statusCode",
        count: { $sum: 1 },
      },
    },
    {
      $sort: { _id: 1 },
    },
    {
      $project: {
        _id: 0,
        statusCode: "$_id",
        count: 1,
      },
    },
  ]);
}

async function getTopRoutes(projectIds, startDate, endDate) {
  return RequestLog.aggregate([
    {
      $match: {
        ...buildMatch(projectIds, startDate, endDate),
        routeId: { $ne: null },
      },
    },
    {
      $group: {
        _id: {
          routeId: "$routeId",
          method: "$method",
        },
        totalRequests: { $sum: 1 },

        averageLatencyMs: {
          $avg: "$durationMs",
        },

        errorRequests: {
          $sum: {
            $cond: [{ $gte: ["$statusCode", 400] }, 1, 0],
          },
        },
      },
    },
    {
      $lookup: {
        from: "routes",
        localField: "_id.routeId",
        foreignField: "_id",
        as: "route",
      },
    },
    {
      $unwind: "$route",
    },
    {
      $project: {
        _id: 0,
        routeId: "$_id.routeId",
        method: "$_id.method",
        path: "$route.path",
        totalRequests: 1,
        errorRequests: 1,

        averageLatencyMs: {
          $round: ["$averageLatencyMs", 2],
        },

        successRate: {
          $round: [
            {
              $multiply: [
                {
                  $divide: [
                    {
                      $subtract: ["$totalRequests", "$errorRequests"],
                    },
                    "$totalRequests",
                  ],
                },
                100,
              ],
            },
            2,
          ],
        },
      },
    },
    {
      $sort: {
        totalRequests: -1,
      },
    },
    {
      $limit: 10,
    },
  ]);
}

async function getRecentRequests(projectIds, startDate, endDate, limit = 20) {
  return RequestLog.find(buildMatch(projectIds, startDate, endDate))
    .select(
      "requestId projectId routeId method path statusCode durationMs cacheStatus createdAt",
    )
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
}

function getRecentLimit(value) {
  if (value === undefined) return 20;

  const limit = Number(value);

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(
      400,
      "INVALID_LIMIT",
      "Limit must be an integer between 1 and 100",
    );
  }

  return limit;
}

async function getGlobalAnalytics(user, query) {
  const { startDate, endDate } = getDateRange(query);

  // Validate the limit before checking whether the user has projects.
  const recentLimit = getRecentLimit(query.limit);

  const projectIds = await getAccessibleProjectIds(user);

  const [overview, requests, statusCodes, recentRequests] =
    projectIds.length === 0
      ? [
          {
            totalRequests: 0,
            successfulRequests: 0,
            errorRequests: 0,
            successRate: 0,
            errorRate: 0,
            averageLatencyMs: 0,
            cacheHits: 0,
          },
          [],
          [],
          [],
        ]
      : await Promise.all([
          getOverview(projectIds, startDate, endDate),
          getRequestVolume(projectIds, startDate, endDate),
          getStatusCodeDistribution(projectIds, startDate, endDate),
          getRecentRequests(projectIds, startDate, endDate, recentLimit),
        ]);

  return {
    dateRange: {
      from: startDate,
      to: endDate,
    },
    overview,
    requests,
    statusCodes,
    recentRequests,
  };
}

async function getProjectOverview(project, query) {
  const { startDate, endDate } = getDateRange(query);

  const overview = await getOverview([project._id], startDate, endDate);

  return {
    projectId: project._id,
    dateRange: {
      from: startDate,
      to: endDate,
    },
    overview,
  };
}
async function getProjectTopRoutes(project, query) {
  const { startDate, endDate } = getDateRange(query);

  const topRoutes = await getTopRoutes([project._id], startDate, endDate);

  return {
    projectId: project._id,
    dateRange: {
      from: startDate,
      to: endDate,
    },
    topRoutes,
  };
}
async function getProjectRecentRequests(project, query) {
  const { startDate, endDate } = getDateRange(query);

  const limit = getRecentLimit(query.limit);

  const recentRequests = await getRecentRequests(
    [project._id],
    startDate,
    endDate,
    limit,
  );

  return {
    projectId: project._id,
    dateRange: {
      from: startDate,
      to: endDate,
    },
    recentRequests,
  };
}
async function getProjectSection(project, query, section) {
  const { startDate, endDate } = getDateRange(query);

  let data;

  switch (section) {
    case "requests":
      data = await getRequestVolume([project._id], startDate, endDate);
      break;

    case "statusCodes":
      data = await getStatusCodeDistribution([project._id], startDate, endDate);
      break;

    default:
      throw new ApiError(
        400,
        "INVALID_ANALYTICS_SECTION",
        "Invalid project analytics section",
      );
  }

  return {
    projectId: project._id,
    dateRange: {
      from: startDate,
      to: endDate,
    },
    [section]: data,
  };
}

async function getGlobalSection(user, query, section) {
  const { startDate, endDate } = getDateRange(query);

  // Validate recent-request limits even when the user has no projects.
  const recentLimit =
    section === "recentRequests" ? getRecentLimit(query.limit) : undefined;

  const projectIds = await getAccessibleProjectIds(user);

  if (projectIds.length === 0) {
    return [];
  }

  switch (section) {
    case "requests":
      return getRequestVolume(projectIds, startDate, endDate);

    case "statusCodes":
      return getStatusCodeDistribution(projectIds, startDate, endDate);

    case "recentRequests":
      return getRecentRequests(projectIds, startDate, endDate, recentLimit);

    default:
      throw new ApiError(
        400,
        "INVALID_ANALYTICS_SECTION",
        "Invalid analytics section",
      );
  }
}

export {
  getGlobalAnalytics,
  getGlobalSection,
  getProjectOverview,
  getProjectSection,
  getProjectTopRoutes,
  getProjectRecentRequests,
};
