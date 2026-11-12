package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W4-G — {@link MaterializationEligibilityQuery} over the REAL {@link PostgresAccountStandingRepository} on real
 * PostgreSQL 17, through the context's OWN non-privileged runtime role and the REAL committed migrations. Every learner id
 * is synthetic and random.
 *
 * <p>Proves what a stubbed repository cannot: that each persisted standing — including the one the CAS primitive produces —
 * is classified as the owner intends, that "no row" is NOT_ESTABLISHED, and that answering never writes (no standing and no
 * transition row is created for a learner the owner does not know).
 */
class MaterializationEligibilityQueryIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource dataSource;
  private PostgresAccountStandingRepository repository;
  private MaterializationEligibilityQuery query;
  private JdbcClient adminJdbc;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    dataSource =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "account-lifecycle",
                p.adminUrl,
                AccountLifecycleProvisioning.SCHEMA,
                AccountLifecycleProvisioning.RUNTIME_ROLE,
                AccountLifecycleProvisioning.RUNTIME_PW,
                4));
    repository = new PostgresAccountStandingRepository(dataSource.dataSource());
    query = new MaterializationEligibilityQuery(repository, MaterializationEligibilityPolicy.standard());
    adminJdbc = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (dataSource != null) dataSource.close();
    if (p != null) p.close();
  }

  private UUID seedStanding(String state, long version) {
    UUID user = UUID.randomUUID();
    adminJdbc
        .sql("INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, ?, ?)")
        .params(user.toString(), state, version)
        .update();
    return user;
  }

  private long count(String table) {
    return adminJdbc.sql("SELECT count(*) FROM account_lifecycle." + table).query(Long.class).single();
  }

  private PlatformException refusal(UUID user) {
    return org.junit.jupiter.api.Assertions.assertThrows(PlatformException.class, () -> query.execute(user));
  }

  // ---- every persisted standing ----------------------------------------------------------------------------------------

  @Test
  void anActiveStandingIsEligible() {
    UUID user = seedStanding("active", 0);

    assertThat(query.execute(user).getUserId()).isEqualTo(user.toString());
    assertThat(query.execute(user).getEligible()).isTrue();
  }

  @Test
  void aSuspendedStandingIsEligible() {
    UUID user = seedStanding("suspended", 2);

    assertThat(query.execute(user).getEligible()).isTrue();
  }

  @Test
  void aPendingDeletionStandingIsRefused() {
    UUID user = seedStanding("pending_deletion", 3);

    PlatformException e = refusal(user);

    assertThat(e.category()).isEqualTo(ErrorCategory.CONFLICT);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  @Test
  void aTerminatedStandingIsRefused() {
    UUID user = seedStanding("terminated", 9);

    PlatformException e = refusal(user);

    assertThat(e.category()).isEqualTo(ErrorCategory.CONFLICT);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  // ---- the answer follows the owner's own state machine ----------------------------------------------------------------

  @Test
  void theAnswerTracksTheStandingAsTheOwnerMovesIt() {
    UUID user = UUID.randomUUID();
    repository.bootstrapActive(user, "bootstrap");
    assertThat(query.execute(user).getEligible()).isTrue();

    repository.applyTransition(user, 0, AccountStandingState.Suspended, "suspend");
    assertThat(query.execute(user).getEligible()).isTrue();

    // V014 (W2-OWN-1): a suspended account may request deletion; termination goes through its own primitive
    AccountLifecycleSeeds.requestDeletion(dataSource.dataSource(), user);
    assertThat(refusal(user).code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");

    AccountLifecycleSeeds.terminate(dataSource.dataSource(), user);
    assertThat(refusal(user).code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  @Test
  void aBootstrapThatDeclinedToResurrectADeletedAccountLeavesItNotEligible() {
    UUID user = seedStanding("terminated", 9);

    repository.bootstrapActive(user, "backfill-attempt"); // the anti-resurrection no-op

    assertThat(refusal(user).code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
  }

  // ---- absence fails closed, and answering never writes -----------------------------------------------------------------

  @Test
  void aLearnerTheOwnerDoesNotKnowIsNotEstablished_neverEligible() {
    PlatformException e = refusal(UUID.randomUUID());

    assertThat(e.category()).isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(e.code()).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
  }

  @Test
  void answeringNeverCreatesAStandingOrATransition_evenForAnUnknownLearner() {
    UUID known = seedStanding("active", 0);
    UUID unknown = UUID.randomUUID();
    long standingsBefore = count("account_standing");
    long transitionsBefore = count("account_standing_transition");

    query.execute(known);
    refusal(unknown);
    refusal(unknown);

    assertThat(count("account_standing")).isEqualTo(standingsBefore);
    assertThat(count("account_standing_transition")).isEqualTo(transitionsBefore);
    assertThat(repository.findByUserId(unknown)).isEmpty(); // still unknown: absence is never turned into an active row
  }

  @Test
  void answeringNeverChangesTheStandingItReads() {
    UUID user = seedStanding("pending_deletion", 4);

    refusal(user);
    refusal(user);

    AccountStanding after = repository.findByUserId(user).orElseThrow();
    assertThat(after.standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(after.statusVersion()).isEqualTo(4);
  }

  @Test
  void theAnswerIsPerLearner_aLearnersStandingNeverDecidesAnotherLearner() {
    UUID deleted = seedStanding("terminated", 1);
    UUID live = seedStanding("active", 0);

    assertThat(refusal(deleted).code()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(query.execute(live).getUserId()).isEqualTo(live.toString());
  }
}
