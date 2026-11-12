package dev.kpssos.platform.foundation.testsupport;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Test-only launcher for the NODE half of a cross-runtime proof (Wave 2 gap 3, Wave 3 W3-N6): runs a TypeScript driver
 * from this repository's own {@code node_modules/tsx} as a child process — the real Node modules, not a Java re-creation.
 *
 * <p>Protocol shared with the drivers under {@code src/test/__tests__/cross-runtime/}: the configuration (local database
 * URLs, synthetic ids) goes in on STDIN as one JSON object; a one-shot driver prints exactly one {@code XRT-RESULT <json>}
 * line, a long-running driver prints one {@code XRT-READY <json>} line and keeps serving until it is destroyed. Nothing
 * is downloaded; {@code node} must be on {@code PATH} and the repository's {@code npm ci} must have run. A missing
 * prerequisite FAILS the test (it is never skipped: a skipped cross-runtime proof is not evidence).
 */
public final class CrossRuntimeNode {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String RESULT = "XRT-RESULT ";
  private static final String READY = "XRT-READY ";

  private CrossRuntimeNode() {}

  /** The repository root: the nearest parent holding both the Node relay module and the local tsx runtime. */
  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("src/lib/account-lifecycle/registration-relay.ts"))
          && Files.isRegularFile(dir.resolve("node_modules/tsx/dist/cli.mjs"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException(
        "cross-runtime test: repository root with node_modules/tsx not found (run `npm ci` at the repository root)");
  }

  /** A {@code postgres://} URL for the Node drivers, from a Testcontainers JDBC URL (local host only). */
  public static String postgresUrl(String jdbcUrl, String user, String password) {
    URI uri = URI.create(jdbcUrl.substring("jdbc:".length()));
    return "postgres://" + user + ":" + password + "@" + uri.getHost() + ":" + uri.getPort() + uri.getPath();
  }

  private static ProcessBuilder builder(String driver, String... args) {
    Path root = repoRoot();
    Path script = root.resolve(driver);
    if (!Files.isRegularFile(script)) {
      throw new IllegalStateException("cross-runtime driver not found: " + driver);
    }
    List<String> command = new ArrayList<>();
    command.add("node");
    command.add(root.resolve("node_modules/tsx/dist/cli.mjs").toString());
    command.add(script.toString());
    Collections.addAll(command, args);
    ProcessBuilder pb = new ProcessBuilder(command).directory(root.toFile());
    pb.environment().put("NODE_ENV", "test");
    // the BFF modules import "server-only"; the react-server condition resolves it to its empty server build. Set via
    // NODE_OPTIONS so tsx's own re-launched node process inherits it (a flag before cli.mjs would not reach it).
    pb.environment().put("NODE_OPTIONS", "--conditions=react-server");
    return pb;
  }

  private static void writeStdin(Process process, String stdinJson) throws IOException {
    try (OutputStream in = process.getOutputStream()) {
      in.write(stdinJson.getBytes(StandardCharsets.UTF_8));
    }
  }

  private static CompletableFuture<List<String>> collect(java.io.InputStream stream) {
    return collect(stream, Collections.synchronizedList(new ArrayList<>()));
  }

  private static CompletableFuture<List<String>> collect(java.io.InputStream stream, List<String> lines) {
    return CompletableFuture.supplyAsync(
        () -> {
          try (BufferedReader r = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            for (String line = r.readLine(); line != null; line = r.readLine()) {
              lines.add(line);
            }
          } catch (IOException ignored) {
            // the process ended
          }
          return lines;
        });
  }

  /** Runs one step of a one-shot driver and returns its {@code XRT-RESULT} JSON; a non-zero exit fails with stderr. */
  public static JsonNode runOnce(String driver, String step, String stdinJson, Duration timeout) {
    try {
      Process process = builder(driver, step).start();
      CompletableFuture<List<String>> out = collect(process.getInputStream());
      CompletableFuture<List<String>> err = collect(process.getErrorStream());
      writeStdin(process, stdinJson);
      if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
        destroyTree(process);
        throw new IllegalStateException("cross-runtime driver timed out: " + driver + " " + step);
      }
      List<String> stdout = out.get(10, TimeUnit.SECONDS);
      List<String> stderr = err.get(10, TimeUnit.SECONDS);
      if (process.exitValue() != 0) {
        throw new IllegalStateException(
            "cross-runtime driver failed (" + driver + " " + step + ", exit " + process.exitValue() + "): "
                + String.join("\n", stderr));
      }
      for (String line : stdout) {
        if (line.startsWith(RESULT)) {
          return JSON.readTree(line.substring(RESULT.length()));
        }
      }
      throw new IllegalStateException("cross-runtime driver printed no result line: " + driver + " " + step);
    } catch (IOException | java.util.concurrent.ExecutionException | TimeoutException e) {
      throw new IllegalStateException("cross-runtime driver could not run: " + driver + " " + step, e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  /** Starts a long-running driver (optional argv) and waits for its {@code XRT-READY} line. */
  public static Running start(String driver, String stdinJson, Duration readyTimeout, String... args) {
    try {
      Process process = builder(driver, args).start();
      List<String> errLines = Collections.synchronizedList(new ArrayList<>());
      collect(process.getErrorStream(), errLines);
      writeStdin(process, stdinJson);
      BufferedReader stdout = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8));
      CompletableFuture<JsonNode> ready =
          CompletableFuture.supplyAsync(
              () -> {
                try {
                  for (String line = stdout.readLine(); line != null; line = stdout.readLine()) {
                    if (line.startsWith(READY)) {
                      return JSON.readTree(line.substring(READY.length()));
                    }
                  }
                } catch (IOException e) {
                  throw new IllegalStateException(e);
                }
                return null;
              });
      JsonNode info;
      try {
        info = ready.get(readyTimeout.toMillis(), TimeUnit.MILLISECONDS);
      } catch (TimeoutException e) {
        destroyTree(process);
        throw new IllegalStateException("cross-runtime driver never became ready: " + driver, e);
      }
      if (info == null) {
        destroyTree(process);
        throw new IllegalStateException(
            "cross-runtime driver exited before ready (" + driver + "): " + snapshot(errLines));
      }
      // keep draining stdout so the child never blocks on a full pipe
      CompletableFuture.runAsync(
          () -> {
            try {
              while (stdout.readLine() != null) {
                // discard
              }
            } catch (IOException ignored) {
              // the process ended
            }
          });
      return new Running(process, info, errLines);
    } catch (IOException | java.util.concurrent.ExecutionException e) {
      throw new IllegalStateException("cross-runtime driver could not start: " + driver, e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  private static String snapshot(List<String> lines) {
    synchronized (lines) {
      return String.join(System.lineSeparator(), lines);
    }
  }

  private static void destroyTree(Process process) {
    process.descendants().forEach(ProcessHandle::destroyForcibly);
    process.destroyForcibly();
  }

  /** A running long-lived driver; {@link #close()} ends it and its children. */
  public static final class Running implements AutoCloseable {
    private final Process process;
    private final JsonNode ready;
    private final List<String> stderr;

    private Running(Process process, JsonNode ready, List<String> stderr) {
      this.process = process;
      this.ready = ready;
      this.stderr = stderr;
    }

    /** The JSON the driver announced in its {@code XRT-READY} line. */
    public JsonNode ready() {
      return ready;
    }

    public boolean isAlive() {
      return process.isAlive();
    }

    /** What the driver wrote to stderr so far (for failure messages). */
    public String stderrSoFar() {
      return snapshot(stderr);
    }

    @Override
    public void close() {
      destroyTree(process);
      try {
        process.waitFor(Duration.ofSeconds(10).toMillis(), TimeUnit.MILLISECONDS);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
  }
}
