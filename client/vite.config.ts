import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    vue()
  ],

  devtools: {
    enabled: process.env.DEVTOOLS === 'true'
  },

  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler',
        // FIXME: Wait for bootstrap upgrade that fixes deprecated sass utils
        silenceDeprecations: [ 'import', 'color-functions', 'global-builtin', 'if-function' ]
      }
    }
  },

  server: {
    port: 8080
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  }
})
