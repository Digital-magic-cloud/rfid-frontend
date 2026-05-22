import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        borrow: resolve(__dirname, 'borrow.html'),
      },
    },
  },
  server: {
    host: '0.0.0.0',          // 允许局域网访问前端
    port: 5173,               // 默认端口
    proxy: {
      // ESP32/后台用到的接口，全部转发到 Node 后端
      '/rfid-events': 'http://127.0.0.1:8080',
      '/rfid-register': 'http://127.0.0.1:8080',
      '/last-rfid': 'http://127.0.0.1:8080',

      // 管理端新加的接口
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
})