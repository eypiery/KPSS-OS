/**
 * @fileoverview TypeScript module exporting frozen Spaced Repetition fixtures.
 */

import type { SrFixtureSuite } from "./types";
import rawData from "./sr.fixture.json";

export const srFixtureSuite: SrFixtureSuite = Object.freeze(rawData as unknown as SrFixtureSuite);

export const { meta: srMeta, transitions: srTransitions, scoring: srScoring } = srFixtureSuite;
