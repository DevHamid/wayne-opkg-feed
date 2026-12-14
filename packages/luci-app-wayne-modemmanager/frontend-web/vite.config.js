// #### Explanation: builds one app.js (CSS inlined) that the LuCI view loads.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { input: 'src/main.jsx', output: { entryFileNames: 'app.js' } } },
});
