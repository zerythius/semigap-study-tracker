import type { Instrumentation } from "next";
import { report } from "./server/monitoring";

export const onRequestError: Instrumentation.onRequestError = (
  _error,
  _request,
  { routeType },
) => {
  report({
    event: "request_error",
    kind: routeType === "render" || routeType === "route" ? routeType : "other",
  });
};
