/**
 * Cross-slice ports of the Assessment context (WAVE9_EXECUTION_BRIEF §3.5, W9-A).
 *
 * <p>W9-A decision (recorded for the lead's §7): the R2 slices that consume a cross-context seam declare their own
 * narrow port next to the code that calls it — W9-E in {@code assessment.application} (scoring policy, baseline
 * Preparation), W9-H in {@code assessment.backfill} (eligibility, baseline attribution, legacy curriculum ids, the
 * baseline pages), W9-S in {@code assessment.pinning} (the artifact supplier). A port moves here only when a second
 * slice needs the SAME port; this package then becomes its single home, so no seam is ever declared twice. Every port is
 * implemented in the composition root ({@code dev.kpssos.platform.app.assessment..}) through the T12 seams only.
 */
package dev.kpssos.platform.assessment.port;
