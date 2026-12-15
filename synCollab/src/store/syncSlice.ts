import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export type DataMode = 'online-only' | 'offline-first';
export type UpdateMode = 'realtime' | 'poll-5s' | 'poll-15s' | 'poll-30s';

interface SyncState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  dataMode: DataMode;
  updateMode: UpdateMode;
  dataVersion: number; // goes up whenever a sync changes local data, so screens reload
}

const initialState: SyncState = {
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  lastSyncedAt: null,
  dataMode: 'offline-first',
  updateMode: 'realtime',
  dataVersion: 0,
};

const syncSlice = createSlice({
  name: 'sync',
  initialState,
  reducers: {
    setOnline: (state, action: PayloadAction<boolean>) => {
      state.isOnline = action.payload;
    },
    setSyncing: (state, action: PayloadAction<boolean>) => {
      state.isSyncing = action.payload;
    },
    setPendingCount: (state, action: PayloadAction<number>) => {
      state.pendingCount = action.payload;
    },
    setLastSyncedAt: (state, action: PayloadAction<string>) => {
      state.lastSyncedAt = action.payload;
    },
    setDataMode: (state, action: PayloadAction<DataMode>) => {
      state.dataMode = action.payload;
    },
    setUpdateMode: (state, action: PayloadAction<UpdateMode>) => {
      state.updateMode = action.payload;
    },
    bumpDataVersion: state => {
      state.dataVersion += 1;
    },
  },
});

export const {
  setOnline,
  setSyncing,
  setPendingCount,
  setLastSyncedAt,
  setDataMode,
  setUpdateMode,
  bumpDataVersion,
} = syncSlice.actions;

export default syncSlice.reducer;
