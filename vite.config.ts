import { defineConfig } from 'vite';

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
  build: {target:['safari15', 'chrome80'], chunkSizeWarningLimit:900},
  server: {host:'127.0.0.1'}
});
