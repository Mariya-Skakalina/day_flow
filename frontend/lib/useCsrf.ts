"use client";

import { useEffect, useState } from "react";

import { errorMessage, prepareCsrf } from "./api";

export function useCsrf() {
  const [token, setToken] = useState("");
  const [csrfError, setCsrfError] = useState("");

  useEffect(() => {
    let active = true;

    prepareCsrf()
      .then((nextToken) => {
        if (active) setToken(nextToken);
      })
      .catch((error: unknown) => {
        if (active) setCsrfError(errorMessage(error));
      });

    return () => {
      active = false;
    };
  }, []);

  return { csrfToken: token, csrfError };
}
