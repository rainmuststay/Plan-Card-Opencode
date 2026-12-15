import { defineConfig } from "vite";
import { gui } from "@opencode/plugin/gui/vite";

export default defineConfig({
    plugins: [gui({ entry: "src/gui.jsx" })],
    build: { commonjsOptions: { include: [/src\/plan\.js$/, /node_modules/] } },
});
