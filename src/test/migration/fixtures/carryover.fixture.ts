/**
 * @fileoverview TypeScript module exporting frozen Carryover fixtures.
 */

import type { CarryoverFixtureSuite } from "./types";
import rawData from "./carryover.fixture.json";

export const carryoverFixtureSuite: CarryoverFixtureSuite = Object.freeze(
  rawData as unknown as CarryoverFixtureSuite,
);

export const { meta: carryoverMeta, decisions: carryoverDecisions, restDay: carryoverRestDay } =
  carryoverFixtureSuite;
