"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiFailure } from "./api";
import { loginPath } from "./session";

/**
 * GETs `path`, again after `reload` or when `refreshOn` changes. A session that has
 * ended goes to login.
 */
export function useLoad<T>(path: string, refreshOn?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    // An answer for an older path must not replace a newer one.
    let current = true;
    api<T>("GET", path).then(
      (result) => {
        if (!current) return;
        setData(result);
        setError(undefined);
      },
      (failure) => {
        if (failure instanceof ApiFailure && failure.status === 401) {
          window.location.assign(loginPath());
        } else if (current) {
          setError(failure);
        }
      },
    );
    return () => {
      current = false;
    };
  }, [path, version, refreshOn]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { data, error, reload, setData };
}
