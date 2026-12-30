"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";

/** A photo that fails to load says so, and the rest of the page still works. */
export function Photo({ src, label }: { src: string; label: string }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex size-32 flex-col items-center justify-center gap-1 rounded-md border border-neutral-300 text-xs dark:border-neutral-700">
        โหลดรูปไม่ได้
        <Button
          variant="secondary"
          onClick={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        >
          ลองใหม่
        </Button>
      </div>
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer">
      {/* Not next/image: its optimizer would fetch without the User's cookie. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={attempt}
        src={src}
        alt={label}
        className="size-32 rounded-md object-cover"
        onError={() => {
          setFailed(true);
          // An <img> cannot say why it failed. This goes to the suspended page if that
          // is why, and renews an access token that has run out.
          api("GET", "/api/auth/me").catch(() => {});
        }}
      />
    </a>
  );
}
