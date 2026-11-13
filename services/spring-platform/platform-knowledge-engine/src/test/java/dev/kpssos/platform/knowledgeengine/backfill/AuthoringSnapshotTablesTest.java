package dev.kpssos.platform.knowledgeengine.backfill;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** W5-F — the importer's table order, key columns, row keys and row hashes are the W5-C snapshot golden's. */
class AuthoringSnapshotTablesTest {

  private static final JsonNode GOLDEN = W5fFixtures.golden("knowledge-engine.get-authoring-snapshot.v1.golden.json");

  @Test
  void tableOrderAndKeyColumnsEqualTheGolden() {
    List<String> order = new ArrayList<>();
    for (JsonNode t : GOLDEN.get("tables")) {
      KeAuthoringTable table = KeAuthoringTable.fromWire(t.get("table").asText());
      order.add(table.wireValue());
      List<String> keys = new ArrayList<>();
      t.get("keyColumns").forEach(k -> keys.add(k.asText()));
      assertThat(AuthoringSnapshotTables.keyColumns(table)).as(table.wireValue()).isEqualTo(keys);
    }
    assertThat(order).hasSize(32);
    assertThat(AuthoringSnapshotTables.order().stream().map(KeAuthoringTable::wireValue).toList()).isEqualTo(order);
    assertThat(AuthoringSnapshotTables.first()).isEqualTo(KeAuthoringTable.Concept);
    assertThat(AuthoringSnapshotTables.last()).isEqualTo(KeAuthoringTable.ProfileRoleAssignment);
    assertThat(AuthoringSnapshotTables.next(KeAuthoringTable.ProfileRoleAssignment)).isNull();
    assertThat(AuthoringSnapshotTables.order().stream().filter(t -> !AuthoringSnapshotTables.isMirrorTable(t)).toList())
        .containsExactly(KeAuthoringTable.ProfileRoleAssignment);
  }

  @Test
  void rowKeysAndRowHashesReproduceTheGoldenPages() {
    int rows = 0;
    for (JsonNode page : GOLDEN.get("pages")) {
      KeAuthoringTable table = KeAuthoringTable.fromWire(page.get("page").get("table").asText());
      JsonNode pageRows = page.get("page").get("rows");
      for (int i = 0; i < pageRows.size(); i++) {
        assertThat(AuthoringSnapshotTables.rowKey(table, pageRows.get(i))).isEqualTo(page.get("rowKeys").get(i).asText());
        assertThat(AuthoringSnapshotTables.rowHash(pageRows.get(i))).isEqualTo(page.get("rowHashes").get(i).asText());
        if (i > 0) {
          assertThat(AuthoringSnapshotTables.compareKeys(table, pageRows.get(i - 1), pageRows.get(i))).isNegative();
        }
        rows++;
      }
    }
    assertThat(rows).isGreaterThanOrEqualTo(7);
  }

  @Test
  void keyOrderIsCodePointOrderAndNumericForIntegers() {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      List<ObjectNode> list = s.rows(table);
      for (int i = 1; i < list.size(); i++) {
        assertThat(AuthoringSnapshotTables.compareKeys(table, list.get(i - 1), list.get(i))).as(table.wireValue()).isNegative();
      }
    }
    // U+E000 sorts BEFORE U+1F600 by code point (the exporter orders under COLLATE "C"), the reverse of UTF-16
    assertThat(AuthoringSnapshotTables.compareCodePoints("", "😀")).isNegative();
    assertThat("".compareTo("😀")).isPositive();
    ObjectNode p2 = JsonNodeFactory.instance.objectNode().put("page_id", "x").put("position", 2);
    ObjectNode p10 = JsonNodeFactory.instance.objectNode().put("page_id", "x").put("position", 10);
    assertThat(AuthoringSnapshotTables.compareKeys(KeAuthoringTable.PageBlock, p2, p10)).isNegative();
  }
}
