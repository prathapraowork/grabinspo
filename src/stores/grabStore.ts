import { create } from 'zustand';
type Mode = 'simple' | 'full';
type GrabState = { mode: Mode; setMode: (mode: Mode) => void };
export const useGrabStore = create<GrabState>((set) => ({
  mode: 'simple', setMode: (mode) => set({ mode }),
}));