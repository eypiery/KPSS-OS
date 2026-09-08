package dev.kpssos.platform.foundation.worker;

import java.util.Map;

/**
 * What a {@link WorkHandler} receives. The handler MUST tolerate <b>at-least-once</b>
 * execution (§J7): a crash after the side effect but before ACK re-executes, so the
 * handler dedupes on a stable business key / natural idempotency. {@code cancellation}
 * fires on worker shutdown OR a lost lease — check it at safe cancellation points.
 */
public record WorkContext(
    String workId,
    String workType,
    String workVersion,
    Map<String, Object> payload,
    int attempt,
    int maxAttempts,
    CancellationToken cancellation) {}
