package dev.kpssos.platform.knowledgeengine.application.governance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import org.junit.jupiter.api.Test;

/**
 * Pure — the two brief §7 W5-2 precision fixes of {@code governance.transfer_ownership}: an entity table the Core enum or
 * the owned-kind list does not know is an INVALID FACT (not an {@code UNEXPECTED_FAILURE}), and the prior-owner CAS is
 * compared null-safely, so a NULL owner is a STALE PRIOR STATE (not an {@code UNEXPECTED_FAILURE}).
 */
class GovernancePrecisionTest {

  private static final String A = "00000000-0000-4000-8000-0000000000aa";
  private static final String B = "00000000-0000-4000-8000-0000000000bb";

  @Test
  void an_unknown_or_unowned_entity_table_is_an_invalid_fact() {
    assertThatThrownBy(() -> GovernanceAppliers.TransferOwnership.ownedTable("no_such_table")).isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(() -> GovernanceAppliers.TransferOwnership.ownedTable("rfc")).isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(() -> GovernanceAppliers.TransferOwnership.ownedTable(null)).isInstanceOf(InvalidLegacyFactException.class);
    for (String owned : new String[] {"concept", "fact_node", "block", "page", "learning_objective"}) {
      assertThat(GovernanceAppliers.TransferOwnership.ownedTable(owned)).isEqualTo(KeAuthoringTable.fromWire(owned));
    }
  }

  @Test
  void prior_owners_are_compared_null_safely_and_case_insensitively() {
    GovernanceMirror.Owners owners = new GovernanceMirror.Owners(A, B);
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(owners, A, B)).isTrue();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(owners, A.toUpperCase(java.util.Locale.ROOT), B)).isTrue();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(owners, B, A)).isFalse();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(new GovernanceMirror.Owners(null, B), A, B)).isFalse();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(new GovernanceMirror.Owners(A, null), A, B)).isFalse();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(new GovernanceMirror.Owners(null, null), null, null)).isFalse();
    assertThat(GovernanceAppliers.TransferOwnership.priorOwnersHold(null, A, B)).isFalse();
  }
}
