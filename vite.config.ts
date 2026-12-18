import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// ponytail: relative base so it works under GitHub Pages' /wr-board/ subpath
export default defineConfig({ base: './', plugins: [react()] })
