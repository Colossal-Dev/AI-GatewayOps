import mongoose from "mongoose";

const errorExplanationSchema = new mongoose.Schema(
  {
    cacheKey: {
      type: String,
      required: true,
      unique: true,
    },

    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },

    provider: {
      type: String,
      required: true,
    },

    model: {
      type: String,
      required: true,
    },

    errorCode: {
      type: String,
      required: true,
    },

    explanation: {
      summary: {
        type: String,
        required: true,
      },
      likelyCause: {
        type: String,
        required: true,
      },
      impact: {
        type: String,
        required: true,
      },
      recommendedChecks: {
        type: [String],
        required: true,
      },
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

// Automatically expire cached explanations after their expiry date.
errorExplanationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ErrorExplanation =
  mongoose.models.ErrorExplanation ||
  mongoose.model("ErrorExplanation", errorExplanationSchema);

export default ErrorExplanation;
