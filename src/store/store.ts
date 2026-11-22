import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { baseApi } from "./api";
import { uiSlice } from "./ui-slice";

const rootReducer = combineReducers({
  [baseApi.reducerPath]: baseApi.reducer,
  [uiSlice.name]: uiSlice.reducer,
});

/** One store per browser session (created in StoreProvider), never a module-level singleton on the server. */
export function makeStore() {
  return configureStore({
    reducer: rootReducer,
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<typeof rootReducer>;
export type AppDispatch = AppStore["dispatch"];
