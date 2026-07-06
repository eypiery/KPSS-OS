import { create } from "zustand";

/**
 * Zustand yalnızca UI durumunu tutar; sunucu verisi buraya kopyalanmaz
 * (Bölüm 18, Bölüm 20). Etkileşim adalarının sunucu verisi TanStack Query
 * ile yönetilir (S1+); bu store yalnızca saf istemci UI durumudur.
 */
type UiState = {
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  isFabMenuOpen: boolean;
  setFabMenuOpen: (open: boolean) => void;
};

export const useUiStore = create<UiState>((set) => ({
  isSidebarCollapsed: false,
  toggleSidebar: () =>
    set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
  isFabMenuOpen: false,
  setFabMenuOpen: (open) => set({ isFabMenuOpen: open }),
}));
