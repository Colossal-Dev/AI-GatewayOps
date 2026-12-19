import mongoose from "mongoose";

const apiDocumentationSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      unique: true,
      index: true,
    },

    provider: {
      type: String,
      enum: ["gemini", "groq", "openai"],
      required: true,
    },

    model: {
      type: String,
      required: true,
    },

    openapiVersion: {
      type: String,
      default: "3.1.0",
      enum: ["3.1.0"],
      required: true,
    },

    document: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },

    sourceHash: {
      type: String,
      required: true,
    },

    generatedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

const ApiDocumentation =
  mongoose.models.ApiDocumentation ||
  mongoose.model("ApiDocumentation", apiDocumentationSchema);

export default ApiDocumentation;
