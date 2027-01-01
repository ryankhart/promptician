import type { SVGProps } from "react";

import { APP_BASE_NAME } from "../branding";

// A build under its own name must not show T3's mark (TRADEMARK.md), so it draws its own
// wherever the app's logo stands for the app. Same shapes as assets/promptician/mark.svg.
function PrompticianMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="136 88 240 336"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M168 392V120l176 88-176 88" strokeWidth="56" />
      <path d="M251 377h78" strokeWidth="38" />
    </svg>
  );
}
import { T3_WORDMARK_PATH } from "./t3WordmarkPath";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  if (APP_BASE_NAME.split(" ")[0] !== "T3") return <PrompticianMark {...props} />;
  return (
    <svg {...props} viewBox="15.5309 37 94.3941 56.96" xmlns="http://www.w3.org/2000/svg">
      <path d={T3_WORDMARK_PATH} fill="currentColor" />
    </svg>
  );
}
