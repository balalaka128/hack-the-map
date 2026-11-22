import { defineConfig } from 'vite';
export default defineConfig({ build: { target: ['safari15', 'chrome80'], chunkSizeWarningLimit: 900 }, server: { host: '127.0.0.1' } });
