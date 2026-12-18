import { serveJobs } from "../vendor/nodebase/packages/core/src";

// Web Worker entry: no background jobs yet.
serveJobs({}, self as unknown as Parameters<typeof serveJobs>[1]);
