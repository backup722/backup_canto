import axios from "axios";
import { clerkTransport } from "../auth/clerkTransport";
import { baseURL } from "./SummaryApi";

const AXIOS_INSTANCE = axios.create({
  baseURL,
  withCredentials: false,
  adapter: "fetch",
  fetchOptions: { credentials: "omit", redirect: "error", cache: "no-store" },
});

export const AUTH_EXPIRED_EVENT = "canto:auth-expired";

AXIOS_INSTANCE.interceptors.request.use(config => clerkTransport.authorize(config));
AXIOS_INSTANCE.interceptors.response.use(
  (response) => {
    clerkTransport.assertCurrent(response.config);
    return response;
  },
  (error) => {
    const config = error?.config;
    if (config) clerkTransport.assertCurrent(config);
    const status = error.response?.status;
    if (config && !config.url?.includes("/api/auth/") &&
        (status === 401 || (status === 403 && error.response?.data?.code === "IDENTITY_NOT_LINKED"))) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  },
);

export default AXIOS_INSTANCE;
