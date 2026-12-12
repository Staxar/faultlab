import type { RuntimeMessage, RuntimeState, ResponseSample, RuleFeedbackSnapshot } from "@faultlab/core";

export const devChromeReady = import.meta.env.DEV
  ? import("./dev-chrome").then(({ installDevChrome }) => installDevChrome())
  : Promise.resolve();

export type RuntimeResponse = {
  ok: boolean;
  state?: RuntimeState;
  discovered?: {
    urls: string[];
    graphqlOperations: string[];
    jsonPaths: string[];
  };
  screenshotDataUrl?: string;
  sample?: ResponseSample;
  sampleCaptureEnabled?: boolean;
  feedback?: RuleFeedbackSnapshot;
  error?: string;
};
export const send = (message: RuntimeMessage): Promise<RuntimeResponse> =>
  chrome.runtime.sendMessage(message);
