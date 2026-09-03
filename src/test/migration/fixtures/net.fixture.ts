/**
 * @fileoverview TypeScript module exporting frozen Net Scoring fixtures.
 */

import type { NetScoringFixtureSuite } from "./types";
import rawData from "./net.fixture.json";

export const netScoringFixtureSuite: NetScoringFixtureSuite = Object.freeze(
  rawData as unknown as NetScoringFixtureSuite,
);

export const { meta: netMeta, cases: netCases } = netScoringFixtureSuite;
