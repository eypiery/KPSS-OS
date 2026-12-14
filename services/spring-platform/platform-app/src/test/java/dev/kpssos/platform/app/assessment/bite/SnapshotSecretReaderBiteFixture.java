// W9-A: declared under app.assessment.snapshot (see SnapshotSeamsBiteFixture) to prove the snapshot exemption is a closed
// list: even there, an unlisted Question Bank type is reported.
package dev.kpssos.platform.app.assessment.snapshot.bite;

import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;

/** W9-A test-only bite fixture: {@code PostgresQuestionVersionSecretReader} is not a T12 seam, even from the snapshot. */
final class SnapshotSecretReaderBiteFixture {

  private PostgresQuestionVersionSecretReader forbidden;

  private SnapshotSecretReaderBiteFixture() {}
}
