package dev.kpssos.platform.app.assessment.parity;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import dev.kpssos.platform.assessment.domain.trend.SubjectTrend;
import dev.kpssos.platform.assessment.parity.LegacyTrendSource;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Optional live {@link LegacyTrendSource} calling exams-api's {@code GET /v1/internal/exams/trend-inputs?userId=<uuid>}
 * as {@code core} (Stage-1 service auth). Used by W9-R / W9-X when verifying live `/trend-inputs` parity; fails closed
 * on non-200 or malformed payloads.
 */
public final class HttpLegacyTrendClient implements LegacyTrendSource {

  public static final String PATH = "/v1/internal/exams/trend-inputs";
  static final String CALLER_HEADER = "x-service-caller";
  static final String CREDENTIAL_HEADER = "x-service-auth";
  static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(15);

  private final URI baseUrl;
  private final String callerId;
  private final String credential;
  private final HttpClient http;
  private final ObjectReader reader;

  public HttpLegacyTrendClient(
      URI baseUrl, String callerId, String credential, HttpClient http, ObjectMapper objectMapper) {
    this.baseUrl = Objects.requireNonNull(baseUrl, "baseUrl");
    this.callerId = Objects.requireNonNull(callerId, "callerId");
    this.credential = Objects.requireNonNull(credential, "credential");
    if (this.credential.isBlank()) {
      throw new IllegalArgumentException("trend client credential must not be blank");
    }
    this.http = Objects.requireNonNull(http, "http");
    this.reader = Objects.requireNonNull(objectMapper, "objectMapper")
        .reader()
        .with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
  }

  @Override
  public List<SubjectTrend> fetchTrendInputs(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    String prefix = baseUrl.getRawPath() == null ? "" : baseUrl.getRawPath().replaceAll("/+$", "");
    URI uri =
        URI.create(
            baseUrl.getScheme()
                + "://"
                + baseUrl.getRawAuthority()
                + prefix
                + PATH
                + "?userId="
                + URLEncoder.encode(userId.toString(), StandardCharsets.UTF_8));
    HttpRequest request =
        HttpRequest.newBuilder(uri)
            .timeout(REQUEST_TIMEOUT)
            .header(CALLER_HEADER, callerId)
            .header(CREDENTIAL_HEADER, credential)
            .header("accept", "application/json")
            .GET()
            .build();
    HttpResponse<String> response;
    try {
      response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalStateException("exams-api /trend-inputs is unreachable", e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("interrupted while calling exams-api /trend-inputs", e);
    }
    if (response.statusCode() != 200) {
      throw new IllegalStateException("exams-api /trend-inputs answered HTTP " + response.statusCode());
    }
    return parse(response.body());
  }

  static List<SubjectTrend> parse(String body, ObjectReader reader) {
    JsonNode root;
    try {
      root = reader.readTree(body);
    } catch (IOException e) {
      throw new IllegalStateException("exams-api /trend-inputs response is not valid JSON", e);
    }
    JsonNode subjectsNode = root.get("subjects");
    if (subjectsNode == null || !subjectsNode.isArray()) {
      throw new IllegalStateException("exams-api /trend-inputs missing subjects array");
    }
    List<SubjectTrend> out = new ArrayList<>(subjectsNode.size());
    for (JsonNode s : subjectsNode) {
      String subjectId = s.path("subjectId").asText(null);
      String latestExamId = s.path("latestExamId").asText(null);
      JsonNode netsNode = s.get("lastThreeNetsChronological");
      if (subjectId == null || latestExamId == null || netsNode == null || !netsNode.isArray() || netsNode.size() != 3) {
        throw new IllegalStateException("exams-api /trend-inputs returned an invalid subject entry");
      }
      List<BigDecimal> nets = new ArrayList<>(3);
      for (JsonNode n : netsNode) {
        if (!n.isNumber()) {
          throw new IllegalStateException("exams-api /trend-inputs net is not a number");
        }
        nets.add(n.decimalValue());
      }
      out.add(new SubjectTrend(subjectId, nets, UUID.fromString(latestExamId)));
    }
    out.sort(Comparator.comparing(SubjectTrend::subjectId));
    return out;
  }

  List<SubjectTrend> parse(String body) {
    return parse(body, reader);
  }

  @Override
  public String toString() {
    return "HttpLegacyTrendClient[callerId=" + callerId + ", credential=<redacted>]";
  }
}
