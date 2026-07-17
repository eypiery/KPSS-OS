import { S_RULES } from "./s-rules";
import { M_RULES } from "./m-rules";
import { P_RULES } from "./p-rules";
import { BT_RULES } from "./bt-rules";
import { EG_RULES } from "./eg-rules";
import { AI_RULES } from "./ai-rules";
import type { ValidationRuleFn } from "../types";

export * from "./s-rules";
export * from "./m-rules";
export * from "./p-rules";
export * from "./bt-rules";
export * from "./eg-rules";
export * from "./ai-rules";

/** Tüm kural fonksiyonlarının kaynak-koda (natural key) göre birleşik haritası. */
export const ALL_RULE_FUNCTIONS: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ...S_RULES,
  ...M_RULES,
  ...P_RULES,
  ...BT_RULES,
  ...EG_RULES,
  ...AI_RULES,
]);
