import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// EKeys 配置台：纯前端 SPA，通过 Web Serial 与设备通信。
// 不使用 react-router，页面切换基于 location.hash。
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5174,
  },
  preview: {
    port: 4174,
  },
  build: {
    rollupOptions: {
      input: "index.html",
      output: {
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) {
            return "react";
          }
          return undefined;
        },
      },
    },
  },
});
