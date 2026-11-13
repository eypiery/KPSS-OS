package dev.kpssos.platform.curriculum;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.Set;
import java.util.function.Predicate;

/**
 * The Curriculum Registry / Concept OWNERSHIP boundary as ArchUnit rules (MIGRATION_ROADMAP §M13.3,
 * PLATFORM_ARCHITECTURE §FTA10): Curriculum Registry owns the Topic -> Concept MAPPING; the Knowledge
 * Engine owns the CONCEPT.
 *
 * <p>W3-B guarded this boundary by banning the word "Concept" from every class name — a rule the
 * mapping work legitimately outgrows. It is NARROWED here, not removed: the boundary is now stated as
 * what Curriculum may and may not BE. The rules live in this class (not inline in the test) so the same
 * rule objects can be evaluated against deliberate leaks ({@link ConceptOwnershipGuardTest}) to prove
 * they still bite.
 *
 * <ul>
 *   <li>ALLOWED: mapping types ({@code TopicConceptMapping*}, {@code TopicConceptResolution}), the
 *       ID-only {@code ConceptRef}, and the consumer-owned read-only seam {@code ConceptCatalogView} /
 *       {@code ConceptUsability} with its contract-only adapter {@code SpringKeShadowConceptCatalog} (W5-J);
 *   <li>FORBIDDEN: any other type whose name says Concept — a Concept aggregate / entity / repository /
 *       service / registry, alias, redirect, merge, split, creation or lifecycle type;
 *   <li>FORBIDDEN: any dependency on a Knowledge Engine package (no Spring KE implementation, no KE
 *       repository use, from inside Curriculum Registry).
 * </ul>
 */
final class CurriculumConceptOwnershipRules {

  private CurriculumConceptOwnershipRules() {}

  /**
   * Simple names that may contain "Concept": the ID-only reference, the consumer-owned validation seam and
   * (W5-J) its one read-only adapter {@code conceptcatalog.SpringKeShadowConceptCatalog}, which answers
   * through the KE concept-usability query contract types only and owns no Concept model.
   */
  static final Set<String> ALLOWED_CONCEPT_NAMED_TYPES = Set.of("ConceptRef", "ConceptUsability", "ConceptCatalogView", "TopicConceptResolution", "SpringKeShadowConceptCatalog");

  /** Anything that models a Concept as something Curriculum owns. */
  static final String FORBIDDEN_CONCEPT_OWNERSHIP_NAME =
      "(?i)(^concept$|concept(entity|aggregate|repository|service|registry|store|dao|lifecycle.*|alias.*|redirect.*|merge.*|split.*|creat.*|deprecat.*|subject.*|taxonomy.*)$|.*concept(repository|service|entity|aggregate|registry)$)";

  private static ArchCondition<JavaClass> simpleName(String description, Predicate<String> satisfied) {
    return new ArchCondition<>(description) {
      @Override
      public void check(JavaClass item, ConditionEvents events) {
        boolean ok = satisfied.test(item.getSimpleName());
        events.add(new SimpleConditionEvent(item, ok, item.getName() + (ok ? " satisfies: " : " violates: ") + description));
      }
    };
  }

  /**
   * A type may carry "Concept" in its name ONLY if it is a mapping type, the ID-only reference or the
   * consumer-owned validation seam.
   */
  static final ArchRule CONCEPT_NAMED_TYPES_ARE_ID_ONLY_REFERENCES_OR_MAPPING_TYPES =
      classes()
          .that()
          .haveSimpleNameContaining("Concept")
          .should(
              simpleName(
                  "is a TopicConceptMapping* type, ConceptRef, ConceptUsability, ConceptCatalogView or TopicConceptResolution",
                  name -> name.contains("TopicConceptMapping") || ALLOWED_CONCEPT_NAMED_TYPES.contains(name)))
          .because(
              "Curriculum Registry owns the Topic->Concept MAPPING, never the Concept: Concept identity and lifecycle are the"
                  + " Knowledge Engine's (Wave 5) — only an ID-only reference and a consumer-owned validation seam may exist here");

  /** No Concept aggregate / entity / repository / service / registry / lifecycle type, whatever it is called. */
  static final ArchRule NO_CONCEPT_AGGREGATE_REPOSITORY_SERVICE_OR_LIFECYCLE =
      noClasses()
          .should(simpleName("is a Concept aggregate, entity, repository, service, registry, alias, redirect, merge, split, creation or lifecycle type", name -> name.matches(FORBIDDEN_CONCEPT_OWNERSHIP_NAME)))
          .because("Concept creation, lifecycle and storage are Knowledge Engine responsibilities (Wave 5), never Curriculum Registry's");

  /** No Knowledge Engine dependency of any kind from inside Curriculum Registry. */
  static final ArchRule NO_KNOWLEDGE_ENGINE_DEPENDENCY =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.curriculum..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("..platform.knowledgeengine..", "..platform.knowledge..")
          .because(
              "Curriculum Registry never reaches into the Knowledge Engine — no Spring KE implementation, no KE repository, no foreign"
                  + " Concept access; concept_id is an ID-only reference");
}
