/**
 * Shared store vocabulary of the Assessment context (W9-A, WAVE9_EXECUTION_BRIEF §2 T2 / §3.5): the V021 enumerations
 * ({@link dev.kpssos.platform.assessment.store.ResultOrigin}, {@link dev.kpssos.platform.assessment.store.MappingStatus})
 * and the typed V021 trigger refusals ({@link dev.kpssos.platform.assessment.store.AssessmentDatabaseRefusal}). The
 * table set, roles and privilege matrices are in {@link dev.kpssos.platform.assessment.AssessmentSchema}. The JDBC
 * stores themselves belong to the slice that writes the table: W9-E ({@code persistence}: attempts, results, outbox, key
 * reads), W9-S ({@code pinning}: pinned rows, keys, cursor, incidents), W9-H ({@code backfill}: baseline set-replace,
 * checkpoint, watermarks).
 */
package dev.kpssos.platform.assessment.store;
