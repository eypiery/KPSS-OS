package dev.kpssos.platform.foundation.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Resolves the request {@link Principal} fail-closed, then hands off to the deny-by-default
 * authorization primitives (this filter never authorizes an action itself — §SEC13). It
 * never throws: an absent / invalid credential simply leaves the principal unset, and the
 * downstream guard ({@code Authorization.requireUser()} / {@code requireWorkload()}) turns
 * that into a 401 / 403 <b>inside</b> the MVC layer where the error taxonomy applies (a
 * servlet filter is outside {@code @RestControllerAdvice}).
 *
 * <ul>
 *   <li>an {@code x-service-caller} header =&gt; try Stage-1 workload auth; on failure no
 *       principal is set (the workload-only guard then returns 403);
 *   <li>otherwise an {@code Authorization: Bearer} header =&gt; verify against the JWKS; on
 *       failure no principal is set (the user guard then returns 401);
 *   <li>otherwise no principal is set.
 * </ul>
 *
 * <p>Health endpoints are skipped so liveness/readiness never depend on auth config.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class AuthenticationFilter extends OncePerRequestFilter {

  private final JwksUserVerifier userVerifier;
  private final WorkloadAuthenticator workloadAuthenticator;

  public AuthenticationFilter(
      JwksUserVerifier userVerifier, WorkloadAuthenticator workloadAuthenticator) {
    this.userVerifier = userVerifier;
    this.workloadAuthenticator = workloadAuthenticator;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return request.getRequestURI().startsWith("/health/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {

    Principal principal = resolve(request);
    if (principal != null) {
      PrincipalHolder.set(principal);
    }
    try {
      chain.doFilter(request, response);
    } finally {
      PrincipalHolder.clear();
    }
  }

  private Principal resolve(HttpServletRequest request) {
    String serviceCaller = request.getHeader(WorkloadAuthenticator.SERVICE_CALLER_HEADER);
    if (serviceCaller != null && !serviceCaller.isEmpty()) {
      // Explicit internal call — authenticate as a workload or leave the principal unset.
      return workloadAuthenticator.authenticate(request).orElse(null);
    }

    String authorization = request.getHeader("authorization");
    if (authorization != null && authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
      String token = authorization.substring(7).trim();
      if (token.isEmpty()) {
        return null;
      }
      try {
        return userVerifier.verify(token);
      } catch (RuntimeException invalidToken) {
        return null; // fail closed — the user guard returns 401
      }
    }

    return null;
  }
}
