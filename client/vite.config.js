import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    // Enable polling for Docker on Windows bind mounts
    watch: {
      usePolling: true,
    },
    // Allow connections from the Docker network
    allowedHosts: ['localhost', '0.0.0.0', 'sahyogcity-frontend', 'frontend'],
  },
  // Environment variables with VITE_ prefix are exposed to the browser.
  // Never place secrets in VITE_ variables.
});
