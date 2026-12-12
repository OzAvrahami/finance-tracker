// Explicit disposable PostgreSQL rehearsal of the accepted pre-cutover snapshot.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { start } = require('./helpers/refundEnvironment');

const root = path.resolve(__dirname, '../..');
const migrationDir = path.join(root, 'server/migrations');
const digest = input => createHash('sha256').update(input).digest('hex');
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const catalog = `SELECT jsonb_build_object(
  'functions',(SELECT jsonb_object_agg(oid::regprocedure::text, jsonb_build_array(pg_get_functiondef(oid),proacl::text,prosecdef)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f'),
  'relations',(SELECT jsonb_object_agg(relname,jsonb_build_array(relkind,relacl::text,relrowsecurity,relforcerowsecurity)) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','v','S')),
  'columns',(SELECT jsonb_object_agg(c.relname||'/'||a.attname,jsonb_build_array(format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid))) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','v') AND a.attnum>0 AND NOT a.attisdropped),
  'constraints',(SELECT jsonb_object_agg(conrelid::regclass::text||'/'||conname,pg_get_constraintdef(oid)) FROM pg_constraint WHERE connamespace='public'::regnamespace),
  'indexes',(SELECT jsonb_object_agg(indexname,indexdef) FROM pg_indexes WHERE schemaname='public'),
  'views',(SELECT jsonb_object_agg(viewname,definition) FROM pg_views WHERE schemaname='public'),
  'triggers',(SELECT jsonb_object_agg(tgrelid::regclass::text||'/'||tgname,pg_get_triggerdef(t.oid)) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND NOT tgisinternal),
  'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY tablename,policyname) FROM pg_policies p WHERE schemaname='public')
)::text;`;
const migrationBoundary = '-- Migration 067:';
test('canonical baseline upgrades through 067–077 to the fresh catalog and each forward migration rolls back cleanly',async () => {
  const historical = execFileSync('git',['show','e9e1881e44ad909b870e99bd182a942e362fdaca:server/full_schema.sql'], {cwd:root,encoding:'utf8',maxBuffer:16e6});
  assert.equal(digest(read(path.join(root,'server/full_schema.sql')).split(migrationBoundary)[0].trimEnd()),digest(historical.replaceAll('\r\n','\n').trimEnd()));
  const options = {postgresImage:'postgres:17-alpine',retainSchemaPrivileges:true};
  const fresh = await start(options);
  let freshDigest;
  try { freshDigest = digest(fresh.sql(catalog)); } finally { await fresh.stop(); }
  const old = await start({...options,schemaBoundary:migrationBoundary});
  try {
    old.sql("INSERT INTO transactions(id,transaction_date,movement_type,total_amount,category_id) VALUES(9641,'2026-09-08','income',10.005,101);");
    const original = "SELECT to_jsonb(t) FROM transactions t WHERE id=9641;";
    const recorded = old.sql(original);
    for (let n=67;n<=77;n++) {
      const prefix=String(n).padStart(3,'0')+'_';
      const files=fs.readdirSync(migrationDir).filter(name=>name.startsWith(prefix));
      assert.equal(files.length,1,prefix);
      const sql=read(path.join(migrationDir,files[0]));
      assert.match(sql,/^COMMIT;\s*$/m);
      const before=digest(old.sql(catalog));
      old.sql(sql.trimEnd().replace(/\nCOMMIT;$/,'\nROLLBACK;'));
      assert.equal(digest(old.sql(catalog)),before,files[0]+' rollback');
      assert.equal(old.sql(original),recorded);
      old.sql(sql);
      assert.equal(old.sql(original),recorded,files[0]+' original financial row');
    }
    assert.equal(digest(old.sql(catalog)),freshDigest);
    console.log('Fresh and upgrade public catalog SHA256',freshDigest);
  } finally { await old.stop(); }
});
