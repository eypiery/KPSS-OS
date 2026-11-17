/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `public` — servable by the public delivery routes and stored under `artifacts/`; `secure` — server-only, stored under `secure/`, answered 404 by every public route (never 403, T6). Fixed per kind (see DeliveryManifestEntry): `secure_game_pool` and `learner_question` are always `secure` (D-W6-13); the other kinds always `public`.
public enum DeliveryVisibility {
    Public_("public"),
    Secure("secure");

    private final String wireValue;

    DeliveryVisibility(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryVisibility fromWire(String value) {
        for (DeliveryVisibility v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryVisibility wire value: " + value);
    }
}
