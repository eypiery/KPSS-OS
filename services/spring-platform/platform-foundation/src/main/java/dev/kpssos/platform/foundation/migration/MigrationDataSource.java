package dev.kpssos.platform.foundation.migration;

import javax.sql.DataSource;

/**
 * A wrapper (NOT a {@code DataSource} bean) so the DEDICATED migration credential never
 * collides with the auto-configured runtime {@link DataSource} in the request-path bean
 * graph (§M9.6 R3). {@code PlatformMigrationRunner} is the only consumer.
 *
 * @param dataSource the connection source the migration runner uses (a schema owner when
 *     {@code dedicated}, otherwise the runtime {@link DataSource} as a local/test fallback).
 * @param dedicated {@code true} when it authenticates with a distinct migration credential;
 *     {@code false} when it fell back to the runtime credential.
 */
public record MigrationDataSource(DataSource dataSource, boolean dedicated) {}
