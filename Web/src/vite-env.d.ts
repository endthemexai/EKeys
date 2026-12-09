/// <reference types="vite/client" />

import type * as React from "react";

// esp-web-tools 未携带类型声明，为 <esp-web-install-button> 补充 JSX 定义。
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "esp-web-install-button": React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > & {
        manifest?: string;
        "erase-device"?: boolean | string;
        "show-log"?: boolean | string;
        "hide-log"?: boolean | string;
        "hide-progress"?: boolean | string;
      };
    }
  }
}
