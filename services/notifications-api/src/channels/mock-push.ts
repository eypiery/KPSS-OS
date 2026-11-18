/**
 * @fileoverview W11-N — the `mock-push` channel (D-W11-14). Provider-free; records calls; injectable failure mode.
 */

import { MockChannelAdapter, type MockFailureMode } from "./channel-adapter.js";

export function createMockPushChannel(failureMode: MockFailureMode = "never"): MockChannelAdapter {
  return new MockChannelAdapter("mock-push", failureMode);
}
