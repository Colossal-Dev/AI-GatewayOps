import { explainRequestError } from "../services/error-explainer.service.js";

async function explainRequest(req, res, next) {
  try {
    const { projectId, requestId } = req.params;

    const result = await explainRequestError({
      projectId,
      requestId,
    });

    return res.status(200).json({
      success: true,
      data: {
        requestId,
        explanation: result.explanation,
        cached: result.cached,
      },
    });
  } catch (error) {
    // Convert known service errors into appropriate HTTP responses.
    if (error.code === "REQUEST_LOG_NOT_FOUND") {
      error.statusCode = 404;
    } else if (error.code === "REQUEST_NOT_FAILED") {
      error.statusCode = 400;
    }

    return next(error);
  }
}

export { explainRequest };

export default {
  explainRequest,
};
