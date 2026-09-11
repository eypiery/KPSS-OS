package dev.kpssos.platform.account.shadow;

import java.time.Instant;

/**
 * One raw row read from the local event backbone's append-only transport table
 * ({@code platform_event_backbone}, DB {@code kpss_platform_backbone}). Strings on purpose —
 * {@link RegistrationEventValidator} is the single place the envelope JSON is parsed and
 * strictly validated.
 *
 * <p>{@code appendXid} is the inserting transaction's id (the consumption ordering key);
 * {@code publishedAt} is retained for observability only, never for ordering.
 */
public record BackboneMessage(
    String eventId, String eventType, String envelopeJson, Instant publishedAt, long appendXid) {}
