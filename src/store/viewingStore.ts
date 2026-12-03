import { create } from 'zustand';
/** The product page the visitor is on right now (set by the product page, read by popups). Memory only, no storage, no requests. */
export const useViewingStore = create<{ product: { id: string; categoryId?: string } | null; set: (p: { id: string; categoryId?: string } | null) => void }>(set => ({ product: null, set: product => set({ product }) }));
