package dev.kpssos.platform.foundation.observability;

import io.opentelemetry.api.common.AttributeKey;

/**
 * The small set of OpenTelemetry semantic-convention attribute keys the foundation uses,
 * declared as constants so we do not drag in a separately-versioned {@code semconv}
 * artifact. Values follow the stable HTTP semantic conventions.
 *
 * <p>NONE of these carry a user id, {@code preparation_id}, {@code aggregate_id} or any
 * high-cardinality business identifier (§O11 / §O12). Route is a template, never a
 * concrete path with ids.
 */
public final class OtelAttributeKeys {

  public static final AttributeKey<String> HTTP_REQUEST_METHOD = AttributeKey.stringKey("http.request.method");
  public static final AttributeKey<Long> HTTP_RESPONSE_STATUS_CODE = AttributeKey.longKey("http.response.status_code");
  public static final AttributeKey<String> HTTP_ROUTE = AttributeKey.stringKey("http.route");
  public static final AttributeKey<String> URL_PATH = AttributeKey.stringKey("url.path");
  public static final AttributeKey<String> URL_SCHEME = AttributeKey.stringKey("url.scheme");
  public static final AttributeKey<String> SERVER_ADDRESS = AttributeKey.stringKey("server.address");
  public static final AttributeKey<String> NETWORK_PROTOCOL_VERSION = AttributeKey.stringKey("network.protocol.version");
  public static final AttributeKey<String> ERROR_TYPE = AttributeKey.stringKey("error.type");

  /** KPSS resource / span attributes (§O5). */
  public static final AttributeKey<String> KPSS_RUNTIME = AttributeKey.stringKey("kpss.runtime");
  public static final AttributeKey<String> KPSS_BOUNDED_CONTEXT = AttributeKey.stringKey("kpss.bounded_context");
  public static final AttributeKey<String> DEPLOYMENT_ROLE = AttributeKey.stringKey("deployment.role");

  private OtelAttributeKeys() {}
}
