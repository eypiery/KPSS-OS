package dev.kpssos.platform.account.init;

/**
 * The result of one {@link AccountInitializationRunner#run} invocation.
 *
 * <p>{@code alreadyComplete} — the batch was already finalized on entry; this run applied
 * nothing. {@code resumed} — an in-progress batch with committed progress was continued.
 */
public record AccountInitializationOutcome(
    BatchId batchId,
    boolean alreadyComplete,
    boolean resumed,
    long totalIdentities,
    long eligibleIdentities,
    long excludedIdentities,
    long eligibleProcessedThisRun,
    long excludedProcessedThisRun,
    int chunksCommittedThisRun) {}
