package dev.kpssos.platform.foundation.http;

import java.util.Optional;

/**
 * The per-request technical context, available to logging, error responses and trace
 * correlation — the Spring equivalent of the Node {@code RequestContext} lineage fields.
 * Business identity (the {@code Principal}) is deliberately NOT here; it is resolved by the
 * auth filter and held separately.
 */
public record RequestContext(
    String requestId, RequestLineage lineage, String method, String path, String routeTemplate) {

  public Optional<String> routeTemplateOpt() {
    return Optional.ofNullable(routeTemplate);
  }

  public RequestContext withRouteTemplate(String template) {
    return new RequestContext(requestId, lineage, method, path, template);
  }
}
