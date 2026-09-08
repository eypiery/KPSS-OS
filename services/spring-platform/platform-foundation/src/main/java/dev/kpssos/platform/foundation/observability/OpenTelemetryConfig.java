package dev.kpssos.platform.foundation.observability;

import dev.kpssos.platform.foundation.FoundationProperties;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.context.propagation.ContextPropagators;
import io.opentelemetry.exporter.logging.LoggingSpanExporter;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.metrics.SdkMeterProvider;
import io.opentelemetry.sdk.metrics.SdkMeterProviderBuilder;
import io.opentelemetry.sdk.metrics.export.MetricReader;
import io.opentelemetry.sdk.resources.Resource;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.SdkTracerProviderBuilder;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import io.opentelemetry.sdk.trace.export.SpanExporter;
import jakarta.annotation.PreDestroy;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Real OpenTelemetry instrumentation (§O4): an OTel-SDK {@link OpenTelemetry} with W3C
 * Trace Context propagation, the §O5 resource attributes, an HTTP-span-producing tracer
 * and a RED meter.
 *
 * <p>Exporters / readers are collected from whatever beans exist. The running app has none
 * by default, so spans fall back to the collector-free {@link LoggingSpanExporter} and
 * metrics are recorded but not exported (the export boundary stays open, §O4). A test
 * contributes an {@code InMemorySpanExporter} / {@code InMemoryMetricReader} bean and those
 * become the only sinks. No paid exporter, no external collector required.
 */
@Configuration(proxyBeanMethods = false)
public class OpenTelemetryConfig {

  private OpenTelemetrySdk sdk;

  @Bean
  public OpenTelemetry openTelemetry(
      FoundationProperties properties,
      ObjectProvider<SpanExporter> spanExporters,
      ObjectProvider<MetricReader> metricReaders) {

    Resource resource =
        Resource.getDefault()
            .merge(
                Resource.create(
                    Attributes.builder()
                        .put("service.name", properties.serviceName())
                        .put("service.version", properties.serviceVersion())
                        .put("service.namespace", properties.boundedContext())
                        .put("deployment.environment", properties.environment())
                        .put(OtelAttributeKeys.DEPLOYMENT_ROLE, properties.deploymentRole())
                        .put(OtelAttributeKeys.KPSS_RUNTIME, "spring")
                        .put(OtelAttributeKeys.KPSS_BOUNDED_CONTEXT, properties.boundedContext())
                        .build()));

    List<SpanExporter> exporters = spanExporters.stream().toList();
    if (exporters.isEmpty()) {
      exporters = List.of(LoggingSpanExporter.create());
    }
    SdkTracerProviderBuilder tracerProviderBuilder = SdkTracerProvider.builder().setResource(resource);
    for (SpanExporter exporter : exporters) {
      tracerProviderBuilder.addSpanProcessor(SimpleSpanProcessor.create(exporter));
    }
    SdkTracerProvider tracerProvider = tracerProviderBuilder.build();

    SdkMeterProviderBuilder meterProviderBuilder = SdkMeterProvider.builder().setResource(resource);
    metricReaders.forEach(meterProviderBuilder::registerMetricReader);
    SdkMeterProvider meterProvider = meterProviderBuilder.build();

    this.sdk =
        OpenTelemetrySdk.builder()
            .setTracerProvider(tracerProvider)
            .setMeterProvider(meterProvider)
            .setPropagators(ContextPropagators.create(W3CPropagators.textMap()))
            .build();
    return this.sdk;
  }

  @PreDestroy
  public void shutdown() {
    if (sdk != null) {
      sdk.close();
    }
  }
}
