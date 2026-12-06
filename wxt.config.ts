import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'GrabInspo',
    description: 'Capture video frames and motion references.',
    permissions: ['activeTab', 'scripting', 'storage'],
    action: { default_title: 'Open GrabInspo' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});