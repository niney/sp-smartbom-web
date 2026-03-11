import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

const allowedHosts = ['local.samplepcb.co.kr', 'local-www.samplepcb.co.kr']

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  base: '/smartbom/',
  server: {
    host: '0.0.0.0',
    allowedHosts,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts,
  },
})
