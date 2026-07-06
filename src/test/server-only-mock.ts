// Vitest için no-op shim. `server-only` paketi yalnızca Next.js'in
// build bağlamında anlamlıdır ve düz Node/Vitest altında import
// edildiğinde kasıtlı olarak hata fırlatır. Test ortamında bu paketi
// bu boş modülle değiştiriyoruz (bkz. vitest.config.ts `resolve.alias`).
// Uygulama kodu değişmez — yalnızca test tooling'i.
export {};
