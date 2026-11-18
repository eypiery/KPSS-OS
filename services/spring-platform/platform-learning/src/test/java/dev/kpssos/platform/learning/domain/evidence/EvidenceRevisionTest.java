package dev.kpssos.platform.learning.domain.evidence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.domain.evidence.ChainStep.Appended;
import dev.kpssos.platform.learning.domain.evidence.ChainStep.Rejected;
import dev.kpssos.platform.learning.domain.evidence.ChainStep.RejectionReason;
import dev.kpssos.platform.learning.domain.evidence.ChainStep.Unchanged;
import dev.kpssos.platform.learning.domain.evidence.ChainStep.UnchangedReason;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §1 C2, §2 T7, §4 W7-D1) — evidence revision keying and chain rules: supersede / retract
 * chains are deterministic; a retraction of an unknown ref is a typed rejection; re-creation appends the NEXT revision
 * (record → retract → record = 1 / 2 / 3, never a second revision 1); an import round trip with preserved ids retracts and
 * re-records each ref at its next revision; live = latest revision recorded or superseded; a backfill chain (rev 1) and a
 * replay chain (rev 1 / 2 / 3) of the same final row have equal live sets and digests; a retraction carries the digest of
 * the payload it retracts (every stored row has a digest, V019).
 */
class EvidenceRevisionTest {

  private static final EvidenceKey KEY = new EvidenceKey(EvidenceKind.STUDY_SESSION, "6f1c2d3e-0000-4000-8000-000000000001");
  private static final String A = "a".repeat(64);
  private static final String B = "b".repeat(64);

  private static EvidenceChain appended(ChainStep step) {
    assertThat(step).isInstanceOf(Appended.class);
    return step.chain();
  }

  @Test
  void create_edit_delete_become_recorded_superseded_retracted_at_consecutive_revisions() {
    EvidenceChain chain = appended(EvidenceChain.empty(KEY).record(A));
    chain = appended(chain.supersede(B));
    chain = appended(chain.retract());
    assertThat(chain.revisions())
        .extracting(EvidenceRevision::revision, EvidenceRevision::kind, EvidenceRevision::payloadSha256)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple(1, RevisionKind.RECORDED, A),
            org.assertj.core.groups.Tuple.tuple(2, RevisionKind.SUPERSEDED, B),
            org.assertj.core.groups.Tuple.tuple(3, RevisionKind.RETRACTED, B));
    assertThat(chain.isLive()).isFalse();
    assertThat(chain.liveDigest()).isEmpty();
  }

  @Test
  void the_same_operations_always_give_the_same_chain_and_ids() {
    EvidenceChain one = appended(appended(EvidenceChain.empty(KEY).record(A).chain().supersede(B)).retract());
    EvidenceChain two = appended(appended(EvidenceChain.empty(KEY).record(A).chain().supersede(B)).retract());
    assertThat(one).isEqualTo(two);
    assertThat(one.revisions().get(1).evidenceId()).isEqualTo(two.revisions().get(1).evidenceId());
    assertThat(one.revisions().stream().map(EvidenceRevision::evidenceId).distinct()).hasSize(3);
    assertThat(new EvidenceRevision(new EvidenceKey(EvidenceKind.SR_REVIEW, KEY.sourceRef()), 1, RevisionKind.RECORDED, A).evidenceId())
        .as("the dataset is part of the key")
        .isNotEqualTo(one.revisions().get(0).evidenceId());
  }

  @Test
  void a_retraction_of_an_unknown_or_retracted_ref_is_typed() {
    assertThat(EvidenceChain.empty(KEY).retract()).isEqualTo(new Rejected(RejectionReason.RETRACT_OF_UNKNOWN_REF, EvidenceChain.empty(KEY)));
    EvidenceChain retracted = appended(appended(EvidenceChain.empty(KEY).record(A)).retract());
    assertThat(retracted.retract()).isInstanceOf(Rejected.class).extracting(s -> ((Rejected) s).reason())
        .isEqualTo(RejectionReason.RETRACT_OF_RETRACTED_REF);
    assertThat(EvidenceChain.empty(KEY).observe(Optional.empty()))
        .isEqualTo(new Rejected(RejectionReason.RETRACT_OF_UNKNOWN_REF, EvidenceChain.empty(KEY)));
    assertThat(retracted.observe(Optional.empty())).isEqualTo(new Unchanged(UnchangedReason.ALREADY_RETRACTED, retracted));
    EvidenceChain live = appended(EvidenceChain.empty(KEY).record(A));
    assertThat(live.record(B)).isEqualTo(new Rejected(RejectionReason.RECORD_OF_LIVE_REF, live));
    assertThat(EvidenceChain.empty(KEY).supersede(A)).isInstanceOf(Rejected.class);
  }

  @Test
  void recreation_appends_the_next_revision_never_a_second_revision_1() {
    EvidenceChain chain = appended(EvidenceChain.empty(KEY).record(A));
    chain = appended(chain.retract());
    chain = appended(chain.record(A));
    assertThat(chain.revisions()).extracting(EvidenceRevision::revision).containsExactly(1, 2, 3);
    assertThat(chain.latest().orElseThrow().kind()).isEqualTo(RevisionKind.RECORDED);
    assertThat(chain.isLive()).isTrue();
    assertThat(chain.revisions().stream().filter(r -> r.revision() == 1)).hasSize(1);
  }

  @Test
  void an_import_round_trip_with_preserved_ids_records_each_ref_at_its_next_revision() {
    List<EvidenceChain> chains = new ArrayList<>();
    for (int i = 0; i < 4; i++) {
      EvidenceKey key = new EvidenceKey(EvidenceKind.WRONG_ANSWER, "ref-" + i);
      EvidenceChain c = appended(EvidenceChain.empty(key).record(A));
      if (i % 2 == 0) c = appended(c.supersede(B)); // some refs were edited before the export
      chains.add(c);
    }
    List<EvidenceChain> afterImport = new ArrayList<>();
    for (EvidenceChain c : chains) {
      String digestBefore = c.liveDigest().orElseThrow();
      EvidenceChain deleted = appended(c.observe(Optional.empty())); // importBackup deletes every row
      EvidenceChain reinserted = appended(deleted.observe(Optional.of(digestBefore))); // ... and re-inserts the same id
      assertThat(reinserted.latest().orElseThrow().revision()).isEqualTo(c.nextRevision() + 1);
      assertThat(reinserted.latest().orElseThrow().kind()).isEqualTo(RevisionKind.RECORDED);
      assertThat(reinserted.liveDigest()).contains(digestBefore);
      afterImport.add(reinserted);
    }
    assertThat(afterImport).allMatch(EvidenceChain::isLive);
  }

  @Test
  void observe_is_idempotent_and_supersedes_only_on_a_new_digest() {
    EvidenceChain live = appended(EvidenceChain.empty(KEY).observe(Optional.of(A)));
    assertThat(live.observe(Optional.of(A))).isEqualTo(new Unchanged(UnchangedReason.SAME_PAYLOAD, live));
    EvidenceChain edited = appended(live.observe(Optional.of(B)));
    assertThat(edited.latest().orElseThrow().kind()).isEqualTo(RevisionKind.SUPERSEDED);
  }

  @Test
  void live_means_latest_revision_recorded_or_superseded() {
    assertThat(EvidenceChain.empty(KEY).isLive()).isFalse();
    assertThat(appended(EvidenceChain.empty(KEY).record(A)).isLive()).isTrue();
    assertThat(appended(appended(EvidenceChain.empty(KEY).record(A)).supersede(B)).isLive()).isTrue();
    assertThat(appended(appended(EvidenceChain.empty(KEY).record(A)).retract()).isLive()).isFalse();
  }

  @Test
  void a_backfill_chain_and_a_replay_chain_of_the_same_row_agree_on_the_live_set() {
    EvidenceChain backfill = appended(EvidenceChain.empty(KEY).record(B)); // snapshot at W: revision 1 only
    EvidenceChain replay = appended(appended(appended(EvidenceChain.empty(KEY).record(A)).retract()).record(B));
    assertThat(backfill.revisions()).hasSize(1);
    assertThat(replay.revisions()).hasSize(3);
    LiveEvidenceSet b = LiveEvidenceSet.of(EvidenceKind.STUDY_SESSION, backfill.revisions());
    LiveEvidenceSet r = LiveEvidenceSet.of(EvidenceKind.STUDY_SESSION, replay.revisions());
    assertThat(b.liveDigests()).isEqualTo(r.liveDigests()).isEqualTo(Map.of(KEY.sourceRef(), B));
  }

  @Test
  void stored_chains_are_rebuilt_in_any_order_and_illegal_chains_are_refused() {
    EvidenceChain chain = appended(appended(appended(EvidenceChain.empty(KEY).record(A)).supersede(B)).retract());
    List<EvidenceRevision> shuffled = new ArrayList<>(chain.revisions());
    Collections.shuffle(shuffled, new Random(3));
    assertThat(EvidenceChain.of(KEY, shuffled)).isEqualTo(chain);

    EvidenceRevision gap = new EvidenceRevision(KEY, 3, RevisionKind.RETRACTED, A);
    assertThatThrownBy(() -> EvidenceChain.of(KEY, List.of(chain.revisions().get(0), gap)))
        .isInstanceOf(IllegalArgumentException.class);
    EvidenceRevision secondOne = new EvidenceRevision(KEY, 1, RevisionKind.RECORDED, B);
    assertThatThrownBy(() -> EvidenceChain.of(KEY, List.of(chain.revisions().get(0), secondOne)))
        .isInstanceOf(IllegalArgumentException.class);
    EvidenceRevision supersedeFirst = new EvidenceRevision(KEY, 1, RevisionKind.SUPERSEDED, A);
    assertThatThrownBy(() -> EvidenceChain.of(KEY, List.of(supersedeFirst))).isInstanceOf(IllegalArgumentException.class);
    EvidenceRevision foreignRetraction = new EvidenceRevision(KEY, 2, RevisionKind.RETRACTED, B);
    assertThatThrownBy(() -> EvidenceChain.of(KEY, List.of(chain.revisions().get(0), foreignRetraction)))
        .as("a stored retraction must carry the digest of the payload it retracts")
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void a_retraction_carries_the_retracted_payload_digest_so_it_can_be_stored_and_replayed() {
    EvidenceChain live = appended(appended(EvidenceChain.empty(KEY).record(A)).supersede(B));
    ChainStep viaRetract = live.retract();
    ChainStep viaObserve = live.observe(Optional.empty());
    assertThat(viaRetract).isEqualTo(viaObserve);
    EvidenceRevision retraction = ((Appended) viaRetract).revision();
    assertThat(retraction.kind()).isEqualTo(RevisionKind.RETRACTED);
    assertThat(retraction.payloadSha256()).as("the live payload being retracted").isEqualTo(B);
    // the stored rows (digest NOT NULL on every row, V019) rebuild the same chain
    assertThat(EvidenceChain.of(KEY, viaRetract.chain().revisions())).isEqualTo(viaRetract.chain());
    assertThat(LiveEvidenceSet.of(EvidenceKind.STUDY_SESSION, viaRetract.chain().revisions()).liveDigests()).isEmpty();
  }

  @Test
  void every_revision_carries_a_lowercase_hex_digest_retractions_included() {
    assertThatThrownBy(() -> new EvidenceRevision(KEY, 1, RevisionKind.RECORDED, null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new EvidenceRevision(KEY, 1, RevisionKind.RECORDED, "A".repeat(64))).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new EvidenceRevision(KEY, 2, RevisionKind.RETRACTED, null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new EvidenceRevision(KEY, 2, RevisionKind.RETRACTED, "A".repeat(64))).isInstanceOf(IllegalArgumentException.class);
    assertThat(new EvidenceRevision(KEY, 2, RevisionKind.RETRACTED, A).payloadSha256()).isEqualTo(A);
    assertThatThrownBy(() -> new EvidenceRevision(KEY, 0, RevisionKind.RECORDED, A)).isInstanceOf(IllegalArgumentException.class);
    assertThat(EvidenceKind.SR_REVIEW.dbValue()).isEqualTo("sr_review");
    assertThat(RevisionKind.SUPERSEDED.dbValue()).isEqualTo("superseded");
  }
}
