import {defineConfig} from "vite";
export default defineConfig({base:"./",build:{target:"es2022",rollupOptions:{input:{editor:"index.html",study:"study.html"}}}});
