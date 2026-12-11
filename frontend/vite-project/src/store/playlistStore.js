import toast from 'react-hot-toast';
import AXIOS_INSTANCE from '../api/axiosInstance';
import SummaryApi from '../api/SummaryApi';
import { createPlaylistStore } from './createPlaylistStore.js';

const selectionStorage = {
  getItem: (key) => globalThis.localStorage?.getItem(key),
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
  removeItem: (key) => globalThis.localStorage?.removeItem(key),
};
export const playlistStore = createPlaylistStore({
  request: AXIOS_INSTANCE, api: SummaryApi, notify: toast, storage: selectionStorage,
  receiptStorage: {
    getItem: key => globalThis.sessionStorage?.getItem(key),
    setItem: (key, value) => globalThis.sessionStorage?.setItem(key, value),
    removeItem: key => globalThis.sessionStorage?.removeItem(key),
  },
});
