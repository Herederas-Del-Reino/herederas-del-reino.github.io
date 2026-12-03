// Une nucleo.ts + index.ts en un solo archivo (bundle.ts) para pegarlo en el editor
// de funciones de Supabase. Uso: node herramientas/empaquetar-hr-push.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const dir = 'servidor/supabase/functions/hr-push/';
const nucleo = readFileSync(dir + 'nucleo.ts', 'utf8').replace(/\r\n/g, '\n').replace(/^export /gm, '');
const index = readFileSync(dir + 'index.ts', 'utf8').replace(/\r\n/g, '\n').replace(/^import \{[^}]+\} from '\.\/nucleo\.ts';\n/m, '');
writeFileSync(dir + 'bundle.ts', `// ARCHIVO GENERADO — no editar. Fuente: nucleo.ts + index.ts\n${nucleo}\n// ---- index.ts ----\n${index}`);
console.log('bundle.ts listo');
