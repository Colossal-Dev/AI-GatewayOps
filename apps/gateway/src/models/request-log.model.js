import mongoose from "mongoose";

const requestLogSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      index: true,
    },

    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },

    apiKeyId: {
      type: String,
      default: null,
    },

    routeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Route",
      default: null,
    },

    method: {
      type: String,
      required: true,
      enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
    },

    path: {
      type: String,
      required: true,
    },

    statusCode: {
      type: Number,
      required: true,
    },
    errorCode: {
      type: String,
      default: null,
    },

    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
    durationMs: {
      type: Number,
      required: true,
      min: 0,
    },

    cacheStatus: {
      type: String,
      enum: ["HIT", "MISS", "BYPASS", "UNKNOWN"],
      default: "UNKNOWN",
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

// Efficient project-specific analytics queries.
requestLogSchema.index({ projectId: 1, createdAt: -1 });

// Efficient status-code and time-based analytics.
requestLogSchema.index({ projectId: 1, statusCode: 1, createdAt: -1 });

// Automatically remove old logs after 30 days.
// MongoDB's TTL cleanup runs periodically, not at an exact second.
requestLogSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 30 * 24 * 60 * 60 },
);

const RequestLog =
  mongoose.models.RequestLog || mongoose.model("RequestLog", requestLogSchema);

export { requestLogSchema };
export default RequestLog;
