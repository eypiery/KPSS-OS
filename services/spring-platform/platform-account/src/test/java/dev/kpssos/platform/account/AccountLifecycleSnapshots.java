package dev.kpssos.platform.account;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Test-only byte-level views of the Account Lifecycle state, read as the schema owner, to prove "a refusal wrote nothing". */
public final class AccountLifecycleSnapshots {

  private AccountLifecycleSnapshots() {}

  /** Every standing (with version), and the row counts of every audit / outbox / restriction table, as one string. */
  public static String snapshot(JdbcClient owner) {
    return owner
        .sql(
            "SELECT coalesce((SELECT string_agg(user_id || ':' || standing || ':' || status_version, ',' ORDER BY user_id)"
                + " FROM account_lifecycle.account_standing), '')"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.account_standing_transition)"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.outbox)"
                + " || '|' || coalesce((SELECT string_agg(user_id || ':' || restriction, ',' ORDER BY user_id, restriction)"
                + " FROM account_lifecycle.account_restriction), '')"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.account_restriction_transition)")
        .query(String.class)
        .single();
  }

  /** The outbox envelopes of one account and event type, in insertion order. */
  public static List<String> envelopes(JdbcClient owner, UUID user, String type) {
    return owner
        .sql("SELECT envelope::text FROM account_lifecycle.outbox WHERE aggregate_id = ? AND event_type = ? ORDER BY outbox_seq")
        .params(user.toString(), type)
        .query(String.class)
        .list();
  }

  /** Every account.* envelope of one account, in insertion order. */
  public static List<String> accountEnvelopes(JdbcClient owner, UUID user) {
    return owner
        .sql("SELECT envelope::text FROM account_lifecycle.outbox WHERE aggregate_id = ? AND event_type LIKE 'account.%' ORDER BY outbox_seq")
        .param(user.toString())
        .query(String.class)
        .list();
  }
}
