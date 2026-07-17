/**
 * Edge taksonomisi — döngüsüzlük denetimi (`M-01`).
 *
 * Content Spec §3.3: "`requires` ilişkileri döngü içeremez (A requires B,
 * B requires A yasaktır)." Technical Architecture §3.4: bu kural bir kolon
 * kısıtı DEĞİLDİR (tek satırlık bir FK ile garanti edilemez), domain
 * katmanında denetlenir; graf zaten döngüsüz olduğundan denetim
 * ARTIMLI'dır — yeni kenarın uç noktalarından sınırlı bir geri-yol
 * taraması, tam graf taraması DEĞİL (100k+ düğümde sınırlı yazma
 * maliyeti, Architecture §13.2).
 *
 * Bu dosya `domain/knowledge-engine` altındadır (Architecture §15:
 * `edges.ts (Content Spec §3.3 taxonomy + acyclic requires)`) ve M-01'i
 * ZATEN dondurulmuş bir kural olarak TRANSKRİBE eder — yeni bir kural
 * İCAT ETMEZ. Algoritmanın kendisi saf/deterministiktir; ancak var olan
 * grafiği okumak IO gerektirdiğinden (Architecture §1.2 "domain NO IO"),
 * graf okuma bir CALLBACK olarak enjekte edilir — asıl IO (repository
 * sorgusu) servis katmanında kalır, burada yalnızca traversal mantığı
 * yaşar.
 */

export interface OutgoingRequiresEdge {
  readonly toId: string;
}

export type LookupOutgoingRequires = (fromId: string) => Promise<readonly OutgoingRequiresEdge[]>;

/**
 * `fromId --requires--> toId` kenarı eklenirse bir döngü oluşur mu?
 * `toId`den başlayıp yalnızca `requires` kenarlarını izleyerek `fromId`e
 * geri ulaşılabiliyorsa (veya `fromId === toId` ise) döngü oluşur.
 */
export async function wouldCreateRequiresCycle(
  fromId: string,
  toId: string,
  lookupOutgoingRequires: LookupOutgoingRequires,
): Promise<boolean> {
  if (fromId === toId) return true;

  const visited = new Set<string>([toId]);
  const queue: string[] = [toId];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    const next = await lookupOutgoingRequires(current);
    for (const edge of next) {
      if (edge.toId === fromId) return true;
      if (!visited.has(edge.toId)) {
        visited.add(edge.toId);
        queue.push(edge.toId);
      }
    }
  }

  return false;
}
