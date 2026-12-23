import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { aiPlugin } from './server/ai.ts'

// host: true 方便手机在同一局域网内访问调试
export default defineConfig({
  plugins: [react(), aiPlugin()],
  server: { host: true },
})
