package dev.kpssos.platform.knowledgeengine.identity;

import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeStatus;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The {@code legacy_ke_artifact_map.legacy_ref} of one OBSERVED Core artifact state (W5-F; decision D1;
 * WAVE5_EXECUTION_BRIEF §7 W1-4).
 *
 * <p>V016 keeps exactly ONE map row per {@code legacy_ref} for life (append-only, primary key), so a ref must name an
 * observed state, never just an artifact — otherwise the first state recorded would block every later one. The ref
 * starts with the Core entity ref ({@code <table>:<uuid>}, {@code src/services/knowledge-engine/drizzle/entity-ref.ts})
 * and qualifies it:
 *
 * <ul>
 *   <li><b>a ContentVersion</b> (disposition {@code CONTENT_VERSION}): {@code <kind>:<uuid>@<semver>#<publishSequence>}
 *       for a fact node or block (the Core version pointer it corresponds to), {@code <kind>:<uuid>#<publishSequence>}
 *       for a concept or page (Core keeps no version for them). The publish sequence is unique per artifact, so a
 *       later shadow publish (W5-G1, {@code publish_sequence = last + 1}) always gets a fresh ref — this is the form
 *       the shadow apply must reuse;
 *   <li><b>a baseline state without a ContentVersion</b> (dispositions {@code NO_CONTENT_VERSION} and
 *       {@code UNPUBLISHED}): {@code <kind>:<uuid>[@<semver>]!baseline:<status>} — the {@code !baseline:} marker
 *       keeps it disjoint from every ContentVersion ref, and a baseline happens once per database.
 * </ul>
 *
 * <p>Pure; only lowercase UUID text, {@code MAJOR.MINOR.PATCH} semvers and the closed KE status vocabulary can reach a
 * ref.
 */
public final class LegacyArtifactRef {

  private static final Pattern SEMVER = Pattern.compile("[0-9]+\\.[0-9]+\\.[0-9]+");

  /** The marker of a baseline state that minted no ContentVersion. */
  public static final String BASELINE_MARKER = "!baseline:";

  private LegacyArtifactRef() {}

  /** The Core entity ref {@code <kind>:<uuid>}. */
  public static String entityRef(KeArtifactKind kind, UUID artifactId) {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(artifactId, "artifactId");
    return kind.wireValue() + ":" + artifactId;
  }

  /** The ref of the observed state a ContentVersion was minted for. */
  public static String forContentVersion(KeArtifactKind kind, UUID artifactId, String legacySemver, long publishSequence) {
    if (publishSequence < 1) {
      throw new IllegalArgumentException("publishSequence must be >= 1");
    }
    return entityRef(kind, artifactId) + semverPart(kind, legacySemver, true) + "#" + publishSequence;
  }

  /** The ref of a baseline state that minted no ContentVersion ({@code NO_CONTENT_VERSION} / {@code UNPUBLISHED}). */
  public static String forBaselineState(KeArtifactKind kind, UUID artifactId, String legacySemver, KeStatus status) {
    Objects.requireNonNull(status, "status");
    if (status == KeStatus.Published) {
      throw new IllegalArgumentException("a published state is recorded with its ContentVersion ref");
    }
    return entityRef(kind, artifactId) + semverPart(kind, legacySemver, false) + BASELINE_MARKER + status.wireValue();
  }

  private static String semverPart(KeArtifactKind kind, String legacySemver, boolean required) {
    boolean versioned = kind == KeArtifactKind.FactNode || kind == KeArtifactKind.Block;
    if (legacySemver == null) {
      if (versioned && required) {
        throw new IllegalArgumentException("a fact node or block ContentVersion needs its Core version pointer");
      }
      return "";
    }
    if (!versioned) {
      throw new IllegalArgumentException("a concept or page has no Core version");
    }
    if (!SEMVER.matcher(legacySemver).matches()) {
      throw new IllegalArgumentException("legacySemver must be MAJOR.MINOR.PATCH");
    }
    return "@" + legacySemver;
  }
}
