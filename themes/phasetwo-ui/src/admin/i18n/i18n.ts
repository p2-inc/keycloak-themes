/**
 * This file has been claimed for ownership from @keycloakify/keycloak-admin-ui version 260700.0.3.
 * To relinquish ownership and restore this file to its original content, run the following command:
 * 
 * $ npx keycloakify own --path "admin/i18n/i18n.ts" --revert
 */

/* eslint-disable */

// @ts-nocheck

import { createInstance } from "i18next";
import type { i18n as i18nType } from "i18next";
import FetchBackend from "i18next-fetch-backend";
import { initReactI18next } from "react-i18next";

import { environment } from "../environment";
import { joinPath } from "../utils/joinPath";
import { DEFAULT_LOCALE } from "./constants";



type KeyValue = { key: string; value: string };

export const KEY_SEPARATOR = ".";

export const i18n: i18nType = createInstance({
  fallbackLng: DEFAULT_LOCALE,
  keySeparator: KEY_SEPARATOR,
  nsSeparator: false,
  interpolation: {
    escapeValue: false,
  },
  defaultNS: [environment.realm],
  ns: [environment.realm],
  backend: {
    // Phase Two: the bundle URL carries no version, and the edge (CloudFront,
    // the Cloudflare Worker) caches /resources/* for up to a day. After a theme
    // upgrade the content-hashed JS is new but the cached bundle is not, so new
    // keys render raw (e.g. "wfbName"). `v` is a hash of this theme's message
    // files (see vite.config.ts); both edge cache keys include the query string,
    // and Keycloak ignores the parameter.
    loadPath:
      joinPath(environment.adminBaseUrl, `resources/{{ns}}/admin/{{lng}}`) +
      `?v=${__P2_ADMIN_MESSAGES_HASH__}`,
    parse: (data: string) => {
      
      const messages: KeyValue[] = JSON.parse(data);
      return Object.fromEntries(messages.map(({ key, value }) => [key, value]));
    },
  },
});

i18n.use(FetchBackend);
i18n.use(initReactI18next);
