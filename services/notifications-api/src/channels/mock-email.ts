/**
 * @fileoverview W11-N — the `mock-email` channel (D-W11-14). Provider-free; records calls; injectable failure mode.
 */

import { MockChannelAdapter, type MockFailureMode } from "./channel-adapter.js";

export function createMockEmailChannel(failureMode: MockFailureMode = "never"): MockChannelAdapter {
  return new MockChannelAdapter("mock-email", failureMode);
}
