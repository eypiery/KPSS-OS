/**
 * @fileoverview TypeScript module exporting frozen Mastery fixtures.
 */

import type { MasteryFixtureSuite } from "./types";
import rawData from "./mastery.fixture.json";

export const masteryFixtureSuite: MasteryFixtureSuite = Object.freeze(rawData as unknown as MasteryFixtureSuite);

export const { meta: masteryMeta, cases: masteryCases } = masteryFixtureSuite;
