package dev.kpssos.platform.examcatalog.scoring;

import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy.RuleKind;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * PostgreSQL adapter for {@link ExamScoringPolicyRepository}, bound to the Exam Catalog context's OWN {@code
 * ContextBoundDataSource} ({@code search_path} pinned to {@code exam_catalog}, role {@code kpss_exam_catalog_app}).
 * Explicit SQL only; SELECT and INSERT only (the runtime role holds no UPDATE / DELETE on the table, V022). A row read
 * back is re-verified by {@link ExamScoringPolicy}'s constructor (hash and deterministic id), so a tampered row fails
 * closed instead of being served.
 */
public class PostgresExamScoringPolicyRepository implements ExamScoringPolicyRepository {

  private final JdbcClient jdbc;

  public PostgresExamScoringPolicyRepository(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
  }

  @Override
  public Optional<ExamScoringPolicy> findByExamVersionId(UUID examVersionId) {
    return jdbc.sql(
            "SELECT id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance"
                + " FROM exam_catalog.exam_scoring_policy WHERE exam_version_id = ?::uuid")
        .param(examVersionId.toString())
        .query(
            (rs, n) ->
                new ExamScoringPolicy(
                    UUID.fromString(rs.getString("id")),
                    UUID.fromString(rs.getString("exam_version_id")),
                    RuleKind.fromWire(rs.getString("rule_kind")),
                    rs.getInt("wrong_answers_per_deduction"),
                    rs.getInt("net_scale"),
                    rs.getString("policy_hash"),
                    rs.getString("provenance")))
        .optional();
  }

  @Override
  public boolean insertIfAbsent(ExamScoringPolicy policy) {
    int inserted =
        jdbc.sql(
                "INSERT INTO exam_catalog.exam_scoring_policy"
                    + " (id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance)"
                    + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?)"
                    + " ON CONFLICT (exam_version_id) DO NOTHING")
            .params(
                policy.id().toString(),
                policy.examVersionId().toString(),
                policy.ruleKind().wire(),
                (short) policy.wrongAnswersPerDeduction(),
                (short) policy.netScale(),
                policy.policyHash(),
                policy.provenance())
            .update();
    return inserted == 1;
  }
}
