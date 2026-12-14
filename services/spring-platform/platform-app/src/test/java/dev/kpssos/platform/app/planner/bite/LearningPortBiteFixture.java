package dev.kpssos.platform.app.planner.bite;

import dev.kpssos.platform.learning.port.ProgressBaselinePort;

/**
 * W8-A test-only bite fixture: names a Learning type ({@code ProgressBaselinePort}), which predicate (3) forbids (the
 * Planner never reaches Learning, not even through the composition, T3).
 */
final class LearningPortBiteFixture {

  private ProgressBaselinePort forbidden;

  private LearningPortBiteFixture() {}
}
