import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [{
    name: 'opening-hours-spain',
    apply: 'build',
    transform(code, id) {
      if (!id.endsWith('/opening_hours/build/opening_hours.esm.mjs')) return;
      // The calendar adapter always supplies country_code=es. Let Rollup drop
      // the other countries' holiday tables from the offline phone download.
      const table = /var holiday_definitions = \/\*#__PURE__\*\/Object\.freeze\(\{[^}]*\bes: es,[^}]*\}\);/;
      if (!table.test(code)) this.error('Check opening_hours holiday table after dependency update');
      return {code:code.replace(table, 'var holiday_definitions = { es };'), map:null};
    }
  }],
  // Two entries: the user app (index.html) and the demo admin panel (admin.html). The panel is a separate,
  // lazily visited page; its files are named `admin-*` so the size check and the service worker can leave them out.
  build: {
    target:['safari15', 'chrome80'], chunkSizeWarningLimit:900,
    rollupOptions:{input:{index:resolve(__dirname,'index.html'),admin:resolve(__dirname,'admin.html'),demo:resolve(__dirname,'demo.html')}}
  },
  server: {host:'127.0.0.1'}
});
