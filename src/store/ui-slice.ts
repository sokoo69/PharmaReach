import { createSlice } from "@reduxjs/toolkit";

type UiState = { sidebarOpen: boolean };

const initialState: UiState = { sidebarOpen: false };

/** Client-only UI state. sidebarOpen controls the mobile drawer. */
export const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    toggleSidebar: (state) => {
      state.sidebarOpen = !state.sidebarOpen;
    },
    closeSidebar: (state) => {
      state.sidebarOpen = false;
    },
  },
});

export const { toggleSidebar, closeSidebar } = uiSlice.actions;
