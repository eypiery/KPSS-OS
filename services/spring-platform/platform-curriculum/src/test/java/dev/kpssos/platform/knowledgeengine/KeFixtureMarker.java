package dev.kpssos.platform.knowledgeengine;

/**
 * TEST-ONLY marker that lives in a Knowledge Engine package name solely so ConceptOwnershipGuardTest can
 * prove the "no Knowledge Engine dependency" rule catches a real dependency. It is never on the main
 * classpath and models nothing.
 */
public final class KeFixtureMarker {

  private KeFixtureMarker() {}

  public static String touch() {
    return "fixture";
  }
}
