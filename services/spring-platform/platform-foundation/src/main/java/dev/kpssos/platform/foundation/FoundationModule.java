package dev.kpssos.platform.foundation;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;

/**
 * The technical foundation module (MIGRATION_ROADMAP §M9.6).
 *
 * <p>Component-scans only {@code dev.kpssos.platform.foundation.*} — HTTP conventions,
 * auth/authz primitives, persistence plumbing, the migration runner, the transactional
 * outbox + relay convention, the worker runtime convention, observability, structured
 * error/logging and idempotency-key handling.
 *
 * <p>It must NOT accrete domain entities, business invariants or shared domain services.
 * A future bounded context imports its own module class from
 * {@code dev.kpssos.platform.<context>} and never reaches into a sibling context.
 */
@Configuration(proxyBeanMethods = false)
@ComponentScan(basePackageClasses = FoundationModule.class)
@EnableConfigurationProperties(FoundationProperties.class)
public class FoundationModule {
}
